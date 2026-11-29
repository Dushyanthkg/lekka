import "server-only";
import type { AuthAttemptKind } from "@prisma/client";
import { headers } from "next/headers";
import { db } from "@/lib/db";

/**
 * Limits on failed attempts inside a sliding window.
 * - per email: stops someone guessing one account's password
 * - per IP: stops one machine trying many accounts
 */
export const LIMITS: Record<AuthAttemptKind, { windowMin: number; perEmail: number; perIp: number }> = {
  LOGIN: { windowMin: 15, perEmail: 5, perIp: 30 },
  RESET_REQUEST: { windowMin: 60, perEmail: 3, perIp: 10 },
  SIGNUP: { windowMin: 60, perEmail: 3, perIp: 5 },
  VERIFY_REQUEST: { windowMin: 60, perEmail: 3, perIp: 10 },
};

export async function clientIp() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0].trim() || h.get("x-real-ip") || "unknown";
}

/** True when this email or IP has hit the limit. Failed logins count; reset requests all count. */
export async function isRateLimited(kind: AuthAttemptKind, email: string, ip: string, now = new Date()) {
  const { windowMin, perEmail, perIp } = LIMITS[kind];
  const since = new Date(now.getTime() - windowMin * 60_000);
  const countFailuresOnly = kind === "LOGIN";

  // A successful login resets the per-email count.
  let emailSince = since;
  if (countFailuresOnly) {
    const lastOk = await db.authAttempt.findFirst({
      where: { kind, email, success: true, createdAt: { gte: since } },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    });
    if (lastOk) emailSince = lastOk.createdAt;
  }

  const [byEmail, byIp] = await Promise.all([
    db.authAttempt.count({
      where: { kind, email, createdAt: { gt: emailSince }, ...(countFailuresOnly ? { success: false } : {}) },
    }),
    db.authAttempt.count({
      where: { kind, ip, createdAt: { gte: since }, ...(countFailuresOnly ? { success: false } : {}) },
    }),
  ]);
  return byEmail >= perEmail || byIp >= perIp;
}

export async function recordAttempt(kind: AuthAttemptKind, email: string, ip: string, success: boolean) {
  await db.authAttempt.create({ data: { kind, email, ip, success } });
  // Housekeeping without a scheduler: about 1 in 50 attempts also deletes old rows.
  if (Math.random() < 0.02) await pruneAuthData().catch(() => {});
}

/** Deletes attempt rows older than a day and tokens that expired over a day ago. */
export async function pruneAuthData(now = new Date()) {
  const dayAgo = new Date(now.getTime() - 86_400_000);
  const [attempts, resets, verifies] = await Promise.all([
    db.authAttempt.deleteMany({ where: { createdAt: { lt: dayAgo } } }),
    db.passwordResetToken.deleteMany({ where: { expiresAt: { lt: dayAgo } } }),
    db.emailVerifyToken.deleteMany({ where: { expiresAt: { lt: dayAgo } } }),
  ]);
  return { attempts: attempts.count, resets: resets.count, verifies: verifies.count };
}
