"use client";

import { useActionState } from "react";
import { acceptInviteAction, logout } from "@/app/actions/auth";
import { Button, ErrorNote, Field, Input } from "@/components/ui";

export function AcceptInvite({ token, mode, email }: { token: string; mode: "session" | "wrong-user" | "login" | "signup"; email: string }) {
  const [state, action, pending] = useActionState(acceptInviteAction.bind(null, token), undefined);

  if (mode === "wrong-user")
    return (
      <div className="space-y-3 text-sm">
        <p className="text-slate-600">You&apos;re logged in with a different email. Log out, then open the invite link again.</p>
        <form action={logout}>
          <Button className="w-full">Log out</Button>
        </form>
      </div>
    );

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="mode" value={mode} />
      <ErrorNote error={state?.error} />
      {mode === "login" && (
        <>
          <input type="hidden" name="email" value={email} />
          <Field label={`Password for ${email}`}>
            <Input name="password" type="password" required autoComplete="current-password" />
          </Field>
        </>
      )}
      {mode === "signup" && (
        <>
          <Field label="Your name">
            <Input name="name" required autoComplete="name" />
          </Field>
          <Field label="Choose a password" hint="At least 8 characters">
            <Input name="password" type="password" required minLength={8} autoComplete="new-password" />
          </Field>
          <Field label="Type it again">
            <Input name="confirm" type="password" required autoComplete="new-password" />
          </Field>
        </>
      )}
      <Button className="w-full" disabled={pending}>
        {pending ? "Joining…" : mode === "signup" ? "Create account and join" : "Join"}
      </Button>
    </form>
  );
}
