import { useState } from "react";
import type { Editor } from "tldraw";
import { useConvexQuery } from "@convex-dev/react-query";
import { api } from "convex/_generated/api";
import type { Doc, Id } from "convex/_generated/dataModel";
import { Image as ImageIcon, Check, Loader2, X } from "lucide-react";

/** Scrape row as returned by `api.scrapes.list` (enriched with `storageUrl`). */
type ScrapeRow = Doc<"projectScrapes"> & {
  storageUrl?: string | null;
};

/** Load an image to get its natural pixel dimensions. */
function getImageDimensions(src: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => reject(new Error("Image failed to load"));
    img.src = src;
  });
}

/**
 * Panel that lets users pick a screenshot (captured via the project's scrape
 * flow) and insert it onto the tldraw canvas as an image shape.
 *
 * Rendered as a sibling of `<Tldraw>` — receives the editor instance via prop
 * from `Canvas` (captured in `onMount`). Absolute positioning comes from
 * tldraw's CSS — this component provides the panel UI.
 *
 * How the insertion works:
 *  1. Resolve `storageId` -> URL up-front (the Convex asset store's `resolve`
 *     would do this lazily, but doing it here means the asset never needs
 *     the `asset:` round-trip).
 *  2. Measure the image via an HTML Image element so the shape's w/h match
 *     the screenshot's aspect ratio.
 *  3. Create the asset + shape inside `editor.run` so it lands as one synced op.
 */
export function ImagePicker({
  projectId,
  editor,
}: {
  projectId: Id<"projects">;
  editor: Editor | null;
}) {
  const [open, setOpen] = useState(false);
  const [inserting, setInserting] = useState<string | null>(null);

  const scrapes = useConvexQuery(
    api.scrapes.list,
    typeof document !== "undefined" ? { projectId } : "skip"
  );

  const completed = (scrapes ?? []).filter(
    (s) => s.status === "completed" && (s.storageUrl ?? s.screenshotUrl)
  );

  const insertImage = async (scrape: ScrapeRow) => {
    if (!editor) {
      console.warn("Editor not available yet");
      return;
    }
    const src = scrape.storageUrl ?? scrape.screenshotUrl;
    if (!src) return;

    setInserting(scrape._id);
    try {
      // Measure natural dimensions (full-page screenshots are usually 1280+
      // wide, so we cap width and let height scale).
      const { w, h } = await getImageDimensions(src);
      const maxW = 1000;
      const scale = w > maxW ? maxW / w : 1;
      const width = Math.round(w * scale);
      const height = Math.round(h * scale);

      const assetId = `asset:${Math.random().toString(36).slice(2)}` as any;
      const shapeId = `shape:${Math.random().toString(36).slice(2)}` as any;
      const viewport = editor.getViewportPageBounds();

      editor.run(() => {
        const asset = {
          id: assetId,
          type: "image" as const,
          typeName: "asset" as const,
          meta: {},
          props: {
            name: scrape.title ?? scrape.url,
            src,
            w: width,
            h: height,
            mimeType: "image/png",
            isAnimated: false,
          },
        };
        editor.createAssets([asset]);

        const shape = {
          id: shapeId,
          type: "image" as const,
          x: viewport.x + viewport.w / 2 - width / 2,
          y: viewport.y + viewport.h / 2 - height / 2,
          rotation: 0,
          isLocked: false,
          opacity: 1,
          props: {
            w: width,
            h: height,
            assetId,
            playing: true,
            url: scrape.url,
            crop: null,
            flipX: false,
            flipY: false,
            altText: scrape.title ?? scrape.url,
          },
        };
        editor.createShape(shape);
      });

      setOpen(false);
    } catch (err) {
      console.error("Failed to insert image", err);
    } finally {
      setInserting(null);
    }
  };

  return (
    <>
      {/* Trigger button — sits in the top-right of the canvas */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Insert scraped screenshot"
        style={{
          position: "absolute",
          bottom: 8,
          right: 8,
          zIndex: 300,
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          padding: "6px 10px",
          borderRadius: 8,
          border: "1px solid var(--tl-color-border, #d4d4d8)",
          background: "var(--tl-color-panel, #ffffff)",
          color: "inherit",
          fontSize: 12,
          fontWeight: 500,
          cursor: "pointer",
          boxShadow: "0 1px 2px rgba(0,0,0,0.08)",
        }}
      >
        <ImageIcon size={14} />
        Insert screenshot
      </button>

      {open && (
        <div
          style={{
            position: "absolute",
            bottom: 48,
            right: 8,
            zIndex: 300,
            width: 320,
            maxHeight: 420,
            display: "flex",
            flexDirection: "column",
            borderRadius: 12,
            border: "1px solid var(--tl-color-border, #d4d4d8)",
            background: "var(--tl-color-panel, #ffffff)",
            boxShadow: "0 8px 24px rgba(0,0,0,0.12)",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "8px 12px",
              borderBottom: "1px solid var(--tl-color-border, #d4d4d8)",
            }}
          >
            <span style={{ fontSize: 12, fontWeight: 600 }}>Scraped screenshots</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close"
              style={{
                background: "none",
                border: "none",
                cursor: "pointer",
                padding: 2,
                color: "inherit",
                opacity: 0.5,
              }}
            >
              <X size={14} />
            </button>
          </div>

          <div style={{ overflowY: "auto", padding: 8 }}>
            {scrapes === undefined ? (
              <Empty>Loading…</Empty>
            ) : completed.length === 0 ? (
              <Empty>No screenshots yet. Visit the scrape page to capture one.</Empty>
            ) : (
              completed.map((scrape) => {
                const src = scrape.storageUrl ?? scrape.screenshotUrl!;
                return (
                  <button
                    key={scrape._id}
                    type="button"
                    disabled={inserting === scrape._id}
                    onClick={() => insertImage(scrape)}
                    style={{
                      display: "block",
                      width: "100%",
                      textAlign: "left",
                      border: "1px solid transparent",
                      borderRadius: 8,
                      background: "none",
                      cursor: "pointer",
                      padding: 8,
                      opacity: inserting === scrape._id ? 0.6 : 1,
                    }}
                  >
                    <img
                      src={src}
                      alt={scrape.title ?? scrape.url}
                      style={{
                        width: "100%",
                        borderRadius: 4,
                        maxHeight: 140,
                        objectFit: "cover",
                        display: "block",
                        border: "1px solid var(--tl-color-border, #d4d4d8)",
                      }}
                    />
                    <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                      {inserting === scrape._id ? (
                        <Loader2 size={12} className="animate-spin" />
                      ) : (
                        <Check size={12} />
                      )}
                      <div style={{ minWidth: 0 }}>
                        <p
                          style={{
                            margin: 0,
                            fontSize: 12,
                            fontWeight: 600,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {scrape.title ?? "Untitled"}
                        </p>
                        <p
                          style={{
                            margin: 0,
                            fontSize: 11,
                            opacity: 0.6,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {new URL(scrape.url).hostname}
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        padding: "24px 8px",
        textAlign: "center",
        fontSize: 12,
        opacity: 0.6,
      }}
    >
      {children}
    </div>
  );
}