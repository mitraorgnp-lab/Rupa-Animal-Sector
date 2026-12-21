# Rupa Livestock Service Management

Bilingual, installable municipal livestock service workspace.

## Current data status

The workspace starts empty. It has no seeded users, farmers, service logs or rates. Existing data under the older browser storage key is left untouched and is not imported automatically. Export or review it separately before deciding what to retain.

Without Supabase, all profiles and records stay in the browser. Local roles are for demonstrations and anyone using the browser can switch profiles. Use test data only. With Supabase, invited users can share technician checkouts across devices. The other service workflows remain local.

`supabase/schema.sql` is a draft for a fresh database. It describes farmers, animals, profiles, service logs, rates, follow-up responses and payment batches. It includes record relationships, calendar estimates and reporting indexes. `supabase/analytics.sql` contains draft reports. `supabase/ai-date-columns.sql` is a separate draft for adding date columns to a matching existing schema. These files have not been applied to a live project. Do not run the draft against an existing database without review.

The first security foundation is in progress: when Supabase is configured, the app uses invite-only email-link authentication and does not expose browser-local records to signed-in users. The matching profile and row-level security SQL is a draft for a **new, empty Supabase project only**. It has not been applied or tested against a live project.

This is not yet a production workspace. Service workflows still use browser storage and are not synchronized to Supabase. Until those workflows are migrated and their policies are tested, do not use the authenticated deployment for service work or enter real personal data. With Supabase unconfigured, the app remains a local-only prototype.

### Supabase security foundation (fresh project only)

1. Create a new, empty Supabase project. Do not use these scripts against a project containing data.
2. In the SQL editor, review and run `supabase/schema.sql`, then `supabase/auth-rls.sql`, then `supabase/technician-checkouts.sql`.
3. In Supabase Auth settings, disable public sign-ups. Configure email delivery and the allowed redirect URL for the deployed site.
4. Invite the initial administrator from the Supabase dashboard. Then, as the project owner in the SQL editor, create that user's profile with an explicit `admin` role assignment. For example, replace the email and display name below with the invited administrator's values:

   ```sql
   insert into public.profiles (id, full_name, role, assigned_wards)
   select id, 'Administrator name', 'admin', array[1,2,3,4,5,6,7]
   from auth.users
   where email = 'admin@example.org'
   on conflict (id) do nothing;
   ```

   Add subsequent accounts by invitation and create their profiles with least-privilege roles and only their assigned wards. Never accept role or ward assignments from client-controlled metadata.
5. Configure only the project URL and publishable key in `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Never put a Supabase service-role key in the browser app.

## Technician checkout

Use HTTPS or localhost and allow browser location access. Check out at the service site. The app requests one fresh GPS reading on checkout. If location is unavailable, the form stays open for retry. The pin represents the device location at checkout, which may differ from the farmer's address or the location of an earlier service. Accuracy is shown in metres. Map tiles come from OpenStreetMap when viewing a map.

**Local demonstration.** In the technician service wizard, choose **Completed** and then **Check out and save**. A rate must already be set in administration reports. Open **Administration → Overview → Technician checkouts** in the same browser to filter by technician and view a map. Edits to the same completed visit retain the original checkout. Historical imports, incomplete visits, and follow-up visits do not require checkout. The optional live visit feature is separate.

**Shared checkout.** With Supabase configured, a signed-in technician chooses an assigned ward and service, then selects **Check out**. This standalone register uses the authenticated profile and database receipt time. A failed submission can be retried from the open form with the same ID. Keep it open until the server confirms receipt. Administrators see the latest 100 checkouts, refreshed every 30 seconds, with a technician filter and maps. Times use Nepal time. If upload is delayed by at least one minute, the device GPS time is also shown. A technician can read their own receipts. Farmers have no access to this register.

Shared checkout does not upload local logs, register farmers, create payment claims or synchronize the rest of the workspace. Test the SQL and invitation flow with separate test accounts before deployment. Use simulated locations for testing.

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

सेवा सम्पन्न भएपछि सेवा स्थलमै GPS खोलेर चेकआउट गर्नुहोस्। स्थानीय कार्यक्षेत्रमा चेकआउट त्यही ब्राउजरको प्रशासन ड्यासबोर्डमा देखिन्छ। Supabase सेटअप गरेपछि प्राविधिकको चेकआउट प्रशासनले अर्को उपकरणबाट पनि हेर्न सक्छ। अन्य सेवा अभिलेखहरू अझै ब्राउजरमै रहन्छन्। परीक्षणका लागि मात्र प्रयोग गर्नुहोस्।
