import bcrypt from "bcryptjs";
import { afterAll, describe, expect, it } from "vitest";
import { isRateLimited, recordAttempt } from "@/lib/auth-guard";
import { db } from "@/lib/db";
import { createResetToken, findValidToken, resetPasswordWithToken } from "@/lib/password-reset";
import { currentRole } from "@/lib/session";
import { makeBusiness } from "./helpers";

afterAll(() => db.$disconnect());
const rand = () => Math.random().toString(36).slice(2);

describe("login attempt limits", () => {
  it("blocks an email after 5 wrong passwords", async () => {
    const email = `${rand()}@test.local`;
    for (let i = 0; i < 4; i++) await recordAttempt("LOGIN", email, rand(), false);
    expect(await isRateLimited("LOGIN", email, rand())).toBe(false);
    await recordAttempt("LOGIN", email, rand(), false);
    expect(await isRateLimited("LOGIN", email, rand())).toBe(true);
  });

  it("a successful login resets the count for that email", async () => {
    const email = `${rand()}@test.local`;
    for (let i = 0; i < 4; i++) await recordAttempt("LOGIN", email, "1.1.1.1", false);
    await new Promise((r) => setTimeout(r, 5));
    await recordAttempt("LOGIN", email, "1.1.1.1", true);
    await recordAttempt("LOGIN", email, "1.1.1.1", false);
    expect(await isRateLimited("LOGIN", email, rand())).toBe(false);
  });

  it("blocks one IP trying many different accounts", async () => {
    const ip = `ip-${rand()}`;
    for (let i = 0; i < 30; i++) await recordAttempt("LOGIN", `${rand()}@test.local`, ip, false);
    expect(await isRateLimited("LOGIN", `${rand()}@test.local`, ip)).toBe(true);
  });

  it("old failures outside the 15-minute window don't count", async () => {
    const email = `${rand()}@test.local`;
    for (let i = 0; i < 5; i++) await recordAttempt("LOGIN", email, rand(), false);
    const later = new Date(Date.now() + 16 * 60_000);
    expect(await isRateLimited("LOGIN", email, rand(), later)).toBe(false);
  });
});

describe("password reset", () => {
  it("a token works once, sets the new password and signs out old sessions", async () => {
    const t = await makeBusiness();
    const oldSession = { ...t.s, iat: Math.floor(Date.now() / 1000) - 60 };
    expect(await currentRole(oldSession)).toBe("OWNER");

    const token = await createResetToken(t.user.id);
    expect(await findValidToken(token)).toBeTruthy();
    expect(await resetPasswordWithToken(token, "brand-new-pass")).toBe(true);

    const user = await db.user.findUniqueOrThrow({ where: { id: t.user.id } });
    expect(await bcrypt.compare("brand-new-pass", user.passwordHash)).toBe(true);
    expect(await currentRole(oldSession)).toBeNull(); // logged out everywhere
    expect(await resetPasswordWithToken(token, "another-pass")).toBe(false); // single use
  });

  it("an expired token is refused", async () => {
    const t = await makeBusiness();
    const token = await createResetToken(t.user.id, new Date(Date.now() - 31 * 60_000));
    expect(await findValidToken(token)).toBeNull();
    expect(await resetPasswordWithToken(token, "brand-new-pass")).toBe(false);
  });

  it("only a hash of the token is stored", async () => {
    const t = await makeBusiness();
    const token = await createResetToken(t.user.id);
    const row = await db.passwordResetToken.findFirstOrThrow({ where: { userId: t.user.id } });
    expect(row.tokenHash).not.toContain(token);
    expect(row.tokenHash).toHaveLength(64);
  });

  it("a made-up token is refused", async () => {
    expect(await resetPasswordWithToken("not-a-real-token", "brand-new-pass")).toBe(false);
  });
});

describe("sessions", () => {
  it("a removed member's session stops working", async () => {
    const t = await makeBusiness();
    expect(await currentRole(t.s)).toBe("OWNER");
    await db.membership.deleteMany({ where: { userId: t.user.id } });
    expect(await currentRole(t.s)).toBeNull();
  });
});
