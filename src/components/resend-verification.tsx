"use client";

import { useActionState } from "react";
import { resendVerification } from "@/app/actions/auth";

export function ResendVerification({ compact }: { compact?: boolean }) {
  const [state, action, pending] = useActionState(resendVerification, undefined);
  if (state?.ok) return <span className="text-sm font-medium text-emerald-700">Sent ✓ Check your inbox.</span>;
  return (
    <form action={action} className={compact ? "inline" : ""}>
      <button
        disabled={pending}
        className={compact ? "font-semibold underline" : "w-full rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"}
      >
        {pending ? "Sending…" : "Send the link again"}
      </button>
      {state?.error && <span className="ml-2 block text-xs text-rose-600">{state.error}</span>}
    </form>
  );
}
