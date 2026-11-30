# Forward & Backward Compatibility Guide for Logistel

> **Purpose:** A permanent engineering reference for keeping **Logistel** (`backend`, `admin-dashboard`, B2B Developer API, and future `mobile-app` builds) rock-solid as you add features—without breaking existing logistics companies, merchant integrations, or riders on older phones.

---

## 1. Plain-English Definitions

### Backward Compatibility (*New server still works with old clients*)
You deploy a new update to your DigitalOcean backend, and **everything built before today keeps working without crashing**:
* A Nigerian online store that integrated your B2B API (`/api/public/v1`) 6 months ago still creates shipments without changing a single line of code.
* A dispatch rider running an older version of your mobile app still receives jobs, streams GPS, and confirms deliveries with OTP.

### Forward Compatibility (*Old clients don't crash when they receive new data*)
Your newer backend starts sending **extra fields or new event types**, and older clients safely ignore what they don't recognize:
* You add a new `codAmount` or `etaMinutes` field to shipment responses, and existing merchants/apps keep parsing the fields they already know.
* You add a new webhook event like `shipment.delayed` or `shipment.returned`, and merchant servers ignore unknown event types instead of crashing.

---

## 2. Where Logistel Is Already Set Up Well

Your current architecture already has three strong foundations built in:

1. **Versioned API Routes (`backend/server.ts`)**
   * Internal dashboard & mobile API: `/api/v1/...`
   * External B2B merchant API: `/api/public/v1/...`
   * If you ever need a breaking redesign in the future, you can launch `/api/public/v2` while keeping `/api/public/v1` running alongside it so live companies have time to migrate.

2. **Decoupled Public Serializer (`backend/src/api/v1/modules/developer/public.serializer.ts`)**
   * The B2B API never exposes raw Prisma database rows—everything passes through `toPublicShipment()`.
   * This lets you refactor internal PostgreSQL tables or columns without changing the JSON shape that external merchants depend on.

3. **Additive, Nullable Database Columns (`backend/prisma/schema.prisma`)**
   * Recent features (`apiKeyId`, `externalReference`, `distanceKm`, `estimatedPrice`, vehicle compliance expiry dates) were added as optional (`?`) fields or with safe defaults, so existing database rows and queries never break.

---

## 3. Four Compatibility Traps to Watch in Logistel

### Trap 1: Mobile Apps Update Slowly (Unlike the Web App)
* Your web app (`https://logistel.com.ng`) updates the moment users refresh their browser.
* Native mobile apps (`mobile-app/driver-app` and `mobile-app/customer-app`) **do not**—in Nigeria especially, drivers keep older app versions installed for months to save mobile data.
* **Risk:** Renaming a JSON field (e.g. `estimatedPrice` -> `fare`) or changing an endpoint path will break riders who haven't updated from Play Store / App Store yet.

### Trap 2: Webhook Payload Evolution (`backend/src/api/v1/modules/developer/webhook.service.ts`)
* Currently webhooks send `{ id, type, createdAt, data }`.
* **Best Practice:**
  * Add `apiVersion: "v1"` to outgoing webhook payloads before scaling B2B merchants.
  * Document clearly for merchant developers: *"Always ignore unknown JSON fields and unknown `type` events, and return HTTP 200 for events you don't handle."*

### Trap 3: `.strict()` Validation on `/api/public/v1` (`public.validation.ts`)
* `.strict()` is great for security (rejects unexpected/injected fields), which means:
  * **Never** add a new **required** field to an existing `v1` endpoint.
  * Every new field added to `POST /api/public/v1/shipments` (such as `notes`, `weightKg`, or `codAmount`) **must be `.optional()`** with a safe server-side default so existing merchants' payloads keep passing validation.

### Trap 4: Live Database Migrations on DigitalOcean (Expand -> Contract)
Once live companies are operating 24/7, **never rename or drop a Prisma column in a single deploy**—the running container will throw Prisma query errors while the new container is building.

Always use the **Expand -> Migrate -> Contract** pattern across 2 deploys:
1. **Expand (Deploy 1):** Add the new nullable column in Prisma. Update backend code to write to both old and new columns and read with a fallback (`newCol ?? oldCol`).
2. **Migrate:** Backfill existing database rows into the new column.
3. **Contract (Deploy 2):** Once all live containers and clients only use the new column, drop the old column in a later migration.

---

## 4. The 5 Golden Rules for Logistel API Changes

