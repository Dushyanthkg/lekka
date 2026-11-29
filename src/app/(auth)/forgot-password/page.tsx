"use client";

import Link from "next/link";
import { useActionState } from "react";
import { requestPasswordReset } from "@/app/actions/auth";
import { Button, Card, ErrorNote, Field, Input } from "@/components/ui";

export default function ForgotPasswordPage() {
  const [state, action, pending] = useActionState(requestPasswordReset, undefined);
  return (
    <Card className="p-6">
      <h1 className="mb-1 text-lg font-semibold">Forgot password</h1>
      {state?.ok ? (
        <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
          If an account exists for that email, we&apos;ve sent a link to reset the password. It expires in 30 minutes.
        </p>
      ) : (
        <form action={action} className="mt-3 space-y-4">
          <p className="text-sm text-slate-500">Enter your login email and we&apos;ll send you a reset link.</p>
          <ErrorNote error={state?.error} />
          <Field label="Email">
            <Input name="email" type="email" required autoComplete="email" />
          </Field>
          <Button className="w-full" disabled={pending}>
            {pending ? "Sending…" : "Send reset link"}
          </Button>
        </form>
      )}
      <p className="mt-4 text-center text-sm">
        <Link href="/login" className="font-medium text-emerald-700 hover:underline">
          Back to log in
        </Link>
      </p>
    </Card>
  );
}
