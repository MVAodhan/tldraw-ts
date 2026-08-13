import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireOwner, requireAccess } from "./access";
import { getClerkUserId, ensureUser } from "./auth";

/**
 * Phase 5 — project membership (invite by email, role management).
 *
 * The owner is implicit via `projects.ownerId` and is never stored in
 * `projectMembers`. Members here are `editor` or `viewer`.
 *
 * With Clerk, user IDs are Clerk user IDs (strings like `user_xxx`).
 * We store them in `projectMembers.userId` as strings.
 *
 * Invites are recorded by email. If the invited user already has a `users`
 * row (they've signed in and triggered an authenticated action), we store
 * their Clerk ID. If not, we store the email as a placeholder `userId`; when
 * that user later signs in, `ensureUser` claims the invite and rewrites the
 * placeholder to their real Clerk ID.
 */

/** Find a user by their (verified) email address from Clerk's user data. */
async function findUserByEmail(ctx: any, email: string) {
  const normalized = email.trim().toLowerCase();
  // With Clerk, we query our users table which stores Clerk user IDs
  // and their primary email. The users table is populated on first sign-in.
  const user = await ctx.db
    .query("users")
    .withIndex("email", (q: any) => q.eq("email", normalized))
    .first();
  return user;
}

/**
 * Invite a user by email as an editor or viewer. Owner only.
 * If the user doesn't have an account yet, we still record the invite (keyed
 * by email) so it takes effect once they sign up — `ensureUser` claims it.
 */
export const invite = mutation({
  args: {
    projectId: v.id("projects"),
    email: v.string(),
    role: v.union(v.literal("editor"), v.literal("viewer")),
  },
  handler: async (ctx, args) => {
    await ensureUser(ctx);
    await requireOwner(ctx, args.projectId);

    const email = args.email.trim().toLowerCase();
    if (!email) {
      throw new Error("Email is required");
    }

    // Resolve the invitee's Clerk ID if they already have an account row;
    // otherwise fall back to the email as a placeholder (claimed on sign-in).
    const user = await findUserByEmail(ctx, email);
    const userId = user?.clerkId ?? email;

    const existing = await ctx.db
      .query("projectMembers")
      .withIndex("by_project_user", (q) =>
        q.eq("projectId", args.projectId).eq("userId", userId)
      )
      .unique();
    if (existing) {
      throw new Error("That user is already a member");
    }

    await ctx.db.insert("projectMembers", {
      projectId: args.projectId,
      userId,
      role: args.role,
    });
  },
});

/** Change a member's role. Owner only. Cannot change the owner's own role. */
export const updateRole = mutation({
  args: {
    projectId: v.id("projects"),
    userId: v.string(),
    role: v.union(v.literal("editor"), v.literal("viewer")),
  },
  handler: async (ctx, args) => {
    await ensureUser(ctx);
    const { project } = await requireOwner(ctx, args.projectId);
    if (args.userId === project.ownerId) {
      throw new Error("Cannot change the owner's role");
    }
    const member = await ctx.db
      .query("projectMembers")
      .withIndex("by_project_user", (q) =>
        q.eq("projectId", args.projectId).eq("userId", args.userId)
      )
      .unique();
    if (!member) {
      throw new Error("Member not found");
    }
    await ctx.db.patch(member._id, { role: args.role });
  },
});

/** Remove a member. Owner only. Cannot remove the owner. */
export const removeMember = mutation({
  args: {
    projectId: v.id("projects"),
    userId: v.string(),
  },
  handler: async (ctx, args) => {
    await ensureUser(ctx);
    const { project } = await requireOwner(ctx, args.projectId);
    if (args.userId === project.ownerId) {
      throw new Error("Cannot remove the owner");
    }
    const member = await ctx.db
      .query("projectMembers")
      .withIndex("by_project_user", (q) =>
        q.eq("projectId", args.projectId).eq("userId", args.userId)
      )
      .unique();
    if (!member) {
      throw new Error("Member not found");
    }
    await ctx.db.delete(member._id);
  },
});

/**
 * List members enriched with the user's name/email for display.
 * Requires access (owner/editor/viewer can all see the member list).
 */
export const list = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    const userId = await getClerkUserId(ctx);
    if (userId === null) {
      return [];
    }
    await requireAccess(ctx, args.projectId);

    const members = await ctx.db
      .query("projectMembers")
      .withIndex("by_project", (q) => q.eq("projectId", args.projectId))
      .collect();

    const enriched = await Promise.all(
      members.map(async (member) => {
        // A pending invite stores the email as `userId` until the invitee signs
        // in (then `ensureUser` rewrites it to their Clerk ID).
        const isPending = member.userId.includes("@");
        const user = isPending
          ? null
          : await ctx.db
              .query("users")
              .withIndex("by_clerkId", (q) => q.eq("clerkId", member.userId))
              .first();
        return {
          userId: member.userId,
          role: member.role,
          name: user?.name ?? (isPending ? member.userId : "Unknown"),
          email: user?.email ?? (isPending ? member.userId : ""),
        };
      })
    );

    return enriched;
  },
});

export type ProjectMember = {
  userId: string;
  role: "editor" | "viewer";
  name: string;
  email: string;
};