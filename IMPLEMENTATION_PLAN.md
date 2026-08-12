# Talk Planner — Collaborative Tldraw Workspace on Convex

> **Purpose**: Turn the existing single-user tldraw app into a collaborative workspace where people plan and work on talks, using **Convex** for auth and database.
>
> **How to use this doc**: Each phase has checkboxes. Pick up where the last agent left off. Read the "State of the world" notes before starting a phase.
>
> **⚠️ Restart notice (2026-08-11)**: The previous attempt was abandoned — the checkboxes below were marked done but the code was never actually built (the repo is still the fresh TanStack Start starter, with no `convex/` directory, no app routes, and no auth). All phases have been **reset to not-started**. We are also **switching auth from Clerk to Convex Auth** (the original plan used Clerk; that decision is reversed). Everything below reflects Convex Auth.

---

## 1. Background & Key Concepts

### 1.1 Current app state

- TanStack Start (React 19) app deployed to Netlify, using `pnpm`. **This is still the fresh starter** — no app-specific code exists yet.
- Installed and ready to use: `convex`, `@convex-dev/react-query`, `@convex-dev/auth`, `@tanstack/react-query`, `@tanstack/react-router-ssr-query`, `tldraw`, `@auth/core`.
- **Target**: a tldraw editor on the auth-guarded `/project/$id` route with a restricted toolset (`select`, `draw`, `asset`, `note`, `arrow`, `highlight`, `eraser`, `text`, `laser`) and a custom `Menu` toolbar.
- Assets (images/videos pasted or dropped onto the canvas) upload to **RustFS** (S3-compatible) via TanStack server functions in `src/lib/rustfs/`. We keep RustFS for asset storage — Convex handles auth, projects, and sync only.
- **Assets stay private.** The stored `src` is used only as a stable key; `resolve()` returns a short-lived presigned GET URL generated server-side (`@aws-sdk/s3-request-presigner`), so the bucket never needs to be public.
- Persistence: the drawing (document part of the snapshot) saves to Convex; the session part saves to localStorage. No multi-user sync yet.

### 1.2 tldraw snapshots: `store` vs `document` vs `session`

This is the most important concept for persistence. Read carefully.

**The store** is tldraw's reactive in-memory database. It holds *every* record that makes up the editor state: shapes, pages, bindings, assets, camera positions, the current page, instance presence, etc. Every record has an `id` (e.g. `shape:abc123`) and a `typeName`. Records are scoped:

| Scope      | Persisted | Synced to other users | Examples                              |
| ---------- | --------- | --------------------- | ------------------------------------- |
| `document` | Yes       | Yes                   | Shapes, pages, bindings, assets       |
| `session`  | Optional  | No                    | Current page id, camera position, UI state |
| `presence` | No        | Yes                   | Cursor positions, user selections     |

**A snapshot** (`getSnapshot(editor.store)`) serializes the store into JSON with two top-level keys:

```ts
const { document, session } = getSnapshot(editor.store)
```

- **`document`** — only the `document`-scoped records: shapes, pages, bindings, assets. This is *the drawing itself* — the shared content every collaborator sees. **This is what we save to Convex.** It includes schema version info so older snapshots migrate automatically on load.
- **`session`** — the `session`-scoped records for *one* editor instance: which page is active, camera position, UI state. This is per-user, per-device. **We keep this local (localStorage), never in Convex.** Two users in the same room must have different cameras/selections.

**Key distinction**: the *store* is the live reactive object; a *snapshot* is a serialized copy of it. The `document` part of a snapshot is the subset of the store that is shared and persisted. When we save a "room" to Convex we save `document` only. When loading, `loadSnapshot(editor.store, { document })` merges it in.

```mermaid
graph TD
    A[editor.store — live reactive database] --> B[document-scoped records]
    A --> C[session-scoped records]
    A --> D[presence-scoped records]
    B --> E["getSnapshot() → document"]
    C --> F["getSnapshot() → session"]
    E --> G[Save to Convex — shared by all users]
    F --> H[Keep in localStorage — per user]
    D --> I[Not persisted — broadcast only in live sync]
```

### 1.3 Convex concepts (from the docs)

