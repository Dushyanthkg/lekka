"use client";

import { useId, useMemo, useRef, useState } from "react";
import { inputClass } from "./ui";

export type ComboOption = {
  value: string;
  label: string;
  hint?: string; // shown on the right, also searchable (e.g. item code, stock)
  group?: string; // small heading text, e.g. "Your products" / "Suggestions"
};

/**
 * Type-to-search dropdown.
 * - allowCreate: typed text that isn't in the list is accepted as a new value ("+ Add …").
 * - Without allowCreate the user must pick an option (used for choosing products on a bill).
 */
export function Combobox({
  name,
  value,
  onChange,
  onPick,
  options,
  placeholder,
  allowCreate = true,
  required,
  className,
  inputClassName,
  maxResults = 50,
  autoFocus,
}: {
  name?: string;
  value: string;
  onChange: (v: string) => void;
  onPick?: (o: ComboOption) => void;
  options: ComboOption[];
  placeholder?: string;
  allowCreate?: boolean;
  required?: boolean;
  className?: string;
  inputClassName?: string;
  maxResults?: number;
  autoFocus?: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  // For pick-only mode, the input shows the label while `value` holds the id.
  const selected = options.find((o) => o.value === value);
  const [text, setText] = useState<string | null>(null);
  const shown = text ?? (allowCreate ? value : (selected?.label ?? ""));
  const listRef = useRef<HTMLUListElement>(null);

  const filtered = useMemo(() => {
    const q = shown.trim().toLowerCase();
    // When the field already holds a picked value, show everything on open.
    const showAll = !q || (text === null && !!value);
    const words = q.split(/\s+/);
    const hits = showAll
      ? options
      : options.filter((o) => {
          const hay = `${o.label} ${o.hint ?? ""} ${o.value}`.toLowerCase();
          return words.every((w) => hay.includes(w));
        });
    return hits.slice(0, maxResults);
  }, [options, shown, text, value, maxResults]);

  const exact = options.some((o) => o.label.toLowerCase() === shown.trim().toLowerCase());
  const canCreate = allowCreate && shown.trim() !== "" && !exact;
  const total = filtered.length + (canCreate ? 1 : 0);

  function pick(o: ComboOption) {
    onChange(allowCreate ? o.label : o.value);
    onPick?.(o);
    setText(null);
    setOpen(false);
  }

  function create() {
    onChange(shown.trim());
    setText(null);
    setOpen(false);
  }

  function choose(i: number) {
    if (i < filtered.length) pick(filtered[i]);
    else if (canCreate) create();
  }

  function scrollTo(i: number) {
    listRef.current?.children[i]?.scrollIntoView({ block: "nearest" });
  }

  return (
    <div className={`relative ${className ?? ""}`}>
      {name && <input type="hidden" name={name} value={value} />}
      <input
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        autoComplete="off"
        autoFocus={autoFocus}
        required={required}
        placeholder={placeholder}
        className={inputClassName ?? inputClass}
        value={shown}
        // Open on click/typing/arrow keys, not on focus: an auto-focused field would
        // otherwise pop its list over the fields below and swallow clicks meant for them.
        onClick={() => setOpen(true)}
        onBlur={() => {
          // Let clicks on options land first.
          setTimeout(() => {
            setOpen(false);
            if (allowCreate && text !== null) onChange(text.trim());
            setText(null);
          }, 120);
        }}
        onChange={(e) => {
          setText(e.target.value);
          setActive(0);
          setOpen(true);
          if (allowCreate) onChange(e.target.value);
          else if (!e.target.value) onChange("");
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            const n = Math.min(active + 1, total - 1);
            setActive(n);
            scrollTo(n);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            const n = Math.max(active - 1, 0);
            setActive(n);
            scrollTo(n);
          } else if (e.key === "Enter" && open && total > 0) {
            e.preventDefault();
            choose(active);
          } else if (e.key === "Escape") {
            setOpen(false);
            setText(null);
          }
        }}
      />
      {open && total > 0 && (
        <ul
          id={`${id}-list`}
          ref={listRef}
          role="listbox"
          className="absolute z-40 mt-1 max-h-72 w-full min-w-72 overflow-auto rounded-lg border border-slate-200 bg-white py-1 text-sm shadow-lg"
        >
          {filtered.map((o, i) => {
            const heading = o.group && o.group !== filtered[i - 1]?.group ? o.group : null;
            return (
              <li key={`${o.group ?? ""}-${o.value}`} role="option" aria-selected={i === active}>
                {heading && (
                  <div className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    {heading}
                  </div>
                )}
                <button
                  type="button"
                  tabIndex={-1}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => pick(o)}
                  className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left ${
                    i === active ? "bg-emerald-50 text-emerald-900" : "text-slate-700"
                  }`}
                >
                  <span className="min-w-0 break-words">{o.label}</span>
                  {o.hint && <span className="shrink-0 text-xs text-slate-400">{o.hint}</span>}
                </button>
              </li>
            );
          })}
          {canCreate && (
            <li role="option" aria-selected={active === filtered.length}>
              <button
                type="button"
                tabIndex={-1}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(filtered.length)}
                onClick={create}
                className={`w-full border-t border-slate-100 px-3 py-2 text-left font-medium text-emerald-700 ${
                  active === filtered.length ? "bg-emerald-50" : ""
                }`}
              >
                + Add &ldquo;{shown.trim()}&rdquo;
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
