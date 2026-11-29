"use client";

import { useActionState, useMemo, useState } from "react";
import type { FormState } from "@/app/actions/auth";
import { createProduct, updateProduct } from "@/app/actions/data";
import { BRANDS, CATALOGUE, CATEGORIES, GST_CHOICES, UNITS, categoryDefaults } from "@/lib/catalogue";
import { findSimilar } from "@/lib/names";
import { Combobox, type ComboOption } from "./combobox";
import { Button, Card, ErrorNote, Field, Input, Select } from "./ui";

type Existing = { names: string[]; brands: string[]; categories: string[] };
export type ProductValues = typeof blank;

const blank = {
  code: "",
  name: "",
  brand: "",
  category: "",
  salePrice: "",
  gstRate: "5",
  hsn: "",
  unit: "PCS",
  caseUnit: "",
  packSize: "1",
  reorderLevel: "0",
};

export function ProductForm({ existing }: { existing: Existing }) {
  const [open, setOpen] = useState(existing.names.length === 0);
  const [saved, setSaved] = useState(0);
  const [lastSaved, setLastSaved] = useState("");

  const [state, action, pending] = useActionState(async (prev: FormState, fd: FormData) => {
    const r = await createProduct(prev, fd);
    if (r?.ok) {
      setLastSaved(String(fd.get("name")));
      setSaved((n) => n + 1); // remount the form → fields reset
    }
    return r;
  }, undefined);

  if (!open)
    return (
      <Button onClick={() => setOpen(true)} className="mb-6">
        + Add product
      </Button>
    );

  return (
    <Card className="mb-6 p-5">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="font-semibold">Add product</h2>
        <button onClick={() => setOpen(false)} className="text-sm text-slate-500 hover:text-slate-800">
          Close
        </button>
      </div>
      {state?.ok && lastSaved && (
        <div className="mb-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
          Saved &ldquo;{lastSaved}&rdquo; ✓ Add the next one.
        </div>
      )}
      <ErrorNote error={state?.error} />
      <ProductFields key={saved} existing={existing} action={action} pending={pending} />
    </Card>
  );
}

export function EditProductForm({
  productId,
  initial,
  existing,
  unitLocked,
}: {
  productId: string;
  initial: ProductValues;
  existing: Existing;
  unitLocked: boolean;
}) {
  const [state, action, pending] = useActionState(updateProduct.bind(null, productId), undefined);
  return (
    <Card className="p-5">
      <ErrorNote error={state?.error} />
      <ProductFields
        existing={{ ...existing, names: existing.names.filter((n) => n.toLowerCase() !== initial.name.toLowerCase()) }}
        action={action}
        pending={pending}
        initial={initial}
        unitLocked={unitLocked}
        submitLabel="Save changes"
      />
    </Card>
  );
}

