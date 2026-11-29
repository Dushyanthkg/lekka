"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { GST_ALLOWED } from "@/lib/catalogue";
import { toPaise } from "@/lib/money";
import { updateBusinessSettings } from "@/lib/business";
import { quickCreateParty } from "@/lib/parties";
import { canonicalLabel, renameLabelRecord, setProductActiveRecord, updateProductRecord } from "@/lib/products";
import { requireSession } from "@/lib/session";
import { BusinessError, cancelInvoice, createPurchase, createSale } from "@/lib/services/invoices";
import { cancelPayment, recordPayment } from "@/lib/services/payments";
import { createSaleReturn } from "@/lib/services/returns";
import { adjustStock } from "@/lib/services/stock";
import type { FormState } from "./auth";

function friendly(e: unknown): FormState {
  if (e instanceof BusinessError) return { error: e.message };
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")
    return { error: "This already exists (same product name, item code or bill number)." };
  console.error(e);
  return { error: "Something went wrong. Please try again." };
}

const opt = z
  .string()
  .trim()
  .transform((v) => v || undefined)
  .optional();

// ─── Products ───────────────────────────────────────────────────

const productSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .max(30, "Item code is too long")
    .transform((v) => v || undefined)
    .optional(),
  name: z.string().trim().min(1, "Product name is required"),
  brand: opt,
  category: opt,
  hsn: opt,
  unit: z.string().trim().min(1).default("PCS"),
  caseUnit: opt,
  packSize: z.coerce.number().int().min(1, "Pack size must be at least 1").default(1),
  gstRate: z.coerce.number().int().refine((v) => GST_ALLOWED.includes(v), "Invalid GST rate"),
  salePrice: z.string().min(1, "Selling price is required"),
  reorderLevel: z.coerce.number().int().min(0).default(0),
});

export async function createProduct(_: FormState, form: FormData): Promise<FormState> {
  const s = await requireSession();
  const parsed = productSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  d.brand = await canonicalLabel(s.businessId, "brand", d.brand);
  d.category = await canonicalLabel(s.businessId, "category", d.category);
  if (d.caseUnit && d.packSize < 2) return { error: `Enter how many ${d.unit} are in 1 ${d.caseUnit}.` };
  if (d.caseUnit === d.unit) return { error: "The bigger unit must be different from the selling unit." };
  try {
    await db.product.create({
      data: {
        ...d,
        caseUnit: d.caseUnit ?? null,
        packSize: d.caseUnit ? d.packSize : 1,
        salePrice: toPaise(d.salePrice),
        businessId: s.businessId,
      },
    });
  } catch (e) {
    return friendly(e);
  }
  revalidatePath("/products");
  return { ok: true };
}

export async function updateProduct(productId: string, _: FormState, form: FormData): Promise<FormState> {
  const s = await requireSession();
  const parsed = productSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  try {
    await updateProductRecord(s, productId, { ...d, salePrice: toPaise(d.salePrice) });
  } catch (e) {
    return friendly(e);
  }
  revalidatePath("/products");
  redirect(`/products?updated=${encodeURIComponent(d.name)}`);
}

const renameSchema = z.object({
  field: z.enum(["brand", "category"]),
  from: z.string().min(1),
  to: z.string().trim().min(1, "Type the new name").max(80),
});

/** Rename a brand/category everywhere, or merge it into another by renaming to that name. */
export async function renameLabelAction(_: FormState, form: FormData): Promise<FormState> {
  const s = await requireSession();
  const parsed = renameSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { field, from, to } = parsed.data;
  try {
    await renameLabelRecord(s, field, from, to);
  } catch (e) {
    return friendly(e);
  }
  revalidatePath("/products");
  revalidatePath("/products/tidy");
  return { ok: true };
}

/** Hide a product from new bills (or bring it back). History and stock stay untouched. */
export async function setProductActive(productId: string, active: boolean): Promise<FormState> {
  const s = await requireSession();
  try {
    await setProductActiveRecord(s, productId, active);
  } catch (e) {
    return friendly(e);
  }
  revalidatePath("/products");
  revalidatePath(`/products/${productId}/edit`);
  return { ok: true };
}

// ─── Parties ────────────────────────────────────────────────────

