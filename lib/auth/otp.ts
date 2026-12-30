// The provider remains the final authority on whether an OTP is valid.
// Configure the server-only value to match Authentication > Email OTP expiration.
export const DEFAULT_OTP_SECONDS = 3600
export const RESEND_SECONDS = 60

export type OtpRequest = {
  login: string
  requestedAt: number
  expiresAt: number
  resendAt: number
  configured: boolean
}

export type OtpRequestState = {
  message: string
  request: OtpRequest | null
  retry?: { login: string; at: number }
}

export type OtpDelivery = 'accepted' | 'retry' | 'unavailable'

// Do not assume successful delivery if Auth rejects the request.
export function otpDelivery(error: { status?: number; code?: string } | null): OtpDelivery {
  if (!error) return 'accepted'
  if (error.status === 429 || error.code === 'over_email_send_rate_limit' || error.code === 'over_request_rate_limit') return 'retry'
  return 'unavailable'
}

export function otpDuration(value: string | undefined) {
  const seconds = Number(value)
  return Number.isInteger(seconds) && seconds >= 1 && seconds <= 86400
    ? { seconds, configured: true }
    : { seconds: DEFAULT_OTP_SECONDS, configured: false }
}

export function createOtpRequest(login: string, requestedAt: number, value: string | undefined): OtpRequest {
  const { seconds, configured } = otpDuration(value)
  return {
    login: login.trim(),
    requestedAt,
    expiresAt: requestedAt + seconds * 1000,
    resendAt: requestedAt + RESEND_SECONDS * 1000,
    configured,
  }
}

export function sameLogin(a: string, b: string) {
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}

export function remainingSeconds(deadline: number, now: number) {
  return Math.max(0, Math.ceil((deadline - now) / 1000))
}

export function formatRemaining(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  return `${String(minutes).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}

export function parseOtpRequest(value: string | undefined): OtpRequest | null {
  if (!value) return null
  try {
    const data: unknown = JSON.parse(value)
    if (typeof data !== 'object' || !data) return null
    const item = data as Partial<OtpRequest>
    if (typeof item.login !== 'string' || item.login.length > 254 || !item.login ||
      typeof item.requestedAt !== 'number' || !Number.isSafeInteger(item.requestedAt) ||
      typeof item.expiresAt !== 'number' || !Number.isSafeInteger(item.expiresAt) ||
      item.expiresAt <= item.requestedAt || item.expiresAt - item.requestedAt > 86400000 ||
      typeof item.resendAt !== 'number' || item.resendAt !== item.requestedAt + RESEND_SECONDS * 1000 ||
      typeof item.configured !== 'boolean') return null
    return item as OtpRequest
  } catch {
    return null
  }
}