1. **Add, don't rename or delete** fields in `/api/v1` and `/api/public/v1`.
2. **Every new request input in `v1` must be optional** with a sensible default.
3. **Never change a field's data type** (e.g., changing `estimatedPrice` from `number` `3500` to string `"₦3,500"` breaks every client).
4. **Never rename existing status enum values** (`PENDING`, `ASSIGNED`, `PICKED_UP`, `IN_TRANSIT`, `DELIVERED`, `CANCELLED`). If you add new statuses later, make sure clients have fallback labels.
5. **Only create `/api/public/v2`** when a breaking change is truly unavoidable—and keep `v1` alive for 3–6 months with advance notice to merchants.

---

## 5. Mobile-First Playbook (For Nigeria's Phone-Heavy Users)

Most riders, customers, and small dispatch owners in Nigeria will use Logistel on their phones. Follow this strategy so mobile stays fast, installable, and trouble-free over time:

### Phase A: Mobile Web / PWA Improvements (When Ready)
Before or alongside native store apps, making `admin-dashboard` a **PWA ("Add to Home Screen")** gives phone users a fullscreen app icon with **instant automatic updates** (zero Play Store version lag):
* Add `admin-dashboard/public/manifest.webmanifest` (app name, icon, `display: "standalone"`, `theme_color`).
* Add a lightweight service worker (`admin-dashboard/public/sw.js`) so Android Chrome shows the **"Install Logistel"** prompt.
* Add iPhone Safari meta tags (`apple-mobile-web-app-capable`, `apple-touch-icon`, `theme-color`) to `admin-dashboard/index.html`.
* Add `defer` to `<script src="https://js.paystack.co/v1/inline.js">` in `admin-dashboard/index.html` so Paystack never blocks mobile page loads on slow networks.
* Replace the **10.8 MB** `homePagegif` GIF with a compressed muted looping `.mp4` / `.webm` video (or `.webp`) to shrink it to ~300–800 KB (~20x faster on Nigerian mobile data).
* Lazy-load heavy role dashboards (`TenantDashboardPage`, `DriverDashboardPage`, `CustomerDashboardPage`) with `React.lazy()` so riders don't download admin charts/billing code.

### Phase B: Native Expo Apps (`mobile-app/driver-app` & `mobile-app/customer-app`)
When building and shipping the Expo apps to Google Play and Apple App Store, include these **5 mandatory safeguards**:

1. **Over-The-Air Updates (`expo-updates`):**
   * Push JavaScript, UI, and API bug fixes silently in the background without waiting for Play Store / App Store review or forcing riders to re-download a 60 MB update.
2. **Minimum App-Version Check (`GET /api/v1/app-config`):**
   * On launch, the app checks `{ minVersion, latestVersion, storeUrl }` from your DigitalOcean backend.
   * If a rider's installed version is older than `minVersion`, show a clean **"Update Required"** screen instead of letting the app crash mid-delivery.
3. **Defensive JSON Parsing (Forward Compatibility):**
   * Always use optional chaining and safe fallbacks (`delivery.estimatedPrice ?? 0`, `STATUS_LABELS[delivery.status] ?? delivery.status`) so new backend fields/statuses never crash older installed apps.
4. **Flaky Network & Offline Resilience (Critical in Nigeria):**
   * Riders regularly lose signal inside estates, basements, and MTN/Airtel/Glo dead zones.
   * Enable automatic request retries (Axios / TanStack Query), prevent double-tap submissions on delivery completion, and queue GPS/status updates when offline to sync once signal returns.
5. **Exact Backend Endpoint Alignments to Check Before Building:**
   * **Account Deletion:** Use `DELETE /api/v1/auth/delete-account` (note: `mobile-app/README.md` currently mentions `/api/v1/auth/account` — update to `/api/v1/auth/delete-account`).
   * **Google Sign-In:** Mobile Google login **must** send a real Google `idToken` (or `accessToken`) to `POST /api/v1/auth/google` — raw email payloads without a verified Google token are rejected with `401`.
   * **Public Tracking:** Always pass the full Delivery UUID to `GET /api/v1/tracking/public/:id` (6-digit handoff OTPs are rejected for privacy).

---

## 6. 30-Second Pre-Deploy Compatibility Checklist

Before pushing any backend change to DigitalOcean, ask yourself:

- [ ] Did I keep all existing endpoint paths and HTTP methods intact?
- [ ] Are all newly added request fields **optional** with safe defaults?
- [ ] Did I avoid renaming, deleting, or changing the type of any existing JSON response field?
- [ ] If I changed `schema.prisma`, are new columns nullable or given defaults (no destructive drop/rename in one deploy)?
- [ ] Will an older mobile app or an existing B2B merchant still succeed if they never update their code?

If all 5 are **Yes**, your update is safe to deploy!

