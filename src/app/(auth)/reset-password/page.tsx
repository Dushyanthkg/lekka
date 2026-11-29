import Link from "next/link";
import { Card } from "@/components/ui";
import { findValidToken } from "@/lib/password-reset";
import { ResetForm } from "./reset-form";

export default async function ResetPasswordPage(props: PageProps<"/reset-password">) {
  const { token } = await props.searchParams;
  const valid = typeof token === "string" && (await findValidToken(token));
  return (
    <Card className="p-6">
      <h1 className="mb-3 text-lg font-semibold">Set a new password</h1>
      {valid ? (
        <ResetForm token={token} />
      ) : (
        <p className="text-sm text-rose-600">
          This reset link has expired or was already used.{" "}
          <Link href="/forgot-password" className="font-medium text-emerald-700 hover:underline">
            Ask for a new one
          </Link>
          .
        </p>
      )}
    </Card>
  );
}
