import Link from "next/link";
import { Card } from "@/components/ui";
import { findValidVerifyToken } from "@/lib/email-verify";
import { ConfirmButton } from "./confirm-button";

// The link only shows a button; confirming happens on click (a POST), so email
// scanners that pre-open links can't silently use up the token.
export default async function ConfirmEmailPage(props: PageProps<"/confirm-email">) {
  const { token } = await props.searchParams;
  const t = typeof token === "string" ? await findValidVerifyToken(token) : null;
  return (
    <Card className="p-6">
      <h1 className="mb-3 text-lg font-semibold">Confirm your email</h1>
      {t ? (
        <>
          <p className="mb-4 text-sm text-slate-600">
            Confirm that <span className="font-medium">{t.user.email}</span> is your email address.
          </p>
          <ConfirmButton token={token as string} />
        </>
      ) : (
        <p className="text-sm text-rose-600">
          This link has expired or was already used.{" "}
          <Link href="/verify-email" className="font-medium text-emerald-700 hover:underline">
            Get a new one
          </Link>
          .
        </p>
      )}
    </Card>
  );
}