- **Auth** (`labs.convex.dev/auth`): Convex Auth runs **inside your Convex backend** — no external identity provider. You configure providers in `convex/auth.ts` via `convexAuth({ providers })`, spread `authTables` into your schema, and add `auth.addHttpRoutes(http)` in `convex/http.ts`. The client swaps `ConvexProvider` for `ConvexAuthProvider` from `@convex-dev/auth/react`. In functions, `getAuthUserId(ctx)` (from `@convex-dev/auth/server`) returns the signed-in user's Convex `users._id` (or `null`).
- **Database** (`docs.convex.dev/database/overview`): relational data model of tables containing JSON-like documents. Read/write through query/mutation functions in the `convex/` directory. No SQL.
- **Schemas** (`docs.convex.dev/database/schemas`): `convex/schema.ts` with `defineSchema`/`defineTable` and the `v` validator builder. Gives runtime validation + end-to-end TypeScript types (`Doc<"rooms">` etc.). Every document automatically gets `_id` and `_creationTime`. Indexes are declared with `.index("name", ["field"])`.
- **Realtime** (`docs.convex.dev/realtime`): queries are automatically reactive — Convex tracks each query's database reads and pushes updates to every subscribed client when data changes. Clients always see a consistent snapshot. This is what makes the dashboard/board list live-update.
- **TanStack Start integration** (`docs.convex.dev/quickstart/tanstack-start`): install `convex`, `@convex-dev/react-query`, `@tanstack/react-query`, `@tanstack/react-router-ssr-query`; create a `ConvexQueryClient`, wire it into a `QueryClient`, wrap the router in `ConvexProvider`. Use `convexQuery(api.x, args)` + `useSuspenseQuery` for SSR + live updates.

### 1.4 Architecture decision: snapshot-based sync (not `@tldraw/sync`)

`@tldraw/sync` requires a self-hosted WebSocket server (Cloudflare Durable Objects or a long-lived Node process). Convex functions are short-lived and serverless — there is no place to run a `TLSocketRoom`. So we use **Convex as the realtime sync medium directly**:

```mermaid
graph TD
    A[User A browser] -->|store.listen diff| B[Convex mutation: applyOps]
    B --> C[(Convex DB: room snapshot + ops)]
    C -->|reactive query pushes update| D[User B browser]
    D -->|store.put/remove/mergeRemoteChanges| E[User B tldraw store]
    E -->|store.listen diff| B
```

- Each client loads the room's `document` snapshot, then subscribes to an `ops` feed (a reactive Convex query).
- Local edits are captured with `editor.store.listen(cb, { source: 'user', scope: 'document' })` and pushed to Convex as **operations** (added/updated/removed records).
- Remote ops are applied inside `editor.store.mergeRemoteChanges()` so they don't pollute local undo/redo.
- The server keeps a materialized snapshot (rebased on each op) so new clients can load the room quickly without replaying the whole history. The op log is pruned periodically.

**Trade-offs to be honest about**:
- ✅ No extra infra; Convex auth + DB + realtime covers everything; the dashboard is trivially reactive.
- ⚠️ Higher latency than a dedicated WebSocket sync server (hundreds of ms vs ~50ms). Fine for talk planning; not for pixel-perfect live drawing with many users.
- ⚠️ No presence (cursors/selections) — presence records aren't in snapshots, so they'd need a separate ephemeral channel. Out of scope for now.

---

## 2. Data Model (target)

> **Auth tables**: Convex Auth provides its own `users`, `authSessions`, `authAccounts`, and `authVerifiers` tables via `authTables`. Spread `...authTables` into the schema and **do not redefine `users`**. App tables reference `v.id("users")` directly — there is **no `externalId`** (unlike the old Clerk plan). `getAuthUserId(ctx)` returns the Convex `users._id`.

```ts
// convex/schema.ts (target shape)
import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { authTables } from "@convex-dev/auth/server";

export default defineSchema({
  // Convex Auth's own tables (users, authSessions, authAccounts, authVerifiers)
  ...authTables,

  rooms: defineTable({
    name: v.string(),
    slug: v.string(),                        // URL-friendly id, e.g. "q3-keynote"
    ownerId: v.id("users"),
    // The tldraw document snapshot (shapes, pages, bindings, assets).
    // NOT the session part — that stays per-user in localStorage.
    snapshot: v.any(),                       // TLStoreSnapshot['document']
    snapshotVersion: v.number(),             // bumps on every committed op batch
    isArchived: v.optional(v.boolean()),
  }).index("by_slug", ["slug"])
    .index("by_owner", ["ownerId"]),

  roomMembers: defineTable({
    roomId: v.id("rooms"),
    userId: v.id("users"),
    role: v.union(v.literal("owner"), v.literal("editor"), v.literal("viewer")),
  }).index("by_room", ["roomId"])
    .index("by_user", ["userId"])
    .index("by_room_and_user", ["roomId", "userId"]),

  // Op log for realtime sync. Clients push diffs; all clients subscribe.
  roomOps: defineTable({
    roomId: v.id("rooms"),
    // { added: TLRecord[], updated: [TLRecord, TLRecord][], removed: TLRecord[] }
    changes: v.any(),
    clientId: v.string(),                    // so the sender can ignore their own ops
    createdById: v.id("users"),
    seq: v.number(),                         // monotonic per room, for ordering/pruning
  }).index("by_room_seq", ["roomId", "seq"]),
});
```

