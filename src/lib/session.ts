import "server-only";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "@/lib/db";
import { verifyDeadline } from "@/lib/email-verify";

export const SESSION_COOKIE = "lk_session";
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days

export type Session = {
  userId: string;
  businessId: string;
  role: "OWNER" | "ADMIN" | "STAFF";
  name: string;
  iat?: number; // issued-at (seconds), set by the JWT library
  /** Filled in by requireSession: null when the email is confirmed, else the deadline to confirm it. */
  verifyBy?: Date | null;
};

function key() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET must be set (32+ chars)");
  return new TextEncoder().encode(s);
}

export async function encodeSession({ userId, businessId, role, name }: Session) {
  return new SignJWT({ userId, businessId, role, name })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(key());
}

export async function decodeSession(token?: string): Promise<Session | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"] });
    return payload as unknown as Session;
  } catch {
    return null;
  }
}

export async function createSession(s: Session) {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, await encodeSession(s), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function destroySession() {
  (await cookies()).delete(SESSION_COOKIE);
}

/** Read the session (memoised per request). */
export const getSession = cache(async () => {
  const jar = await cookies();
  return decodeSession(jar.get(SESSION_COOKIE)?.value);
});

/**
 * Checks the cookie still matches the database: the user is still a member of the
 * business, and the password hasn't been changed since this session was issued.
 * Returns the current role, or null if the session must be thrown away.
 */
export async function checkSession(s: Session) {
  const m = await db.membership.findUnique({
    where: { userId_businessId: { userId: s.userId, businessId: s.businessId } },
    select: { role: true, user: { select: { passwordChangedAt: true, emailVerifiedAt: true, createdAt: true } } },
  });
  if (!m) return null;
  const changed = m.user.passwordChangedAt;
  if (changed && (s.iat ?? 0) < Math.floor(changed.getTime() / 1000)) return null;
  return { role: m.role, verifyBy: m.user.emailVerifiedAt ? null : verifyDeadline(m.user.createdAt) };
}

export async function currentRole(s: Session): Promise<Session["role"] | null> {
  return (await checkSession(s))?.role ?? null;
}

/**
 * Call at the top of every page and server action that touches business data.
 * The returned businessId is the ONLY tenant id you may use in queries.
 */
export const requireSession = cache(async (): Promise<Session> => {
  const s = await getSession();
  if (!s) redirect("/login");
  // The cookie alone isn't enough: the user may have been removed from the business,
  // or changed their password elsewhere. Role is re-read so changes apply at once.
  const c = await checkSession(s);
  if (!c) redirect("/logout");
  // Unconfirmed email past the grace period: confirm before using the app.
  if (c.verifyBy && c.verifyBy < new Date()) redirect("/verify-email");
  return { ...s, role: c.role, verifyBy: c.verifyBy };
});
