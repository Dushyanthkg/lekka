"use client";

import { useActionState, useState } from "react";
import { renameLabelAction } from "@/app/actions/data";
import { Button, ErrorNote, inputClass } from "@/components/ui";

export function RenameRow({
  field,
  name,
  count,
  others,
  suggestion,
}: {
  field: "brand" | "category";
  name: string;
  count: number;
  others: string[];
  suggestion: string | null;
}) {
  const [state, action, pending] = useActionState(renameLabelAction, undefined);
  const [editing, setEditing] = useState(false);
  const [to, setTo] = useState(suggestion ?? name);
  const merging = others.includes(to.trim());
  const listId = `${field}-${name}-options`;

  return (
    <li className="py-2.5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <span className="font-medium">{name}</span>{" "}
          <span className="text-xs text-slate-500">
            {count} product{count === 1 ? "" : "s"}
          </span>
          {suggestion && !editing && (
            <span className="ml-2 rounded bg-amber-50 px-1.5 py-0.5 text-xs text-amber-800">looks like &ldquo;{suggestion}&rdquo;</span>
          )}
        </div>
        {!editing && (
          <button type="button" onClick={() => setEditing(true)} className="shrink-0 text-sm font-medium text-emerald-700 hover:underline">
            {suggestion ? "Merge…" : "Rename…"}
          </button>
        )}
      </div>
      {editing && (
        <form action={action} className="mt-2 space-y-2">
          <input type="hidden" name="field" value={field} />
          <input type="hidden" name="from" value={name} />
          <ErrorNote error={state?.error} />
          <div className="flex flex-wrap items-center gap-2">
            <input name="to" list={listId} value={to} onChange={(e) => setTo(e.target.value)} className={`${inputClass} max-w-56`} autoFocus />
            <datalist id={listId}>
              {others.map((o) => (
                <option key={o} value={o} />
              ))}
            </datalist>
            <Button disabled={pending || to.trim() === name}>{pending ? "Saving…" : merging ? `Merge into ${to.trim()}` : "Rename"}</Button>
            <button type="button" onClick={() => setEditing(false)} className="text-sm text-slate-500">
              Cancel
            </button>
          </div>
          <p className="text-xs text-slate-500">
            {merging
              ? `All ${count} product${count === 1 ? "" : "s"} will move to “${to.trim()}”, and “${name}” will disappear.`
              : `All ${count} product${count === 1 ? "" : "s"} will be renamed.`}
          </p>
        </form>
      )}
    </li>
  );
}
