import { logout } from '@/lib/auth/actions'
export default function DeniedPage() {
  return <main className="flex min-h-screen items-center justify-center bg-gray-50 p-5"><section className="max-w-md space-y-4 rounded-2xl border bg-white p-7">
    <h1 className="text-2xl font-bold">접근 권한 없음</h1><p>등록 상태 또는 계정 권한을 관리자에게 확인해 주세요.</p>
    <form action={logout}><button className="rounded-lg bg-gray-900 px-4 py-2 text-white">로그인으로 돌아가기</button></form>
  </section></main>
}
