import { v } from "convex/values";
import { mutation, internalMutation, query, internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { ensureUser, getClerkIdentity } from "./auth";
import { requireOwner, requireAccess } from "./access";
import type { QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";

/**
 * Firecrawl screenshot integration.
 *
 * Flow:
 *  1. Client calls `schedule` mutation → inserts a `projectScrapes` row with
 *     status "scheduled", then schedules `runScrape` via `ctx.scheduler`.
 *  2. `runScrape` (internal action) → calls Firecrawl /scrape with
 *     `formats: [{ type: "screenshot", fullPage: true }]`, stores the result.
 *  3. Client subscribes via `list` query → sees status transition from
 *     "scheduled" → "running" → "completed" (or "failed").
 *
 * The client never waits on the action — the mutation returns immediately.
 */

const FIRECRAWL_API = "https://api.firecrawl.dev/v2/scrape";

/**
 * Whether the caller can trigger scrapes for a project.
 *
 * The project owner always has scrape permission implicitly. Others must have an
 * explicit `scrapePermissions` row (matched by Clerk ID, or by email for pending
 * invites).
 */
export async function canScrape(
  ctx: QueryCtx,
  projectId: Id<"projects">
): Promise<boolean> {
  const identity = await getClerkIdentity(ctx);
  const project = await ctx.db.get(projectId);
  if (!identity || !project) return false;
  if (project.ownerId === identity.clerkId) return true;

  const perm = await ctx.db
    .query("scrapePermissions")
    .withIndex("by_project_user", (q) =>
      q.eq("projectId", projectId).eq("userId", identity.clerkId)
    )
    .unique();
  if (perm) return true;
  if (identity.email) {
    const permByEmail = await ctx.db
      .query("scrapePermissions")
      .withIndex("by_project_user", (q) =>
        q.eq("projectId", projectId).eq("userId", identity.email)
      )
      .unique();
    if (permByEmail) return true;
  }
  return false;
}

/** Grant scrape permission for a user. Owner only. */
export const grantScrapePermission = mutation({
  args: {
    projectId: v.id("projects"),
    userId: v.string(),
  },
  handler: async (ctx, args) => {
    const identity = await ensureUser(ctx);
    await requireOwner(ctx, args.projectId);

    const existing = await ctx.db
      .query("scrapePermissions")
      .withIndex("by_project_user", (q) =>
        q.eq("projectId", args.projectId).eq("userId", args.userId)
      )
      .unique();
    if (existing) return existing._id;

    return await ctx.db.insert("scrapePermissions", {
      projectId: args.projectId,
      userId: args.userId,
      grantedBy: identity,
      grantedAt: Date.now(),
    });
  },
});

/** Revoke scrape permission for a user. Owner only. */
export const revokeScrapePermission = mutation({
  args: {
    projectId: v.id("projects"),
    userId: v.string(),
  },
  handler: async (ctx, args) => {
    await ensureUser(ctx);
    await requireOwner(ctx, args.projectId);
    const existing = await ctx.db
      .query("scrapePermissions")
      .withIndex("by_project_user", (q) =>
        q.eq("projectId", args.projectId).eq("userId", args.userId)
      )
      .unique();
    if (existing) await ctx.db.delete(existing._id);
  },
});

/** List all users granted scrape permission for a project, enriched with name/email. Owner only. */
export const listScrapePermissions = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    await requireOwner(ctx, args.projectId);
    const perms = await ctx.db
      .query("scrapePermissions")
      .withIndex("by_project", (q) => q.eq("projectId", args.projectId))
      .collect();

    // Enrich with name/email for display. A grant stored by email (pending
    // invite claimed via `ensureUser`) may have the email as userId.
    return await Promise.all(
      perms.map(async (perm) => {
        const isPending = perm.userId.includes("@");
        const user = isPending
          ? null
          : await ctx.db
              .query("users")
              .withIndex("by_clerkId", (q) => q.eq("clerkId", perm.userId))
              .first();
        return {
          userId: perm.userId,
          name: user?.name ?? (isPending ? perm.userId : "Unknown"),
          email: user?.email ?? (isPending ? perm.userId : ""),
        };
      })
    );
  },
});

/** Whether the caller can scrape a project. Exposed for the client to gate UI. */
export const canScrapeQuery = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    return await canScrape(ctx, args.projectId);
  },
});

