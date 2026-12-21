# Rupa shared workspace setup

Use a **new empty development project** and test accounts. No browser demonstration records are imported. Keep the production environment variables unchanged while testing.

## 1. Create the test backend

1. Sign in at [Supabase](https://supabase.com/dashboard) and create an empty project such as `rupa-animal-sector-dev`. Store the database password privately.
2. From the repository root, run `npm ci`, `npm test`, then `npm run db:setup`. The last command only creates a local file.
3. Open [supabase/setup.generated.sql](supabase/setup.generated.sql) in VS Code. Review it and copy the whole file into the new project's SQL Editor. Run once. The script wraps the schema, access policies, checkout register, shared functions, audit tables and private photo bucket in a single transaction. If a statement fails, stop and check the first error. Do not run any of the individual SQL files again. For an existing database, prepare a migration against its current schema first.
4. In Authentication, disable **Allow new users to sign up**. In URL Configuration, set the Site URL to the test site and allow the exact origin used for sign-in, including `http://localhost:5173` for Vite and the HTTPS preview origin for phone tests. The app redirects to the current origin.
5. Configure custom SMTP before inviting addresses outside the Supabase organization. The built-in sender is restricted. See [Supabase email delivery](https://supabase.com/docs/guides/auth/auth-smtp) and [redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls).

## 2. Open the app

To keep the demo separate, put the shared settings below in `.env.phase1.local` and run `npm run dev:phase1`. This starts the shared app at `http://localhost:3000`. When using this address as the Supabase Site URL, open the invitation on the same computer while the server is running. Keep `.env.local` free of shared settings to continue using `npm run dev` for the demo.

For a shared workspace by default, copy `.env.example` to `.env.local` in the repository root instead. Fill in the project URL and **publishable** key from Supabase Connect.

```dotenv
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_REPLACE_ME
VITE_SHARED_WORKSPACE=true
VITE_PHONE_OTP=false
```

With `.env.local`, run `npm run dev` and open the displayed URL. Restart Vite after changing variables. For Vercel, configure only the preview environment first and rebuild. Store database passwords, SMTP credentials, service-role keys and secret keys outside Vite. Never submit them in chat or commit them.

## 3. Give test accounts access

In Supabase Authentication → Users, invite an admin and technician using separate email addresses you control. You can also create existing email/password identities for testing. Replace the example values below. Run each SQL statement as the project owner after its Auth user exists. The helper never creates an Auth identity or changes an existing role.

```sql
select rupa_private.provision('admin@example.org','Test Admin','admin',array[1,2,3,4,5,6,7]);
select rupa_private.provision('tech@example.org','Test Technician','technician',array[3],null,'TEST-001');
```

Sign in as administrator. Set at least one rate under **Rates & reports**. Shared rates become effective on the current Nepal date. The server uses the rate effective on the service date. For a backdated non-historical service, provision the corresponding earlier rate first. Historical AI records always carry zero payment.

Create a test farmer in ward 3 via **Farmers & animals**. Add one animal tag. Invite a third Auth account for the farmer. Look up the correct registry ID and link it.

```sql
select id, full_name, ward_no from public.farmers order by created_at desc;
-- Replace the UUID before running this statement.
select rupa_private.provision('farmer@example.org','Test Farmer','farmer','{}','REPLACE_WITH_FARMER_UUID');
```

Roles, ward assignments, license numbers and farmer links are managed by the project owner. To suspend a profile, set its `is_active` to false and revoke its Auth sessions. Review changes in `rupa_private.audit`. Use named accounts and never share a login.

## 4. Verify sign-in and permissions

- **Administrator MFA.** Enable the authenticator app (TOTP) factor in Supabase Auth. Before enabling enforcement, ensure the project owner can recover administrator access. Run `update rupa_private.settings set admin_mfa=true;` in the SQL Editor. Sign out and back in. An administrator must enroll an authenticator or verify the six-digit code. The database rejects admin requests below AAL2. The setting starts off for initial development. Test recovery before using real data.
- **Optional farmer phone login.** Enable Phone Auth and configure a supported SMS provider first. SMS delivery can incur charges. Pre-create the phone identity and use its international number such as `+977…` as the first argument of `provision` instead of an email. Use the actual farmer UUID. Set `VITE_PHONE_OTP=true` and rebuild. The app requests a code only for existing identities. [Supabase phone setup](https://supabase.com/docs/guides/auth/phone-login).
- Use separate browser profiles or devices for the three roles. Test in HTTPS or localhost and use synthetic locations. Check that a farmer sees only their own approved services, and a technician sees only farmers in assigned wards and their own service logs. A different technician in a different ward should see neither the visit nor its photo.
- Submit a farmer call, record the linked service with a photo, then check the map, accuracy and time in **Administration → Overview**. Test rejection, resubmission and approval. Confirm the payout report uses the server rate and excludes historical entries. Reports calculate approved amounts. They do not transfer money.
- Repeat a visit with the network disabled **after opening the signed-in workspace**. Reconnect and wait for the pending count to reach zero. Use **Sync now** on a second device. Check that only one service appears. The app also refreshes every 30 seconds while visible.

## Operations and limits

Only pending changes are stored in IndexedDB, keyed by project and authenticated user ID. They can contain personal details, GPS and compressed photos. Use trusted devices. The queue survives logout and retries for the same account. Online sign-in and the initial data load are required after a restart. Keep the tab open while offline. No background sync occurs with the app closed. An unsent item can block later changes. Review the first error, retry, or explicitly discard the failed submission. A CSV import is one submission. Discarding it loses the unsent rows. A photo uploaded before a failed transaction may be left unattached in the private bucket.

The shared app uses a role-filtered snapshot, suitable for a pilot. Test performance and add pagination before scaling. Live location streaming between devices and automatic import of old local records are outside this rollout. The full workspace records GPS on service logs. The older standalone checkout register is separate. Device-reported location and Android signals are not server proof of physical presence. Run a live security and device review before operational use.

## Backups and recovery

1. Verify [database backup coverage](https://supabase.com/docs/guides/platform/backups) for the selected plan. Configure a retention period and restore test with the municipality. The database includes Auth, public tables and the private audit/settings schema. Database backups do not include Storage file contents.
2. On a restricted backup host with an encrypted destination outside the repository, set `SUPABASE_URL`, `SUPABASE_SECRET_KEY` and `RUPA_BACKUP_DIR` through the host's secret manager. Run `npm run backup:photos`. This command is for the operator only. It copies the private service photo bucket into a new timestamped directory and writes `manifest.json` only after a successful download. Keep the key out of browser settings and source control.
3. Schedule the photo command alongside database backups, alert on a nonzero exit or missing manifest, protect both copies and periodically restore to an isolated project. Check sample photo paths, account access and report totals. No backup schedule or restore is configured by running the app.
