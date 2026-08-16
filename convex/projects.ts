import { v } from "convex/values";
import { query, mutation } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import {
  getRole,
  requireEdit,
  requireOwner,
  type Role,
} from "./access";
import { getClerkIdentity, ensureUser, isApprovedUser } from "./auth";

/**
 * Whether the current user is approved to use the app.
 * Used by the frontend to gate protected routes.
 */
export const isApproved = query({
  args: {},
  handler: async (ctx) => {
    return await isApprovedUser(ctx);
  },
});

export const create = mutation({
  args: {
    name: v.string(),
    description: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await ensureUser(ctx);
    // Only approved users can create rooms.
    if (!(await isApprovedUser(ctx))) {
      throw new Error("You're not approved to create rooms yet");
    }
    const name = args.name.trim();
    if (!name) {
      throw new Error("Name is required");
    }
    const projectId = await ctx.db.insert("projects", {
      ownerId: userId,
      name,
      description: args.description?.trim() || undefined,
      snapshot: undefined,
      updatedAt: Date.now(),
      shareLevel: "private",
    });
    return projectId;
  },
});

/**
 * List the projects the caller owns or is a member of, enriched with the
 * caller's role for that project. Memberships are matched by Clerk ID and by
 * email (so pending invites show up before the invitee has signed in).
 */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const identity = await getClerkIdentity(ctx);
    if (!identity) {
      return [];
    }
    const { clerkId, email } = identity;

    const owned = await ctx.db
      .query("projects")
      .withIndex("by_owner_updated", (q) => q.eq("ownerId", clerkId))
      .order("desc")
      .collect();

    // Memberships keyed by Clerk ID and by email (pending invites).
    const memberRows = await Promise.all([
      ctx.db
        .query("projectMembers")
        .withIndex("by_user", (q) => q.eq("userId", clerkId))
        .collect(),
      email
        ? ctx.db
            .query("projectMembers")
            .withIndex("by_user", (q) => q.eq("userId", email))
            .collect()
        : Promise.resolve([]),
    ]);
    const allMemberRows = [...memberRows[0], ...memberRows[1]];
    const memberProjects = await Promise.all(
      allMemberRows.map((row) => ctx.db.get(row.projectId))
    );

    // Dedupe: a project the user owns shouldn't also appear as a member row.
    const seen = new Set<Id<"projects">>();
    const projects = [];
    for (const p of owned) {
      seen.add(p._id);
      projects.push({ ...p, role: "owner" as Role });
    }
    for (let i = 0; i < allMemberRows.length; i++) {
      const p = memberProjects[i];
      if (p && !seen.has(p._id)) {
        seen.add(p._id);
        projects.push({ ...p, role: (allMemberRows[i].role ?? "viewer") as Role });
      }
    }
    return projects;
  },
});

/**
 * Get a project if the caller has access, enriched with the caller's role.
 * Returns `null` when the caller has no access.
 */
export const get = query({
  args: { id: v.id("projects") },
  handler: async (ctx, args) => {
    const identity = await getClerkIdentity(ctx);
    if (!identity) {
      return null;
    }
    const project = await ctx.db.get(args.id);
    if (!project) {
      return null;
    }
    const role = await getRole(ctx, project);
    if (role === null) {
      return null;
    }
    return { ...project, role };
  },
});

export const update = mutation({
  args: {
    id: v.id("projects"),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await ensureUser(ctx);
    await requireOwner(ctx, args.id);
    const patch: Record<string, unknown> = { updatedAt: Date.now() };
    if (args.name !== undefined) {
      const name = args.name.trim();
      if (!name) {
        throw new Error("Name is required");
      }
      patch.name = name;
    }
    if (args.description !== undefined) {
      patch.description = args.description.trim() || undefined;
    }
    await ctx.db.patch(args.id, patch);
  },
});

/** Editor (or owner) can save the snapshot. */
export const saveSnapshot = mutation({
  args: {
    id: v.id("projects"),
    snapshot: v.string(),
  },
  handler: async (ctx, args) => {
    await ensureUser(ctx);
    await requireEdit(ctx, args.id);
    await ctx.db.patch(args.id, {
      snapshot: args.snapshot,
      updatedAt: Date.now(),
    });
  },
});

export const remove = mutation({
  args: { id: v.id("projects") },
  handler: async (ctx, args) => {
    await ensureUser(ctx);
    await requireOwner(ctx, args.id);
    await ctx.db.delete(args.id);
  },
});

/** Owner only: toggle whether anyone with the link can open the room. */
export const setShareLevel = mutation({
  args: {
    id: v.id("projects"),
    shareLevel: v.union(v.literal("private"), v.literal("anyone-with-link")),
  },
  handler: async (ctx, args) => {
    await ensureUser(ctx);
    await requireOwner(ctx, args.id);
    await ctx.db.patch(args.id, { shareLevel: args.shareLevel });
  },
});