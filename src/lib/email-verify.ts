import "server-only";
import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { hashToken } from "@/lib/password-reset";

export const VERIFY_TTL_HOURS = 48;
/** New accounts can use the app this long before they must confirm their email. */
export const VERIFY_GRACE_DAYS = 3;

export function verifyDeadline(createdAt: Date) {
  return new Date(createdAt.getTime() + VERIFY_GRACE_DAYS * 86_400_000);
}

export async function createVerifyToken(userId: string, now = new Date()) {
  const token = randomBytes(32).toString("base64url");
  await db.emailVerifyToken.create({
    data: { userId, tokenHash: hashToken(token), expiresAt: new Date(now.getTime() + VERIFY_TTL_HOURS * 3_600_000) },
  });
  return token;
}

export async function findValidVerifyToken(token: string, now = new Date()) {
  if (!token) return null;
  return db.emailVerifyToken.findFirst({
    where: { tokenHash: hashToken(token), usedAt: null, expiresAt: { gt: now } },
    include: { user: { select: { email: true } } },
  });
}

/** Marks the email confirmed. Returns the userId, or null if the link is invalid/expired/used. */
export async function verifyEmailWithToken(token: string, now = new Date()) {
  return db.$transaction(async (tx) => {
    const used = await tx.emailVerifyToken.updateMany({
      where: { tokenHash: hashToken(token), usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now },
    });
    if (used.count !== 1) return null;
    const t = await tx.emailVerifyToken.findUniqueOrThrow({ where: { tokenHash: hashToken(token) } });
    await tx.user.update({ where: { id: t.userId }, data: { emailVerifiedAt: now } });
    await tx.emailVerifyToken.updateMany({ where: { userId: t.userId, usedAt: null }, data: { usedAt: now } });
    return t.userId;
  });
}
