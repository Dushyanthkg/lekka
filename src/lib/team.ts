import "server-only";
import type { Role } from "@prisma/client";
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { hashToken } from "@/lib/password-reset";
import { assertManager } from "@/lib/products";
import { BusinessError } from "@/lib/services/invoices";
import type { Session } from "@/lib/session";

export const INVITE_TTL_DAYS = 7;

/**
 * Who can do what:
 * - OWNER: everything, including adding/removing other owners and admins.
 * - ADMIN: invite/remove STAFF, cancel bills, edit products and settings.
 * - STAFF: billing, purchases, payments. No cancelling, editing or settings.
 */
function assertCanManage(s: Session, targetRole: Role) {
  assertManager(s, "manage the team");
  if (s.role === "ADMIN" && targetRole !== "STAFF") throw new BusinessError("Only an owner can add or change owners and admins.");
}

export async function createInvite(s: Session, emailRaw: string, role: Role, now = new Date()) {
  const email = emailRaw.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new BusinessError("Enter a valid email.");
  assertCanManage(s, role);
  const member = await db.membership.findFirst({ where: { businessId: s.businessId, user: { email } } });
  if (member) throw new BusinessError("This person is already in your team.");

  // Only the newest invite for an email works.
  await db.invite.updateMany({
    where: { businessId: s.businessId, email, acceptedAt: null, revokedAt: null },
    data: { revokedAt: now },
  });
  const token = randomBytes(32).toString("base64url");
  const invite = await db.invite.create({
    data: {
      businessId: s.businessId,
      email,
      role,
      tokenHash: hashToken(token),
      invitedById: s.userId,
      expiresAt: new Date(now.getTime() + INVITE_TTL_DAYS * 86_400_000),
    },
  });
  return { invite, token };
}

export async function findValidInvite(token: string, now = new Date()) {
  if (!token) return null;
  return db.invite.findFirst({
    where: { tokenHash: hashToken(token), acceptedAt: null, revokedAt: null, expiresAt: { gt: now } },
    include: { business: { select: { name: true } } },
  });
}

/**
 * Accept an invite. `user` is the logged-in (or just-verified) user; their email must match.
 * For someone without an account, pass `newUser` and an account is created (email counts
 * as confirmed: they opened the link sent to it).
 */
export async function acceptInvite(
  token: string,
  who: { userId: string } | { newUser: { name: string; password: string } },
  now = new Date(),
) {
  const passwordHash = "newUser" in who ? await bcrypt.hash(who.newUser.password, 10) : null;
  return db.$transaction(async (tx) => {
    const inv = await tx.invite.findFirst({
      where: { tokenHash: hashToken(token), acceptedAt: null, revokedAt: null, expiresAt: { gt: now } },
    });
    if (!inv) throw new BusinessError("This invite has expired or was already used. Ask for a new one.");

    let userId: string;
    let name: string;
    if ("userId" in who) {
      const u = await tx.user.findUniqueOrThrow({ where: { id: who.userId } });
      if (u.email !== inv.email) throw new BusinessError(`This invite is for ${inv.email}. Log in with that email to accept it.`);
      userId = u.id;
      name = u.name;
      if (!u.emailVerifiedAt) await tx.user.update({ where: { id: u.id }, data: { emailVerifiedAt: now } });
    } else {
      if (await tx.user.findUnique({ where: { email: inv.email } }))
        throw new BusinessError("You already have a Lekka account. Log in to accept this invite.");
      const nm = who.newUser.name.trim();
      if (nm.length < 2) throw new BusinessError("Your name is required.");
      const u = await tx.user.create({ data: { name: nm, email: inv.email, passwordHash: passwordHash!, emailVerifiedAt: now } });
      userId = u.id;
      name = u.name;
    }

    const used = await tx.invite.updateMany({ where: { id: inv.id, acceptedAt: null }, data: { acceptedAt: now } });
    if (used.count !== 1) throw new BusinessError("This invite was already used.");
    const existing = await tx.membership.findUnique({ where: { userId_businessId: { userId, businessId: inv.businessId } } });
    const m = existing ?? (await tx.membership.create({ data: { userId, businessId: inv.businessId, role: inv.role } }));
    return { userId, name, businessId: inv.businessId, role: m.role };
  });
}

export async function changeRole(s: Session, membershipId: string, role: Role) {
  const m = await db.membership.findFirst({ where: { id: membershipId, businessId: s.businessId } });
  if (!m) throw new BusinessError("Member not found.");
  if (m.userId === s.userId) throw new BusinessError("You can't change your own role.");
  assertCanManage(s, m.role);
  assertCanManage(s, role);
  if (m.role === "OWNER" && role !== "OWNER") await assertAnotherOwner(s.businessId, m.id);
  return db.membership.update({ where: { id: m.id }, data: { role } });
}

/** Removing someone logs them out of this business immediately (requireSession re-checks membership). */
export async function removeMember(s: Session, membershipId: string) {
  const m = await db.membership.findFirst({ where: { id: membershipId, businessId: s.businessId } });
  if (!m) throw new BusinessError("Member not found.");
  if (m.userId === s.userId) throw new BusinessError("You can't remove yourself.");
  assertCanManage(s, m.role);
  if (m.role === "OWNER") await assertAnotherOwner(s.businessId, m.id);
  await db.membership.delete({ where: { id: m.id } });
}

export async function revokeInvite(s: Session, inviteId: string) {
  const inv = await db.invite.findFirst({ where: { id: inviteId, businessId: s.businessId, acceptedAt: null, revokedAt: null } });
  if (!inv) throw new BusinessError("Invite not found.");
  assertCanManage(s, inv.role);
  await db.invite.update({ where: { id: inv.id }, data: { revokedAt: new Date() } });
}

async function assertAnotherOwner(businessId: string, exceptMembershipId: string) {
  const others = await db.membership.count({ where: { businessId, role: "OWNER", id: { not: exceptMembershipId } } });
  if (!others) throw new BusinessError("A business needs at least one owner.");
}