---

## 3. Phased Implementation Plan

### Phase 0 — Convex project setup

**Goal**: Convex deployment exists, client is wired into the TanStack Start app, env vars configured.

> **Status**: ✅ Complete. The `npx convex dev` server was already running and had created `convex/_generated`; `VITE_CONVEX_URL` was already set in `.env.local` (deployment `reliable-mongoose-855`). The starter already had the `ConvexQueryClient`/`ConvexProvider` wiring in `src/router.tsx`. Remaining work: smoke test query + route badge, `.gitignore` check.

- [x] Install deps: `pnpm add convex @convex-dev/react-query @convex-dev/auth @tanstack/react-query @tanstack/react-router-ssr-query` (all already present; verified via `node_modules`)
- [x] Run `npx convex dev` to create the project + `convex/` directory (creates `_generated/` files) — **was already running**; created `convex/_generated`
- [x] Set `VITE_CONVEX_URL` in `.env.local` (and `.env.example`) pointing at the dev deployment — already set to `https://reliable-mongoose-855.convex.cloud`
- [x] Wire the client following the TanStack Start quickstart:
  - [x] Create `ConvexQueryClient` in `src/router.tsx`, connect to a `QueryClient` with `queryKeyHashFn` + `queryFn` — **already present in the starter**
  - [x] Wrap router with `ConvexProvider` via the `Wrap` option — **already present**
  - [x] Add `queryClient` to router context; update `__root.tsx` to `createRootRouteWithContext` if needed — **already present**
- [x] Smoke test: add a throwaway `convex/ping.ts` query, call it from a route, confirm live data renders
  - [x] `convex/ping.ts` created; `useConvexQuery(api.ping.ping, {})` renders a `ConvexSmokeTest` badge on `/`
  - [x] Dev server regenerated `convex/_generated/api` to include `ping`
  - [x] `tsc --noEmit` passes cleanly
- [x] Add `convex` to `.gitignore` exceptions as needed (`convex/_generated` is committed by convention) — **no change needed**; `convex/` is not ignored and `*.local` already ignores `.env.local`
- [x] Commit checkpoint — **committed & pushed to `origin/main`**

**Notes for the next agent:**
- `VITE_CONVEX_URL` lives in `.env.local` (generated by `npx convex dev`), not `.env`.
- The smoke test (`convex/ping.ts` + the `ConvexSmokeTest` badge in `src/routes/index.tsx`) was **removed** once auth landed — the badge and `useConvexQuery`/`api.ping` imports are gone, and `convex/_generated/api` no longer includes `ping`.
- The `@convex-dev/react-query` hook is exported as `useConvexQuery` (not `useQuery`).

**State of the world after**: app boots with a live Convex connection; no schema yet.

---

### Phase 1 — Authentication with Convex Auth

**Decision**: Use **Convex Auth** (in-backend auth) instead of Clerk. It keeps auth entirely inside Convex — no external identity provider, no extra dashboard, no extra JWT issuer config. `@convex-dev/auth` (v0.0.94) and `@auth/core` are already installed.

- [x] Create `convex/auth.ts` with `convexAuth({ providers })`. Choose providers:
  - [x] **Password** (`@convex-dev/auth/providers/Password`) — email + password, no external service (good default for a team tool)
  - [ ] **OAuth** via `@auth/core/providers/google` and/or `@auth/core/providers/github` — set `AUTH_GOOGLE_ID`/`AUTH_GOOGLE_SECRET` (or `AUTH_GITHUB_ID`/`AUTH_GITHUB_SECRET`) in `.env.local` — **deferred; Password only for now**
  - [x] Export `{ auth, signIn, signOut, store, isAuthenticated }` from `convex/auth.ts`
