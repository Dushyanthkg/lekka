"use client";

import { useActionState } from "react";
import { changePassword } from "@/app/actions/auth";
import { Button, Card, ErrorNote, Field, Input } from "@/components/ui";

export function ChangePasswordForm() {
  const [state, action, pending] = useActionState(changePassword, undefined);
  return (
    <Card className="max-w-md p-5">
      <h2 className="mb-4 font-semibold">Change password</h2>
      {state?.ok && (
        <p className="mb-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
          Password changed ✓ Other devices have been logged out.
        </p>
      )}
      <form action={action} className="space-y-4" key={state?.ok ? "done" : "form"}>
        <ErrorNote error={state?.error} />
        <Field label="Current password">
          <Input name="current" type="password" required autoComplete="current-password" />
        </Field>
        <Field label="New password" hint="At least 8 characters">
          <Input name="password" type="password" required minLength={8} autoComplete="new-password" />
        </Field>
        <Field label="Type new password again">
          <Input name="confirm" type="password" required autoComplete="new-password" />
        </Field>
        <Button disabled={pending}>{pending ? "Saving…" : "Change password"}</Button>
      </form>
    </Card>
  );
}
