import { PageHeader } from "@/components/ui";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { switchBusiness } from "@/app/actions/auth";
import { Card } from "@/components/ui";
import { ChangePasswordForm } from "./change-password-form";

export default async function AccountPage() {
  const s = await requireSession();
  const user = await db.user.findUniqueOrThrow({ where: { id: s.userId }, select: { name: true, email: true } });
  const memberships = await db.membership.findMany({ where: { userId: s.userId }, include: { business: { select: { id: true, name: true } } } });
  return (
    <>
      <PageHeader title="My account" subtitle={`${user.name} · ${user.email} · ${s.role.toLowerCase()}`} />
      {memberships.length > 1 && (
        <Card className="mb-6 max-w-md p-5">
          <h2 className="mb-3 font-semibold">Your businesses</h2>
          <ul className="space-y-2 text-sm">
            {memberships.map((m) => (
              <li key={m.id} className="flex items-center justify-between">
                <span>
                  {m.business.name} <span className="text-xs text-slate-500">· {m.role.toLowerCase()}</span>
                </span>
                {m.businessId === s.businessId ? (
                  <span className="text-xs font-medium text-emerald-700">Current</span>
                ) : (
                  <form action={switchBusiness.bind(null, m.businessId)}>
                    <button className="text-xs font-medium text-emerald-700 hover:underline">Switch</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
      <ChangePasswordForm />
    </>
  );
}
