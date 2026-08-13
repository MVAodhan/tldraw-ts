import type { QueryCtx, MutationCtx } from "./_generated/server";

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
 * email for invites. Call it at the top of every mutation that needs a user
 * row to exist. It's safe to call multiple times (idempotent).
 */

/** Read-only: get the Clerk user ID from the request identity. */
export async function getClerkUserId(
  ctx: QueryCtx | MutationCtx
): Promise<string | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    return null;
  }
  return identity.subject;
}

/**
 * Ensure a `users` row exists for the authenticated Clerk user.
 * Must be called from a mutation context (writes to the DB).
 * Idempotent — safe to call on every mutation.
 */
export async function ensureUser(ctx: MutationCtx): Promise<string> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    throw new Error("Not authenticated");
  }

  const clerkId = identity.subject;
  const email = identity.email ?? "";
  const name = identity.name ?? email.split("@")[0] ?? "Unknown";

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

  return clerkId;
}