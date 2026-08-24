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

  // Firecrawl screenshot jobs. A mutation schedules an internal action that
  // calls Firecrawl's /scrape endpoint with format: screenshot. The action runs
  // in the background; the client polls via the `list` query to see when the
  // screenshot is ready.
  projectScrapes: defineTable({
    projectId: v.id("projects"),
    url: v.string(),
    status: v.union(
      v.literal("scheduled"),
      v.literal("running"),
      v.literal("completed"),
      v.literal("failed")
    ),
    // The Firecrawl screenshot URL (expires after 24h). Populated on completion.
    screenshotUrl: v.optional(v.string()),
    // Convex storage ID of the persisted screenshot. Populated once the action
    // downloads the Firecrawl URL and stores it in Convex File Storage.
    storageId: v.optional(v.id("_storage")),
    // The page title extracted by Firecrawl.
    title: v.optional(v.string()),
    // Markdown content of the page (optional, for future use).
    markdown: v.optional(v.string()),
    // Error message if status is "failed".
    error: v.optional(v.string()),
    createdBy: v.string(),
    createdAt: v.number(),
  })
    .index("by_project", ["projectId"])
    .index("by_project_created", ["projectId", "createdAt"]),

  // Scrape permissions — a separate access list from `projectMembers`.
  // Grants a specific user (or email, for pending invites) the ability to
  // trigger Firecrawl screenshots for a project. The project owner always has
  // scrape permission implicitly; this table is for granting it to others
  // without giving them project edit access.
  scrapePermissions: defineTable({
    projectId: v.id("projects"),
    userId: v.string(),
    grantedBy: v.string(),
    grantedAt: v.number(),
  })
    .index("by_project", ["projectId"])
    .index("by_user", ["userId"])
    .index("by_project_user", ["projectId", "userId"]),

  // Pending requests from users who want scrape access but don't have it.
  // The project owner reviews these (approve/deny) — mirrors the
  // `pendingApprovals` flow for room creation.
  scrapePermissionRequests: defineTable({
    projectId: v.id("projects"),
    userId: v.string(),
    email: v.string(),
    name: v.string(),
    requestedAt: v.number(),
  })
    .index("by_project", ["projectId"])
    .index("by_user", ["userId"])
    .index("by_project_user", ["projectId", "userId"]),
});

export default schema;