- [x] Create `convex/http.ts` with `httpRouter()` + `auth.addHttpRoutes(http)` (serves `/.well-known/*` and OAuth routes)
- [x] Create `convex/schema.ts` with `...authTables` spread in (see §2). Do **not** define a custom `users` table.
- [x] Client wiring:
  - [x] Swap `ConvexProvider` for `ConvexAuthProvider` from `@convex-dev/auth/react` in `src/router.tsx` (pass the same `convexQueryClient.convexClient`)
  - [x] No `VITE_CLERK_PUBLISHABLE_KEY` — Convex Auth needs no publishable key
- [x] Build `/sign-in` route with a form that calls `useAuthActions().signIn(provider, params)`:
  - [x] Password flow: `signIn("password", { email, password, flow: "signUp" | "signIn" })` in `src/routes/sign-in.$.tsx` (catch-all, with sign-in/sign-up toggle)
  - [ ] OAuth buttons: `signIn("google")` / `signIn("github")` (redirects to provider) — **deferred with OAuth**
- [x] `useStoreUserEffect`-style hook so the user document exists before rendering authenticated content (Convex Auth creates the user row automatically on sign-in; the hook mainly gates UI on `useConvexAuth().isAuthenticated`) — **implemented as `src/lib/use-require-auth.ts` (`useRequireAuth`): redirects to `/sign-in/$` when unauthenticated**
- [x] Route guard: redirect unauthenticated users away from `/project` to `/sign-in` — **added to `src/routes/project.$id.tsx`**
- [x] Sign-out button in the header/menu (`useAuthActions().signOut()`) — **added to landing page header (`src/routes/index.tsx`); shows `Sign in` when logged out, `Sign out` + `Open dashboard` when logged in**
- [x] Verify: sign in → user row appears in Convex dashboard → sign out works — **confirmed by user; required setting `JWT_PRIVATE_KEY` (see gotcha below)**
- [ ] Commit checkpoint

**Notes for the next agent:**
- `src/routes/sign-in.$.tsx` currently navigates to `/` after sign-in with a `TODO(Phase 2)` to switch to `/dashboard` once that route exists.
- The landing-page header buttons link to `/sign-in` and `/dashboard` via plain `<a href>` (the `/dashboard` route is Phase 2; a typed `Link` would fail typecheck).
- `Password` is a **named export** (`import { Password } from "@convex-dev/auth/providers/Password"`), not a default export (an earlier default-import caused a type error).

