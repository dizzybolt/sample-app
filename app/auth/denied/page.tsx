import { logout, forgetDevice } from '@/lib/auth/actions'
export default async function DeniedPage({ searchParams }: { searchParams: Promise<{ logout?: string }> }) {
  const failed = (await searchParams).logout === 'failed'
  return <main className="flex min-h-screen items-center justify-center bg-gray-50 p-5"><section className="max-w-md space-y-4 rounded-2xl border bg-white p-7">
    <h1 className="text-2xl font-bold">{failed ? '로그아웃 재시도' : '접근 권한 없음'}</h1>
    <p>{failed ? '세션 해제를 확인하지 못했습니다. 다시 시도해 주세요.' : '등록 상태 또는 계정 권한을 관리자에게 확인해 주세요.'}</p>
    <form action={logout}><button className="rounded-lg bg-gray-900 px-4 py-2 text-white">로그인으로 돌아가기</button></form>
    <form action={forgetDevice}><button className="text-sm underline">이 기기 등록 해제</button></form>
  </section></main>
}
