import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { authTables } from "@convex-dev/auth/server";

const schema = defineSchema({
  ...authTables,

  projects: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    description: v.optional(v.string()),
    // The tldraw snapshot (store) serialized as a JSON string.
    snapshot: v.optional(v.string()),
    updatedAt: v.number(),
  })
    .index("by_owner", ["ownerId"])
    .index("by_owner_updated", ["ownerId", "updatedAt"]),

  // Maps a tldraw asset id (e.g. "asset:...") to its Convex storage ID so we
  // can delete the underlying file when tldraw removes the asset.
  assetMetadata: defineTable({
    assetId: v.string(),
    projectId: v.id("projects"),
    storageId: v.id("_storage"),
  })
    .index("by_project", ["projectId"])
    .index("by_asset", ["assetId"]),

  // Op-log for realtime collaboration (Phase 4). Each row is a batch of tldraw
  // record changes pushed by one client, sequenced per project.
  projectOps: defineTable({
    projectId: v.id("projects"),
    // Serialized RecordsDiff: { added, updated, removed } where `updated` holds
    // [from, to] tuples and `removed` holds the removed records.
    changes: v.string(),
    clientId: v.string(),
    createdById: v.id("users"),
    seq: v.number(),
  })
    .index("by_project_seq", ["projectId", "seq"])
    .index("by_project", ["projectId"]),
});

export default schema;
