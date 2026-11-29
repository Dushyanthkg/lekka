import Link from "next/link";
import { Card } from "@/components/ui";
import { db } from "@/lib/db";
import { getSession } from "@/lib/session";
import { findValidInvite } from "@/lib/team";
import { AcceptInvite } from "./accept-invite";

export default async function InvitePage(props: PageProps<"/invite">) {
  const { token } = await props.searchParams;
  const inv = typeof token === "string" ? await findValidInvite(token) : null;
  if (!inv)
    return (
      <Card className="p-6">
        <h1 className="mb-2 text-lg font-semibold">Invite not valid</h1>
        <p className="text-sm text-slate-600">This invite has expired, was cancelled, or was already used. Ask the business owner to send a new one.</p>
        <Link href="/login" className="mt-4 inline-block text-sm font-medium text-emerald-700 hover:underline">
          Go to log in
        </Link>
      </Card>
    );

  const session = await getSession();
  const sessionUser = session ? await db.user.findUnique({ where: { id: session.userId }, select: { email: true } }) : null;
  const hasAccount = !!(await db.user.findUnique({ where: { email: inv.email }, select: { id: true } }));
  const mode = sessionUser?.email === inv.email ? "session" : sessionUser ? "wrong-user" : hasAccount ? "login" : "signup";

  return (
    <Card className="p-6">
      <h1 className="mb-1 text-lg font-semibold">Join {inv.business.name}</h1>
      <p className="mb-4 text-sm text-slate-600">
        You&apos;ve been invited as <b>{inv.role.toLowerCase()}</b> ({inv.email}).
      </p>
      <AcceptInvite token={token as string} mode={mode} email={inv.email} />
    </Card>
  );
}