const partySchema = z.object({
  name: z.string().trim().min(1, "Name is required"),
  type: z.enum(["CUSTOMER", "SUPPLIER", "BOTH"]),
  phone: opt,
  gstin: opt,
  stateCode: opt,
  address: opt,
  creditLimit: z.string().optional(),
  openingBalance: z.string().optional(),
  openingSide: z.enum(["THEY_OWE", "WE_OWE"]).default("THEY_OWE"),
});

export async function createParty(_: FormState, form: FormData): Promise<FormState> {
  const s = await requireSession();
  const parsed = partySchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { openingBalance, openingSide, creditLimit, ...d } = parsed.data;
  try {
    await db.$transaction(async (tx) => {
      const party = await tx.party.create({
        data: { ...d, creditLimit: toPaise(creditLimit || 0), businessId: s.businessId },
      });
      const ob = toPaise(openingBalance || 0);
      if (ob > 0)
        await tx.ledgerEntry.create({
          data: {
            businessId: s.businessId,
            partyId: party.id,
            date: new Date(),
            type: "OPENING",
            debit: openingSide === "THEY_OWE" ? ob : 0,
            credit: openingSide === "WE_OWE" ? ob : 0,
            narration: "Opening balance",
          },
        });
    });
  } catch (e) {
    return friendly(e);
  }
  revalidatePath("/parties");
  return { ok: true };
}

// ─── Invoices ───────────────────────────────────────────────────

const lineBase = {
  productId: z.string().min(1, "Choose a product on every line"),
  unit: z.string().optional(),
  qty: z.coerce.number().int().min(0),
  freeQty: z.coerce.number().int().min(0).default(0),
  rate: z.coerce.number().min(0), // rupees from the form
  discountPct: z.coerce.number().min(0).max(100).default(0),
};

const saleSchema = z.object({
  partyId: z.string().min(1, "Choose a customer"),
  date: z.string().min(1),
  note: opt,
  allowOverCredit: z.boolean().optional(),
  lines: z.array(z.object(lineBase)).min(1, "Add at least one item"),
});

const quickPartySchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
  type: z.enum(["CUSTOMER", "SUPPLIER"]),
  phone: z.string().trim().max(20).optional(),
  gstin: z.string().trim().max(15).optional(),
  stateCode: z.string().trim().max(2).optional(),
});

export type QuickPartyResult =
  | { error: string; party?: undefined }
  | { error?: undefined; party: { id: string; name: string; stateCode: string | null; balance: number; creditLimit: number } };

/** Used by the "+ Add new supplier/customer" form on a bill. */
export async function quickAddParty(input: unknown): Promise<QuickPartyResult> {
  const s = await requireSession();
  const parsed = quickPartySchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  try {
    const p = await quickCreateParty(s, parsed.data);
    revalidatePath("/parties");
    return { party: { id: p.id, name: p.name, stateCode: p.stateCode, balance: 0, creditLimit: 0 } };
  } catch (e) {
    return { error: friendly(e)?.error ?? "Something went wrong." };
  }
}

export async function saveSale(_: FormState, form: FormData): Promise<FormState> {
  const s = await requireSession();
  const parsed = saleSchema.safeParse(JSON.parse(String(form.get("payload") ?? "{}")));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  let id: string;
  try {
    const inv = await createSale(s, {
      ...parsed.data,
      lines: parsed.data.lines.map((l) => ({ ...l, rate: toPaise(l.rate) })),
    });
    id = inv.id;
  } catch (e) {
    return friendly(e);
  }
  revalidatePath("/", "layout");
  redirect(`/sales/${id}`);
}

const purchaseSchema = z.object({
  partyId: z.string().min(1, "Choose a supplier"),
  number: z.string().trim().min(1, "Supplier bill number is required"),
  date: z.string().min(1),
  note: opt,
  lines: z
    .array(
      z.object({
        ...lineBase,
        batchNo: z.string().trim().min(1, "Batch number is required on every line"),
        expiry: z.string().optional().nullable(),
        mrp: z.coerce.number().min(0),
      }),
    )
    .min(1, "Add at least one item"),
});

