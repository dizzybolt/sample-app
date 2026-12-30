import 'server-only'
import { createHash, randomBytes } from 'node:crypto'
import { createClient as createAdminClient, type Session } from '@supabase/supabase-js'
import { cookies } from 'next/headers'
import { parseOtpRequest, type OtpRequest } from './otp'

export const DEVICE_COOKIE = '__Host-oma-device'
export const PENDING_COOKIE = '__Host-oma-login'
export const DEVICE_SECONDS = 90 * 24 * 60 * 60
const cookieOptions = { httpOnly: true, secure: true, sameSite: 'strict' as const, path: '/' }

export function deviceAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_DEVICE_ADMIN_KEY
  if (!url || !key) return null
  return createAdminClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } })
}
export async function deviceRpc(admin: NonNullable<ReturnType<typeof deviceAdmin>>, op: string, email = '', hash = '', uid: string | null = null, session: string | null = null) {
  const { data, error } = await admin.rpc('oma_device_admin', { p_op: op, p_email: email, p_hash: hash, p_uid: uid, p_session: session })
  return { data: typeof data === 'string' && !error ? data : null, failed: !!error }
}
export function hashDevice(raw: string | undefined): string | null {
  return raw && /^[A-Za-z0-9_-]{43}$/.test(raw) ? createHash('sha256').update(raw).digest('hex') : null
}
export function newDevice() { return randomBytes(32).toString('base64url') }

// Only decode tokens from a successful Auth verifyOtp response (not external input).
// The service RPC also checks the exact session/user against auth.sessions.
export function issuedIdentity(session: Session | null, email: string) {
  if (!session || session.user.email?.toLowerCase() !== email || !session.user.email_confirmed_at) return null
  try {
    const claims = JSON.parse(Buffer.from(session.access_token.split('.')[1], 'base64url').toString('utf8'))
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    if (claims.sub !== session.user.id || !uuid.test(claims.session_id)) return null
    return { uid: session.user.id, session: String(claims.session_id) }
  } catch { return null }
}
export async function rememberDevice(raw: string) {
  ;(await cookies()).set(DEVICE_COOKIE, raw, { ...cookieOptions, maxAge: DEVICE_SECONDS })
}
export async function rememberLogin(request: OtpRequest) {
  // This cookie only carries the UI request context; it never authorizes access.
  const maxAge = Math.max(120, Math.ceil((request.expiresAt - Date.now()) / 1000) + 120)
  ;(await cookies()).set(PENDING_COOKIE, JSON.stringify(request), { ...cookieOptions, maxAge })
}
export async function pendingLogin() {
  return parseOtpRequest((await cookies()).get(PENDING_COOKIE)?.value)
}
export async function forgetCookie(name: string) {
  ;(await cookies()).set(name, '', { ...cookieOptions, maxAge: 0 })
}
