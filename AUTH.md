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
4. Deploy the **rupa-login** Supabase Edge Function with all three files in [its folder](supabase/functions/rupa-login/). From the repository root use an authenticated Supabase CLI with project deployment rights.

```sh
npx supabase login
npx supabase functions deploy rupa-login --project-ref fjnrhfufegqktzxfefwp --use-api
```

The function accepts pre-login requests, so [config.toml](supabase/config.toml) disables the gateway JWT check **only for this function**. It verifies credentials and the portal, mediates email OTP, and binds grants to Supabase Auth sessions. It does not expose general RPC calls. The [Supabase runtime](https://supabase.com/docs/guides/functions/secrets) supplies project keys. The same-origin website endpoints forward requests to this fixed function and maintain HTTP-only challenge cookies. They need no private Supabase key.
5. Configure email as below. Set the Auth Site URL to the public production domain `https://rupa-animal-sector.vercel.app` for Rupa. Use a public deployment for confirmation links. Enable registration after checking the signup trigger. Release the corresponding frontend and API endpoints together. Confirm that new signups receive farmer access only. On failure keep access closed and check function logs for provider error codes.

## Password recovery

Open `/admin/reset-password` for an administrator or `/reset-password` for a member. Request a new email and copy the **unopened** Reset Password link from that email into the form on the official Rupa site. If the template provides a recovery code, enter it instead. Never share either with support. The link is single use. Request a fresh email if it was opened or expired.

The page accepts only Supabase recovery links for the configured project or a numeric recovery code. It verifies the proof directly through Supabase Auth without following the email redirect. The in-memory recovery session checks the account before updating the password, then signs out. Existing dashboard permissions and the password plus email OTP login still apply. No migration, private key or new environment variable is required. For a code-only email, a project owner can put `{{ .Token }}` in the Supabase **Reset Password** template.

## Settings

Set the following for the intended Vercel environment and in the ignored `.env.phase1.local` for `npm run dev:phase1`. Restart Vite or redeploy after changes. Use a separate backend for preview sites. The static `dist` folder alone has no login server.

| Name | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | HTTPS project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Public key for that project |
| `VITE_SHARED_WORKSPACE` | `true` for all dashboards |

Use the [Supabase email provider](https://supabase.com/docs/guides/auth/auth-email-passwordless) with **Confirm email** enabled, signup confirmation link pointing to the correct Site URL and the **Magic Link** template containing the numeric `{{ .Token }}` instead of a link. Set the OTP length to 6, expiry to 300 seconds and minimum resend interval to 60 seconds. Configure [custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp) for external recipients. Keep secure email change enabled. Disable any unnecessary login providers. Set password policy to at least 8 characters. Supabase Auth handles [password hashing](https://supabase.com/docs/guides/auth/password-security). The application stores no password or email code. Configure provider limits and rate-limit both the public login function and the website endpoints. Never log request bodies. Use HTTPS outside localhost.

## Sign-in and roles

- At `/`, enter an email, profile UUID, unique technician license or linked farmer code and a password. `/admin` uses a separate server endpoint and has no registration. Authentication is shared by both forms. Both endpoints check the portal against the active profile. Login discards the password session and uses a random, HTTP-only, same-site challenge cookie. Verification consumes a one-time database challenge. A resend rotates the challenge and retains the attempt count. Each code lasts five minutes, with a 60-second cooldown and five verification attempts per challenge.
- Only the server can bind the verified OTP [session ID](https://supabase.com/docs/guides/auth/sessions) to the password-verified user and role. The database requires an active Auth session and a matching grant lasting at most eight hours. Neither a direct password-only nor a direct email-only Auth token has workspace access. Browser tokens use tab session storage. Sign out online to revoke the session, especially on shared devices. Offline logout clears local credentials but cannot contact the server. Pending offline changes remain scoped to their owner. Optional administrator authenticator verification still applies when configured.
- Registration collects name, ward, email, a single unique 10-digit phone number, tole, role (Farmer or Technician with license), and password (8+ characters with letters and numbers). Confirm the mailbox by link and then sign in. For existing databases that already ran `verified-login.sql`, apply [phone-uniqueness.sql](supabase/phone-uniqueness.sql) once in the SQL Editor to enforce one account per normalized 10-digit phone number across `profiles` and `auth.users`. The database ignores role and registry claims in signup metadata. A new farmer receives a separate registry entry on first verified login. To link an existing registry record, the owner must verify the person's identity and assign the correct farmer UUID before first login. No automatic matching by phone or name.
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
