import { useEffect, useRef, useState } from "react";
import { useConvexQuery, useConvexMutation } from "@convex-dev/react-query";
import { api } from "convex/_generated/api";
import type { Id } from "convex/_generated/dataModel";
import type { TLStore, TLRecord } from "tldraw";

/**
 * Realtime collaboration sync engine (Phase 4).
 *
 * Two directions:
 *  - **Push**: local user edits (source `user`, scope `document`) are batched
 *    into a `RecordsDiff`, debounced, and sent to `projectOps.push`. The server
 *    sequences them and rebases the stored snapshot.
 *  - **Pull**: we subscribe to `projectOps.since(cursor)` and apply any ops we
 *    haven't seen yet (excluding our own, matched by `clientId`) inside
 *    `store.mergeRemoteChanges`, then advance the cursor.
 *
 * ## Conflict handling (v1)
 * Last-write-wins per record. tldraw records are granular — two users moving
 * different shapes never conflict; editing the same shape is last-write-wins,
 * which is acceptable for small teams. No CRDT merge is performed.
 *
 * ## Why `CLIENT_ID` is a module constant (not sessionStorage)
 * Two browser windows/tabs in the same session must have *different* identities
 * so each applies the other's ops. Persisting the id in sessionStorage made two
 * windows share one identity and filter each other out — a sync loop. A module
 * constant is unique per page load. A reload produces a new id; old ops replay
 * as idempotent last-write-wins, which is safe.
 */
const CLIENT_ID = Math.random().toString(36).slice(2);

const PUSH_DEBOUNCE_MS = 500;

type RecordsDiff = {
  added: Record<string, TLRecord>;
  updated: Record<string, [TLRecord, TLRecord]>;
  removed: Record<string, TLRecord>;
};

/** Merge a new diff into an accumulating diff (added/updated keyed by id, removed as a set). */
function mergeDiff(acc: RecordsDiff, next: RecordsDiff): RecordsDiff {
  const added = { ...acc.added };
  const updated = { ...acc.updated };
  const removed = { ...acc.removed };

  for (const [id, record] of Object.entries(next.added)) {
    added[id] = record;
    delete removed[id];
  }
  for (const [id, tuple] of Object.entries(next.updated)) {
    // If the record was added this batch, just take the latest `.to`.
    if (added[id]) {
      added[id] = tuple[1];
    } else {
      updated[id] = tuple;
    }
    delete removed[id];
  }
  for (const [id, record] of Object.entries(next.removed)) {
    delete added[id];
    delete updated[id];
    removed[id] = record;
  }

  return { added, updated, removed };
}

function isEmptyDiff(diff: RecordsDiff): boolean {
  return (
    Object.keys(diff.added).length === 0 &&
    Object.keys(diff.updated).length === 0 &&
    Object.keys(diff.removed).length === 0
  );
}

/**
 * Wires up realtime sync for a store. Call once per project (store + projectId
 * are stable). Returns nothing; all wiring happens in effects.
 */
export function useProjectSync({
  store,
  projectId,
}: {
  store: TLStore | null;
  projectId: Id<"projects"> | null;
}) {
  const push = useConvexMutation(api.projectOps.push);

  // Pull: cursor of the last op we've applied.
  const [cursor, setCursor] = useState(0);
  const cursorRef = useRef(0);

  // Push: debounce timer + accumulated diff.
  const pushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const accDiffRef = useRef<RecordsDiff>({
    added: {},
    updated: {},
    removed: {},
  });

  // Keep the latest store/projectId in refs so listeners don't go stale.
  const storeRef = useRef(store);
  storeRef.current = store;
  const projectIdRef = useRef(projectId);
  projectIdRef.current = projectId;

  // ---- Push: listen for local user edits to document records ----
  useEffect(() => {
    if (!store || !projectId) return;

    const schedulePush = (entry: { changes: RecordsDiff }) => {
      if (isEmptyDiff(entry.changes)) return;

      // Accumulate over the debounce window so a burst of edits coalesces.
      accDiffRef.current = mergeDiff(accDiffRef.current, entry.changes);

      if (pushTimer.current) clearTimeout(pushTimer.current);
      pushTimer.current = setTimeout(async () => {
        const diff = accDiffRef.current;
        accDiffRef.current = { added: {}, updated: {}, removed: {} };
        if (isEmptyDiff(diff)) return;

        try {
          await push({
            projectId: projectIdRef.current!,
            clientId: CLIENT_ID,
            changes: JSON.stringify(diff),
          });
        } catch (err) {
          console.error("Failed to push project ops", err);
        }
      }, PUSH_DEBOUNCE_MS);
    };

    const unsubscribe = store.listen(schedulePush, {
      source: "user",
      scope: "document",
    });

    return () => {
      unsubscribe();
      if (pushTimer.current) clearTimeout(pushTimer.current);
    };
  }, [store, projectId, push]);

  // ---- Pull: subscribe to ops after our cursor ----
  const sinceResult = useConvexQuery(
    api.projectOps.since,
    projectId ? { projectId, cursor } : "skip"
  );

  // Apply remote ops and advance the cursor.
  useEffect(() => {
    if (!store || !projectId) return;
    if (!sinceResult) return;

    const { ops, lastSeq } = sinceResult;
    if (ops.length === 0) {
      // Nothing new; still keep cursor in sync with the server's lastSeq.
      if (lastSeq > cursorRef.current) {
        cursorRef.current = lastSeq;
        setCursor(lastSeq);
      }
      return;
    }

    const remoteOps = ops.filter((op) => op.clientId !== CLIENT_ID);
    if (remoteOps.length > 0) {
      store.mergeRemoteChanges(() => {
        for (const op of remoteOps) {
          let diff: RecordsDiff;
          try {
            diff = JSON.parse(op.changes) as RecordsDiff;
          } catch {
            continue;
          }
          const added = Object.values(diff.added ?? {});
          const updated = Object.values(diff.updated ?? {}).map((t) => t[1]);
          const removed = Object.keys(diff.removed ?? {});

          if (added.length > 0) store.put(added);
          if (updated.length > 0) store.put(updated);
          if (removed.length > 0) store.remove(removed as any);
        }
      });
    }

    // Advance the cursor past everything we've seen.
    if (lastSeq > cursorRef.current) {
      cursorRef.current = lastSeq;
      setCursor(lastSeq);
    }
  }, [store, projectId, sinceResult]);

  // Reset cursor when switching projects.
  useEffect(() => {
    cursorRef.current = 0;
    setCursor(0);
  }, [projectId]);
}