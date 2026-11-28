"use client";

import { useActionState, useState } from "react";
import type { FormState } from "@/app/actions/auth";
import { Button, ErrorNote, Input } from "./ui";

/**
 * "Cancel" button that asks for a reason before calling a (pre-bound) server action.
 * Nothing is deleted — the server adds reversing entries.
 */
export function CancelPanel({
  action,
  label,
  explain,
  compact = false,
}: {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  label: string;
  explain: string;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(action, undefined);

  if (state?.ok) return null; // page revalidates and re-renders as cancelled

  if (!open)
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={
          compact
            ? "text-xs font-medium text-rose-600 hover:underline"
            : "rounded-lg border border-rose-300 bg-white px-4 py-2 text-sm font-medium text-rose-700 hover:bg-rose-50"
        }
      >
        {label}
      </button>
    );

  return (
    <form
      action={formAction}
      className={`space-y-3 rounded-lg border border-rose-200 bg-rose-50 p-4 text-left ${compact ? "w-72" : "w-full max-w-md"}`}
    >
      <p className="text-sm text-rose-900">{explain}</p>
      <ErrorNote error={state?.error} />
      <Input name="reason" required autoFocus placeholder="Reason, e.g. wrong quantity typed" />
      <div className="flex gap-2">
        <Button variant="danger" disabled={pending}>
          {pending ? "Cancelling…" : "Yes, cancel it"}
        </Button>
        <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
          Keep it
        </Button>
      </div>
    </form>
  );
}
