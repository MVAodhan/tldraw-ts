import { v } from "convex/values";
import { query, mutation, type MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { getAuthUserId } from "@convex-dev/auth/server";

async function requireOwner(ctx: MutationCtx, projectId: Id<"projects">) {
  const userId = await getAuthUserId(ctx);
  if (userId === null) {
    throw new Error("Not authenticated");
  }
  const project = await ctx.db.get(projectId);
  if (!project) {
    throw new Error("Project not found");
  }
  if (project.ownerId !== userId) {
    throw new Error("Not authorized");
  }
  return { userId, project };
}

export const create = mutation({
  args: {
    name: v.string(),
    description: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) {
      throw new Error("Not authenticated");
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
    });
    return projectId;
  },
});

export const list = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) {
      return [];
    }
    const projects = await ctx.db
      .query("projects")
      .withIndex("by_owner_updated", (q) => q.eq("ownerId", userId))
      .order("desc")
      .collect();
    return projects;
  },
});

export const get = query({
  args: { id: v.id("projects") },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) {
      return null;
    }
    const project = await ctx.db.get(args.id);
    if (!project || project.ownerId !== userId) {
      return null;
    }
    return project;
  },
});

export const update = mutation({
  args: {
    id: v.id("projects"),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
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

export const saveSnapshot = mutation({
  args: {
    id: v.id("projects"),
    snapshot: v.string(),
  },
  handler: async (ctx, args) => {
    await requireOwner(ctx, args.id);
    await ctx.db.patch(args.id, {
      snapshot: args.snapshot,
      updatedAt: Date.now(),
    });
  },
});

export const remove = mutation({
  args: { id: v.id("projects") },
  handler: async (ctx, args) => {
    await requireOwner(ctx, args.id);
    await ctx.db.delete(args.id);
  },
});
