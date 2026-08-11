import type { ConvexReactClient } from "convex/react";
import { api } from "convex/_generated/api";
import type { Id } from "convex/_generated/dataModel";
import type { TLAssetStore } from "tldraw";

/**
 * A tldraw `TLAssetStore` backed by Convex File Storage (MVP).
 *
 * Large tldraw assets (images, videos) are stored in Convex storage rather than
 * as base64 data URLs, so document snapshots stay small.
 *
 * tldraw requires an asset's `src` to be a valid URL (protocols `http:`,
 * `https:`, `data:`, or `asset:`). We store the Convex storage id as
 * `asset:<storageId>` — the same convention tldraw's own local asset store
 * uses — and `resolve` strips the `asset:` prefix and returns a real Convex
 * file URL. See `@tldraw/editor`'s `useLocalStore` for the canonical pattern.
 *
 * ## Swapping out storage later
 * The original plan called for a self-hosted bucket via `rustfsAssetStore`.
 * At that point, replace `upload`/`resolve`/`remove` here with the rustfs
 * implementations and delete `convex/assets.ts` — nothing else in the app
 * depends on Convex storage specifically. `TLAssetStore` is the seam:
 * `src/lib/use-convex-tldraw-store.ts` just passes an `assets` config to
 * `createTLStore`.
 *
 * Security note: Convex-generated file URLs are bearer URLs — anyone with a URL
 * can fetch the file. `resolve` here calls `getAssetUrl` (auth-gated) to hand
 * the URL to the current user; deleting the file revokes shared URLs. Fine for
 * a private MVP. If you need per-request authz, serve bytes via an HTTP action.
 */
export function createConvexAssetStore(
  convex: ConvexReactClient,
  projectId: Id<"projects">
): TLAssetStore {
  return {
    async upload(asset, file, abortSignal) {
      // Step 1: get a short-lived upload URL (auth-gated mutation).
      const uploadUrl = await convex.mutation(api.assets.generateUploadUrl);

      // Step 2: POST the file body to the URL to claim a storage ID.
      const response = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file,
        signal: abortSignal,
      });
      if (!response.ok) {
        throw new Error(`Upload failed with status ${response.status}`);
      }
      const { storageId } = (await response.json()) as { storageId: string };

      // Step 3: record the tldraw assetId -> storageId mapping so we can delete
      // the file later.
      await convex.mutation(api.assets.recordAsset, {
        projectId,
        // tldraw gives `asset.id` as a RecordId like "asset:xxxx".
        assetId: String(asset.id),
        storageId: storageId as any,
      });

      // Return a valid tldraw `src` (the `asset:` protocol) that encodes the
      // storage id; `resolve` below turns it into a real URL.
      return { src: `asset:${storageId}` };
    },

    async resolve(asset) {
      const src = asset.props.src as string | null;
      if (!src) return null;

      // Only `asset:`-prefixed srcs are Convex storage ids (set in `upload`).
      // Real URLs (http/https/data) and bookmark assets pass through untouched.
      if (!src.startsWith("asset:")) {
        return src;
      }

      const storageId = src.slice("asset:".length);

      // Turns the Id<"_storage"> into a cacheable HTTPS URL (auth-gated query).
      const url = await convex.query(api.assets.getAssetUrl, {
        storageId: storageId as any,
      });
      return url;
    },

    async remove(assetIds) {
      await convex.mutation(api.assets.removeAssetByIds, {
        assetIds: assetIds.map((id) => String(id)),
      });
    },
  };
}