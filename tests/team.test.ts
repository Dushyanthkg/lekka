import bcrypt from "bcryptjs";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { currentRole } from "@/lib/session";
import { acceptInvite, changeRole, createInvite, findValidInvite, removeMember, revokeInvite } from "@/lib/team";
import { makeBusiness } from "./helpers";

afterAll(() => db.$disconnect());
const email = () => `staff-${Math.random().toString(36).slice(2)}@test.local`;

describe("team invites", () => {
  it("a new person joins with the role they were invited as, email confirmed", async () => {
    const t = await makeBusiness();
    const e = email();
    const { token } = await createInvite(t.s, e.toUpperCase(), "STAFF");
    const r = await acceptInvite(token, { newUser: { name: "Ravi", password: "secret-pass" } });

    expect(r).toMatchObject({ businessId: t.business.id, role: "STAFF" });
    const user = await db.user.findUniqueOrThrow({ where: { email: e } });
    expect(user.emailVerifiedAt).not.toBeNull();
    expect(await bcrypt.compare("secret-pass", user.passwordHash)).toBe(true);
    await expect(acceptInvite(token, { newUser: { name: "Again", password: "secret-pass" } })).rejects.toThrow(/expired or was already used/);
  });

  it("an existing user can join a second business, but only with the invited email", async () => {
    const a = await makeBusiness();
    const b = await makeBusiness();
    const { token } = await createInvite(a.s, b.user.email, "ADMIN");
    const stranger = await makeBusiness();

    await expect(acceptInvite(token, { userId: stranger.user.id })).rejects.toThrow(/This invite is for/);
    const r = await acceptInvite(token, { userId: b.user.id });
    expect(r).toMatchObject({ businessId: a.business.id, role: "ADMIN" });
    expect(await db.membership.count({ where: { userId: b.user.id } })).toBe(2);
  });

  it("only the newest invite works; cancelled and expired invites don't", async () => {
    const t = await makeBusiness();
    const e = email();
    const first = await createInvite(t.s, e, "STAFF");
    const second = await createInvite(t.s, e, "STAFF");
    expect(await findValidInvite(first.token)).toBeNull();
    expect(await findValidInvite(second.token)).not.toBeNull();

    await revokeInvite(t.s, second.invite.id);
    expect(await findValidInvite(second.token)).toBeNull();

    const old = await createInvite(t.s, email(), "STAFF", new Date(Date.now() - 8 * 86_400_000));
    expect(await findValidInvite(old.token)).toBeNull();
  });

  it("admins can only invite staff; staff can't invite at all; members can't be invited twice", async () => {
    const t = await makeBusiness();
    const admin = { ...t.s, role: "ADMIN" as const };
    const staff = { ...t.s, role: "STAFF" as const };
    await expect(createInvite(admin, email(), "OWNER")).rejects.toThrow(/Only an owner/);
    await expect(createInvite(admin, email(), "STAFF")).resolves.toBeTruthy();
    await expect(createInvite(staff, email(), "STAFF")).rejects.toThrow(/owner or an admin/);
    await expect(createInvite(t.s, t.user.email, "STAFF")).rejects.toThrow(/already in your team/);
  });
});

describe("changing and removing members", () => {
  async function withStaff() {
    const t = await makeBusiness();
    const { token } = await createInvite(t.s, email(), "STAFF");
    const r = await acceptInvite(token, { newUser: { name: "Ravi", password: "secret-pass" } });
    const m = await db.membership.findUniqueOrThrow({ where: { userId_businessId: { userId: r.userId, businessId: t.business.id } } });
    return { t, m, staffSession: { userId: r.userId, businessId: t.business.id, role: "STAFF" as const, name: "Ravi" } };
  }

  it("removing someone logs them out of the business immediately", async () => {
    const { t, m, staffSession } = await withStaff();
    expect(await currentRole(staffSession)).toBe("STAFF");
    await removeMember(t.s, m.id);
    expect(await currentRole(staffSession)).toBeNull();
  });

  it("role changes apply on the next request", async () => {
    const { t, m, staffSession } = await withStaff();
    await changeRole(t.s, m.id, "ADMIN");
    expect(await currentRole(staffSession)).toBe("ADMIN");
  });

  it("can't remove or demote the last owner, or change yourself", async () => {
    const t = await makeBusiness();
    const own = await db.membership.findFirstOrThrow({ where: { userId: t.user.id } });
    await expect(changeRole(t.s, own.id, "STAFF")).rejects.toThrow(/own role/);
    await expect(removeMember(t.s, own.id)).rejects.toThrow(/remove yourself/);

    // A second owner tries to demote the first: allowed only while another owner remains.
    const { token } = await createInvite(t.s, email(), "OWNER");
    const r = await acceptInvite(token, { newUser: { name: "Partner", password: "secret-pass" } });
    const partner = { userId: r.userId, businessId: t.business.id, role: "OWNER" as const, name: "Partner" };
    await changeRole(partner, own.id, "ADMIN");
    const partnerM = await db.membership.findFirstOrThrow({ where: { userId: r.userId, businessId: t.business.id } });
    const firstNowAdmin = { ...t.s, role: "ADMIN" as const };
    await expect(removeMember(firstNowAdmin, partnerM.id)).rejects.toThrow(/Only an owner/);
  });

  it("admins can't touch owners or admins, and nobody can touch another business's members", async () => {
    const { t, m } = await withStaff();
    const other = await makeBusiness();
    await expect(removeMember(other.s, m.id)).rejects.toThrow(/not found/);
    const ownerM = await db.membership.findFirstOrThrow({ where: { userId: t.user.id } });
    const { token } = await createInvite(t.s, email(), "ADMIN");
    const r = await acceptInvite(token, { newUser: { name: "Admin", password: "secret-pass" } });
    const admin = { userId: r.userId, businessId: t.business.id, role: "ADMIN" as const, name: "Admin" };
    await expect(removeMember(admin, ownerM.id)).rejects.toThrow(/Only an owner/);
    await expect(removeMember(admin, m.id)).resolves.toBeUndefined();
  });
});
