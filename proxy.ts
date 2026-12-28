import { createServerClient } from '@supabase/ssr'
import { NextRequest, NextResponse } from 'next/server'
import { accessState } from '@/lib/auth/access'

const publicPages = new Set(['/login', '/auth/verify', '/auth/password', '/auth/denied'])

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request })
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          response = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options))
        },
      },
    },
  )
  if (publicPages.has(request.nextUrl.pathname)) return response

  const redirectTo = (path: string) => {
    const url = request.nextUrl.clone()
    url.pathname = path
    url.search = ''
    const redirect = NextResponse.redirect(url)
    response.cookies.getAll().forEach(cookie => redirect.cookies.set(cookie))
    redirect.headers.set('Cache-Control', 'private, no-store')
    return redirect
  }

  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) return redirectTo('/login')
  const { data, error: accessError } = await supabase.rpc('claim_registered_user')
  const state = accessError ? 'denied' : accessState(data)
  if (state !== 'ready') return redirectTo(state === 'password_required' ? '/auth/password' : '/auth/denied')
  response.headers.set('Cache-Control', 'private, no-store')
  return response
}

export const config = {
  // Keep app-owned downloadable Excel files behind the access gate.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon.png).*)'],
}
