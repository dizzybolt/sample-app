'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { cookies } from 'next/headers'
import { createClient } from '@/lib/supabase/server'
import { resolveLoginEmail } from './access'
import { createOtpRequest, otpDelivery, RESEND_SECONDS, type OtpDelivery, type OtpRequestState } from './otp'
import { DEVICE_COOKIE, PENDING_COOKIE, deviceAdmin, deviceRpc, hashDevice, newDevice, issuedIdentity, rememberDevice, rememberLogin, pendingLogin, forgetCookie } from './device'

const genericError = '입력 정보를 확인하거나 관리자에게 문의해 주세요.'
const serviceError = '현재 로그인 서비스를 이용할 수 없습니다. 잠시 후 다시 시도해 주세요.'
const retryMessage = '인증 코드 발송이 잠시 제한되었습니다. 60초 후 다시 요청해 주세요. 새 코드는 발송되지 않았습니다.'
const mailMessage = '등록된 계정이라면 이메일 인증 코드가 발송됩니다. 받은 코드를 입력해 주세요.'
type Client = Awaited<ReturnType<typeof createClient>>

async function endSession(client: Client) {
  const { data: { session } } = await client.auth.getSession()
  if (!session) return true
  const result = await client.rpc('oma_end_device_session')
  const signedOut = await client.auth.signOut({ scope: 'local' })
  // An app session grant OR its underlying Auth session must be revoked.
  return (!result.error && result.data === true) || !signedOut.error
}

async function sendCode(email: string): Promise<OtpDelivery> {
  const admin = deviceAdmin()
  if (!admin) return 'unavailable'
  const eligible = await deviceRpc(admin, 'eligible', email)
  if (eligible.failed) return 'unavailable'
  // Do not disclose whether an account is registered.
  if (eligible.data !== 'ok') return 'accepted'
  const client = await createClient()
  const { error } = await client.auth.signInWithOtp({ email, options: { shouldCreateUser: false } })
  // Keep provider details server-side; never log codes, emails, or tokens.
  if (error) console.warn('OTP request rejected', { code: error.code, status: error.status })
  return otpDelivery(error)
}

export async function login(_: string, form: FormData): Promise<string> {
  const loginId = String(form.get('login') || '').trim()
  const email = resolveLoginEmail(loginId)
  if (!email || loginId.length > 254) return genericError
  const admin = deviceAdmin()
  if (!admin) return serviceError
  const client = await createClient()
  if (!await endSession(client)) return serviceError
  const hash = hashDevice((await cookies()).get(DEVICE_COOKIE)?.value)
  if (hash) {
    const lookup = await deviceRpc(admin, 'lookup', email, hash)
    if (lookup.failed) return serviceError
    if (lookup.data) {
      // generateLink never sends mail; the token is consumed only on the server.
      const issued = await admin.auth.admin.generateLink({ type: 'magiclink', email })
      if (!issued.error && issued.data.user.id === lookup.data && issued.data.properties.hashed_token) {
        const verified = await client.auth.verifyOtp({ token_hash: issued.data.properties.hashed_token, type: 'email' })
        const identity = !verified.error && issuedIdentity(verified.data.session, email)
        if (identity && identity.uid === lookup.data) {
          const attached = await deviceRpc(admin, 'attach', email, hash, identity.uid, identity.session)
          if (attached.data === 'ok') {
            const access = await client.rpc('claim_registered_user')
            if (!access.error && access.data === 'ready') {
              await forgetCookie(PENDING_COOKIE)
              revalidatePath('/', 'layout')
              redirect('/')
            }
          }
        }
        await endSession(client)
      }
      return serviceError
    }
  }
  const requestedAt = Date.now()
  const previous = await pendingLogin()
  if (previous && resolveLoginEmail(previous.login) === email && previous.resendAt > requestedAt) {
    await rememberLogin({ ...previous, login: loginId })
    redirect('/auth/verify')
  }
  const delivery = await sendCode(email)
  if (delivery !== 'accepted') return delivery === 'retry' ? retryMessage : serviceError
  await rememberLogin(createOtpRequest(loginId, requestedAt, process.env.BHPC_EMAIL_OTP_EXPIRY_SECONDS))
  redirect('/auth/verify')
}

