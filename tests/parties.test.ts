import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { quickCreateParty } from "@/lib/parties";
import { makeBusiness } from "./helpers";

afterAll(() => db.$disconnect());

describe("adding a supplier/customer from a bill", () => {
  it("creates it, tidying spaces and taking the state from the GSTIN", async () => {
    const t = await makeBusiness();
    const p = await quickCreateParty(t.s, { name: "  Sri   Ganesh  Agencies ", type: "SUPPLIER", gstin: "29abcde1234f1z5", stateCode: "36" });
    expect(p).toMatchObject({ name: "Sri Ganesh Agencies", type: "SUPPLIER", gstin: "29ABCDE1234F1Z5", stateCode: "29" });
  });

  it("refuses a duplicate name, ignoring case", async () => {
    const t = await makeBusiness();
    await quickCreateParty(t.s, { name: "Ganesh Agencies", type: "SUPPLIER" });
    await expect(quickCreateParty(t.s, { name: "ganesh agencies", type: "SUPPLIER" })).rejects.toThrow(/already exists/);
  });

  it("explains when the name exists on the other side (customer vs supplier)", async () => {
    const t = await makeBusiness();
    await quickCreateParty(t.s, { name: "Raju Stores", type: "CUSTOMER" });
    await expect(quickCreateParty(t.s, { name: "Raju Stores", type: "SUPPLIER" })).rejects.toThrow(/already exists as a customer/);
  });

  it("allows the same name in a different business", async () => {
    const a = await makeBusiness();
    const b = await makeBusiness();
    await quickCreateParty(a.s, { name: "Ganesh Agencies", type: "SUPPLIER" });
    await expect(quickCreateParty(b.s, { name: "Ganesh Agencies", type: "SUPPLIER" })).resolves.toBeTruthy();
  });

  it("rejects a malformed GSTIN", async () => {
    const t = await makeBusiness();
    await expect(quickCreateParty(t.s, { name: "X", type: "SUPPLIER", gstin: "12345" })).rejects.toThrow(/GSTIN/);
  });
});
