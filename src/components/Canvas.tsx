import { Tldraw } from "tldraw";
import "tldraw/tldraw.css";
import type { StoredTldrawStore } from "@/lib/use-convex-tldraw-store";
import { Check, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Reusable full-bleed canvas for a room. Takes the store object produced by
 * `useConvexTldrawStore` and renders `<Tldraw>` once the store has loaded its
 * persisted snapshot, overlaying a small save-status badge.
 */
export function Canvas({ tldrawStore }: { tldrawStore: StoredTldrawStore }) {
  const { store, status, saveStatus } = tldrawStore;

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
      <Tldraw store={store} />
      <SaveStatusBadge saveStatus={saveStatus} />
    </div>
  );
}

function SaveStatusBadge({
  saveStatus,
}: {
  saveStatus: StoredTldrawStore["saveStatus"];
}) {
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