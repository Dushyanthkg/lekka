"use server";

import bcrypt from "bcryptjs";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { clientIp, isRateLimited, recordAttempt } from "@/lib/auth-guard";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { VERIFY_TTL_HOURS, createVerifyToken, verifyEmailWithToken } from "@/lib/email-verify";
import { RESET_TTL_MIN, createResetToken, resetPasswordWithToken } from "@/lib/password-reset";
import { createSession, destroySession, getSession, requireSession } from "@/lib/session";
import { BusinessError } from "@/lib/services/invoices";
import { INVITE_TTL_DAYS, acceptInvite, changeRole, createInvite, removeMember, revokeInvite } from "@/lib/team";
import { revalidatePath } from "next/cache";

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
  const ip = await clientIp();

  if (await isRateLimited("SIGNUP", d.email, ip))
    return { error: "Too many sign-ups from here. Please try again in an hour." };
  await recordAttempt("SIGNUP", d.email, ip, true);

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

  await sendVerifyEmail(user.id, d.email, user.name);
  await createSession({ userId: user.id, businessId: business.id, role: "OWNER", name: user.name });
  redirect("/dashboard");
}

// Compared against when the email doesn't exist, so both cases take the same time
// (otherwise response time would reveal which emails have accounts).
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 10);

const TOO_MANY = "Too many attempts. Please wait 15 minutes and try again, or reset your password.";

export async function login(_: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  const ip = await clientIp();

  if (await isRateLimited("LOGIN", email, ip)) return { error: TOO_MANY };

  const user = await db.user.findUnique({
    where: { email },
    include: { memberships: { take: 1, orderBy: { id: "asc" } } },
  });
  const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok || !user.memberships[0]) {
    await recordAttempt("LOGIN", email, ip, false);
    return { error: "Wrong email or password." };
  }
  await recordAttempt("LOGIN", email, ip, true);

  const m = user.memberships[0];
  await createSession({ userId: user.id, businessId: m.businessId, role: m.role, name: user.name });
  redirect("/dashboard");
}

export async function logout() {
  await destroySession();
  redirect("/login");
}

// ─── Passwords ──────────────────────────────────────────────────

const newPassword = z
  .object({
    password: z.string().min(8, "Password must be at least 8 characters").max(200),
    confirm: z.string(),
  })
  .refine((d) => d.password === d.confirm, "The two passwords don't match");

