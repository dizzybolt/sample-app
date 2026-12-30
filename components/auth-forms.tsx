'use client'

import { startTransition, useActionState, useEffect, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { login, requestCode, verifyCode } from '@/lib/auth/actions'
import { formatRemaining, remainingSeconds, sameLogin, type OtpRequest, type OtpRequestState } from '@/lib/auth/otp'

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
export function VerifyForm({ initialInvite, initialRequest }: { initialInvite: boolean; initialRequest: OtpRequest | null }) {
  const [invite, setInvite] = useState(initialInvite)
  const [loginId, setLoginId] = useState(initialRequest?.login || '')
  const [code, setCode] = useState('')
  const [remember, setRemember] = useState(true)
  const [showVerificationMessage, setShowVerificationMessage] = useState(false)
  const [message, action, pending] = useActionState(verifyCode, '')
  const [sendState, sendAction, sendPending] = useActionState(requestCode, { message: '', request: initialRequest } satisfies OtpRequestState)
  const [now, setNow] = useState<number | null>(null)
  const request = !invite && sendState.request && sameLogin(loginId, sendState.request.login) ? sendState.request : null
  const remaining = request && now !== null ? remainingSeconds(request.expiresAt, now) : null
  const retry = !invite && sendState.retry && sameLogin(loginId, sendState.retry.login) ? sendState.retry : null
  const resendAt = Math.max(request?.resendAt || 0, retry?.at || 0)
  const resendRemaining = resendAt ? (now === null ? 60 : remainingSeconds(resendAt, now)) : 0
  const expired = remaining === 0
  const busy = pending || sendPending

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(timer)
  }, [])

  function sendLatestCode() {
    setCode('')
    setShowVerificationMessage(false)
    const form = new FormData()
    form.set('login', loginId)
    startTransition(() => sendAction(form))
  }

  return <AuthCard title="이메일 인증">
    <ClearLegacyFragment />
    <div className="grid grid-cols-2 gap-1 rounded-lg bg-gray-100 p-1 text-sm font-medium">
      <button type="button" aria-pressed={!invite} disabled={busy} onClick={() => { setInvite(false); setCode(''); setShowVerificationMessage(false) }} className={`rounded-md py-2 ${!invite ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600'}`}>로그인 코드</button>
      <button type="button" aria-pressed={invite} disabled={busy} onClick={() => { setInvite(true); setCode(''); setShowVerificationMessage(false) }} className={`rounded-md py-2 ${invite ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600'}`}>초대 코드</button>
    </div>
    <form action={action} onSubmit={() => setShowVerificationMessage(true)} className="space-y-4">
      <input type="hidden" name="purpose" value={invite ? 'invite' : 'email'} />
      <label className="block space-y-1 text-sm font-medium text-gray-800">
        사번 / 등록 아이디 / 이메일
        <input className={inputStyle} name="login" value={loginId} onChange={event => { setLoginId(event.target.value); setCode(''); setShowVerificationMessage(false) }} autoComplete="username" maxLength={254} placeholder="예: 0052" readOnly={busy} required />
      </label>
      {!invite && <div className="space-y-2">
        <button type="button" onClick={sendLatestCode} disabled={busy || !loginId.trim() || resendRemaining > 0} className="w-full rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-900 disabled:opacity-50">
          {sendPending ? '발송 요청 중…' : resendRemaining > 0 ? `다시 발송 (${resendRemaining}초 후)` : request ? '인증 코드 다시 발송' : '인증 코드 받기'}
        </button>
        <Message message={sendState.message && (request || !sendState.request) ? sendState.message : ''} />
        {request && !sendState.message && <p className="text-sm text-gray-600">등록된 계정이라면 이메일 인증 코드가 발송됩니다.</p>}
      </div>}
      {invite && <p className="text-sm text-gray-600">관리자가 보낸 초대 이메일의 코드를 입력하세요.</p>}
      <div className="space-y-1">
        <label className="block space-y-1 text-sm font-medium text-gray-800">
          메일 인증 코드
          <input className={inputStyle} name="code" type="text" value={code} onChange={event => setCode(event.target.value)} inputMode="numeric" autoComplete="one-time-code" maxLength={10} placeholder="받은 인증 코드" readOnly={busy} required />
        </label>
        {request && <div className={`flex items-center justify-between text-sm ${expired ? 'text-red-700' : 'text-gray-600'}`}>
          <span>{expired ? '표시 시간이 지났습니다. 새 코드를 요청하세요.' : request.configured ? '남은 인증 시간' : '예상 남은 인증 시간'}</span>
          <span className="font-medium tabular-nums" aria-label="남은 인증 시간">{remaining === null ? '--:--' : formatRemaining(remaining)}</span>
        </div>}
        {request && !request.configured && <p className="text-xs text-gray-500">Supabase 기본 만료 시간 기준이며 실제 설정에 따라 달라질 수 있습니다.</p>}
        {!invite && !request && <p className="text-xs text-gray-500">이미 받은 유효한 코드가 있다면 바로 입력해도 됩니다.</p>}
      </div>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="remember" value="yes" checked={remember} onChange={event => setRemember(event.target.checked)} className="mt-1" /><span>이 브라우저 기억하기 (90일). 공용 PC에서는 선택을 해제하세요.</span></label>
      <Message message={showVerificationMessage ? message : ''} />
      <button type="submit" disabled={busy || !loginId.trim() || !/^\d{6,10}$/.test(code.trim()) || (expired && request?.configured)} className={buttonStyle}>{pending ? '처리 중…' : '인증 및 로그인'}</button>
    </form>
    <Link className="text-sm underline" href="/login">로그인으로 돌아가기</Link>
  </AuthCard>
}
