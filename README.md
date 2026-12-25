# Rupa Livestock Service Management

Bilingual, installable municipal livestock service workspace.

## Development modes

See [Authentication and rollout](AUTH.md) for the existing project and [Phase 1](PHASE1.md) for a new development database. The hosted application requires Vercel Functions, Supabase Auth and the verified-login migration.

| Entry | Access |
| --- | --- |
| `/` | Farmers sign in with their password. Technicians also enter an email code. Technician access requires administrator approval. |
| `/admin` | Administrator password and email code login. |
| `npm run dev:demo` | Explicit local demonstration with browser-only role selection when Supabase is absent. Never use real data here. |

Use `VITE_SHARED_WORKSPACE=true` for dashboards. An explicit `false` retains the standalone checkout pilot with the same sign-in checks. Missing credentials never enable demo access on deployed builds.

## Technician checkout

Use HTTPS or localhost and allow browser location access. Check out at the service site. The app requests one fresh GPS reading on checkout. If location is unavailable, the form stays open for retry. The pin represents the device location at checkout, which may differ from the farmer's address or the location of an earlier service. Accuracy is shown in metres. Map tiles come from OpenStreetMap when viewing a map.

**Local demonstration.** In the technician service wizard, choose **Completed** and then **Check out and save**. A rate must already be set in administration reports. Open **Administration → Overview → Technician checkouts** in the same browser to filter by technician and view a map. Edits to the same completed visit retain the original checkout. Historical imports, incomplete visits, and follow-up visits do not require checkout. The optional live visit feature is separate.

**Standalone checkout pilot.** With Supabase configured and the full shared workspace disabled, a signed-in technician chooses an assigned ward and service, then selects **Check out**. This standalone register uses the authenticated profile and database receipt time. A failed submission can be retried from the open form with the same ID. Keep it open until the server confirms receipt. Administrators see the latest 100 checkouts, refreshed every 30 seconds, with a technician filter and maps. Times use Nepal time. If upload is delayed by at least one minute, the device GPS time is also shown. A technician can read their own receipts. Farmers have no access to this register.

Standalone checkout does not upload local logs, register farmers, create payment claims or synchronize the rest of the workspace. Test the SQL and verified login flow with separate test accounts before deployment. Use simulated locations for testing.

## Local development

Use Node.js 22.12 or newer, then run `npm ci`, `npm run dev` and `npm run build`. Run tests with `node --test scripts/*.test.mjs`.

The PWA supports installation on compatible browsers. GPS and service workers require HTTPS or localhost. The illustrated landscape and optional 3D scene are original proposed artwork. The logo has not been approved as the municipality's official seal.

## Historical AI entry

From the technician workspace, open **Enter historical AI services**. Enter one record at a time or download the CSV template and reference IDs for a batch. The template accepts AD dates or BS dates in `YYYY-MM-DD` format, including Nepali digits. If both dates are present they must agree. The FY 2083/84 entry window starts on 17 July 2026 and ends today.

Each record needs a unique source reference, an existing farmer ID, animal tag and species. Technician ID defaults to the current profile. Record pregnancy or calving outcomes only when documented, with the outcome date. Unknown is the default. Imports are previewed and rejected as a batch when rows have errors or duplicate references or events. Historical records enter the review queue without creating retrospective reminders or payments. Technicians can edit their pending and rejected records and export CSV. Administration reports include approved historical counts by ward and species.

In the shared pilot technicians can import only their own services for assigned wards. A batch enters the sync queue as one database transaction. Check its status before leaving the workspace.

## Location-verified technician calls & Android OS anti-spoofing

From the farmer workspace, farmers can call a technician (or click **Request technician** on an AI follow-up reminder), which saves the applicant's current GPS coordinates along with the request. When a technician ticks the request as completed (or saves a linked service log as completed), the app captures live GPS and verifies that the technician is within the permitted house-area coordinate range (50 m by default, configurable between 10 m and 100 m in Administration → Rates & reports). If a problem occurs (out-of-range coordinates or unavailable GPS), the technician can still mark the work completed with a reason; the completion is accepted, flagged for administration, and stores the exact location from where the technician answered/marked it completed for map review.

For mobile deployment, [`android-wrapper/`](./android-wrapper/README.md) provides native Android **Capacitor** (`RupaLocationPlugin.kt`) and **WebView** (`RupaWebViewLocationBridge.kt`) bridges that detect Android OS mock locations (`Location.isMock` / `isFromMockProvider`), mock-location apps, and rooted devices. Detected mock GPS attempts are hard-blocked (cannot be overridden) and recorded in the Administration **Mock GPS / security alerts** log. Impossible travel speeds between consecutive visits are also automatically flagged for administrative review, and Administration can enable **Require Android App wrapper** in Rates & reports once technicians move to the Android APK.

## Deployment

Vercel builds the Vite app using `vercel.json`. Follow [PHASE1.md](PHASE1.md) for environment variables and preview testing. Deployment does not automatically configure the database unless GitHub Actions secrets are configured below.

### Automated Supabase sync (GitHub Actions)

[`.github/workflows/supabase-deploy.yml`](.github/workflows/supabase-deploy.yml) automatically syncs database SQL and the `rupa-login` Edge Function whenever changes are pushed to `main` under `supabase/` (or triggered manually via **Actions → Deploy Supabase → Run workflow**).

Add these secrets under **GitHub Repo → Settings → Secrets and variables → Actions**:

| Secret | Required for | Where to find it |
| --- | --- | --- |
| `SUPABASE_DB_URL` | Running SQL files automatically | Supabase Dashboard → **Connect** → **Session pooler** URI (IPv4-compatible for GitHub runners) |
| `SUPABASE_ACCESS_TOKEN` | Deploying Edge Functions | Supabase Dashboard → Account → **Access Tokens** |
| `SUPABASE_PROJECT_REF` | Deploying Edge Functions | Supabase Dashboard → Project Settings → **Reference ID** (or the subdomain of your `*.supabase.co` URL) |

If a secret is not configured yet, that job logs a notice and skips cleanly instead of failing. When `SUPABASE_DB_URL` is set, the workflow applies these idempotent SQL files in order with `ON_ERROR_STOP=1` and reloads PostgREST's schema cache:

1. `supabase/request-acceptance-lock.sql`
2. `supabase/farmer-ward-approval.sql`
3. `supabase/farmer-profile-edit.sql`
4. `supabase/farmer-animal-registration.sql`

## नेपालीमा

सेवा सम्पन्न भएपछि सेवा स्थलमै GPS खोलेर चेकआउट गर्नुहोस्। स्थानीय कार्यक्षेत्रमा चेकआउट त्यही ब्राउजरको प्रशासन ड्यासबोर्डमा देखिन्छ। Supabase सेटअप गरेपछि प्राविधिकको चेकआउट प्रशासनले अर्को उपकरणबाट पनि हेर्न सक्छ। साझा कार्यक्षेत्रमा सेवा अभिलेख पनि सिङ्क हुन्छन्। परीक्षणका लागि मात्र प्रयोग गर्नुहोस्।