async function appOrigin() {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/** Always gives the same answer, so nobody can use this form to check which emails exist. */
export async function requestPasswordReset(_: FormState, form: FormData): Promise<FormState> {
  const parsed = z.string().trim().toLowerCase().email("Enter a valid email").safeParse(form.get("email"));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const email = parsed.data;
  const ip = await clientIp();

  if (await isRateLimited("RESET_REQUEST", email, ip))
    return { error: "Too many reset requests. Please try again in an hour." };
  await recordAttempt("RESET_REQUEST", email, ip, true);

  const user = await db.user.findUnique({ where: { email }, select: { id: true, name: true } });
  if (user) {
    const token = await createResetToken(user.id);
    const link = `${await appOrigin()}/reset-password?token=${token}`;
    await sendEmail({
      to: email,
      subject: "Reset your Lekka password",
      text:
        `Hi ${user.name},\n\nOpen this link to set a new password. It works once and expires in ${RESET_TTL_MIN} minutes:\n\n${link}\n\n` +
        "If you didn't ask for this, ignore this email. Your password won't change.",
    });
  }
  return { ok: true };
}

export async function resetPassword(_: FormState, form: FormData): Promise<FormState> {
  const parsed = newPassword.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const ok = await resetPasswordWithToken(String(form.get("token") ?? ""), parsed.data.password);
  if (!ok) return { error: "This reset link has expired or was already used. Ask for a new one." };
  redirect("/login?reset=1");
}

/** For a logged-in user. Signs out every other device, keeps this one logged in. */
export async function changePassword(_: FormState, form: FormData): Promise<FormState> {
  const s = await requireSession();
  const parsed = newPassword.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const user = await db.user.findUniqueOrThrow({ where: { id: s.userId } });
  if (!(await bcrypt.compare(String(form.get("current") ?? ""), user.passwordHash)))
    return { error: "Your current password is wrong." };

  const now = new Date();
  await db.user.update({
    where: { id: s.userId },
    data: { passwordHash: await bcrypt.hash(parsed.data.password, 10), passwordChangedAt: now },
  });
  await createSession(s); // fresh issued-at, so this device stays logged in
  return { ok: true };
}

// ─── Email confirmation ─────────────────────────────────────────

async function sendVerifyEmail(userId: string, email: string, name: string) {
  const token = await createVerifyToken(userId);
  const link = `${await appOrigin()}/confirm-email?token=${token}`;
  await sendEmail({
    to: email,
    subject: "Confirm your email for Lekka",
    text:
      `Hi ${name},\n\nWelcome to Lekka! Please confirm this is your email by opening this link (valid for ${VERIFY_TTL_HOURS} hours):\n\n${link}\n\n` +
      "If you didn't create a Lekka account, ignore this email.",
  });
}

export async function resendVerification(): Promise<FormState> {
  const session = await getSession();
  if (!session) redirect("/login");
  const user = await db.user.findUnique({ where: { id: session.userId } });
  if (!user) redirect("/logout");
  if (user.emailVerifiedAt) return { ok: true };
  const ip = await clientIp();
  if (await isRateLimited("VERIFY_REQUEST", user.email, ip))
    return { error: "Too many emails sent. Please check your inbox (and spam), or try again in an hour." };
  await recordAttempt("VERIFY_REQUEST", user.email, ip, true);
  await sendVerifyEmail(user.id, user.email, user.name);
  return { ok: true };
}

export async function confirmEmail(_: FormState, form: FormData): Promise<FormState> {
  const userId = await verifyEmailWithToken(String(form.get("token") ?? ""));
  if (!userId) return { error: "This link has expired or was already used. Log in and ask for a new one." };
  const session = await getSession();
  redirect(session?.userId === userId ? "/dashboard?verified=1" : "/login?verified=1");
}

// ─── Team ───────────────────────────────────────────────────────

const roleEnum = z.enum(["OWNER", "ADMIN", "STAFF"]);
const teamError = (e: unknown): FormState => {
  if (e instanceof BusinessError) return { error: e.message };
  console.error(e);
  return { error: "Something went wrong. Please try again." };
};

export type InviteState = (FormState & { link?: string; email?: string }) | undefined;

export async function inviteMember(_: InviteState, form: FormData): Promise<InviteState> {
  const s = await requireSession();
  const role = roleEnum.safeParse(form.get("role"));
  if (!role.success) return { error: "Choose a role." };
  try {
    const { invite, token } = await createInvite(s, String(form.get("email") ?? ""), role.data);
    const biz = await db.business.findUniqueOrThrow({ where: { id: s.businessId }, select: { name: true } });
    const link = `${await appOrigin()}/invite?token=${token}`;
    await sendEmail({
      to: invite.email,
      subject: `${s.name} invited you to ${biz.name} on Lekka`,
      text:
        `${s.name} has invited you to join ${biz.name} on Lekka as ${invite.role.toLowerCase()}.\n\n` +
        `Open this link to join (valid for ${INVITE_TTL_DAYS} days):\n\n${link}\n`,
    });
    revalidatePath("/settings/team");
    return { ok: true, link, email: invite.email };
  } catch (e) {
    return teamError(e);
  }
}

export async function changeRoleAction(membershipId: string, role: string): Promise<FormState> {
  const s = await requireSession();
  const r = roleEnum.safeParse(role);
  if (!r.success) return { error: "Choose a role." };
  try {
    await changeRole(s, membershipId, r.data);
  } catch (e) {
    return teamError(e);
  }
  revalidatePath("/settings/team");
  return { ok: true };
}

export async function removeMemberAction(membershipId: string): Promise<FormState> {
  const s = await requireSession();
  try {
    await removeMember(s, membershipId);
  } catch (e) {
    return teamError(e);
  }
  revalidatePath("/settings/team");
  return { ok: true };
}

export async function revokeInviteAction(inviteId: string): Promise<FormState> {
  const s = await requireSession();
  try {
    await revokeInvite(s, inviteId);
  } catch (e) {
    return teamError(e);
  }
  revalidatePath("/settings/team");
  return { ok: true };
}

/** Accept an invite as the logged-in user, or with a password for an existing account, or by creating an account. */
export async function acceptInviteAction(token: string, _: FormState, form: FormData): Promise<FormState> {
  const mode = String(form.get("mode"));
  try {
    let result;
    if (mode === "session") {
      const session = await getSession();
      if (!session) return { error: "Please log in first." };
      result = await acceptInvite(token, { userId: session.userId });
    } else if (mode === "login") {
      const email = String(form.get("email") ?? "").toLowerCase();
      const ip = await clientIp();
      if (await isRateLimited("LOGIN", email, ip)) return { error: TOO_MANY };
      const user = await db.user.findUnique({ where: { email } });
      const ok = await bcrypt.compare(String(form.get("password") ?? ""), user?.passwordHash ?? DUMMY_HASH);
      await recordAttempt("LOGIN", email, ip, !!(user && ok));
      if (!user || !ok) return { error: "Wrong password." };
      result = await acceptInvite(token, { userId: user.id });
    } else {
      const parsed = newPassword.safeParse(Object.fromEntries(form));
      if (!parsed.success) return { error: parsed.error.issues[0].message };
      result = await acceptInvite(token, { newUser: { name: String(form.get("name") ?? ""), password: parsed.data.password } });
    }
    await createSession({ userId: result.userId, businessId: result.businessId, role: result.role, name: result.name });
  } catch (e) {
    return teamError(e);
  }
  redirect("/dashboard?joined=1");
}

/** For people in more than one business. */
export async function switchBusiness(businessId: string) {
  const s = await requireSession();
  const m = await db.membership.findUnique({ where: { userId_businessId: { userId: s.userId, businessId } } });
  if (!m) return;
  await createSession({ userId: s.userId, businessId, role: m.role, name: s.name });
  redirect("/dashboard");
}
