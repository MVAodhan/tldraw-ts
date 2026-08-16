import type { QueryCtx, MutationCtx } from "./_generated/server";
import { isEmailApproved, isAdmin } from "./accessConfig";

/**
 * Clerk auth helper — replaces the Convex Auth `getAuthUserId(ctx)`.
 *
 * With Clerk, the user identity comes from the JWT token that Clerk attaches
 * to every request. `ctx.auth.getUserIdentity()` returns a Clerk identity
 * with `subject` (the Clerk user ID, e.g. `user_xxx`), `tokenIdentifier`,
 * `name`, `email`, etc.
 *
 * `getClerkUserId` is a pure read — it returns the Clerk user ID string, or
 * `null` if unauthenticated. It does NOT write to the database, so it's safe
 * to call from both queries and mutations.
 *
 * `ensureUser` upserts a `users` row keyed by Clerk ID so we can query by
 * email for invites, and claims any pending invites that were recorded by
 * email before the user had an account. Call it at the top of every mutation
 * that needs a user row to exist. It's safe to call multiple times (idempotent).
 */

export type ClerkIdentity = {
  clerkId: string;
  email: string;
  name: string;
};

/** Read-only: get the full Clerk identity (subject + email + name). */
export async function getClerkIdentity(
  ctx: QueryCtx | MutationCtx
): Promise<ClerkIdentity | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    return null;
  }
  return {
    clerkId: identity.subject,
    email: (identity.email ?? "").toLowerCase(),
    name: identity.name ?? identity.email?.split("@")[0] ?? "Unknown",
  };
}

/** Read-only: get the Clerk user ID from the request identity. */
export async function getClerkUserId(
  ctx: QueryCtx | MutationCtx
): Promise<string | null> {
  const identity = await getClerkIdentity(ctx);
  return identity?.clerkId ?? null;
}

/**
 * Ensure a `users` row exists for the authenticated Clerk user, and claim any
 * pending invites that were recorded against their email before they had an
 * account. Must be called from a mutation context (writes to the DB).
 * Idempotent — safe to call on every mutation.
 */
export async function ensureUser(ctx: MutationCtx): Promise<string> {
  const identity = await getClerkIdentity(ctx);
  if (!identity) {
    throw new Error("Not authenticated");
  }

  const { clerkId, email, name } = identity;

  const existing = await ctx.db
    .query("users")
    .withIndex("by_clerkId", (q) => q.eq("clerkId", clerkId))
    .first();

  if (!existing) {
    await ctx.db.insert("users", {
      clerkId,
      email,
      name,
    });
  } else if (existing.email !== email || existing.name !== name) {
    await ctx.db.patch(existing._id, { email, name });
  }

  // Claim pending invites recorded by email (before the user had an account):
  // rewrite the placeholder `userId` (the email) to the real Clerk ID.
  if (email) {
    const pending = await ctx.db
      .query("projectMembers")
      .withIndex("by_user", (q) => q.eq("userId", email))
      .collect();
    for (const invite of pending) {
      await ctx.db.patch(invite._id, { userId: clerkId });
    }
  }

  return clerkId;
}

/**
 * Read-only: whether the authenticated user is approved to use the app.
 * Admins are always approved. Returns `false` when unauthenticated or not
 * approved.
 */
export async function isApprovedUser(
  ctx: QueryCtx | MutationCtx
): Promise<boolean> {
  const identity = await getClerkIdentity(ctx);
  if (!identity) {
    return false;
  }
  // Admins are always approved (can create rooms by default).
  if (await isAdmin(ctx)) {
    return true;
  }
  return await isEmailApproved(ctx, identity.email);
}