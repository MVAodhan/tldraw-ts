import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

const schema = defineSchema({
  // Users table — stores Clerk user IDs and their profile data.
  // Populated on first access via `getClerkUserId()` in `convex/auth.ts`.
  users: defineTable({
    clerkId: v.string(),
    email: v.string(),
    name: v.string(),
  })
    .index("by_clerkId", ["clerkId"])
    .index("email", ["email"]),

  // Access control: the allowlist of emails allowed to create rooms.
  // Managed by admins via the /admin page. Keeps usage within the free tier.
  approvedEmails: defineTable({
    email: v.string(),
  }).index("by_email", ["email"]),

  // Access control: users who have requested approval to create rooms.
  // Admins approve/deny these via the /admin page.
  pendingApprovals: defineTable({
    email: v.string(),
    name: v.string(),
    requestedAt: v.number(),
  }).index("by_email", ["email"]),

  projects: defineTable({
    ownerId: v.string(),
    name: v.string(),
    description: v.optional(v.string()),
    // The tldraw snapshot (store) serialized as a JSON string.
    snapshot: v.optional(v.string()),
    updatedAt: v.number(),
    // Phase 5: who can open the room without an explicit membership.
    // "private" (default) = only owner + invited members; "anyone-with-link"
    // = anyone with the link can open it as a viewer. Optional so pre-existing
    // projects (created before Phase 5) validate; missing = "private".
    shareLevel: v.optional(
      v.union(v.literal("private"), v.literal("anyone-with-link"))
    ),
  })
    .index("by_owner", ["ownerId"])
    .index("by_owner_updated", ["ownerId", "updatedAt"]),

  // Phase 5: explicit collaborators on a project, with a role.
  // The owner is implicit (via `projects.ownerId`) and not stored here.
  projectMembers: defineTable({
    projectId: v.id("projects"),
    userId: v.string(),
    role: v.union(v.literal("editor"), v.literal("viewer")),
  })
    .index("by_project", ["projectId"])
    .index("by_user", ["userId"])
    .index("by_project_user", ["projectId", "userId"]),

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
    createdById: v.string(),
    seq: v.number(),
  })
    .index("by_project_seq", ["projectId", "seq"])
    .index("by_project", ["projectId"]),
});

export default schema;