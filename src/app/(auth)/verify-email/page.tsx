import { redirect } from "next/navigation";
import { logout } from "@/app/actions/auth";
import { Card } from "@/components/ui";
import { db } from "@/lib/db";
import { checkSession, getSession } from "@/lib/session";
import { ResendVerification } from "@/components/resend-verification";

// Shown when the confirmation grace period is over. Uses getSession, not
// requireSession, because requireSession is what sends people here.
export default async function VerifyEmailPage() {
  const s = await getSession();
  if (!s) redirect("/login");
  const c = await checkSession(s);
  if (!c) redirect("/logout");
  if (!c.verifyBy) redirect("/dashboard");
  const user = await db.user.findUniqueOrThrow({ where: { id: s.userId }, select: { email: true } });

  return (
    <Card className="p-6">
      <h1 className="mb-2 text-lg font-semibold">Please confirm your email</h1>
      <p className="text-sm text-slate-600">
        To keep using Lekka, click the link we sent to <span className="font-medium">{user.email}</span>. Check your spam folder too.
      </p>
      <div className="mt-4">
        <ResendVerification />
      </div>
      <form action={logout} className="mt-4 text-center">
        <button className="text-sm text-slate-500 hover:text-slate-800">Wrong email? Log out</button>
      </form>
    </Card>
  );
}
