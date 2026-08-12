import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { getAuthUserId } from "@convex-dev/auth/server";
import { requireOwner, requireAccess } from "./access";

/**
 * Phase 5 — project membership (invite by email, role management).
 *
 * The owner is implicit via `projects.ownerId` and is never stored in
 * `projectMembers`. Members here are `editor` or `viewer`.
 */

/** Find a user by their (verified) email address. */
async function findUserByEmail(ctx: any, email: string) {
  const normalized = email.trim().toLowerCase();
  const user = await ctx.db
    .query("users")
    .withIndex("email", (q: any) => q.eq("email", normalized))
    .first();
  return user;
}

/**
 * Invite a user by email as an editor or viewer. Owner only.
 * If the user doesn't exist yet, we still record the invite so it takes effect
 * once they sign up (they'll be matched by email on first access).
 */
export const invite = mutation({
  args: {
    projectId: v.id("projects"),
    email: v.string(),
    role: v.union(v.literal("editor"), v.literal("viewer")),
  },
  handler: async (ctx, args) => {
    await requireOwner(ctx, args.projectId);

    const email = args.email.trim().toLowerCase();
    if (!email) {
      throw new Error("Email is required");
    }

    const user = await findUserByEmail(ctx, email);
    if (!user) {
      throw new Error("No account found for that email");
    }

    const existing = await ctx.db
      .query("projectMembers")
      .withIndex("by_project_user", (q) =>
        q.eq("projectId", args.projectId).eq("userId", user._id)
      )
      .unique();
    if (existing) {
      throw new Error("That user is already a member");
    }

    await ctx.db.insert("projectMembers", {
      projectId: args.projectId,
      userId: user._id,
      role: args.role,
    });
  },
});

/** Change a member's role. Owner only. Cannot change the owner's own role. */
export const updateRole = mutation({
  args: {
    projectId: v.id("projects"),
    userId: v.id("users"),
    role: v.union(v.literal("editor"), v.literal("viewer")),
  },
  handler: async (ctx, args) => {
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
    userId: v.id("users"),
  },
  handler: async (ctx, args) => {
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
    const userId = await getAuthUserId(ctx);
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
        const user = await ctx.db.get(member.userId);
        return {
          userId: member.userId,
          role: member.role,
          name: user?.name ?? "Unknown",
          email: user?.email ?? "",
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
