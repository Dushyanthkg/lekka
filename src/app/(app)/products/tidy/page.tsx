import { redirect } from "next/navigation";
import { Card, LinkButton, PageHeader } from "@/components/ui";
import { findSimilar } from "@/lib/names";
import { labelCounts } from "@/lib/products";
import { requireSession } from "@/lib/session";
import { RenameRow } from "./rename-row";

export default async function TidyPage() {
  const s = await requireSession();
  if (s.role === "STAFF") redirect("/products");
  const [brands, categories] = await Promise.all([labelCounts(s.businessId, "brand"), labelCounts(s.businessId, "category")]);

  return (
    <>
      <PageHeader
        title="Tidy brands & categories"
        subtitle="Fix spellings or merge duplicates. Changes apply to every product with that name."
        action={
          <LinkButton href="/products" variant="secondary">
            ← Back to products
          </LinkButton>
        }
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Brands" field="brand" items={brands} />
        <Section title="Categories" field="category" items={categories} />
      </div>
    </>
  );
}

function Section({ title, field, items }: { title: string; field: "brand" | "category"; items: { name: string; count: number }[] }) {
  const names = items.map((i) => i.name);
  // For each label, the more-used similar label it probably duplicates.
  const count = new Map(items.map((i) => [i.name, i.count]));
  const dupOf = (name: string) => {
    const others = names.filter((n) => n !== name);
    const m = findSimilar(name, others);
    return m && (count.get(m) ?? 0) >= (count.get(name) ?? 0) ? m : null;
  };
  return (
    <Card className="p-5">
      <h2 className="mb-3 font-semibold">
        {title} <span className="font-normal text-slate-400">({items.length})</span>
      </h2>
      {items.length === 0 && <p className="text-sm text-slate-500">None yet.</p>}
      <ul className="divide-y divide-slate-100">
        {items.map((i) => (
          <RenameRow key={i.name} field={field} name={i.name} count={i.count} others={names.filter((n) => n !== i.name)} suggestion={dupOf(i.name)} />
        ))}
      </ul>
    </Card>
  );
}
