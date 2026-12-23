import { db } from '../db/index.ts';
import { rbacAuditLogs } from '../db/schema.ts';

export const USER_ROLES = ['user', 'admin'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const DEFAULT_PRIMARY_ADMIN_EMAIL = 'raghad.alshawafy2@gmail.com';

export function normalizeEmail(email: string | null | undefined): string {
  return String(email ?? '').trim().toLowerCase();
}

export function getPrimaryAdminEmail(): string {
  const configured = normalizeEmail(process.env.PRIMARY_ADMIN_EMAIL);
  return configured || DEFAULT_PRIMARY_ADMIN_EMAIL;
}

export function isValidUserRole(role: unknown): role is UserRole {
  return role === 'user' || role === 'admin';
}

export function isPrimaryAdminEmail(email: string | null | undefined): boolean {
  const normalized = normalizeEmail(email);
  return Boolean(normalized) && normalized === getPrimaryAdminEmail();
}

export function isVerifiedPrimaryAdmin(
  user: { email?: string | null; emailVerified?: boolean | null } | null | undefined
): boolean {
  if (!user) return false;
  return Boolean(user.emailVerified) && isPrimaryAdminEmail(user.email);
}

export function isAdminUser(
  user: { role?: string | null; emailVerified?: boolean | null } | null | undefined
): boolean {
  if (!user) return false;
  return user.role === 'admin' && Boolean(user.emailVerified);
}

export function evaluateRoleChangePolicy(params: {
  actor: { id: number; email: string; role: string; emailVerified: boolean };
  target: { id: number; email: string; role: string; emailVerified: boolean };
  nextRole: unknown;
}): { allowed: true; role: UserRole } | { allowed: false; status: number; code: string; error: string } {
  if (!isAdminUser(params.actor)) {
    return {
      allowed: false,
      status: 403,
      code: 'ADMIN_REQUIRED',
      error: 'Verified administrator permission required.',
    };
  }

  if (!isValidUserRole(params.nextRole)) {
    return {
      allowed: false,
      status: 400,
      code: 'INVALID_ROLE',
      error: 'Invalid user role requested.',
    };
  }

  // Primary admin cannot be demoted by anyone (including another admin or self)
  if (isPrimaryAdminEmail(params.target.email) && params.nextRole !== 'admin') {
    return {
      allowed: false,
      status: 403,
      code: 'PRIMARY_ADMIN_PROTECTED',
      error: 'The primary administrator account cannot be demoted.',
    };
  }

  // Prevent accidental self-lockout
  if (params.actor.id === params.target.id && params.nextRole !== 'admin') {
    return {
      allowed: false,
      status: 400,
      code: 'SELF_DEMOTION_BLOCKED',
      error: 'Cannot revoke your own admin role.',
    };
  }

  // Promoting any account to admin requires verified identity (verified email)
  if (params.nextRole === 'admin' && !params.target.emailVerified) {
    return {
      allowed: false,
      status: 400,
      code: 'VERIFIED_EMAIL_REQUIRED',
      error: 'An account must have a verified email address before receiving admin access.',
    };
  }

  return { allowed: true, role: params.nextRole };
}

export async function logRbacEvent(params: {
  actorUserId?: number | null;
  actorEmail?: string | null;
  targetUserId?: number | null;
  targetEmail?: string | null;
  action: string;
  previousRole?: string | null;
  newRole?: string | null;
  outcome: 'allowed' | 'denied' | 'error';
  reason?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    await db.insert(rbacAuditLogs).values({
      actorUserId: params.actorUserId ?? null,
      actorEmail: params.actorEmail ? normalizeEmail(params.actorEmail) : null,
      targetUserId: params.targetUserId ?? null,
      targetEmail: params.targetEmail ? normalizeEmail(params.targetEmail) : null,
      action: params.action,
      previousRole: params.previousRole ?? null,
      newRole: params.newRole ?? null,
      outcome: params.outcome,
      reason: params.reason ?? null,
      metadata: params.metadata ?? {},
    });
  } catch (err) {
    console.error('[RBAC Audit] Failed to write audit log:', err);
  }
}
