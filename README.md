# Rupa Livestock Service Management

A bilingual, offline-first administrative prototype for Rupa Rural Municipality. The interface defaults to Nepali and includes a field workspace, registry, review dashboard, reminders, rates and payment reports.

## Run locally

1. Install Node.js 22.12 or newer.
2. Run `npm ci` in this folder.
3. Run `npm run dev` and open the address shown.
4. Use `npm run build` to type-check and create the production PWA, then `npm run preview` to preview it. Service workers require localhost or HTTPS.

The app creates fictional records in IndexedDB on first launch. Changes remain on the current device. The navigation exposes both field and admin views for demonstration. The sample technician is fixed. Clearing site data removes the local records and any unsynced changes.

## Database draft

The `supabase/schema.sql` and `supabase/seed.sql` files describe the proposed PostgreSQL tables and fictional sample data. They are intended for a disposable local database. The SQL does not configure access controls or create login accounts. Do not use real farmer information or expose this prototype as a live municipal service.

The optional Supabase client and queue writer are scaffolding. The application does not yet implement sign-in, role enforcement, server-to-device refresh, Realtime subscriptions, photo Storage uploads, bulk imports, technician administration or payment batch persistence. Sample IDs are local-only and are incompatible with the UUID database. Leave the environment variables unset for the demo. A production integration must supply real identities and complete the missing server controls and synchronization before enabling writes. The generated date column must be omitted from server writes.

Maps require an internet connection for tiles. GPS requires browser permission and a secure context. Excel export and browser printing are available in Payments.

## Vercel preview

Import the project into Vercel and select the folder containing `package.json` as the root. The included `vercel.json` sets the Vite build and output directory. Deploy the prototype without Supabase environment variables. The hosted demo stores data in each browser. It is not ready for live municipal records.

## नेपालीमा

यो रूपा गाउँपालिकाका लागि नेपाली र अंग्रेजी भाषामा चल्ने अफलाइन अभिलेख नमुना हो। किसान, पशु, सेवा विवरण, समीक्षा, गर्भ परीक्षण सम्झना र भुक्तानी विवरण हेर्न सकिन्छ।

### स्थानीय रूपमा चलाउने तरिका

१. Node.js 22.12 वा नयाँ संस्करण स्थापना गर्नुहोस्।
२. यस फोल्डरमा `npm ci` चलाउनुहोस्।
३. `npm run dev` चलाएर देखाइएको ठेगाना खोल्नुहोस्।
४. उत्पादन निर्माण जाँच्न `npm run build` र पूर्वावलोकन गर्न `npm run preview` चलाउनुहोस्।

पहिलो पटक काल्पनिक नमुना विवरण उपकरणमै सुरक्षित हुन्छन्। ब्राउजरको साइट डेटा हटाउँदा सुरक्षित र सिंक हुन बाँकी विवरण मेटिन्छन्।

### डाटाबेस

`supabase/schema.sql` मा प्रस्तावित तालिका र `supabase/seed.sql` मा काल्पनिक नमुना विवरण छन्। यी स्थानीय परीक्षणका लागि हुन्। लगइन, भूमिका अनुसार पहुँच, सर्भरबाट विवरण ल्याउने प्रक्रिया, तस्बिर अपलोड, थोक आयात र भुक्तानी समूहको स्थायी भण्डारण पूरा भएका छैनन्। वास्तविक किसानको विवरण प्रयोग नगर्नुहोस्। नमुना परिचयहरू डाटाबेसका UUID सँग मिल्दैनन्। पूर्ण सर्भर एकीकरण नभएसम्म वातावरणका सेटिङ खाली राख्नुहोस्।

नक्साका लागि इन्टरनेट चाहिन्छ। जीपीएसका लागि ब्राउजरको अनुमति र सुरक्षित ठेगाना आवश्यक हुन्छ।

### Vercel मा पूर्वावलोकन

Vercel मा परियोजना आयात गरी `package.json` भएको फोल्डरलाई मूल फोल्डर छान्नुहोस्। `vercel.json` मा निर्माणका सेटिङ छन्। नमुना चलाउँदा Supabase सेटिङ खाली राख्नुहोस्। वास्तविक विवरणका लागि यो संस्करण तयार छैन।

