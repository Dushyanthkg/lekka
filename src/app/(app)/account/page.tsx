import { PageHeader } from "@/components/ui";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { ChangePasswordForm } from "./change-password-form";

export default async function AccountPage() {
  const s = await requireSession();
  const user = await db.user.findUniqueOrThrow({ where: { id: s.userId }, select: { name: true, email: true } });
  return (
    <>
      <PageHeader title="My account" subtitle={`${user.name} · ${user.email} · ${s.role.toLowerCase()}`} />
      <ChangePasswordForm />
    </>
  );
}
