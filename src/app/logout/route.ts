import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, currentRole, decodeSession } from "@/lib/session";

/**
 * Clears a stale or revoked session cookie (Server Components can't delete cookies).
 * A GET can be triggered by any website (a link or <img>), so it only ever clears
 * sessions that are already invalid. Real logout is the POST server action in the nav.
 */
export async function GET(req: NextRequest) {
  const s = await decodeSession(req.cookies.get(SESSION_COOKIE)?.value);
  if (s && (await currentRole(s))) return NextResponse.redirect(new URL("/dashboard", req.url));
  const res = NextResponse.redirect(new URL("/login", req.url));
  res.cookies.delete(SESSION_COOKIE);
  return res;
}
