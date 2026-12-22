# Verified login and rollout

## Existing Rupa database

1. Back up the project and rehearse on a copy. Confirm the workspace schema, storage policies, and functions through `workspace-write.sql` are present. Inspect existing administrators, technicians and previous signup triggers. This upgrade preserves existing roles, including any technician privileges granted by an earlier signup trigger. Review those accounts manually. Make sure existing users have a confirmed email and password before cutover. For invited or passwordless accounts, arrange a secure password setup through Supabase Auth.
2. Configure the settings below and prepare the matching Vercel deployment. Schedule the migration and release together. The upgrade immediately requires new verified sessions and blocks the previous UI. Until the upgrade, keep public registrations disabled if the old technician trigger is installed.
3. Run only [verified-login.sql](supabase/verified-login.sql) once in the project's SQL editor. The transaction replaces the signup trigger and access checks and creates private challenge and session tables. Never run the generated fresh-project setup on an existing database. Never reapply the old bootstrap. No changes to existing passwords, role assignments or farm records are required. Existing users without a profile require owner review.
4. Enable email registration, deploy the matching build, sign in afresh and complete the checks below. For an empty project use [Phase 1](PHASE1.md) instead. On failure keep access closed, investigate logs without logging tokens, and roll back the application and schema together from the rehearsed backup if necessary.

## Settings

Set the following for the intended Vercel environment and in the ignored `.env.phase1.local` for `npm run dev:phase1`. Restart Vite or redeploy after changes. Use a separate backend for preview sites. The static `dist` folder alone has no login server.

| Name | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | HTTPS project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Public key for that project |
| `VITE_SHARED_WORKSPACE` | `true` for all dashboards |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only Supabase secret or service role key. Never add a VITE_ prefix, print it, or commit it. |

Use the [Supabase email provider](https://supabase.com/docs/guides/auth/auth-email-passwordless) with **Confirm email** enabled, signup confirmation link pointing to the correct Site URL and the **Magic Link** template containing the numeric `{{ .Token }}` instead of a link. Set the OTP length to 6, expiry to 300 seconds and minimum resend interval to 60 seconds. Configure [custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp) for external recipients. Keep secure email change enabled. Disable any unnecessary login providers. Set password policy to at least 8 characters. Supabase Auth handles [password hashing](https://supabase.com/docs/guides/auth/password-security). The application stores no password or email code. Configure provider limits and rate-limit the two login endpoints by client IP at the deployment edge. Never log request bodies. Use HTTPS outside localhost.

## Sign-in and roles

- At `/`, enter an email, profile UUID, unique technician license or linked farmer code and a password. `/admin` uses a separate server endpoint and has no registration. Authentication is shared by both forms. Both endpoints check the portal against the active profile. Login discards the password session and uses a random, HTTP-only, same-site challenge cookie. Verification consumes a one-time database challenge. A resend rotates the challenge and retains the attempt count. Each code lasts five minutes, with a 60-second cooldown and five verification attempts per challenge.
- Only the server can bind the verified OTP [session ID](https://supabase.com/docs/guides/auth/sessions) to the password-verified user and role. The database requires an active Auth session and a matching grant lasting at most eight hours. Neither a direct password-only nor a direct email-only Auth token has workspace access. Browser tokens use tab session storage. Sign out online to revoke the session, especially on shared devices. Offline logout clears local credentials but cannot contact the server. Pending offline changes remain scoped to their owner. Optional administrator authenticator verification still applies when configured.
- Registration collects name, ward, email, a single unique 10-digit phone number, tole, role (Farmer or Technician with license), and password (8+ characters with letters and numbers). Confirm the mailbox by link and then sign in. For existing databases that already ran `verified-login.sql`, apply [phone-uniqueness.sql](supabase/phone-uniqueness.sql) once in the SQL Editor to enforce one account per normalized 10-digit phone number across `profiles` and `auth.users`. The database ignores role and registry claims in signup metadata. A new farmer receives a separate registry entry on first verified login. To link an existing registry record, the owner must verify the person's identity and assign the correct farmer UUID before first login. No automatic matching by phone or name.
- A verified administrator can authorize a confirmed farmer in **Users** with a license and wards. This detaches the personal farm link and preserves the underlying farm records. Only a verified Super Admin can promote an administrator. Profile changes invalidate existing access grants. After any role change sign in anew. Use [owner bootstrap](supabase/super-admin-bootstrap.sql) only for a verified initial Super Admin UUID.

## Test accounts and checks

From a trusted private terminal with the migrated project settings, supply the two distinct addresses you control and the ward number, in that order.

```sh
node --env-file=.env.phase1.local scripts/create-test-accounts.mjs farmer@example.org tech@example.org 1
```

This privileged script creates real test accounts and sends confirmation emails. It prints each generated password once in the terminal. It skips existing accounts, does not change the admin, and assigns the technician a unique test license. Confirm each mailbox, then use the address and generated password at `/`. Use the existing administrator credentials at `/admin`. Disable the test profiles and revoke their sessions when testing ends.

Run `npm test` and `npm run build -- --mode phase1`. The automated tests exercise the login handler with simulated Auth responses and real PostgreSQL functions in PGlite, for both fresh setup and upgrade. Before rollout verify SMTP and browser sessions with separate browser profiles. Check invalid passwords, wrong portals, wrong and expired codes, resend timing, exhausted attempts, logout, linked farm visibility, technician ward scope, administrative controls and rejection of direct calls before verification.
