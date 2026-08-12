import { useEffect, useMemo, useRef, useState } from "react";
import { createTLStore, getSnapshot, loadSnapshot } from "tldraw";
import type {
  TLStore,
  TLStoreSnapshot,
  TLSessionStateSnapshot,
} from "tldraw";
import { useConvex } from "convex/react";
import { useConvexMutation } from "@convex-dev/react-query";
import { api } from "convex/_generated/api";
import type { Doc, Id } from "convex/_generated/dataModel";
import { createConvexAssetStore } from "./convex-asset-store";
import { useProjectSync } from "./convex/sync";

/**
 * The store object returned by `useConvexTldrawStore`, compatible with
 * `<Tldraw store={...} />` plus a `TldrawStoreStatus` subset used by the UI.
 *
 * - `status` is `'loading'` until a project exists; once the project loads we
 *   build the store and mark it ready. `Canvas` waits for `'ready'` before
 *   mounting `<Tldraw>`, so there is no loading/defer flicker.
 * - `saveStatus` drives the save indicator in the canvas top bar.
 */
export type StoredTldrawStore = {
  store: TLStore;
  status: "loading" | "ready";
  saveStatus: "idle" | "saving" | "saved" | "error";
};

const SAVE_DEBOUNCE_MS = 1500;
const SAVED_INDICATOR_MS = 2000;

function sessionStorageKey(projectId: string) {
  return `tldraw:session:${projectId}`;
}

/**
 * Creates a tldraw store for a project and wires up Phase-3 persistence:
 *
 *  - Creates the store with a Convex-File-Storage-backed asset store.
 *  - Loads the persisted `document` snapshot from the project row, plus the
 *    per-user `session` (camera/page) from `localStorage`, exactly once per
 *    project id.
 *  - Debounced save: user edits to document records are saved to Convex
 *    (`projects.saveSnapshot`) after an idle window. Only `.document` is sent.
 *  - Session persistence: user `session` changes are written to `localStorage`
 *    keyed by project id (never sent to Convex).
 *
 * Pass `null`/`undefined` until the project is ready.
 *
 * The store is deliberately keyed on `project?._id` (not the whole project
 * object, and not `project.snapshot`). `projects.get` returns a fresh object
 * reference after every save; rebuilding the store (or reloading the snapshot)
 * on those updates would wipe in-progress edits, abort in-flight asset uploads,
 * and cause the canvas to flicker.
 */
export function useConvexTldrawStore(
  project: Doc<"projects"> | null | undefined
): StoredTldrawStore {
  const convex = useConvex();
  const saveSnapshot = useConvexMutation(api.projects.saveSnapshot);

  const [status, setStatus] = useState<StoredTldrawStore["status"]>(
    "loading"
  );
  const [saveStatus, setSaveStatus] = useState<
    StoredTldrawStore["saveStatus"]
  >("idle");

  const projectId: Id<"projects"> | undefined = project?._id;

  // Build the store once per project id. Creating a store here (no data yet) is
  // a cheap, side-effect-free operation, so it's fine to compute during render.
  const store = useMemo<TLStore | null>(() => {
    if (!projectId) return null;
    return createTLStore({
      assets: createConvexAssetStore(convex, projectId),
    });
  }, [convex, projectId]);

  // Realtime collaboration (Phase 4): push local edits + apply remote ops.
  useProjectSync({ store, projectId: projectId ?? null });

  // Load the persisted snapshot + session into the store exactly once per
  // project, then flip to `ready` so `Canvas` mounts <Tldraw> already loaded
  // (no empty-canvas flash). Guarded by a ref: our own saves produce a fresh
  // `project` object/snapshot on later renders, which must never reload/wipe
  // the live store, and React StrictMode's double-invoke is a no-op after the
  // first successful load.
  const loadedForRef = useRef<Id<"projects"> | null>(null);
  useEffect(() => {
    if (!store || !projectId) return;

    if (loadedForRef.current !== projectId) {
      loadedForRef.current = projectId;
      setStatus("loading");

      const loadedSnapshot: { document?: TLStoreSnapshot; session?: unknown } = {};

      // 1. Document snapshot from Convex (the `document` we persisted via
      //    `getSnapshot(store).document`).
      if (project?.snapshot) {
        try {
          loadedSnapshot.document = JSON.parse(
            project.snapshot
          ) as TLStoreSnapshot;
        } catch (err) {
          // A corrupt snapshot must not brick the editor — fall back to blank.
          console.error("Failed to parse saved project snapshot", err);
        }
      }

      // 2. Per-user session (camera/page) from localStorage.
      try {
        const sessionJson = localStorage.getItem(sessionStorageKey(projectId));
        if (sessionJson) {
          loadedSnapshot.session = JSON.parse(
            sessionJson
          ) as TLSessionStateSnapshot;
        }
      } catch (err) {
        console.error("Failed to parse saved tldraw session", err);
      }

      // The snapshot is built from opaque JSON, so the `session` cast is
      // deliberate; we hand it to loadSnapshot as a Partial<TLEditorSnapshot>.
      loadSnapshot(store, loadedSnapshot as never);
      setStatus("ready");
    }
  }, [store, projectId, project]);

  // Debounce + indicator timers, kept stable across renders.
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const indicatorTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Debounced save of the document snapshot to Convex.
  useEffect(() => {
    if (!store || !projectId) return;

    const scheduleSave = () => {
      setSaveStatus((prev) => (prev === "error" ? prev : "saving"));
      if (saveTimer.current) clearTimeout(saveTimer.current);

      saveTimer.current = setTimeout(async () => {
        try {
          const { document } = getSnapshot(store);
          await saveSnapshot({
            id: projectId,
            snapshot: JSON.stringify(document),
          });
          setSaveStatus("saved");
          if (indicatorTimer.current) clearTimeout(indicatorTimer.current);
          indicatorTimer.current = setTimeout(
            () => setSaveStatus("idle"),
            SAVED_INDICATOR_MS
          );
        } catch (err) {
          console.error("Failed to save project", err);
          setSaveStatus("error");
        }
      }, SAVE_DEBOUNCE_MS);
    };

    const unsubscribe = store.listen(scheduleSave, {
      source: "user",
      scope: "document",
    });

    return () => {
      unsubscribe();
      if (saveTimer.current) clearTimeout(saveTimer.current);
      if (indicatorTimer.current) clearTimeout(indicatorTimer.current);
    };
  }, [store, projectId, saveSnapshot]);

  // Persist the session (camera/page) to localStorage on session-scoped edits.
  useEffect(() => {
    if (!store || !projectId) return;

    const persistSession = () => {
      try {
        const { session } = getSnapshot(store);
        localStorage.setItem(
          sessionStorageKey(projectId),
          JSON.stringify(session)
        );
      } catch (err) {
        console.error("Failed to persist tldraw session", err);
      }
    };

    const unsubscribe = store.listen(persistSession, {
      source: "user",
      scope: "session",
    });

    return unsubscribe;
  }, [store, projectId]);

  return {
    store: store ?? (undefined as never),
    status,
    saveStatus,
  };
}