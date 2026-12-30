import { createClient } from '@/lib/supabase/client'

export async function uploadFetch(endpoint: 'upload-image' | 'upload-only', init: RequestInit) {
  const base = process.env.NEXT_PUBLIC_OMA_UPLOAD_API_URL || 'https://sample-upload-api.onrender.com'
  const url = new URL(base)
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('업로드 서버 설정을 확인하세요.')
  const { data: { session }, error } = await createClient().auth.getSession()
  if (error || !session?.access_token) throw new Error('로그인이 필요합니다.')
  const headers = new Headers(init.headers)
  headers.set('Authorization', 'Bearer ' + session.access_token)
  return fetch(new URL(endpoint, url.origin + '/'), {
    ...init, headers, credentials: 'omit', redirect: 'error',
  })
}
