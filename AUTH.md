# Verified login and rollout

## Existing Rupa database

1. Back up the project and rehearse on a copy. Confirm the workspace schema, storage policies, and functions through `workspace-write.sql` are present. Inspect existing administrators, technicians and previous signup triggers. This upgrade preserves existing roles, including any technician privileges granted by an earlier signup trigger. Review those accounts manually. Make sure existing users have a confirmed email and password before cutover. For invited or passwordless accounts, arrange a secure password setup through Supabase Auth.
2. In the project's SQL Editor check what is already installed. This read-only query returns one row.

```sql
select to_regprocedure('public.workspace_snapshot()') as workspace,
       to_regprocedure('public.verified_role()') as verified_login,
       to_regprocedure('public.technician_applications()') as applications;
```

3. If the workspace is absent, check the project and its schema before continuing. If verified_login is null, run [verified-login.sql](supabase/verified-login.sql) once. For a previous verified-login installation without `public.phone_is_registered(text)`, review [phone-uniqueness.sql](supabase/phone-uniqueness.sql) before continuing. If applications is null, run [technician-applications.sql](supabase/technician-applications.sql) once after verified login. Do not run the generated fresh-project setup on an existing database. The upgrade requires fresh sign-ins. Keep the database and site releases together.
4. Apply [technician-signup-wards.sql](supabase/technician-signup-wards.sql) if needed, then [farmer-password-login.sql](supabase/farmer-password-login.sql). Apply [farmer-profile-edit.sql](supabase/farmer-profile-edit.sql) once to enable farmer-owned contact and address edits. This RPC does not accept an official name or Farmer ID, so those identity fields remain immutable. The latter adds two service-only functions and leaves existing records untouched. Deploy the **rupa-login** Supabase Edge Function with all three files in [its folder](supabase/functions/rupa-login/). From the repository root use an authenticated Supabase CLI with project deployment rights.

```sh
npx supabase login
npx supabase functions deploy rupa-login --project-ref fjnrhfufegqktzxfefwp --use-api
```

