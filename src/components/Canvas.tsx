import { Tldraw } from "tldraw";
import "tldraw/tldraw.css";
import type { TLUiToolsContextType } from "tldraw";
import { useRef } from "react";
import type { Editor } from "tldraw";
import { useConvexQuery } from "@convex-dev/react-query";
import { api } from "convex/_generated/api";
import type { StoredTldrawStore } from "@/lib/use-convex-tldraw-store";
import { Check, Loader2, Eye, PenTool } from "lucide-react";
import { cn } from "@/lib/utils";
import { ImagePicker } from "./ImagePicker";
import type { Id } from "convex/_generated/dataModel";

/**
 * Reusable full-bleed canvas for a room. Renders `<Tldraw>` and captures the
 * editor instance via a ref so sibling components (like `ImagePicker`) can
 * access it without being `<Tldraw>` children.
 *
 * `role` controls read-only mode (viewers get a read-only canvas).
 * `drawOnly` restricts unapproved users to the draw tool only.
 */
export function Canvas({
  projectId,
  tldrawStore,
  role,
  drawOnly = false,
}: {
  projectId?: Id<"projects">;
  tldrawStore: StoredTldrawStore;
  role: string;
  drawOnly?: boolean;
}) {
  const { store, status, saveStatus } = tldrawStore;
  const isReadonly = role === "viewer";
  const editorRef = useRef<Editor | null>(null);
  const canScrape = useConvexQuery(
    api.scrapes.canScrapeQuery,
    typeof document !== "undefined" && projectId
      ? { projectId }
      : "skip"
  );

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

  const showImagePicker = !!projectId && !isReadonly && !drawOnly && canScrape;

  return (
    <div className="relative h-full w-full">
      <Tldraw
        store={store}
        licenseKey={import.meta.env.VITE_TLDRAW_LICENSE_KEY}
        overrides={
          drawOnly
            ? [
                {
                  tools(editor, tools) {
                    return restrictToDrawTools(editor, tools);
                  },
                },
              ]
            : undefined
        }
        onMount={(editor) => {
          editorRef.current = editor;
          if (isReadonly) {
            editor.updateInstanceState({ isReadonly: true });
          } else if (drawOnly) {
            editor.setCurrentTool("draw");
          }
        }}
      />
      {showImagePicker && (
        <ImagePicker projectId={projectId} editor={editorRef.current} />
      )}
      <SaveStatusBadge
        saveStatus={saveStatus}
        isReadonly={isReadonly}
        drawOnly={drawOnly}
      />
    </div>
  );
}

/**
 * Restrict the UI to only the draw tool (plus the hand tool for panning).
 */
function restrictToDrawTools(
  _editor: unknown,
  tools: TLUiToolsContextType
): TLUiToolsContextType {
  const only: TLUiToolsContextType = {};
  for (const key of ["draw", "hand"]) {
    if (tools[key]) {
      only[key] = tools[key];
    }
  }
  return only;
}

function SaveStatusBadge({
  saveStatus,
  isReadonly,
  drawOnly,
}: {
  saveStatus: StoredTldrawStore["saveStatus"];
  isReadonly: boolean;
  drawOnly: boolean;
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

  if (drawOnly) {
    return (
      <div className="pointer-events-none absolute bottom-4 left-1/2 z-10 -translate-x-1/2 rounded-full border border-amber-500/40 bg-card/90 px-3 py-1 text-xs font-medium text-amber-600 shadow-sm backdrop-blur">
        <span className="inline-flex items-center gap-1.5">
          <PenTool className="size-3" />
          Draw-only until approved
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