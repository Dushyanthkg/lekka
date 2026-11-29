import { NextResponse, type NextRequest } from "next/server";
import { jwtVerify } from "jose";

// Optimistic auth check: bounce signed-out users to /login before rendering.
// Real authorisation still happens in requireSession() inside every page/action.
const PUBLIC = ["/login", "/signup", "/logout", "/forgot-password", "/reset-password", "/confirm-email", "/invite"];

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const isPublic = PUBLIC.some((p) => pathname.startsWith(p));
  const token = req.cookies.get("lk_session")?.value;

  let valid = false;
  if (token && process.env.SESSION_SECRET) {
    try {
      await jwtVerify(token, new TextEncoder().encode(process.env.SESSION_SECRET));
      valid = true;
    } catch {}
  }

  if (!valid && !isPublic) return NextResponse.redirect(new URL("/login", req.url));
  if (valid && (pathname === "/login" || pathname === "/signup" || pathname === "/"))
    return NextResponse.redirect(new URL("/dashboard", req.url));
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|svg|ico)$).*)"],
};