The function accepts pre-login requests, so [config.toml](supabase/config.toml) disables the gateway JWT check **only for this function**. It verifies credentials and the portal, mediates email OTP, and binds grants to Supabase Auth sessions. It does not expose general RPC calls. The [Supabase runtime](https://supabase.com/docs/guides/functions/secrets) supplies project keys. The same-origin website endpoints forward requests to this fixed function and maintain HTTP-only challenge cookies. They need no private Supabase key.
5. Configure email as below. Set the Auth Site URL to the public production domain `https://rupa-animal-sector.vercel.app` for Rupa. Use a public deployment for confirmation links. Enable registration after checking the signup trigger. Release the corresponding frontend and API endpoints together. Confirm that new signups receive farmer access only. On failure keep access closed and check function logs for provider error codes.

## Password recovery

Open `/admin/reset-password` for an administrator or `/reset-password` for a member. Request a six-digit code on the site and enter the newest code there. Do not open a reset link from a previous request. The email provider can rewrite links and send users to an older deployment.

Recovery uses the same Supabase **Magic Link or OTP** email template with `{{ .Token }}` as staff sign-in. It requests an email OTP with account creation disabled. Supabase enforces code expiration and rate limits. The in-memory Auth session checks the account before updating its password and signs out afterwards. It never calls the application's login completion step or grants workspace access. Sign in again with the new password. Staff also enter a fresh code.

## Settings

Set the following for the intended Vercel environment and in the ignored `.env.phase1.local` for `npm run dev:phase1`. Restart Vite or redeploy after changes. Use a separate backend for preview sites. The static `dist` folder alone has no login server.

| Name | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | HTTPS project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Public key for that project |
| `VITE_SHARED_WORKSPACE` | `true` for all dashboards |

Use the [Supabase email provider](https://supabase.com/docs/guides/auth/auth-email-passwordless) with **Confirm email** enabled, signup confirmation link pointing to the correct Site URL and the **Magic Link** template containing the numeric `{{ .Token }}` instead of a link. Set the OTP length to 6, expiry to 300 seconds and minimum resend interval to 60 seconds. Configure [custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp) for external recipients. Keep secure email change enabled. Disable any unnecessary login providers. Set password policy to at least 8 characters. Supabase Auth handles [password hashing](https://supabase.com/docs/guides/auth/password-security). The application stores no password or email code. Configure provider limits and rate-limit both the public login function and the website endpoints. Never log request bodies. Use HTTPS outside localhost.

## Sign-in and roles

- At `/`, enter an email, profile UUID, unique technician license or linked farmer code and a password. `/admin` uses a separate server endpoint and has no registration. Both endpoints check the portal against the active profile.
- Ordinary farmers register without CAPTCHA, email confirmation or approval and sign in with their password alone. The Edge Function uses the server-only Supabase Admin API to create the account with `email_confirm: true` and `app_metadata.farmer_self_registration`. This does not establish ownership of the address. Check identity independently before assigning an existing registry record or granting staff privileges. Anyone with access to the mailbox may reset the password. Protect the public signup endpoint with rate limits. No new environment variable is required.
- For older unconfirmed registrations, the service handles Supabase's `email_not_confirmed` response only on the common login. It checks for an active, unlinked ordinary farmer with a valid ward and no technician application before enabling the account, then retries the password through Supabase. No bulk confirmation occurs. An existing password cannot be replaced by registering again.
- Technicians, technician signups and administrators retain the additional email step. The service discards their password session and uses a random, HTTP-only, same-site challenge cookie. A resend rotates the challenge and retains the attempt count. The challenge lasts five minutes with a 60-second cooldown and five verification attempts. Supabase can enforce a shorter email-code lifetime.
- Only the server can bind a Supabase [session ID](https://supabase.com/docs/guides/auth/sessions) to the password-verified farmer or OTP-verified staff member. The database requires an active Auth session and a matching grant lasting at most eight hours. A direct Auth token alone has no workspace access. Browser tokens use tab session storage. Sign out online to revoke the session, especially on shared devices. Offline logout clears local credentials but cannot contact the server. Pending offline changes remain scoped to their owner. Optional administrator authenticator verification still applies when configured.
- Registration collects name, ward (farmers only), email, a unique 10-digit phone number, tole, account type and password (8+ characters with letters and numbers). Only technician applicants enter a license and confirm the mailbox. Apply [phone-uniqueness.sql](supabase/phone-uniqueness.sql) if needed to enforce one account per normalized phone number. The database ignores role and registry claims in signup metadata. A new farmer receives a separate registry entry on first login. A pre-existing registry record requires manual identity checks and explicit assignment.
- A verified administrator can authorize a confirmed farmer in **Users** with a license and wards. This detaches the personal farm link and preserves the underlying farm records. Only a verified Super Admin can promote an administrator. Profile changes invalidate existing access grants. After any role change sign in anew. Use [owner bootstrap](supabase/super-admin-bootstrap.sql) only for a verified initial Super Admin UUID.

## Technician requests

Apply [technician-signup-wards.sql](supabase/technician-signup-wards.sql) after the applications migration for existing projects. This allows requests without an assigned service ward. Administrators must still choose at least one ward before granting access.

- New applicants select **Technician (approval required)** and enter a license at registration. Confirming their email makes the pending request visible. Valid earlier requests in signup metadata are imported by the migration for farmer accounts. Failed signups that returned 503 need to be retried.
- An existing farmer signs in at `/` and chooses **Technician access → Request technician approval**. A rejected applicant can correct the license and apply again. A second pending request is blocked.
- A verified administrator signs in at `/admin` and opens **Users → Technician applications**. Verify the identity and license independently, choose wards and approve or reject the request. The database records the reviewer and time and revokes previous grants on promotion. The applicant signs in again for the technician dashboard. Requests never grant privileges automatically.

## Test accounts and checks

Only the optional operator provisioning script needs a server-only SUPABASE_SERVICE_ROLE_KEY in the private terminal environment. Keep it out of the deployed website and version control. From that terminal, supply the two distinct addresses you control and the ward number, in that order.

```sh
node --env-file=.env.phase1.local scripts/create-test-accounts.mjs farmer@example.org tech@example.org 1
```

This privileged script creates real test accounts and sends confirmation emails. It prints each generated password once in the terminal. It skips existing accounts, does not change the admin, and assigns the technician a unique test license. Confirm each mailbox, then use the address and generated password at `/`. Use the existing administrator credentials at `/admin`. Disable the test profiles and revoke their sessions when testing ends.

Run `npm test` and `npm run build -- --mode phase1`. The automated tests exercise the login handler with simulated Auth responses and real PostgreSQL functions in PGlite, for both fresh setup and upgrade. Before rollout verify SMTP and browser sessions with separate browser profiles. Check invalid passwords, wrong portals, wrong and expired codes, resend timing, exhausted attempts, logout, linked farm visibility, technician ward scope, administrative controls and rejection of direct calls before verification.
