"use client";

import { useActionState } from "react";
import { confirmEmail } from "@/app/actions/auth";
import { Button, ErrorNote } from "@/components/ui";

export function ConfirmButton({ token }: { token: string }) {
  const [state, action, pending] = useActionState(confirmEmail, undefined);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="token" value={token} />
      <ErrorNote error={state?.error} />
      <Button className="w-full" disabled={pending}>
        {pending ? "Confirming…" : "Yes, this is my email"}
      </Button>
    </form>
  );
}
