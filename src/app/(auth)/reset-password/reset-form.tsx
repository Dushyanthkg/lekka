"use client";

import { useActionState } from "react";
import { resetPassword } from "@/app/actions/auth";
import { Button, ErrorNote, Field, Input } from "@/components/ui";

export function ResetForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(resetPassword, undefined);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      <ErrorNote error={state?.error} />
      <Field label="New password" hint="At least 8 characters">
        <Input name="password" type="password" required minLength={8} autoComplete="new-password" />
      </Field>
      <Field label="Type it again">
        <Input name="confirm" type="password" required autoComplete="new-password" />
      </Field>
      <p className="text-xs text-slate-500">You&apos;ll be logged out on all devices and can log in with the new password.</p>
      <Button className="w-full" disabled={pending}>
        {pending ? "Saving…" : "Save new password"}
      </Button>
    </form>
  );
}
