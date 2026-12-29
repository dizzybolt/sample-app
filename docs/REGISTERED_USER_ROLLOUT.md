# BHPC OMA — registered-device rollout

## Policy
- Administrators manage the approved roster and Auth invitations in Supabase. Public signup/anonymous Auth are disabled. Existing admin/user database roles and operation-specific policies are preserved.
- Company IDs resolve to BHPC_LOGIN_EMAIL_DOMAIN (default bh-poloclub.com). Exceptional registered emails may be entered directly or mapped in the server-only BHPC_LOGIN_ID_ALIASES JSON value.
- First login on a browser: existing invited user enters a real email OTP, or an existing user requests a login OTP (never create accounts). No password setup or recovery. Legacy password authentication does not grant business access.
- The server verifies OTP, checks the exact verified Auth identity and registry, creates a random 256-bit device credential, stores its SHA-256 digest in a non-exposed schema, and grants the exact live Auth session access.
- A remembered browser (one account per browser, fixed 90-day maximum, HTTPS-only HttpOnly/SameSite=Strict host cookie) can subsequently sign in by ID. The trusted server validates the device/registry and creates and consumes a Supabase magic-link token without sending email. The token is never returned to the browser. A new browser, cleared cookies, account switch, expired/revoked trust or shared-PC opt-out requires a fresh OTP. No fingerprint or IP is used as identity.
- Normal logout revokes app session authorization and signs out locally while retaining device trust. Explicit device removal revokes the credential and all its app session grants. Registry deactivation, email change, removal or relinking revokes existing device trust even if reactivated. Active session, exact user/email and valid device are checked for every guarded business/registry operation.
- Server-only SUPABASE_DEVICE_ADMIN_KEY is the secret key for the same Supabase project as NEXT_PUBLIC_SUPABASE_URL; never expose it to the browser, commits or logs. All device admin RPC permissions are restricted to service_role. Existing OPS_CORE service-role workflows retain access independent of device trust.
- A copied device cookie is a bearer credential until expiry/revocation. Use company-managed browsers, shared-device opt-out, and revoke trust on lost devices. Supabase-generated session and refresh tokens are still subject to the app authorization checks.

## Deployment / integration sequence
1. Confirm target repo/project. Never connect an unprotected Preview to production data. Stage from synthetic data only.
2. Apply preparation migration 20261228042000_registered_user_prepare.sql, then 20261228095000_registered_user_live_session.sql and 20261228100000_registered_device_login.sql. The last migration prepares private device tables and service-only RPCs without activating device enforcement.
3. Configure Auth email OTP with public signup and anonymous sign-in disabled, appropriate short OTP expiration/rate limits and allowlisted redirect URLs/site URL. Invite template:
   `<h2>BHPC OMA 초대</h2><p>인증 코드: {{ .Token }}</p><p><a href="{{ .SiteURL }}/auth/verify?mode=invite">초대 인증</a></p>`
   Magic link or OTP template:
   `<h2>BHPC OMA 이메일 인증</h2><p>인증 코드: {{ .Token }}</p><p><a href="{{ .SiteURL }}/auth/verify">인증 코드 입력</a></p>`
   No secret in links. Do not change the production template before matching pages exist.
4. Set SUPABASE_DEVICE_ADMIN_KEY in Vercel server environment for the feature Preview only, then deploy. Verify the existing Preview URL, API URL, public key and aliases reference the test project, never prod. Do not put this key in any NEXT_PUBLIC variable.
5. Apply restrictive cutover 20261228043000_registered_user_enforce.sql (if not already installed), then 20261228101000_registered_device_enforce.sql. This atomically switches the guard from password to device sessions; existing password sessions no longer authorize business data. Both cutovers are outside automatic migrations, require deliberate sequencing in a maintenance window and are re-runnable without reverting the new device guard.
6. Test real invitation/login OTP, first device enrollment, logout & stale JWT denial, same browser ID-only re-entry without mail, fresh browser OTP, invalid code, opt-out, expiry, device revocation, disabled account/reactivation, direct RLS and Render API access, admin vs user, and existing functional modules. Verify OPS_CORE service role and synthetic upload/FTP.
7. Production only after all gates pass and authorized: snapshot pre-cutover SQL grants/policies/functions/Auth settings and keep a tested OTP-capable administrator account. Stage approved production secret env and template safely, deploy compatible code, activate device cutover. Test actual production in limited read-only manner, verify local automation. Do not delete test resources until production smoke test passes.
8. Rollback: restore compatible prior application and original password-session guard using the live-session migration and prior registry policy if reverting this rollout; restore exact original Auth configuration. Never reopen legacy public business policies except as an explicitly approved temporary incident response. Device tables may remain private until separately retired. For full rollback use saved exact policy/grant snapshots.

## Scope limits
- Existing public FTP-served image links are separate from app login; server upload endpoint must check the same claim RPC.
- No admin browser service key. Revoking an individual device is possible by trusted server or DB administration; there is no roster-management UI in this release.
