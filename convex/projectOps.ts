import { v } from "convex/values";
import { mutation, query, type MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { getAuthUserId } from "@convex-dev/auth/server";

/**
 * Realtime collaboration op-log (Phase 4).
 *
 * Each client pushes batches of tldraw record changes (`RecordsDiff`) to this
 * table, sequenced per project via `seq`. Other clients subscribe with
 * `since(cursor)` and apply the ops they haven't seen yet.
 *
 * `changes` is a JSON string of a tldraw `RecordsDiff`:
 *   { added: { id: record }, updated: { id: [from, to] }, removed: { id: record } }
 * We store it as a string because Convex values have a size limit and records
 * are arbitrary JSON.
 *
 * The `push` mutation also rebases the project's stored `snapshot` by applying
 * the same changes server-side, so a brand-new joiner (who loads the snapshot,
 * not the op log) sees the current state.
 */

const MAX_OPS = 200;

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

/** Apply a serialized RecordsDiff to a serialized tldraw document snapshot. */
function applyDiffToSnapshot(
  snapshot: { schema?: unknown; store?: Record<string, unknown> } | null,
  diff: {
    added?: Record<string, unknown>;
    updated?: Record<string, [unknown, unknown]>;
    removed?: Record<string, unknown>;
  }
): { schema?: unknown; store: Record<string, unknown> } {
  const store = snapshot?.store ?? {};

  for (const [id, record] of Object.entries(diff.added ?? {})) {
    store[id] = record;
  }
  for (const [id, tuple] of Object.entries(diff.updated ?? {})) {
    // `updated` entries are [from, to] tuples; take the `.to` record.
    store[id] = tuple[1];
  }
  for (const id of Object.keys(diff.removed ?? {})) {
    delete store[id];
  }

  return { schema: snapshot?.schema, store };
}

export const push = mutation({
  args: {
    projectId: v.id("projects"),
    // Serialized RecordsDiff as a JSON string.
    changes: v.string(),
    clientId: v.string(),
  },
  handler: async (ctx, args) => {
    const { project } = await requireOwner(ctx, args.projectId);

    // Parse the diff once; if it's malformed, reject rather than corrupt state.
    let diff: {
      added?: Record<string, unknown>;
      updated?: Record<string, [unknown, unknown]>;
      removed?: Record<string, unknown>;
    };
    try {
      diff = JSON.parse(args.changes);
    } catch {
      throw new Error("Invalid changes payload");
    }

    // Assign the next seq for this project.
    const lastOp = await ctx.db
      .query("projectOps")
      .withIndex("by_project_seq", (q) => q.eq("projectId", args.projectId))
      .order("desc")
      .first();
    const seq = (lastOp?.seq ?? 0) + 1;

    // Rebase the stored snapshot so new joiners get current state.
    const currentSnapshot = project.snapshot
      ? (JSON.parse(project.snapshot) as {
          schema?: unknown;
          store?: Record<string, unknown>;
        } | null)
      : null;
    const rebased = applyDiffToSnapshot(currentSnapshot, diff);
    await ctx.db.patch(args.projectId, {
      snapshot: JSON.stringify(rebased),
      updatedAt: Date.now(),
    });

    // Append the op.
    await ctx.db.insert("projectOps", {
      projectId: args.projectId,
      changes: args.changes,
      clientId: args.clientId,
      createdById: project.ownerId,
      seq,
    });

    // Prune old ops (keep the most recent MAX_OPS).
    const oldOps = await ctx.db
      .query("projectOps")
      .withIndex("by_project_seq", (q) => q.eq("projectId", args.projectId))
      .order("asc")
      .take(MAX_OPS + 1);
    if (oldOps.length > MAX_OPS) {
      const toDelete = oldOps.slice(0, oldOps.length - MAX_OPS);
      await Promise.all(toDelete.map((op) => ctx.db.delete(op._id)));
    }

    return seq;
  },
});

export const since = query({
  args: {
    projectId: v.id("projects"),
    cursor: v.number(),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) {
      return { ops: [], lastSeq: args.cursor };
    }
    const project = await ctx.db.get(args.projectId);
    if (!project || project.ownerId !== userId) {
      return { ops: [], lastSeq: args.cursor };
    }

    const ops = await ctx.db
      .query("projectOps")
      .withIndex("by_project_seq", (q) =>
        q.eq("projectId", args.projectId).gt("seq", args.cursor)
      )
      .order("asc")
      .collect();

    const lastSeq = ops.length > 0 ? ops[ops.length - 1].seq : args.cursor;

    return {
      ops: ops.map((op) => ({
        seq: op.seq,
        clientId: op.clientId,
        changes: op.changes,
      })),
      lastSeq,
    };
  },
});