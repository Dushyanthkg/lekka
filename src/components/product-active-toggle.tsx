"use client";

import { useState, useTransition } from "react";
import { setProductActive } from "@/app/actions/data";
import { Button, Card, ErrorNote } from "./ui";

export function ProductActiveToggle({ productId, active, stock, unit }: { productId: string; active: boolean; stock: number; unit: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  const toggle = () =>
    start(async () => {
      const r = await setProductActive(productId, !active);
      setError(r?.error);
    });

  return (
    <Card className="mt-6 p-5">
      <h2 className="font-semibold">{active ? "Stop selling this product" : "This product is stopped"}</h2>
      <p className="mt-1 text-sm text-slate-500">
        {active
          ? "Hides it from new sale and purchase bills. Old bills, reports and stock stay as they are. You can turn it back on any time."
          : "It's hidden from new bills. Turn it back on to buy or sell it again."}
      </p>
      {active && stock > 0 && (
        <p className="mt-2 text-sm text-amber-700">
          You still have {stock} {unit} in stock. You won&apos;t be able to bill it until you turn it back on.
        </p>
      )}
      <ErrorNote error={error} />
      <Button type="button" variant="secondary" className="mt-3" disabled={pending} onClick={toggle}>
        {pending ? "Saving…" : active ? "Stop selling" : "Start selling again"}
      </Button>
    </Card>
  );
}
