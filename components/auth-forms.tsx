'use client'

import { useActionState, useEffect, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { login, requestCode, verifyCode } from '@/lib/auth/actions'

const inputStyle = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 focus-visible:outline-2 focus-visible:outline-gray-900'
const buttonStyle = 'w-full rounded-lg bg-gray-900 px-4 py-2.5 font-medium text-white disabled:opacity-50'

function AuthCard({ title, children }: { title: string; children: ReactNode }) {
  return <main className="flex min-h-screen items-center justify-center bg-gray-50 p-5">
    <section className="w-full max-w-md space-y-5 rounded-2xl border bg-white p-7 shadow-sm">
      <header><p className="text-xs font-medium text-gray-500">BHPC OMA</p><h1 className="mt-2 text-2xl font-bold text-gray-900">{title}</h1></header>
      {children}
    </section>
  </main>
}
function Field({ name, label, type = 'text', autoComplete, defaultValue }: { name: string; label: string; type?: string; autoComplete?: string; defaultValue?: string }) {
  return <label className="block space-y-1 text-sm font-medium text-gray-800">{label}
    <input className={inputStyle} name={name} type={type} autoComplete={autoComplete} defaultValue={defaultValue} required />
  </label>
}
function Message({ message }: { message: string }) {
  return message ? <p role="status" className="rounded-lg bg-gray-100 p-3 text-sm text-gray-800">{message}</p> : null
}
function Submit({ pending, children }: { pending: boolean; children: ReactNode }) {
  return <button type="submit" disabled={pending} className={buttonStyle}>{pending ? '처리 중…' : children}</button>
}

// Remove obsolete implicit-flow fragments without using or sharing their tokens.
// All new invitation/recovery emails use one-time codes.
function ClearLegacyFragment() {
  useEffect(() => {
    if (window.location.hash) window.history.replaceState(null, '', window.location.pathname + window.location.search)
  }, [])
  return null
}
export function LoginForm() {
  const [message, action, pending] = useActionState(login, '')
  return <AuthCard title="로그인">
    <ClearLegacyFragment />
    <form action={action} className="space-y-4">
      <Field name="login" label="사번 / 등록 아이디 / 이메일" autoComplete="username" />
      <Message message={message} />
      <Submit pending={pending}>로그인</Submit>
    </form>
    <div className="flex flex-wrap gap-4 text-sm underline text-gray-600">
      <Link href="/auth/verify">이메일 인증 코드 입력</Link>
      <Link href="/auth/verify?mode=invite">초대 코드 인증</Link>
    </div>
    <p className="text-sm text-gray-500">관리자가 등록한 계정만 이용할 수 있습니다. 새 브라우저에서는 이메일 인증이 필요합니다.</p>
  </AuthCard>
}
export function VerifyForm({ initialInvite, initialLogin }: { initialInvite: boolean; initialLogin: string }) {
  const [invite, setInvite] = useState(initialInvite)
  const [message, action, pending] = useActionState(verifyCode, '')
  const [sendMessage, sendAction, sendPending] = useActionState(requestCode, '')
  return <AuthCard title="이메일 인증">
    <ClearLegacyFragment />
    <p className="text-sm text-gray-600">받은 이메일의 인증 코드를 입력하세요.</p>
    <div className="flex gap-3 text-sm"><button type="button" onClick={() => setInvite(false)} className="underline">로그인 코드</button><button type="button" onClick={() => setInvite(true)} className="underline">초대 코드</button></div>
    {!invite && <form action={sendAction} className="space-y-3 border-b pb-4">
      <Field name="login" label="사번 / 등록 아이디 / 이메일" autoComplete="username" defaultValue={initialLogin} />
      <Message message={sendMessage} /><Submit pending={sendPending}>인증 코드 다시 발송</Submit>
    </form>}
    <form action={action} className="space-y-4">
      <input type="hidden" name="purpose" value={invite ? 'invite' : 'email'} />
      <Field name="login" label="사번 / 등록 아이디 / 이메일" autoComplete="username" defaultValue={initialLogin} />
      <Field name="code" label="메일 인증 코드" autoComplete="one-time-code" />
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="remember" value="yes" defaultChecked className="mt-1" /><span>이 브라우저 기억하기 (90일). 공용 PC에서는 선택을 해제하세요.</span></label>
      <Message message={message} /><Submit pending={pending}>인증 및 로그인</Submit>
    </form>
    <Link className="text-sm underline" href="/login">로그인으로 돌아가기</Link>
  </AuthCard>
}