/**
 * Request scrape access for a project. Any user who can view the project can
 * call this; the owner reviews it. Mirrors `admin.requestApproval`.
 */
export const requestScrapePermission = mutation({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    const identity = await getClerkIdentity(ctx);
    if (!identity) {
      throw new Error("Not authenticated");
    }
    // Must at least be able to see the project.
    const { project } = await requireAccess(ctx, args.projectId);
    // Owner already has permission — nothing to request.
    if (project.ownerId === identity.clerkId) {
      throw new Error("You already have scrape access");
    }
    if (await canScrape(ctx, args.projectId)) {
      throw new Error("You already have scrape access");
    }

    const existing = await ctx.db
      .query("scrapePermissionRequests")
      .withIndex("by_project_user", (q) =>
        q.eq("projectId", args.projectId).eq("userId", identity.clerkId)
      )
      .unique();
    if (existing) {
      throw new Error("You've already requested scrape access");
    }

    await ctx.db.insert("scrapePermissionRequests", {
      projectId: args.projectId,
      userId: identity.clerkId,
      email: identity.email,
      name: identity.name,
      requestedAt: Date.now(),
    });
  },
});

/** Whether the caller has a pending scrape-access request for a project. */
export const hasPendingScrapeRequest = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    const identity = await getClerkIdentity(ctx);
    if (!identity) {
      return false;
    }
    const row = await ctx.db
      .query("scrapePermissionRequests")
      .withIndex("by_project_user", (q) =>
        q.eq("projectId", args.projectId).eq("userId", identity.clerkId)
      )
      .unique();
    return !!row;
  },
});

/** List pending scrape-access requests for a project. Owner only. */
export const listScrapePermissionRequests = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    await requireOwner(ctx, args.projectId);
    return await ctx.db
      .query("scrapePermissionRequests")
      .withIndex("by_project", (q) => q.eq("projectId", args.projectId))
      .order("desc")
      .collect();
  },
});

/** Approve a scrape-access request. Owner only. */
export const approveScrapeRequest = mutation({
  args: {
    projectId: v.id("projects"),
    requestId: v.id("scrapePermissionRequests"),
  },
  handler: async (ctx, args) => {
    await requireOwner(ctx, args.projectId);
    const req = await ctx.db.get(args.requestId);
    if (!req || req.projectId !== args.projectId) {
      throw new Error("Request not found");
    }
    // Grant (idempotent).
    const existing = await ctx.db
      .query("scrapePermissions")
      .withIndex("by_project_user", (q) =>
        q.eq("projectId", args.projectId).eq("userId", req.userId)
      )
      .unique();
    if (!existing) {
      await ctx.db.insert("scrapePermissions", {
        projectId: args.projectId,
        userId: req.userId,
        grantedBy: req.userId,
        grantedAt: Date.now(),
      });
    }
    await ctx.db.delete(args.requestId);
  },
});

/** Deny a scrape-access request. Owner only. */
export const denyScrapeRequest = mutation({
  args: {
    projectId: v.id("projects"),
    requestId: v.id("scrapePermissionRequests"),
  },
  handler: async (ctx, args) => {
    await requireOwner(ctx, args.projectId);
    const req = await ctx.db.get(args.requestId);
    if (req && req.projectId === args.projectId) {
      await ctx.db.delete(args.requestId);
    }
  },
});

/** Schedule a Firecrawl screenshot for a project URL. */
export const schedule = mutation({
  args: {
    projectId: v.id("projects"),
    url: v.string(),
  },
  handler: async (ctx, args) => {
    const userId = await ensureUser(ctx);
    if (!(await canScrape(ctx, args.projectId))) {
      throw new Error("Not authorized to scrape this project");
    }

    // Basic URL validation.
    let parsed: URL;
    try {
      parsed = new URL(args.url);
    } catch {
      throw new Error("Invalid URL");
    }
    if (!["http:", "https:"].includes(parsed.protocol)) {
      throw new Error("URL must start with http:// or https://");
    }

    const scrapeId = await ctx.db.insert("projectScrapes", {
      projectId: args.projectId,
      url: args.url,
      status: "scheduled",
      createdBy: userId,
      createdAt: Date.now(),
    });

    // Schedule the action to run immediately (0ms delay).
    await ctx.scheduler.runAfter(0, internal.scrapes.runScrape, {
      scrapeId,
      url: args.url,
    });

    return scrapeId;
  },
});

