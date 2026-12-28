'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { accessState, nextForAccess, resolveLoginEmail } from './access'

const genericError = '입력 정보를 확인하거나 관리자에게 문의해 주세요.'

export async function login(_: string, form: FormData): Promise<string> {
  const email = resolveLoginEmail(String(form.get('login') || ''))
  const password = String(form.get('password') || '')
  if (!email || !password) return genericError
  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) return genericError
  const result = await supabase.rpc('claim_registered_user')
  const state = result.error ? 'denied' : accessState(result.data)
  if (state === 'denied') await supabase.auth.signOut({ scope: 'local' })
  redirect(nextForAccess(state))
}

export async function requestRecovery(_: string, form: FormData): Promise<string> {
  const email = resolveLoginEmail(String(form.get('login') || ''))
  if (!email) return genericError
  const supabase = await createClient()
  // A uniform response avoids revealing whether an account is registered.
  await supabase.auth.resetPasswordForEmail(email)
  return '등록된 계정이라면 인증 메일이 발송됩니다. 받은 인증 코드를 입력해 주세요.'
}

export async function verifyCode(_: string, form: FormData): Promise<string> {
  const email = resolveLoginEmail(String(form.get('login') || ''))
  const token = String(form.get('code') || '').replace(/\s/g, '')
  const type = form.get('purpose') === 'recovery' ? 'recovery' : 'invite'
  if (!email || !/^\d{6,10}$/.test(token)) return genericError
  const supabase = await createClient()
  const { error } = await supabase.auth.verifyOtp({ email, token, type })
  if (error) return '인증 코드가 올바르지 않거나 만료되었습니다.'
  const result = await supabase.rpc('claim_registered_user')
  if (result.error || accessState(result.data) === 'denied') {
    await supabase.auth.signOut({ scope: 'local' })
    redirect('/auth/denied')
  }
  redirect('/auth/password')
}

export async function setPassword(_: string, form: FormData): Promise<string> {
  const password = String(form.get('password') || '')
  if (password.length < 12 || password.length > 72 || password !== String(form.get('confirm') || '')) {
    return '비밀번호는 12~72자이며 확인 입력과 일치해야 합니다.'
  }
  const supabase = await createClient()
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) redirect('/login')
  const access = await supabase.rpc('claim_registered_user')
  if (access.error || accessState(access.data) === 'denied') {
    await supabase.auth.signOut({ scope: 'local' })
    redirect('/auth/denied')
  }
  const { error: updateError } = await supabase.auth.updateUser({ password })
  if (updateError) return '비밀번호를 설정하지 못했습니다. 인증 메일을 다시 요청해 주세요.'
  // Require a fresh password login after initial setup or recovery.
  await supabase.auth.signOut({ scope: 'global' })
  redirect('/login')
}

export async function logout() {
  const supabase = await createClient()
  await supabase.auth.signOut({ scope: 'local' })
  redirect('/login')
}
