import { v } from "convex/values";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { getClerkUserId, ensureUser } from "./auth";

/**
 * File-storage + asset-metadata helpers that back the tldraw asset store.
 *
 * tldraw needs three operations to manage large assets (images, videos):
 *   - upload: generate a short-lived URL, POST the file, get a storage ID
 *   - resolve: turn a storage ID into a cacheable URL for rendering
 *   - remove:  delete a stored file
 *
 * Assets are stored in Convex File Storage (MVP), and each tldraw asset's
 * `src` holds a Convex `Id<"_storage">` string, resolved to a URL at render
 * time. Because some storage uploads happen before the file is actually
 * referenced by a persisted snapshot, and because `TLAssetStore.remove`
 * receives tldraw asset record ids (not storage ids), we keep an
 * `assetMetadata` table mapping `assetId` -> `storageId` so we can clean up.
 *
 * NOTE: these functions require authentication but do NOT scope the storage id
 * to a project. Treat the storage id as opaque per the MVP; tighten this when
 * sharing lands.
 */

async function requireUserForMutation(ctx: MutationCtx) {
  return await ensureUser(ctx);
}

async function requireUserForQuery(ctx: QueryCtx) {
  const userId = await getClerkUserId(ctx);
  if (userId === null) {
    throw new Error("Not authenticated");
  }
  return userId;
}

/** Step 1 of the upload flow: hand out a fresh short-lived upload URL. */
export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    await requireUserForMutation(ctx);
    return await ctx.storage.generateUploadUrl();
  },
});

/**
 * Record that a tldraw `assetId` maps to a Convex storage id within a project.
 * Call this on the client right after a successful POST upload, before the
 * snapshot (which carries the asset record) is saved.
 */
export const recordAsset = mutation({
  args: {
    projectId: v.id("projects"),
    assetId: v.string(),
    storageId: v.id("_storage"),
  },
  handler: async (ctx, args) => {
    await requireUserForMutation(ctx);

    const existing = await ctx.db
      .query("assetMetadata")
      .withIndex("by_asset", (q) => q.eq("assetId", args.assetId))
      .unique();
    if (existing) {
      // Same tldraw asset re-uploaded; drop the old file, keep one row.
      await ctx.storage.delete(existing.storageId);
      await ctx.db.patch(existing._id, { storageId: args.storageId });
      return;
    }
    await ctx.db.insert("assetMetadata", {
      assetId: args.assetId,
      projectId: args.projectId,
      storageId: args.storageId,
    });
  },
});

/** Delete stored files for a set of tldraw asset ids. */
export const removeAssetByIds = mutation({
  args: { assetIds: v.array(v.string()) },
  handler: async (ctx, args) => {
    await requireUserForMutation(ctx);
    for (const assetId of args.assetIds) {
      const row = await ctx.db
        .query("assetMetadata")
        .withIndex("by_asset", (q) => q.eq("assetId", assetId))
        .unique();
      if (row) {
        await ctx.storage.delete(row.storageId);
        await ctx.db.delete(row._id);
      }
    }
  },
});

/** Resolve a storage ID to a cacheable URL for the client. */
export const getAssetUrl = query({
  args: { storageId: v.id("_storage") },
  handler: async (ctx, args) => {
    await requireUserForQuery(ctx);
    return await ctx.storage.getUrl(args.storageId);
  },
});