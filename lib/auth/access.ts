// Access states are returned by the database, never by user-editable metadata.
export type AccessState = 'ready' | 'password_required' | 'denied'
export function accessState(value: unknown): AccessState {
  return value === 'ready' || value === 'password_required' ? value : 'denied'
}

export function resolveLoginEmail(input: string): string | null {
  const id = input.trim().toLowerCase()
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(id)) return id
  if (!/^[a-z0-9][a-z0-9._-]{0,63}$/.test(id)) return null
  const domain = process.env.BHPC_LOGIN_EMAIL_DOMAIN || 'bh-poloclub.com'
  // Numeric employee IDs always use the company convention, preserving leading zeros.
  if (/^\d+$/.test(id)) return 'a' + id + '@' + domain.toLowerCase()
  // Optional server-only mapping for non-company email accounts.
  try {
    const aliases: unknown = JSON.parse(process.env.BHPC_LOGIN_ID_ALIASES || '{}')
    if (aliases && typeof aliases === 'object' && Object.hasOwn(aliases, id)) {
      const email = (aliases as Record<string, unknown>)[id]
      return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email.toLowerCase() : null
    }
  } catch { return null }
  return id + '@' + domain.toLowerCase()
}

export function nextForAccess(state: AccessState): string {
  return state === 'ready' ? '/' : state === 'password_required' ? '/auth/password' : '/auth/denied'
}