export async function requestCode(_: OtpRequestState, form: FormData): Promise<OtpRequestState> {
  const loginId = String(form.get('login') || '').trim()
  const email = resolveLoginEmail(loginId)
  if (!email || loginId.length > 254) return { message: genericError, request: null }
  const previous = await pendingLogin()
  const requestedAt = Date.now()
  // Treat equivalent input formats as the same mailbox for the resend cooldown.
  if (previous && resolveLoginEmail(previous.login) === email && previous.resendAt > requestedAt) {
    const request = { ...previous, login: loginId }
    await rememberLogin(request)
    return { message: '잠시 후 다시 요청해 주세요. 이미 받은 최신 코드를 사용할 수 있습니다.', request }
  }
  const delivery = await sendCode(email)
  if (delivery !== 'accepted') {
    const request = previous && resolveLoginEmail(previous.login) === email && previous.expiresAt > requestedAt
      ? { ...previous, login: loginId }
      : null
    return {
      message: delivery === 'retry' ? retryMessage : serviceError,
      request,
      ...(delivery === 'retry' ? { retry: { login: loginId, at: Date.now() + RESEND_SECONDS * 1000 } } : {}),
    }
  }
  const request = createOtpRequest(loginId, requestedAt, process.env.BHPC_EMAIL_OTP_EXPIRY_SECONDS)
  await rememberLogin(request)
  return { message: mailMessage, request }
}

export async function verifyCode(_: string, form: FormData): Promise<string> {
  const email = resolveLoginEmail(String(form.get('login') || ''))
  const token = String(form.get('code') || '').replace(/\s/g, '')
  const type = form.get('purpose') === 'invite' ? 'invite' : 'email'
  if (!email || !/^\d{6,10}$/.test(token) || String(form.get('login') || '').length > 254) return genericError
  const admin = deviceAdmin()
  if (!admin) return serviceError
  const eligible = await deviceRpc(admin, 'eligible', email)
  if (eligible.failed) return serviceError
  if (eligible.data !== 'ok') return '인증 코드가 올바르지 않거나 만료되었습니다.'
  const client = await createClient()
  if (!await endSession(client)) return serviceError
  const verified = await client.auth.verifyOtp({ email, token, type })
  const identity = !verified.error && issuedIdentity(verified.data.session, email)
  if (!identity) {
    if (!verified.error) await endSession(client)
    return '인증 코드가 올바르지 않거나 만료되었습니다.'
  }
  const oldHash = hashDevice((await cookies()).get(DEVICE_COOKIE)?.value)
  const raw = newDevice()
  const hash = hashDevice(raw)!
  const enrollment = await deviceRpc(admin, 'enroll', email, hash, identity.uid, identity.session)
  if (enrollment.data !== 'ok') {
    await endSession(client)
    return serviceError
  }
  // This browser remembers one account. Switching accounts requires fresh email proof.
  if (oldHash && (await deviceRpc(admin, 'revoke', '', oldHash)).data !== 'ok') {
    await deviceRpc(admin, 'revoke', '', hash)
    await endSession(client)
    return serviceError
  }
  const access = await client.rpc('claim_registered_user')
  if (access.error || access.data !== 'ready') {
    await deviceRpc(admin, 'revoke', '', hash)
    await endSession(client)
    return serviceError
  }
  if (form.get('remember') === 'yes') await rememberDevice(raw)
  else {
    // Shared PC: device token is valid only in this session; logout revokes its authorization.
    await forgetCookie(DEVICE_COOKIE)
  }
  await forgetCookie(PENDING_COOKIE)
  revalidatePath('/', 'layout')
  redirect('/')
}

export async function logout() {
  const client = await createClient()
  if (!await endSession(client)) redirect('/auth/denied?logout=failed')
  revalidatePath('/', 'layout')
  redirect('/login')
}

export async function forgetDevice() {
  const admin = deviceAdmin()
  const hash = hashDevice((await cookies()).get(DEVICE_COOKIE)?.value)
  if (hash && (!admin || (await deviceRpc(admin, 'revoke', '', hash)).data !== 'ok')) {
    redirect('/auth/denied?logout=failed')
  }
  await forgetCookie(DEVICE_COOKIE)
  await logout()
}
