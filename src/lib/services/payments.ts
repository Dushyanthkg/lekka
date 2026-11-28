import "server-only";
import { db } from "@/lib/db";
import type { Session } from "@/lib/session";
import { BusinessError } from "./invoices";

export async function recordPayment(
  s: Session,
  input: {
    partyId: string;
    direction: "IN" | "OUT";
    amount: number; // paise
    mode: "CASH" | "UPI" | "BANK" | "CHEQUE";
    reference?: string;
    date: string;
    note?: string;
  },
) {
  if (input.amount <= 0) throw new BusinessError("Amount must be more than zero.");
  return db.$transaction(async (tx) => {
    const party = await tx.party.findFirst({ where: { id: input.partyId, businessId: s.businessId } });
    if (!party) throw new BusinessError("Choose a party.");
    const date = new Date(input.date);
    const payment = await tx.payment.create({
      data: { ...input, businessId: s.businessId, date },
    });
    await tx.ledgerEntry.create({
      data: {
        businessId: s.businessId,
        partyId: party.id,
        date,
        type: input.direction === "IN" ? "PAYMENT_IN" : "PAYMENT_OUT",
        // Money received reduces what they owe (credit); money paid reduces what we owe (debit).
        credit: input.direction === "IN" ? input.amount : 0,
        debit: input.direction === "OUT" ? input.amount : 0,
        refId: payment.id,
        narration: `${input.direction === "IN" ? "Received" : "Paid"} by ${input.mode}${
          input.reference ? ` (${input.reference})` : ""
        }`,
        createdById: s.userId,
      },
    });
    return payment;
  });
}

export async function cancelPayment(s: Session, paymentId: string, reason: string) {
  if (!reason.trim()) throw new BusinessError("Please give a reason for cancelling.");
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Payment" WHERE id = ${paymentId} AND "businessId" = ${s.businessId} FOR UPDATE`;
    const p = await tx.payment.findFirst({ where: { id: paymentId, businessId: s.businessId } });
    if (!p) throw new BusinessError("Payment not found.");
    if (p.status === "CANCELLED") throw new BusinessError("This payment is already cancelled.");

    await tx.ledgerEntry.create({
      data: {
        businessId: s.businessId,
        partyId: p.partyId,
        date: new Date(),
        type: "CANCELLATION",
        // Opposite of the original: a cancelled receipt means they owe again.
        debit: p.direction === "IN" ? p.amount : 0,
        credit: p.direction === "OUT" ? p.amount : 0,
        refId: p.id,
        narration: `Cancelled ${p.direction === "IN" ? "receipt" : "payment"} by ${p.mode} — ${reason.trim()}`,
        createdById: s.userId,
      },
    });
    return tx.payment.update({
      where: { id: p.id },
      data: { status: "CANCELLED", cancelledAt: new Date(), cancelledById: s.userId, cancelReason: reason.trim() },
    });
  });
}
