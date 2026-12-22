# Rupa shared workspace setup

Use a **new empty development project** and test accounts. No browser demonstration records are imported. Keep the production environment variables unchanged while testing.

## 1. Create the test backend

1. Sign in at [Supabase](https://supabase.com/dashboard) and create an empty project such as `rupa-animal-sector-dev`. Store the database password privately.
2. From the repository root, run `npm ci`, `npm test`, then `npm run db:setup`. The last command only creates a local file.
3. Open [supabase/setup.generated.sql](supabase/setup.generated.sql) in VS Code. Review it and copy the whole file into the new project's SQL Editor. Run once. The script wraps the schema, access policies, checkout register, shared functions, audit tables and private photo bucket in a single transaction. If a statement fails, stop and check the first error. Do not run any of the individual SQL files again. For an existing database, prepare a migration against its current schema first.
4. Follow [Authentication and rollout](AUTH.md) for email delivery, passwords, environment settings, registration and role assignments. The generated script already includes the verified-login migration.

## 2. Open the app

Run `npm run dev:phase1` with the shared settings in `.env.phase1.local`. Open http://localhost:3000/ or http://localhost:3000/admin. Use `npm run dev:demo` with no Supabase variables for a separate local demonstration.

## 3. Prepare test records

Use separate confirmed accounts. For an empty development project, the project owner can run the reviewed [bootstrap](supabase/super-admin-bootstrap.sql) with the confirmed administrator UUID. Authorize a technician with the appropriate license and wards in **Users**. Set at least one service rate in **Rates & reports**. Register a farmer in the same ward and add an animal tag for testing. Inspect audit records in `rupa_private.audit`.

## 4. Verify sign-in and permissions

- **Administrator MFA.** Enable the authenticator app (TOTP) factor in Supabase Auth. Before enabling enforcement, ensure the project owner can recover administrator access. Run `update rupa_private.settings set admin_mfa=true;` in the SQL Editor. Sign out and back in. An administrator must enroll an authenticator or verify the six-digit code. The database rejects admin requests below AAL2. The setting starts off for initial development. Test recovery before using real data.
- Use separate browser profiles or devices for the three roles. Test in HTTPS or localhost and use synthetic locations. Check that a farmer sees only their own approved services, and a technician sees only farmers in assigned wards and their own service logs. A different technician in a different ward should see neither the visit nor its photo.
- Submit a farmer call, record the linked service with a photo, then check the map, accuracy and time in **Administration → Overview**. Test rejection, resubmission and approval. Confirm the payout report uses the server rate and excludes historical entries. Reports calculate approved amounts. They do not transfer money.
- Repeat a visit with the network disabled **after opening the signed-in workspace**. Reconnect and wait for the pending count to reach zero. Use **Sync now** on a second device. Check that only one service appears. The app also refreshes every 30 seconds while visible.

## Operations and limits

Pending changes and cached snapshots are stored in IndexedDB, keyed by project and authenticated user ID. They can contain personal details, GPS and compressed photos. Use trusted devices. The queue survives logout and retries for the same account. Online sign-in and the initial data load are required after a restart. Keep the tab open while offline. No background sync occurs with the app closed. An unsent item can block later changes. Review the first error, retry, or explicitly discard the failed submission. A CSV import is one submission. Discarding it loses the unsent rows. A photo uploaded before a failed transaction may be left unattached in the private bucket.

The shared app uses a role-filtered snapshot, suitable for a pilot. Test performance and add pagination before scaling. Live location streaming between devices and automatic import of old local records are outside this rollout. The full workspace records GPS on service logs. The older standalone checkout register is separate. Device-reported location and Android signals are not server proof of physical presence. Run a live security and device review before operational use.

## Backups and recovery

1. Verify [database backup coverage](https://supabase.com/docs/guides/platform/backups) for the selected plan. Configure a retention period and restore test with the municipality. The database includes Auth, public tables and the private audit/settings schema. Database backups do not include Storage file contents.
2. On a restricted backup host with an encrypted destination outside the repository, set `SUPABASE_URL`, `SUPABASE_SECRET_KEY` and `RUPA_BACKUP_DIR` through the host's secret manager. Run `npm run backup:photos`. This command is for the operator only. It copies the private service photo bucket into a new timestamped directory and writes `manifest.json` only after a successful download. Keep the key out of browser settings and source control.
3. Schedule the photo command alongside database backups, alert on a nonzero exit or missing manifest, protect both copies and periodically restore to an isolated project. Check sample photo paths, account access and report totals. No backup schedule or restore is configured by running the app.