/** Internal action: calls Firecrawl, stores the result. */
export const runScrape = internalAction({
  args: {
    scrapeId: v.id("projectScrapes"),
    url: v.string(),
  },
  handler: async (ctx, args) => {
    const apiKey = process.env.FIRECRAWL_API_KEY;
    if (!apiKey) {
      await ctx.runMutation(internal.scrapes.markFailed, {
        scrapeId: args.scrapeId,
        error: "FIRECRAWL_API_KEY not configured",
      });
      return;
    }

    // Mark as running so the client can show a spinner.
    await ctx.runMutation(internal.scrapes.markRunning, {
      scrapeId: args.scrapeId,
    });

    try {
      const response = await fetch(FIRECRAWL_API, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          url: args.url,
          formats: [
            { type: "screenshot", fullPage: true, quality: 80 },
            "markdown",
          ],
          onlyMainContent: true,
          waitFor: 1000,
          timeout: 30000,
        }),
      });

      if (!response.ok) {
        const body = await response.text();
        throw new Error(`Firecrawl API error ${response.status}: ${body}`);
      }

      const data = (await response.json()) as {
        success?: boolean;
        data?: {
          screenshot?: string;
          markdown?: string;
          metadata?: { title?: string; ogTitle?: string };
        };
        error?: string;
      };

      if (!data.success || data.error) {
        throw new Error(data.error ?? "Firecrawl returned unsuccessful response");
      }

      const screenshotUrl = data.data?.screenshot ?? null;
      const markdown = data.data?.markdown ?? null;
      const title =
        data.data?.metadata?.ogTitle ??
        data.data?.metadata?.title ??
        null;

      if (!screenshotUrl) {
        throw new Error("Firecrawl did not return a screenshot URL");
      }

      // Download the screenshot and persist it in Convex File Storage so it
      // doesn't expire after Firecrawl's 24h URL lifetime.
      const imageResponse = await fetch(screenshotUrl);
      if (!imageResponse.ok) {
        throw new Error(
          `Failed to download screenshot (${imageResponse.status})`
        );
      }
      const blob = await imageResponse.blob();
      const storageId = await ctx.storage.store(blob);

      await ctx.runMutation(internal.scrapes.markCompleted, {
        scrapeId: args.scrapeId,
        screenshotUrl,
        storageId,
        title,
        markdown,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Unknown error during scrape";
      await ctx.runMutation(internal.scrapes.markFailed, {
        scrapeId: args.scrapeId,
        error: message,
      });
    }
  },
});

// --- Internal mutations called by the action to update status ---

export const markRunning = internalMutation({
  args: { scrapeId: v.id("projectScrapes") },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.scrapeId, { status: "running" });
  },
});

export const markCompleted = internalMutation({
  args: {
    scrapeId: v.id("projectScrapes"),
    screenshotUrl: v.string(),
    storageId: v.id("_storage"),
    title: v.union(v.string(), v.null()),
    markdown: v.union(v.string(), v.null()),
  },
  handler: async (ctx, args) => {
    const patch: Record<string, unknown> = {
      status: "completed",
      screenshotUrl: args.screenshotUrl,
      storageId: args.storageId,
    };
    if (args.title) patch.title = args.title;
    if (args.markdown) patch.markdown = args.markdown;
    await ctx.db.patch(args.scrapeId, patch);
  },
});

export const markFailed = internalMutation({
  args: {
    scrapeId: v.id("projectScrapes"),
    error: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.scrapeId, {
      status: "failed",
      error: args.error,
    });
  },
});

// --- Queries for the client ---

/** List scrapes for a project, newest first. Resolves storage URLs for display. */
export const list = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    if (!(await canScrape(ctx, args.projectId))) {
      return [];
    }
    const scrapes = await ctx.db
      .query("projectScrapes")
      .withIndex("by_project_created", (q) =>
        q.eq("projectId", args.projectId)
      )
      .order("desc")
      .take(50);

    // Resolve each stored screenshot to a cacheable URL.
    return await Promise.all(
      scrapes.map(async (scrape) => {
        let storageUrl: string | null = null;
        if (scrape.storageId) {
          storageUrl = await ctx.storage.getUrl(scrape.storageId);
        }
        return { ...scrape, storageUrl };
      })
    );
  },
});

/** Get a single scrape by ID. */
export const get = query({
  args: { scrapeId: v.id("projectScrapes") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.scrapeId);
  },
});