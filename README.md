# Rupa Livestock Service Management

Bilingual, installable municipal livestock service workspace.

## Current data status

The workspace starts empty. It has no seeded users, farmers, service logs or rates. Existing data under the older browser storage key is left untouched and is not imported automatically. Export or review it separately before deciding what to retain.

The current UI still stores records in the browser. It does not provide shared accounts or synchronize records across devices. Do not enter real personal data into the local workspace. The Supabase connection check and rate loader do not establish a working shared database.

`supabase/schema.sql` is an untested draft for a fresh database. It describes farmers, animals, profiles, service logs, rates, follow-up responses and payment batches. It includes record relationships, calendar estimates and reporting indexes. `supabase/analytics.sql` contains draft reports. `supabase/ai-date-columns.sql` is a separate draft for adding date columns to a matching existing schema. These files have not been applied to a live project. Do not run the draft against an existing database without review.

Shared account management, server persistence, data separation and synchronization still require a reviewed production integration. Database changes and production data have not been verified.

## Local development

Use Node.js 22.12 or newer, then run `npm ci`, `npm run dev` and `npm run build`. Run tests with `node --test scripts/*.test.mjs`.

The PWA supports installation on compatible browsers. GPS and service workers require HTTPS or localhost. The illustrated landscape and optional 3D scene are original proposed artwork. The logo has not been approved as the municipality's official seal.

## Historical AI entry

From the technician workspace, open **Enter historical AI services**. Enter one record at a time or download the CSV template and reference IDs for a batch. The template accepts AD dates or BS dates in `YYYY-MM-DD` format, including Nepali digits. If both dates are present they must agree. The FY 2083/84 entry window starts on 17 July 2026 and ends today.

Each record needs a unique source reference, an existing farmer ID, animal tag and species. Technician ID defaults to the current local profile. Record pregnancy or calving outcomes only when documented, with the outcome date. Unknown is the default. Imports are previewed and rejected as a batch when rows have errors or duplicate references or events. Historical records enter the review queue without creating retrospective reminders or payments. Technicians can edit their local records and export CSV. Administration reports include approved historical counts by ward and species.

These features still use browser-local storage. The SQL model is a draft and has not been applied to a live database. Do not enter real personal data until shared storage is operational.

## Location-verified technician calls & Android OS anti-spoofing

From the farmer workspace, farmers can call a technician (or click **Request technician** on an AI follow-up reminder), which saves the applicant's current GPS coordinates along with the request. When a technician ticks the request as completed (or saves a linked service log as completed), the app captures live GPS and verifies that the technician is within the permitted house-area coordinate range (50 m by default, configurable between 10 m and 100 m in Administration → Rates & reports). If a problem occurs (out-of-range coordinates or unavailable GPS), the technician can still mark the work completed with a reason; the completion is accepted, flagged for administration, and stores the exact location from where the technician answered/marked it completed for map review.

For mobile deployment, [`android-wrapper/`](./android-wrapper/README.md) provides native Android **Capacitor** (`RupaLocationPlugin.kt`) and **WebView** (`RupaWebViewLocationBridge.kt`) bridges that detect Android OS mock locations (`Location.isMock` / `isFromMockProvider`), mock-location apps, and rooted devices. Detected mock GPS attempts are hard-blocked (cannot be overridden) and recorded in the Administration **Mock GPS / security alerts** log. Impossible travel speeds between consecutive visits are also automatically flagged for administrative review, and Administration can enable **Require Android App wrapper** in Rates & reports once technicians move to the Android APK.

## Deployment

Vercel builds the Vite app using `vercel.json`. The optional Supabase connection check uses `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Successful deployment alone does not establish database synchronization.

## नेपालीमा

एपमा अब नमुना किसान, प्राविधिक, सेवा अभिलेख वा दर स्वतः भरिँदैनन्। पुरानो ब्राउजरको विवरण यथावत् छ र नयाँ कार्यक्षेत्रमा स्वतः आउँदैन। हाल विवरण ब्राउजरमै रहन्छ। वास्तविक व्यक्तिगत विवरण प्रयोग नगर्नुहोस्। साझा Supabase अभिलेख र वास्तविक खाता सञ्चालन अझै जोडिएका छैनन्।