function ProductFields({
  existing,
  action,
  pending,
  initial = blank,
  unitLocked = false,
  submitLabel = "Save product",
}: {
  existing: Existing;
  action: (fd: FormData) => void;
  pending: boolean;
  initial?: ProductValues;
  unitLocked?: boolean;
  submitLabel?: string;
}) {
  const editing = initial !== blank;
  const [f, setF] = useState(initial);
  const set = (patch: Partial<typeof blank>) => setF((x) => ({ ...x, ...patch }));
  const have = useMemo(() => new Set(existing.names.map((n) => n.toLowerCase())), [existing.names]);

  // Product name: catalogue suggestions the business doesn't have yet.
  const nameOptions: ComboOption[] = useMemo(
    () =>
      editing
        ? []
        : CATALOGUE.filter((c) => !have.has(c.name.toLowerCase())).map((c) => ({
        value: c.name,
        label: c.name,
        hint: c.brand,
        group: "Suggestions — pick to fill details",
      })),
    [have, editing],
  );

  // Brand / category: the business's own values first, then common ones.
  const merge = (mine: string[], common: readonly string[], mineLabel: string) => {
    const own = new Set(mine.map((m) => m.toLowerCase()));
    return [
      ...mine.map((m) => ({ value: m, label: m, group: mineLabel })),
      ...common.filter((c) => !own.has(c.toLowerCase())).map((c) => ({ value: c, label: c, group: "Common" })),
    ];
  };
  const brandOptions = useMemo(() => merge(existing.brands, BRANDS, "Your brands"), [existing.brands]);
  const categoryOptions = useMemo(
    () => merge(existing.categories, CATEGORIES.map((c) => c.name), "Your categories"),
    [existing.categories],
  );

  const duplicate = f.name.trim() !== "" && have.has(f.name.trim().toLowerCase());
  const brandHint = findSimilar(f.brand, brandOptions.map((o) => o.label));
  const categoryHint = findSimilar(f.category, categoryOptions.map((o) => o.label));
  const unitLabel = (code: string) => UNITS.find((u) => u.code === code)?.label ?? code;

  function applyCategory(name: string) {
    const d = categoryDefaults(name);
    if (d) set({ category: name, hsn: d.hsn, gstRate: String(d.gst) });
    else set({ category: name });
  }

  return (
    <form action={action} className="space-y-5">
      {/* Hidden inputs carry the controlled values to the server action */}
      {Object.entries(f).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={k === "packSize" && !f.caseUnit ? "1" : v} />
      ))}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Product name" className="sm:col-span-2" hint={duplicate || editing ? undefined : "Type to search ready-made products, or type your own"}>
          <Combobox
            value={f.name}
            onChange={(name) => set({ name })}
            onPick={(o) => {
              const c = CATALOGUE.find((x) => x.name === o.value);
              if (!c) return;
              const d = categoryDefaults(c.category);
              set({
                name: c.name,
                brand: c.brand,
                category: c.category,
                unit: c.unit,
                caseUnit: c.caseUnit,
                packSize: String(c.packSize),
                ...(d ? { hsn: d.hsn, gstRate: String(d.gst) } : {}),
              });
            }}
            options={nameOptions}
            placeholder="e.g. Lays Magic Masala 52g"
            required
            autoFocus={!editing}
          />
          {duplicate && <span className="mt-1 block text-xs text-rose-600">You already have a product with this name.</span>}
        </Field>
        <Field label="Item code (optional)" hint="Your own code, e.g. LAY-MM-52. Search bills by it.">
          <Input value={f.code} onChange={(e) => set({ code: e.target.value.toUpperCase() })} className="uppercase" />
        </Field>
        <Field label="Brand">
          <Combobox value={f.brand} onChange={(brand) => set({ brand })} options={brandOptions} placeholder="Choose or type" />
          {brandHint && <DidYouMean value={brandHint} onUse={() => set({ brand: brandHint })} />}
        </Field>

        <Field label="Category" hint="Picking a category fills HSN and GST">
          <Combobox
            value={f.category}
            onChange={(category) => set({ category })}
            onPick={(o) => applyCategory(o.label)}
            options={categoryOptions}
            placeholder="Choose or type"
          />
          {categoryHint && <DidYouMean value={categoryHint} onUse={() => applyCategory(categoryHint)} />}
        </Field>
        <Field label="HSN code" hint="Needed on GST invoices to businesses">
          <Input value={f.hsn} onChange={(e) => set({ hsn: e.target.value.replace(/\D/g, "").slice(0, 8) })} inputMode="numeric" placeholder="e.g. 1905" />
        </Field>
        <Field label="GST %">
          <Select value={f.gstRate} onChange={(e) => set({ gstRate: e.target.value })}>
            {GST_CHOICES.map((r) => (
              <option key={r} value={r}>
                {r}%
              </option>
            ))}
          </Select>
        </Field>
        <Field label={`Selling rate per ${f.unit} (₹, excl. GST)`}>
          <Input type="number" step="0.01" min="0" required value={f.salePrice} onChange={(e) => set({ salePrice: e.target.value })} />
        </Field>
      </div>

      <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
        <div className="mb-3 text-sm font-medium text-slate-700">Units</div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field
            label="Sell / count in"
            hint={unitLocked ? "Locked: existing stock is counted in this unit" : "Stock is counted in this unit"}
          >
            <Select value={f.unit} disabled={unitLocked} onChange={(e) => set({ unit: e.target.value })}>
              {UNITS.map((u) => (
                <option key={u.code} value={u.code}>
                  {u.code} — {u.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Bigger unit (optional)" hint="How it comes from the company">
            <Select value={f.caseUnit} onChange={(e) => set({ caseUnit: e.target.value })}>
              <option value="">None</option>
              {UNITS.filter((u) => u.code !== f.unit).map((u) => (
                <option key={u.code} value={u.code}>
                  {u.code} — {u.label}
                </option>
              ))}
            </Select>
          </Field>
          {f.caseUnit && (
            <Field label={`1 ${f.caseUnit} has how many ${f.unit}?`} hint={`e.g. 1 ${unitLabel(f.caseUnit).toLowerCase()} = 48 ${unitLabel(f.unit).toLowerCase()}`}>
              <Input type="number" min="2" step="1" required value={f.packSize} onChange={(e) => set({ packSize: e.target.value })} />
            </Field>
          )}
          <Field label={`Reorder level (${f.unit})`} hint="Alert when stock falls below">
            <Input type="number" min="0" step="1" value={f.reorderLevel} onChange={(e) => set({ reorderLevel: e.target.value })} />
          </Field>
        </div>
        {f.caseUnit && Number(f.packSize) > 1 && f.salePrice && (
          <p className="mt-3 text-xs text-slate-500">
            You can bill in {f.unit} or {f.caseUnit}. 1 {f.caseUnit} = {f.packSize} {f.unit} ={" "}
            ₹{(Number(f.salePrice) * Number(f.packSize)).toLocaleString("en-IN", { maximumFractionDigits: 2 })} excl. GST.
          </p>
        )}
      </div>

      {editing && (
        <p className="text-xs text-slate-500">
          Changes apply to new bills only. Bills already made keep the rate, GST and units they were saved with.
        </p>
      )}
      <Button disabled={pending || duplicate}>{pending ? "Saving…" : submitLabel}</Button>
    </form>
  );
}

function DidYouMean({ value, onUse }: { value: string; onUse: () => void }) {
  return (
    <span className="mt-1 block text-xs text-amber-700">
      Did you mean{" "}
      <button type="button" onClick={onUse} className="font-semibold underline">
        {value}
      </button>
      ? Using the same name keeps reports together.
    </span>
  );
}
