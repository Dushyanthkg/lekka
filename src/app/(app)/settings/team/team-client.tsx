"use client";

import { useActionState, useState, useTransition } from "react";
import { changeRoleAction, inviteMember, removeMemberAction, revokeInviteAction } from "@/app/actions/auth";
import { Button, Card, ErrorNote, Field, Input, Select } from "@/components/ui";

export function InviteForm({ isOwner }: { isOwner: boolean }) {
  const [state, action, pending] = useActionState(inviteMember, undefined);
  const [copied, setCopied] = useState(false);
  return (
    <Card className="p-5">
      <h2 className="mb-1 font-semibold">Invite someone</h2>
      <p className="mb-4 text-sm text-slate-500">They get an email with a link to join. You can also send the link on WhatsApp.</p>
      <form action={action} className="grid items-end gap-3 sm:grid-cols-[1fr_12rem_auto]">
        <Field label="Email">
          <Input name="email" type="email" required placeholder="salesman@gmail.com" />
        </Field>
        <Field label="Role">
          <Select name="role" defaultValue="STAFF">
            <option value="STAFF">Staff: billing only</option>
            {isOwner && <option value="ADMIN">Admin</option>}
            {isOwner && <option value="OWNER">Owner</option>}
          </Select>
        </Field>
        <Button disabled={pending}>{pending ? "Sending…" : "Send invite"}</Button>
      </form>
      <ErrorNote error={state?.error} />
      {state?.ok && state.link && (
        <div className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
          Invite sent to <b>{state.email}</b> ✓ The link is shown only once. Copy it now if you want to send it on WhatsApp:
          <div className="mt-2 flex gap-2">
            <input readOnly value={state.link} className="min-w-0 flex-1 rounded border border-emerald-200 bg-white px-2 py-1 font-mono text-xs" />
            <button
              type="button"
              className="rounded bg-emerald-600 px-3 py-1 text-xs font-medium text-white"
              onClick={() => navigator.clipboard.writeText(state.link!).then(() => setCopied(true))}
            >
              {copied ? "Copied ✓" : "Copy"}
            </button>
          </div>
        </div>
      )}
    </Card>
  );
}

export function MemberActions({ membershipId, role, isOwner, name }: { membershipId: string; role: string; isOwner: boolean; name: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  const run = (fn: () => Promise<{ error?: string } | undefined>) => start(async () => setError((await fn())?.error));
  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-2">
        {isOwner && (
          <select
            className="rounded border border-slate-300 px-2 py-1 text-xs"
            value={role}
            disabled={pending}
            onChange={(e) => run(() => changeRoleAction(membershipId, e.target.value))}
          >
            <option value="STAFF">Staff</option>
            <option value="ADMIN">Admin</option>
            <option value="OWNER">Owner</option>
          </select>
        )}
        <button
          type="button"
          disabled={pending}
          className="text-xs font-medium text-rose-600 hover:underline"
          onClick={() => {
            if (window.confirm(`Remove ${name} from your business? They'll be logged out of it straight away.`)) run(() => removeMemberAction(membershipId));
          }}
        >
          Remove
        </button>
      </div>
      {error && <span className="text-xs text-rose-600">{error}</span>}
    </div>
  );
}

export function RevokeButton({ inviteId }: { inviteId: string }) {
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} className="text-xs font-medium text-rose-600 hover:underline" onClick={() => start(async () => void (await revokeInviteAction(inviteId)))}>
      {pending ? "…" : "Cancel invite"}
    </button>
  );
}
