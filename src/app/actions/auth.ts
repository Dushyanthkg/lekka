"use server";

import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { createSession, destroySession } from "@/lib/session";

export type FormState = { error?: string; ok?: boolean } | undefined;

const signupSchema = z.object({
  businessName: z.string().trim().min(2, "Business name is required"),
  stateCode: z.string().length(2, "Choose your state"),
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^$|^[0-9]{2}[A-Z0-9]{13}$/, "GSTIN must be 15 characters")
    .optional(),
  name: z.string().trim().min(2, "Your name is required"),
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

export async function signup(_: FormState, form: FormData): Promise<FormState> {
  const parsed = signupSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;

  if (await db.user.findUnique({ where: { email: d.email } }))
    return { error: "An account with this email already exists. Log in instead." };

  const passwordHash = await bcrypt.hash(d.password, 10);
  const { user, business } = await db.$transaction(async (tx) => {
    const business = await tx.business.create({
      data: { name: d.businessName, stateCode: d.stateCode, gstin: d.gstin || null },
    });
    const user = await tx.user.create({ data: { name: d.name, email: d.email, passwordHash } });
    await tx.membership.create({
      data: { userId: user.id, businessId: business.id, role: "OWNER" },
    });
    return { user, business };
  });

  await createSession({ userId: user.id, businessId: business.id, role: "OWNER", name: user.name });
  redirect("/dashboard");
}

export async function login(_: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");

  const user = await db.user.findUnique({
    where: { email },
    include: { memberships: { take: 1, orderBy: { id: "asc" } } },
  });
  const ok = user && (await bcrypt.compare(password, user.passwordHash));
  if (!ok || !user.memberships[0]) return { error: "Wrong email or password." };

  const m = user.memberships[0];
  await createSession({ userId: user.id, businessId: m.businessId, role: m.role, name: user.name });
  redirect("/dashboard");
}

export async function logout() {
  await destroySession();
  redirect("/login");
}
