import { logout } from "@/app/actions/auth";
import { Nav } from "@/components/nav";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const s = await requireSession();
  const business = await db.business.findUnique({ where: { id: s.businessId }, select: { name: true } });
  return (
    <div className="min-h-screen">
      <Nav business={business?.name ?? ""} user={s.name} logout={logout} />
      <main className="px-4 py-6 lg:ml-60 lg:px-8 lg:py-8">
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>
    </div>
  );
}
