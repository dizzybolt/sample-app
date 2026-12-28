# Registered-user access rollout (BHPC OMA)

## Policy
- Administrator registers approved employees in the existing public.app_users registry.
- Invite through Supabase Auth. No public sign-up; employees set their own passwords using the email code. Passwords and tokens never enter project logs or source.
- The server verifies Supabase identity, then checks the registry by Auth UID and verified email. Unregistered or inactive accounts fail closed. Existing admin/user role values are preserved; business operations retain the existing per-table verbs for active registered employees. Fine-grained roles for individual business modules require a separately agreed permissions matrix.
- Company login IDs resolve using BHPC_LOGIN_EMAIL_DOMAIN (default: bh-poloclub.com). An exceptional email can be entered directly, or set a server-only BHPC_LOGIN_ID_ALIASES JSON object in the deployment environment. Never commit individual employee email mappings.
- Business access requires a verified password-authenticated session (signed JWT AMR), not just an existing password hash. Invite and recovery sessions can only set a password, then must sign in again. Business and registry access also require the exact signed JWT session ID to still exist in auth.sessions; a revoked session must fail even before the access token expires.
- Administrators manage roster, invitation and deactivation in Supabase dashboard for this release; no browser service-role key.

## Deployment sequence
1. Verify the actual target repository and Supabase project. Use an isolated staging Supabase project populated with synthetic test data; Vercel Preview must not be publicly connected to production data.
2. Inspect registered emails and Auth identities; verify unique exact email matching. Apply additive migration 20261228042000_registered_user_prepare.sql and then 20261228095000_registered_user_live_session.sql to staging before the restrictive cutover.
3. Configure Auth email/password sign-in, disable public user registration and anonymous sign-in. Require email confirmation, strong passwords (at least 12 characters in UI and Auth settings; leaked-password protection where available), short OTP expiry and appropriate rate limits. Review allowed redirect URLs and site URL.
4. Replace Invite User template with the following (the link has no secret):
   `<h2>BHPC OMA 초대</h2><p>인증 코드: {{ .Token }}</p><p><a href="{{ .SiteURL }}/auth/verify">초대 인증</a></p>`
   Replace Reset Password template with:
   `<h2>BHPC OMA 비밀번호 재설정</h2><p>인증 코드: {{ .Token }}</p><p><a href="{{ .SiteURL }}/auth/verify?mode=recovery">비밀번호 재설정</a></p>`
   Do not change production templates before the new pages exist in production. Old invitation links may need a fresh password recovery email after cutover.
5. Validate the feature branch with Preview and staging. Verify browser access, session persistence and correct account after a clean browser login, pending invite setup, code expiry, recovery, logout, inactive and unregistered users, direct database/API reads and non-destructive write authorization for each role. Verify existing sample, product, order, stock, inbound, sales, claims and export flows.
6. Validate OPS_CORE scripts with their actual authorized service credentials; verify sync-log trigger and storage/FTP workflows. Check the external image-upload API separately: the Next.js login cannot protect a third-party endpoint directly, and it must verify authorized requests itself. Never share service-role credentials.
7. Before production, snapshot RLS policies, grants, function definitions, and Auth templates/settings; ensure a tested administrator credential and rollback procedure. Obtain explicit approval for merge/production deployment. Apply both preparation and live-session migrations and deploy compatible pages/templates; execute strict cutover SQL in a maintenance window coordinated with app deployment. Never leave the UI-only gate as final security.
8. Test again with anon, approved active, inactive and unregistered users; verify no broad API exposure, and confirm local automations are unaffected. Re-run Supabase security advisors. Revoke test app passwords/invalidate sessions as appropriate.
9. If cutover fails, roll back app deployment and exact pre-cutover policy snapshot as required. The emergency helper only reverses restrictive policies and legacy sample/color role changes; it does not undo view/function hardening. Reopening legacy policies is insecure and must be temporary.

## Scope limits
- Production database access is not changed by merging this branch alone. The enforcement script is intentionally not an automatic migration.
- Existing external uploader, FTP-served image files and any outside integration must be reviewed separately.
- Passwordless public self-registration and access based only on a browser UI are not accepted.