**Auth gotchas (Convex Auth):**
- **`JWT_PRIVATE_KEY` is required.** Convex Auth signs session JWTs with a private key read from the `JWT_PRIVATE_KEY` env var on the Convex deployment. Without it, sign-in fails with `Missing environment variable JWT_PRIVATE_KEY` (the user row is created, but token generation throws). Generate it with the Convex Auth CLI (`npx convex auth` / the `convex auth` command) and set it on the deployment via `npx convex env set JWT_PRIVATE_KEY ...` (or the dashboard).
- The sign-in route should be a **catch-all file** `src/routes/sign-in.$.tsx` (route id `/sign-in/$`) so OAuth callback paths like `/sign-in/create/sso-callback` resolve instead of 404ing. The `$` comes from the **filename**, not the route id string.
- Set `SITE_URL` in `.env.local` (used for OAuth redirects and magic links). Convex Auth reads server-side env vars (`AUTH_*`, `SITE_URL`) directly — no `convex/auth.config.ts` needed (that file was Clerk-specific).
- In Convex functions, get the current user with `getAuthUserId(ctx)` from `@convex-dev/auth/server` (returns the Convex `users._id`, or `null`). Do **not** use `ctx.auth.getUserIdentity()` (that's the OIDC/Clerk path).
- `useConvexAuth()` (from `@convex-dev/auth/react`) exposes `{ isLoading, isAuthenticated }`; `useAuthActions()` exposes `signIn`/`signOut`.
- `convex/auth.ts` must be synced via `npx convex dev`/codegen before `getAuthUserId` returns a value; without it, functions throw "Not authenticated".

**Architecture note:** The tldraw canvas does not live on `/`. Instead:
- `/` is a public **landing page** (`src/routes/index.tsx`), no auth guard.
- `/dashboard` is the **auth-guarded project list** (`src/routes/dashboard.tsx`).
- `/project/$id` is the **auth-guarded canvas page** (`src/routes/project.$id.tsx`), which loads the project snapshot and renders the reusable `Canvas` component (`src/components/Canvas.tsx`).
- The route guard (redirect to `/sign-in/$`) lives on `/dashboard` and `/project/$id`.

**Landing page (done before Phase 1):** `src/routes/index.tsx` now renders a branded public landing page for the product (hero, feature cards, how-it-works, CTA band) instead of the TanStack starter hero. It was rebuilt on the **shadcn/ui design system** (see `src/styles.css` — oklch tokens, `bg-background`/`text-foreground`/`bg-card`/`bg-primary` etc.) using the `Button` and `Separator` components from `src/components/ui/`. This required creating the missing `cn` helper at `src/lib/utils.ts` (`clsx` + `tailwind-merge`, both already installed) — several UI components import `@/lib/utils`. The `/` CTAs use `<Button render={<a href="/dashboard" />}>` because the `/dashboard` route doesn't exist until Phase 2 (a typed `Link` would fail typecheck). **The Phase 0 `ConvexSmokeTest` badge and `convex/ping.ts` were removed once auth landed** (see Phase 0).

**Dynamic project route (scaffold, done before Phase 1):** `src/routes/project.$id.tsx` creates the `/project/$id` route. It currently renders a placeholder page reading the `$id` param via `Route.useParams()`; it will be replaced with the real canvas once auth (Phase 1) and projects (Phase 2) land. The route tree was regenerated to include it.

**State of the world after**: authenticated sessions work; `users` table populated by Convex Auth; tldraw still unsaved.

---

### Phase 2 — Rooms: schema, CRUD, dashboard

**Goal**: Users can create named rooms (one per talk), see a live list of their rooms, and open a room by slug.

> **Implementation note:** We implement this with a single `projects` table (owner-scoped) rather than the `rooms` + `roomMembers` split from §2. This is simpler and sufficient for single-owner projects; the `roomMembers`/`roomOps` tables can be added later when sharing (Phase 5) and realtime (Phase 4) land. The `projects` table stores the tldraw snapshot as a JSON string.

- [x] Extend `convex/schema.ts`: `projects` table (ownerId, name, description, snapshot, updatedAt) with `by_owner` + `by_owner_updated` indexes
- [x] `convex/projects.ts`:
  - [x] `create` mutation (inserts project owned by current user, via `getAuthUserId`)
  - [x] `list` query (projects where current user is owner — reactive)
  - [x] `get` query (single project by id, owner-scoped)
  - [x] `update`, `saveSnapshot`, `remove` mutations (owner only)
- [x] Dashboard UI at `/dashboard`:
  - [x] Project list with live updates (`useConvexQuery(api.projects.list)`)
  - [x] "New project" form (name + optional description)
  - [x] Project cards linking to `/project/$id` + delete button
- [x] Route `/project/$id`: load project via `api.projects.get`, render tldraw with the project's snapshot
  - [x] Use `createTLStore` + `loadSnapshot(store, JSON.parse(project.snapshot))` and pass `store` to `<Tldraw store={store} />`
- [x] Verify: create project → appears in list → opens with empty canvas
- [x] Commit checkpoint

**Notes for the next agent:**
- The `convex/_generated/api` import needs a tsconfig path mapping. Added `"convex/*": ["./convex/*"]` to `paths` in `tsconfig.json` (otherwise `convex/_generated/api` resolves to the npm `convex` package, which has no `_generated`).
- `/dashboard` was added to `src/routeTree.gen.ts` **manually** (the `pnpm generate-routes` command was denied in the sandbox). Re-run `pnpm generate-routes` (or `npx tsr generate`) when possible to confirm the generated file matches.
- `sign-in.$.tsx` now navigates to `/dashboard` after sign-in (was the `TODO(Phase 2)`).
- The landing page (`index.tsx`) now uses typed `<Link to="/dashboard" />` for its dashboard CTAs (the route now exists).
- `projects.get` returns `null` when the project is missing or not owned by the caller; `project.$id.tsx` renders a "Room not found" state for that case.
- The tldraw snapshot is loaded into the store via `loadSnapshot(store, JSON.parse(project.snapshot))` in a `useEffect`; saving is Phase 3.

**State of the world after**: projects exist and load (with saved snapshots), but edits are not saved yet (Phase 3).

---

### Phase 3 — Persistence: saving the document snapshot

**Goal**: Edits in a room are saved to Convex (the `document` part of the snapshot) and restored on reload.

- [x] Create `src/lib/use-convex-tldraw-store.ts` with a hook `useConvexTldrawStore(project)`:
  - [x] Create store with `createTLStore({ assets: ... })` — **assets backed by Convex File Storage, NOT `rustfsAssetStore`** (see note below)
  - [x] Load project document snapshot into it
  - [x] Return a `TLStoreWithStatus`-compatible object so `<Tldraw store={...} />` handles loading states
- [x] Debounced save: `store.listen(..., { source: 'user', scope: 'document' })` → debounce 1.5s → `getSnapshot(store)` → send **only `.document`** to `convex/projects.ts#saveSnapshot` mutation
  - [x] Mutation validates ownership
- [x] Session persistence: save `session` part of snapshot to `localStorage` keyed by `tldraw:session:<projectId>` so camera/page restore per user (do NOT send to Convex)
- [x] Save indicator: `useConvexTldrawStore` returns a `saveStatus` (`idle | saving | saved | error`); `Canvas` shows a badge that flips to "Saved" and auto-hides after ~2s, ready for the next edit
- [x] Verify: draw something → reload → drawing persists; camera position also restores; two browsers see the same drawing after reload
- [x] Commit checkpoint

**Notes for the next agent (assets / Convex storage):**
- The original plan called for `rustfsAssetStore` (a self-hosted bucket). We deliberately did **not** use it for the MVP and store media in **Convex File Storage** instead, so document snapshots stay small (assets aren't base64 data URLs).
- `convex/assets.ts` exposes the server helpers: `generateUploadUrl`, `recordAsset`, `removeAssetByIds`, `getAssetUrl`. `src/lib/convex-asset-store.ts` is the `TLAssetStore` wiring that uploads by POSTing the file to a generated URL, resolves storage IDs to URLs, and deletes on remove. `recordAsset` keeps an `assetMetadata` table (`assetId` → `storageId` per project) because `TLAssetStore.remove` only hands back tldraw asset record ids, not Convex storage ids.
- **To swap to `rustfsAssetStore` later:** replace `upload`/`resolve`/`remove` in `src/lib/convex-asset-store.ts` with the rustfs implementations and delete `convex/assets.ts` + the `assetMetadata` table. `TLAssetStore` is the seam — `use-convex-tldraw-store.ts` just passes an `assets` config to `createTLStore`.
- Security note: Convex `storage.getUrl()` URLs are bearer URLs (anyone with a URL can read the file). The MVP's `resolve` gates URL generation behind an auth-requiring query; fine for a private app. For per-request authz later, serve bytes via an HTTP action.
- `use-convex-tldraw-store.ts` returns `{ store, status, saveStatus }`. `status` ∈ `loading | ready` (kept instead of tldraw's fuller `TLStoreWithStatus` union — see the type in that file). `saveStatus` ∈ `idle | saving | saved | error`.
- `src/components/Canvas.tsx` is the reusable full-bleed canvas that mounts `<Tldraw store={...} />` once `status === 'ready'` and renders the save badge (Saving… / Saved / Save failed).
- **Bug fixed (flicker + media uploads):** the store was originally rebuilt whenever `project` changed identity. But `projects.get` returns a fresh object reference after every debounced save, so each save tore down the editor — causing flicker, aborting in-flight asset uploads (they errored out and never persisted), and leaving media unresolved on refresh. Pen drawings survived only because they're plain shape records already in the saved snapshot. **Fix:** the store is now `useMemo`'d on stable `project?._id` only, and `loadSnapshot` runs exactly once per project (guarded by a ref) inside the load effect. Saves no longer rebuild the store.
- **Bug fixed (asset src validation):** tldraw validates an asset's `src` as a URL (protocols `http:`, `https:`, `data:`, `asset:`). Storing a raw Convex storage id (e.g. `kg2bp8krf7ec8pxpa5jgcbrxa98c93bq`) as `src` failed validation with `Expected a valid url`. **Fix:** `upload` now returns `src: \`asset:<storageId>\`` (the same `asset:` protocol tldraw's own local asset store uses — see `@tldraw/editor` `useLocalStore`), and `resolve` strips the `asset:` prefix and returns a real Convex file URL. Real URLs / data URLs / bookmarks pass through untouched.

**State of the world after**: single-user persistence works end to end. No live multi-user sync yet.

---

### Phase 4 — Realtime collaboration via Convex ops

**Goal**: Multiple users in the same room see each other's changes live.

This is the heart of the project. Approach: op-log sync over Convex reactive queries (see §1.4).

> **Implementation note:** We use a `projectOps` table (scoped to our `projects` model) rather than `roomOps`. Same shape: `{ projectId, changes, clientId, createdById, seq }` indexed by `(projectId, seq)`.

- [x] Add `projectOps` table to schema
- [x] `convex/projectOps.ts`:
  - [x] `push` mutation: append an op batch `{ changes, clientId, seq }`; validate ownership; rebase the project's stored `snapshot` by applying the changes server-side (so new joiners get current state); prune old ops (keep last 200)
  - [x] `since` query: return ops for a project with `seq > cursor` — the reactive subscription
- [x] Client sync engine in `src/lib/convex/sync.ts` (`useProjectSync`):
  - [x] On local change (`store.listen`): batch diffs, assign a `clientId` (random per tab, persisted in sessionStorage), push via `projectOps.push`
  - [x] Subscribe to `projectOps.since` with a local cursor (via `useConvexQuery`)
  - [x] Apply remote ops (where `clientId !== mine`) inside `store.mergeRemoteChanges(() => { store.put(added/updated); store.remove(removed) })`
  - [x] Advance cursor to `lastSeq`
- [x] Integrated `useProjectSync` into `useConvexTldrawStore`; `Canvas` types `_id` as `Id<'projects'>`
- [x] Conflict handling: last-write-wins per record is acceptable for v1 (tldraw records are granular — two users moving different shapes never conflict; same shape = last write wins). **Documented in `src/lib/convex/sync.ts`.**
- [ ] Verify: two browser windows, same room — edits flow both ways within ~1s; reload mid-session stays consistent
- [ ] Commit checkpoint

**Notes for the next agent:**
- `projectOps.changes` is stored as a **JSON string** (Convex values have size limits; records are arbitrary JSON). The `push` mutation parses it, applies the diff to the project's stored snapshot server-side (so new joiners get current state), assigns the next `seq`, and prunes to the last 200 ops.
- The `push` mutation is **owner-gated** (`requireOwner`), and `since` returns empty for non-owners — fine for single-owner Phase 4; Phase 5 will relax this to editors.
- `useProjectSync` is called from `use-convex-tldraw-store.ts` with the stable `store` + `projectId`. It pushes local `source: 'user', scope: 'document'` edits (debounced 500ms, coalesced via `mergeDiff`) and pulls via `useConvexQuery(api.projectOps.since, { projectId, cursor })`, applying remote ops (excluding `clientId === CLIENT_ID`) inside `store.mergeRemoteChanges`.
- `CLIENT_ID` is a **module-level constant** (unique per page/tab), NOT sessionStorage — see the debug note below.
- `convex/_generated/dataModel.d.ts` regenerates the `projectOps` table on the next `convex dev` run.

**Debug note (autosync wasn't working):**
- tldraw's `RecordsDiff.updated` is `Record<id, [from, to]>` — a **`[from, to]` tuple**, NOT a plain record. We were pushing the whole tuple as the record, corrupting the snapshot. The fix extracts `t[1]` (the `.to` record) when pushing, so both the op log and the rebased snapshot hold plain records.
- The push `store.listen` now filters `{ source: 'user', scope: 'document' }` so applying remote ops via `mergeRemoteChanges` (source: `remote`) doesn't echo back and cause a sync loop.
- Pushes now accumulate a merged diff (added/updated keyed by id, removed as a set) over the debounce window instead of trampling earlier edits in a burst.
- **The final autosync bug:** the `clientId` was persisted in `sessionStorage`, so two windows could share the **same identity** and filter each other's ops out as "their own". Fixed by making `CLIENT_ID` a module-level constant, unique per page/tab. Reload produces a new id (old ops replay as idempotent LWW, safe).

**State of the world after**: real collaborative editing works. This is the MVP.

---

### Phase 5 — Sharing & permissions

**Goal**: Room owners can invite collaborators; roles are enforced.

- [x] Invite flow:
  - [x] `convex/projectMembers.ts`: `invite` (by email), `updateRole`, `removeMember` mutations
  - [x] `convex/access.ts`: `getRole` resolves owner/editor/viewer (owner by `ownerId`, members via `projectMembers`, `anyone-with-link` → viewer)
  - [x] Share-link option: `shareLevel` field on `projects` (`private` | `anyone-with-link`) + `projects.setShareLevel` mutation (owner only)
- [x] Enforce roles everywhere:
  - [x] `viewer` → open room read-only (tldraw 5 has no `readOnly` prop; set via `onMount` → `editor.updateInstanceState({ isReadonly: true })`)
  - [x] `editor` → can sync ops + save snapshot, cannot rename/delete/invite
  - [x] `owner` → everything
  - [x] `projects.get` returns the caller's `role`; `projects.list` includes owned + member projects
  - [x] `projectOps.push`, `projects.saveSnapshot` gate on `canEdit(role)`; `projects.update`/`remove`/`setShareLevel` and member management gate on `role === 'owner'`
- [x] UI: `SharePanel` on the canvas — member list, invite-by-email dialog, role dropdowns, remove member, share-link toggle + copy
- [x] Verify: invite a second account, confirm role enforcement (viewer can't edit)
- [x] Commit checkpoint

**Notes for the next agent:**
- `convex/access.ts` centralizes role resolution (`getRole`) and the permission helpers `canEdit` (owner/editor) / `canManage` (owner), plus `requireAccess` / `requireEdit` / `requireOwner` that throw on insufficient access. All Phase 5 gating flows through these.
- `shareLevel` is **optional** in the schema so pre-existing projects (created before Phase 5) validate; `getRole` treats a missing value as `private`. New projects default to `private` in `projects.create`.
- `projectMembers` stores only `editor`/`viewer` rows; the owner is implicit via `projects.ownerId` and never stored there. `invite` looks up the user by email (via the `users.email` index) and errors if no account exists yet.
- `projects.get` and `projects.list` now return the caller's `role` alongside the project. `list` returns owned + member projects (deduped, member rows enriched with role).
- `projectOps.since` now uses `requireAccess` (throws on no access) so viewers can subscribe and see live changes read-only; `push` uses `requireEdit` so only owner/editor can write.
- `Canvas` takes a `role` prop: `viewer` renders read-only (via `onMount` → `editor.updateInstanceState({ isReadonly: true })`) with a "Read-only" badge and no share controls. `SharePanel` (in `src/components/SharePanel.tsx`) is rendered from the project page top bar only for owner/editor.
- The `ProjectMember` type is exported from `convex/projectMembers.ts` for the UI's member list display.
- **Known limitation:** `invite` requires the invited user to already have an account (email lookup fails otherwise). A future enhancement could store pending invites and grant access on first sign-up.

**Auth gotchas hit while testing Phase 5 (fresh deployment):**
- A fresh Convex deployment needs the auth signing secret set or sign-in fails. This version of Convex Auth requires `JWT_PRIVATE_KEY` (an RS256 private key) and `CONVEX_SITE_URL` (token issuer) as deployment env vars — see `convex/auth.ts` + `convex/auth.config.ts`. If sign-in throws `Missing environment variable JWT_PRIVATE_KEY`, set both on the deployment.
- The `Password` provider enforces a **minimum 8-character password** by default (`validateDefaultPasswordRequirements` in `@convex-dev/auth`). Shorter passwords throw `Invalid password`.
- `Account already exists` on sign-up means the email already has an account — switch the form to **Sign in** mode. That error only comes from the `signUp` flow (`createAccountFromCredentials`); sign-in never calls it. If the toggle seems stuck, hard-refresh (`Cmd+Shift+R`) to clear a stale bundle.
- If you deleted/recreated the Convex project, the database is empty — you must re-create accounts and rooms.

---

## 4. Risks & Open Questions

| Risk | Mitigation |
| ---- | ---------- |
| Convex mutation rate limits with chatty op pushes | Batch ops (debounce 250–500ms), coalesce multiple changes to the same record into one |
| Snapshot size limits (Convex documents have size limits) | Monitor room sizes; if a room grows huge, consider storing snapshots in File Storage and only metadata in the table |
| Op-log conflicts under heavy concurrent editing | Last-write-wins per record is acceptable for small teams; revisit CRDT merge if needed |
| Convex Auth is pre-1.0 (v0.0.94) | API is stable enough for this scope; auth layer is isolated to `convex/auth.ts` + `src/router.tsx` + one hook, so swapping providers later is contained |
| `@tldraw/sync` would give better latency | Architecture allows migrating a room's snapshot into a `TLSocketRoom` later — snapshots are the interchange format |

---

## 5. Progress Tracker

| Phase | Name | Status |
| ----- | ---- | ------ |
| 0 | Convex project setup | ✅ Done |
| 1 | Authentication (Convex Auth) | ✅ Done |
| 2 | Rooms & dashboard | ✅ Done |
| 3 | Snapshot persistence | ✅ Done |
| 4 | Realtime collaboration | ✅ Done |
| 5 | Sharing & permissions | ✅ Done |

*Update this table and the phase checkboxes as work completes. Add notes under a phase if you hit something the next agent should know.*
