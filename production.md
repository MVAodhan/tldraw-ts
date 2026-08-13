# Production Deployment — Environment Variables (UI Only)

This is a plain, no-CLI guide to updating the environment variables for **Talk Planner** in production. There are **three dashboards** involved:

1. **Clerk** — authentication keys
2. **Convex** — backend environment variables
3. **Netlify** — frontend/build environment variables

---

## Overview: which variable goes where

| Variable | Where to set it | Purpose |
|----------|-----------------|---------|
| `CLERK_PUBLISHABLE_KEY` | Netlify | Public key passed to `<ClerkProvider>` in the browser. |
| `CLERK_SECRET_KEY` | Netlify | Server-only key for Clerk's Backend API / middleware. |
| `CLERK_ISSUER_URL` | Convex **and** Netlify | Clerk JWT issuer URL, used by Convex to verify JWTs. |
| `VITE_CONVEX_URL` | Netlify | The Convex **production** deployment URL used by the frontend. |
| `VITE_TLDRAW_LICENSE_KEY` | Netlify | Your tldraw license key, passed to `<Tldraw licenseKey={…} />`. |
| `CONVEX_DEPLOY_KEY` | Netlify | Lets the Netlify build deploy your Convex backend. |

> **Important:** Convex reads its variables from the **Convex dashboard**, not from Netlify. Netlify only serves the frontend build. So `CLERK_ISSUER_URL` must be set in **both** places.

---

## 1. Clerk Dashboard

**URL:** https://dashboard.clerk.com

### 1.1 Make sure you're on the production instance

- In the top-left, use the instance switcher.
- Select your **production** instance (keys will start with `pk_live_` / `sk_live_`).

### 1.2 Find the keys

- Go to **API Keys** in the left sidebar.
- Copy:
  - **Publishable Key** (`pk_live_…`)
  - **Secret Key** (`sk_live_…`)

You'll paste these into Netlify in [§3](#3-netlify-dashboard).

### 1.3 Find the JWT issuer URL

- Go to **API Keys → Advanced**.
- Copy the **JWT Issuer** URL. It looks like:
  ```
  https://<your-app>.clerk.accounts.dev
  ```

You'll paste this into Convex ([§2](#2-convex-dashboard)) and Netlify ([§3](#3-netlify-dashboard)).

### 1.4 Confirm the JWT template exists (required for Convex)

- Go to **JWT Templates** in the left sidebar.
- There must be a template named `convex` with the claim:
  ```json
  {
    "aud": "convex"
  }
  ```
- If it doesn't exist, click **New template**, name it `convex`, add the `aud: "convex"` claim, and **Save**.

> Without this template, Convex will reject every authenticated request with `Not authenticated`.

---

## 2. Convex Dashboard

**URL:** https://dashboard.convex.dev

### 2.1 Open the production deployment

- Select your project.
- Make sure you're looking at the **Production** deployment (not the per-developer dev deployment).

### 2.2 Set `CLERK_ISSUER_URL`

- Go to **Settings → Environment Variables**.
- Add:
  - **Name:** `CLERK_ISSUER_URL`
  - **Value:** the JWT issuer URL you copied from Clerk (e.g. `https://<your-app>.clerk.accounts.dev`)
- **Save.**

That's the only Convex-side variable for this migration.

---

## 3. Netlify Dashboard

**URL:** https://app.netlify.com

### 3.1 Open environment variables

- Open your site.
- Go to **Site configuration → Environment variables**.
- Add or update the variables below.

### 3.2 Variables to add / update

| Name | Value |
|------|-------|
| `CLERK_PUBLISHABLE_KEY` | The **Publishable Key** from Clerk (`pk_live_…`). |
| `CLERK_SECRET_KEY` | The **Secret Key** from Clerk (`sk_live_…`). |
| `CLERK_ISSUER_URL` | The **JWT Issuer** URL from Clerk. |
| `VITE_CONVEX_URL` | Your Convex **production** deployment URL (`https://<project>.convex.cloud`). |
| `VITE_TLDRAW_LICENSE_KEY` | Your tldraw license key (from your tldraw account). |
| `CONVEX_DEPLOY_KEY` | From Convex → **Settings → Deploy Keys** (create one if none exists). |

### 3.3 Find `VITE_CONVEX_URL` (if you don't know it)

- In the Convex Dashboard, open your **Production** deployment.
- Go to **Settings → URL & Deploy Key** (or **Deployment URL**).
- Copy the `https://….convex.cloud` URL.

### 3.4 Save and redeploy

- After saving, trigger a new deploy (**Deploys → Trigger deploy**) so the new variables take effect.

---

## 4. Variables you can now remove (carryover from Convex Auth)

Once Clerk sign-in works end-to-end, delete these old variables — they belonged to the old Convex Auth setup and are no longer used:

| Variable | Where |
|----------|-------|
| `JWT_PRIVATE_KEY` | Convex Dashboard |
| `CONVEX_SITE_URL` | Convex Dashboard |
| Any `AUTH_*` variables (e.g. `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`) | Convex Dashboard |

---

## Quick checklist

- [ ] Clerk: on the **production** instance, copied `pk_live_…` and `sk_live_…` keys.
- [ ] Clerk: copied the **JWT Issuer** URL.
- [ ] Clerk: confirmed a JWT template named `convex` exists with `aud: "convex"`.
- [ ] Convex: added `CLERK_ISSUER_URL` under **Settings → Environment Variables**.
- [ ] Netlify: added `CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `CLERK_ISSUER_URL`, `VITE_CONVEX_URL`, `VITE_TLDRAW_LICENSE_KEY`, `CONVEX_DEPLOY_KEY`.
- [ ] Netlify: redeployed.
- [ ] Removed old Convex Auth variables (`JWT_PRIVATE_KEY`, `CONVEX_SITE_URL`, `AUTH_*`).
