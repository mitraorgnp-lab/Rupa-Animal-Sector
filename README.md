# Rupa Livestock Service Management

An installable bilingual PWA and municipal dashboard prototype for Rupa Rural Municipality.

## Run locally

1. Install Node.js 22.12 or newer.
2. Run `npm ci`.
3. Run `npm run dev` and open the displayed address.
4. Run `npm run build` to type-check and build the production PWA. Use `npm run preview` to preview it.

The field workspace is at `/field` and the admin workspace at `/admin`. The header switches between them. Nepali is the default language. The frontend includes fictional users, farmers and mixed service logs. Changes persist in browser storage and update across tabs on the same device. No real accounts or server synchronization are connected.

The install button opens the native prompt where supported. On iOS, use Share → Add to Home Screen. Service workers and GPS require HTTPS or localhost. Map tiles require internet access.

## Emerald AgriTech visuals

The home and overview screens include an illustrated landscape, selectable ward summaries, animated counters and interactive charts. Motion handles navigation, selection and drawer transitions. The optional 3D landscape loads when selected and renders on demand. The illustration remains available when WebGL is unavailable or reduced motion is enabled. The PWA caches the illustration and caches the 3D scene after use.

## Supabase connection check

The profile screen includes an optional connection check. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` for a configured project to use it. The check only tests access to the `service_rates` table. The app continues to use local mock data. It does not synchronize live records.

## Visit capture and reporting

The header switches between demo admin, technician and farmer identities. These are local demonstration identities. They do not authenticate users.

The service form offers ward filtering, existing-value suggestions and structured visit feedback. A technician can explicitly start location sharing while the form is open. The browser requests GPS permission and stops tracking when the form closes or sharing stops. The admin overview shows active visits across tabs on the same browser and origin. This preview does not transmit locations between devices.

Reports include date and ward filters, distinct farmer counts, service totals, approval share and GPS completeness. Percentages use selected service records as the denominator. They do not measure population coverage or treatment effectiveness. The CSV contains aggregate counts only.

`supabase/analytics.sql` contains draft PostgreSQL reporting queries for the proposed schema. The schema and queries have not been applied to a live database. Cross-device updates, real accounts and durable server synchronization remain unimplemented.

Ward numbers follow the [municipal ward directory](https://rupamun.gov.np/list-all-ward/). Names are shown only where the directory lists them.

## Branding and profiles

The logo and service illustrations are original app artwork. The logo is a proposed brand mark and has not been approved as the municipality's official seal. The illustrated avatars are role placeholders.

Edit the logo in `public/icon.svg` and run `node scripts/render-brand.mjs` to regenerate the PWA icons. Technician profiles include an editable inseminator licence number. The draft database adds a unique `license_number` field. Demo licence identifiers are fictional and have not been verified with a licensing authority.

## Workspace onboarding

The opening page lets users create a local demo profile or open an existing one. Farmer profiles can link to an existing farmer record and include a ward, address and animal tags. Technician profiles include a license number and assigned wards. The administration workspace shows the review queue, directory and reports.

Profile creation and follow-up responses are stored in the current browser. These demo profiles do not provide real sign-in or server-side data separation. Production account management and shared records remain unconnected. Use fictional data only.

Run the local checks with `node --test scripts/*.test.mjs` and `npm run build`.

## Vercel

Import this repository into Vercel. The included `vercel.json` sets the build and output directories. The preview is a browser-local demonstration. Keep real personal data out of it.

## Database draft

`supabase/schema.sql` describes the proposed tables, types, indexes and rate calculation. `supabase/seed.sql` contains fictional records. `src/lib/supabaseTypes.ts` describes the draft row types. The SQL has not been verified against a running PostgreSQL instance.

The draft lacks account linkage, access policies, Storage configuration and the privileged user-management function. Do not deploy it to a live Supabase project. The frontend currently uses mock data, including user-management actions. Passwords entered in the demo are discarded.

## नेपालीमा

यो रूपा गाउँपालिकाका लागि नेपाली र अंग्रेजीमा चल्ने पशु सेवा व्यवस्थापन एपको नमुना हो।

१. Node.js 22.12 वा नयाँ संस्करण स्थापना गर्नुहोस्।
२. `npm ci` चलाउनुहोस्।
३. `npm run dev` चलाएर देखाइएको ठेगाना खोल्नुहोस्।
४. निर्माण जाँच्न `npm run build` र पूर्वावलोकन गर्न `npm run preview` चलाउनुहोस्।

`/field` प्राविधिक कार्यक्षेत्र र `/admin` प्रशासन कार्यक्षेत्र हुन्। भाषा शीर्ष भागबाट बदल्न सकिन्छ। नमुना विवरण ब्राउजरमै सुरक्षित हुन्छन्। वास्तविक खाता र सर्भर सिंक जोडिएका छैनन्।

iPhone मा Share थिचेर Add to Home Screen छान्नुहोस्। GPS र एप स्थापना गर्न सुरक्षित ठेगाना आवश्यक हुन्छ।

Vercel मा यो भण्डार आयात गर्न सकिन्छ। डाटाबेस फाइलहरू प्रारम्भिक मस्यौदा हुन्। पहुँच नीति र खाता व्यवस्थापन पूरा नभएकाले वास्तविक विवरण प्रयोग नगर्नुहोस्।
