import { logout } from "@/app/actions/auth";
import { Nav } from "@/components/nav";
import { ResendVerification } from "@/components/resend-verification";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const s = await requireSession();
  const business = await db.business.findUnique({ where: { id: s.businessId }, select: { name: true } });
  return (
    <div className="min-h-screen">
      <Nav business={business?.name ?? ""} user={s.name} logout={logout} isManager={s.role !== "STAFF"} />
      <main className="px-4 py-6 lg:ml-60 lg:px-8 lg:py-8">
        <div className="mx-auto max-w-6xl">
          {s.verifyBy && (
            <div className="no-print mb-6 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              Please confirm your email: we sent you a link. You can keep working until{" "}
              {s.verifyBy.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}. <ResendVerification compact />
            </div>
          )}
          {children}
        </div>
      </main>
    </div>
  );
}
