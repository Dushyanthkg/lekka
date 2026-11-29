import "server-only";
import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "node:crypto";
import { db } from "@/lib/db";

export const RESET_TTL_MIN = 30;

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Creates a single-use reset token and returns the raw value (goes only in the email). */
export async function createResetToken(userId: string, now = new Date()) {
  const token = randomBytes(32).toString("base64url");
  await db.passwordResetToken.create({
    data: { userId, tokenHash: hashToken(token), expiresAt: new Date(now.getTime() + RESET_TTL_MIN * 60_000) },
  });
  return token;
}

/** Finds a token that is unused and not expired. */
export async function findValidToken(token: string, now = new Date()) {
  if (!token) return null;
  return db.passwordResetToken.findFirst({
    where: { tokenHash: hashToken(token), usedAt: null, expiresAt: { gt: now } },
  });
}

/**
 * Sets a new password if the token is valid. All the user's reset tokens are used up
 * and every existing session (all devices) is signed out via passwordChangedAt.
 * Returns false if the token is invalid, expired or already used.
 */
export async function resetPasswordWithToken(token: string, newPassword: string, now = new Date()) {
  const passwordHash = await bcrypt.hash(newPassword, 10);
  return db.$transaction(async (tx) => {
    // updateMany with the conditions makes "use once" safe even if submitted twice at the same time.
    const used = await tx.passwordResetToken.updateMany({
      where: { tokenHash: hashToken(token), usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now },
    });
    if (used.count !== 1) return false;
    const t = await tx.passwordResetToken.findUniqueOrThrow({ where: { tokenHash: hashToken(token) } });
    await tx.user.update({ where: { id: t.userId }, data: { passwordHash, passwordChangedAt: now } });
    await tx.passwordResetToken.updateMany({ where: { userId: t.userId, usedAt: null }, data: { usedAt: now } });
    return true;
  });
}
