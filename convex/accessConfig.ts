import type { QueryCtx, MutationCtx } from "./_generated/server";

/**
 * Access control — approved users and admins.
 *
 * Only users whose email is in the `approvedEmails` table can use the app.
 * This keeps usage within the free tier of the underlying services (Clerk,
 * Convex, tldraw) by limiting who can sign up and create data.
 *
 * The allowlist is managed by admins via the `/admin` page. Admins are
 * identified by the `ADMIN_EMAILS` environment variable (comma-separated),
 * which is set on the Convex deployment.
 */

export function getAdminEmails(): Set<string> {
  const raw = process.env.ADMIN_EMAILS ?? "";
  return new Set(
    raw
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean)
  );
}

export function isAdminEmail(email: string): boolean {
  if (!email) return false;
  return getAdminEmails().has(email.trim().toLowerCase());
}

/** Read-only: whether the authenticated user is an admin. */
export async function isAdmin(
  ctx: QueryCtx | MutationCtx
): Promise<boolean> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    return false;
  }
  return isAdminEmail(identity.email ?? "");
}

/** Read-only: whether the given email is in the approved allowlist. */
export async function isEmailApproved(
  ctx: QueryCtx | MutationCtx,
  email: string
): Promise<boolean> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  const row = await ctx.db
    .query("approvedEmails")
    .withIndex("by_email", (q) => q.eq("email", normalized))
    .unique();
  return !!row;
}