export async function savePurchase(_: FormState, form: FormData): Promise<FormState> {
  const s = await requireSession();
  const parsed = purchaseSchema.safeParse(JSON.parse(String(form.get("payload") ?? "{}")));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  try {
    await createPurchase(s, {
      ...parsed.data,
      lines: parsed.data.lines.map((l) => ({
        ...l,
        rate: toPaise(l.rate),
        mrp: toPaise(l.mrp),
        expiry: l.expiry || null,
      })),
    });
  } catch (e) {
    return friendly(e);
  }
  revalidatePath("/", "layout");
  redirect("/purchases");
}

// ─── Payments ───────────────────────────────────────────────────

const paymentSchema = z.object({
  partyId: z.string().min(1, "Choose a party"),
  direction: z.enum(["IN", "OUT"]),
  amount: z.string().min(1, "Enter an amount"),
  mode: z.enum(["CASH", "UPI", "BANK", "CHEQUE"]),
  reference: opt,
  date: z.string().min(1),
  note: opt,
});

export async function savePayment(_: FormState, form: FormData): Promise<FormState> {
  const s = await requireSession();
  const parsed = paymentSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  try {
    await recordPayment(s, { ...parsed.data, amount: toPaise(parsed.data.amount) });
  } catch (e) {
    return friendly(e);
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

// ─── Corrections (owner / admin only) ───────────────────────────

async function requireManager() {
  const s = await requireSession();
  if (s.role === "STAFF")
    throw new BusinessError("Only the owner or an admin can cancel or adjust. Ask them to do it.");
  return s;
}

export async function cancelInvoiceAction(invoiceId: string, _: FormState, form: FormData): Promise<FormState> {
  try {
    const s = await requireManager();
    await cancelInvoice(s, invoiceId, String(form.get("reason") ?? ""));
  } catch (e) {
    return friendly(e);
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function cancelPaymentAction(paymentId: string, _: FormState, form: FormData): Promise<FormState> {
  try {
    const s = await requireManager();
    await cancelPayment(s, paymentId, String(form.get("reason") ?? ""));
  } catch (e) {
    return friendly(e);
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

const adjustSchema = z.object({
  batchId: z.string().min(1),
  countedQty: z.coerce.number().int("Whole numbers only").min(0, "Counted quantity can't be negative"),
  reason: z.enum(["COUNT_CORRECTION", "DAMAGED", "EXPIRED", "THEFT", "FOUND", "OTHER"]),
  note: opt,
});

export async function adjustStockAction(_: FormState, form: FormData): Promise<FormState> {
  const parsed = adjustSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  try {
    const s = await requireManager();
    await adjustStock(s, parsed.data);
  } catch (e) {
    return friendly(e);
  }
  revalidatePath("/", "layout");
  redirect("/reports/stock?adjusted=1");
}

// ─── Settings ───────────────────────────────────────────────────

const settingsSchema = z.object({
  name: z.string().max(120),
  gstin: z.string().max(15).optional(),
  stateCode: z.string().max(2),
  address: z.string().max(400).optional(),
  phone: z.string().max(30).optional(),
  email: z.string().max(120).optional(),
  invoicePrefix: z.string().trim().max(16),
  creditNotePrefix: z.string().trim().max(16),
  bankName: z.string().max(80).optional(),
  bankAccount: z.string().max(30).optional(),
  bankIfsc: z.string().max(11).optional(),
  upiId: z.string().max(80).optional(),
  invoiceTerms: z.string().max(1000).optional(),
});

export async function saveSettings(_: FormState, form: FormData): Promise<FormState> {
  const s = await requireSession();
  const parsed = settingsSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  try {
    await updateBusinessSettings(s, parsed.data);
  } catch (e) {
    return friendly(e);
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

// ─── Sales returns ──────────────────────────────────────────────

const returnSchema = z.object({
  date: z.string().min(1),
  note: opt,
  lines: z.array(
    z.object({
      saleItemId: z.string().min(1),
      units: z.coerce.number().int().min(0),
      condition: z.enum(["GOOD", "DAMAGED", "EXPIRED"]),
    }),
  ),
});

export async function saveSaleReturn(saleId: string, _: FormState, form: FormData): Promise<FormState> {
  const s = await requireSession();
  const parsed = returnSchema.safeParse(JSON.parse(String(form.get("payload") ?? "{}")));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  let id: string;
  try {
    id = (await createSaleReturn(s, { saleId, ...parsed.data })).id;
  } catch (e) {
    return friendly(e);
  }
  revalidatePath("/", "layout");
  redirect(`/returns/${id}`);
}
