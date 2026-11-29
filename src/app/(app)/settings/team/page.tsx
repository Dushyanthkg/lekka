import { redirect } from "next/navigation";
import { Badge, Card, PageHeader, Table } from "@/components/ui";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/money";
import { requireSession } from "@/lib/session";
import { SettingsTabs } from "../tabs";
import { InviteForm, MemberActions, RevokeButton } from "./team-client";

const ROLE_HELP = {
  OWNER: "Everything, including team and settings",
  ADMIN: "Billing, cancelling, products, settings, staff",
  STAFF: "Billing, purchases and payments only",
} as const;

export default async function TeamPage() {
  const s = await requireSession();
  if (s.role === "STAFF") redirect("/dashboard");
  const [members, invites] = await Promise.all([
    db.membership.findMany({
      where: { businessId: s.businessId },
      include: { user: { select: { name: true, email: true } } },
      orderBy: [{ role: "asc" }, { id: "asc" }],
    }),
    db.invite.findMany({
      where: { businessId: s.businessId, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  return (
    <>
      <PageHeader title="Settings" subtitle="Who can use Lekka for your business" />
      <SettingsTabs active="team" />
      <InviteForm isOwner={s.role === "OWNER"} />

      <h2 className="mb-2 mt-8 font-semibold">Team ({members.length})</h2>
      <Table head={["Name", "Email", "Role", ""]}>
        {members.map((m) => (
          <tr key={m.id}>
            <td className="px-4 py-3 font-medium">
              {m.user.name} {m.userId === s.userId && <span className="text-xs text-slate-400">(you)</span>}
            </td>
            <td className="px-4 py-3 text-slate-600">{m.user.email}</td>
            <td className="px-4 py-3">
              <Badge tone={m.role === "OWNER" ? "good" : "default"}>{m.role.toLowerCase()}</Badge>
              <div className="mt-1 text-xs text-slate-500">{ROLE_HELP[m.role]}</div>
            </td>
            <td className="px-4 py-3 text-right">
              {m.userId !== s.userId && (s.role === "OWNER" || m.role === "STAFF") && (
                <MemberActions membershipId={m.id} role={m.role} isOwner={s.role === "OWNER"} name={m.user.name} />
              )}
            </td>
          </tr>
        ))}
      </Table>

      {invites.length > 0 && (
        <>
          <h2 className="mb-2 mt-8 font-semibold">Waiting to join</h2>
          <Card className="divide-y divide-slate-100">
            {invites.map((i) => (
              <div key={i.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                <div>
                  <span className="font-medium">{i.email}</span> · {i.role.toLowerCase()}
                  <span className="ml-2 text-xs text-slate-500">link expires {formatDate(i.expiresAt)}</span>
                </div>
                {(s.role === "OWNER" || i.role === "STAFF") && <RevokeButton inviteId={i.id} />}
              </div>
            ))}
          </Card>
        </>
      )}
    </>
  );
}
