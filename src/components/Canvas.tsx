import { Tldraw } from "tldraw";
import "tldraw/tldraw.css";
import type { StoredTldrawStore } from "@/lib/use-convex-tldraw-store";
import { Check, Loader2, Eye } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Reusable full-bleed canvas for a room. Takes the store object produced by
 * `useConvexTldrawStore` and renders `<Tldraw>` once the store has loaded its
 * persisted snapshot, overlaying a small save-status badge.
 *
 * Phase 5: `role` controls read-only mode. Viewers get a read-only canvas (via
 * `editor.updateInstanceState({ isReadonly: true })` in `onMount`, since tldraw
 * 5 removed the `readOnly` prop) and no share controls.
 */
export function Canvas({
  tldrawStore,
  role,
}: {
  tldrawStore: StoredTldrawStore;
  role: string;
}) {
  const { store, status, saveStatus } = tldrawStore;
  const isReadonly = role === "viewer";

  if (status !== "ready") {
    return (
      <div className="flex h-full w-full items-center justify-center bg-background">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          Loading canvas…
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full">
      <Tldraw
        store={store}
        licenseKey={import.meta.env.VITE_TLDRAW_LICENSE_KEY}
        onMount={(editor) => {
          if (isReadonly) {
            editor.updateInstanceState({ isReadonly: true });
          }
        }}
      />
      <SaveStatusBadge saveStatus={saveStatus} isReadonly={isReadonly} />
    </div>
  );
}

function SaveStatusBadge({
  saveStatus,
  isReadonly,
}: {
  saveStatus: StoredTldrawStore["saveStatus"];
  isReadonly: boolean;
}) {
  if (isReadonly) {
    return (
      <div className="pointer-events-none absolute bottom-4 left-1/2 z-10 -translate-x-1/2 rounded-full border border-border bg-card/90 px-3 py-1 text-xs font-medium text-muted-foreground shadow-sm backdrop-blur">
        <span className="inline-flex items-center gap-1.5">
          <Eye className="size-3" />
          Read-only
        </span>
      </div>
    );
  }

  if (saveStatus === "idle") return null;

  return (
    <div
      className={cn(
        "pointer-events-none absolute bottom-4 left-1/2 z-10 -translate-x-1/2 rounded-full border px-3 py-1 text-xs font-medium shadow-sm transition-opacity",
        saveStatus === "error"
          ? "border-destructive/40 bg-destructive/10 text-destructive"
          : "border-border bg-card/90 text-muted-foreground backdrop-blur"
      )}
    >
      {saveStatus === "error" ? (
        "Save failed"
      ) : saveStatus === "saving" ? (
        <span className="inline-flex items-center gap-1.5">
          <Loader2 className="size-3 animate-spin" />
          Saving…
        </span>
      ) : (
        <span className="inline-flex items-center gap-1.5">
          <Check className="size-3 text-emerald-500" />
          Saved
        </span>
      )}
    </div>
  );
}