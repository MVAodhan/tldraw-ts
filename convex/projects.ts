import { v } from "convex/values";
import { query, mutation } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import {
  getRole,
  requireEdit,
  requireOwner,
  type Role,
} from "./access";
import { getClerkUserId, ensureUser } from "./auth";

export const create = mutation({
  args: {
    name: v.string(),
    description: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await ensureUser(ctx);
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
 * caller's role for that project.
 */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getClerkUserId(ctx);
    if (userId === null) {
      return [];
    }
    const owned = await ctx.db
      .query("projects")
      .withIndex("by_owner_updated", (q) => q.eq("ownerId", userId))
      .order("desc")
      .collect();

    const memberRows = await ctx.db
      .query("projectMembers")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();
    const memberProjects = await Promise.all(
      memberRows.map((row) => ctx.db.get(row.projectId))
    );

    // Dedupe: a project the user owns shouldn't also appear as a member row.
    const seen = new Set<Id<"projects">>();
    const projects = [];
    for (const p of owned) {
      seen.add(p._id);
      projects.push({ ...p, role: "owner" as Role });
    }
    for (const p of memberProjects) {
      if (p && !seen.has(p._id)) {
        seen.add(p._id);
        const row = memberRows.find((r) => r.projectId === p._id);
        projects.push({ ...p, role: (row?.role ?? "viewer") as Role });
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
    const userId = await getClerkUserId(ctx);
    if (userId === null) {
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