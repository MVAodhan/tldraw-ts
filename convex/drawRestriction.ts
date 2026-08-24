import type { QueryCtx, MutationCtx } from "./_generated/server";
import { isApprovedUser } from "./auth";

/**
 * Draw-only restriction.
 *
 * Unapproved users (not on the approved list and not admins) may only make
 * changes that touch `draw` shapes. This is enforced server-side on both the
 * realtime op-log (`projectOps.push`) and the snapshot save
 * (`projects.saveSnapshot`), so a malicious client can't bypass the UI.
 *
 * A diff is allowed if every added/updated/removed record is a draw shape
 * (or the change doesn't touch the document at all, e.g. is empty).
 *
 * Returns an error message when the change is not allowed, or `null` if OK.
 */
export async function validateDrawChanges(
  ctx: QueryCtx | MutationCtx,
  diff: {
    added?: Record<string, unknown>;
    updated?: Record<string, [unknown, unknown]>;
    removed?: Record<string, unknown>;
  }
): Promise<string | null> {
  if (await isApprovedUser(ctx)) {
    return null;
  }

  const isDraw = (record: unknown): boolean =>
    !!record &&
    typeof record === "object" &&
    (record as { type?: unknown }).type === "draw";

  for (const record of Object.values(diff.added ?? {})) {
    if (!isDraw(record)) {
      return "Not approved to make that change";
    }
  }
  for (const tuple of Object.values(diff.updated ?? {})) {
    // `updated` entries are [from, to] tuples; check both.
    if (!isDraw(tuple?.[0]) || !isDraw(tuple?.[1])) {
      return "Not approved to make that change";
    }
  }
  for (const record of Object.values(diff.removed ?? {})) {
    if (!isDraw(record)) {
      return "Not approved to make that change";
    }
  }
  return null;
}

/**
 * Draw-only restriction for a full document snapshot.
 *
 * A snapshot is allowed if it contains no non-draw shape records. Unapproved
 * users may only persist canvases containing draw shapes (and non-shape
 * records like assets/camera, which are safe).
 */
export async function validateDrawSnapshot(
  ctx: QueryCtx | MutationCtx,
  snapshot: string
): Promise<string | null> {
  if (await isApprovedUser(ctx)) {
    return null;
  }

  let parsed: {
    store?: Record<string, unknown>;
  } | null;
  try {
    parsed = JSON.parse(snapshot) as { store?: Record<string, unknown> } | null;
  } catch {
    return "Not approved to make that change";
  }

  const store = parsed?.store ?? {};
  for (const record of Object.values(store)) {
    if (
      record &&
      typeof record === "object" &&
      (record as { typeName?: string }).typeName === "shape" &&
      (record as { type?: unknown }).type !== "draw"
    ) {
      return "Not approved to make that change";
    }
  }
  return null;
}