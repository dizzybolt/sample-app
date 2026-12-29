import { cookies } from 'next/headers'
import { VerifyForm } from '@/components/auth-forms'
import { PENDING_COOKIE } from '@/lib/auth/device'
export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  return <VerifyForm initialInvite={(await searchParams).mode === 'invite'} initialLogin={(await cookies()).get(PENDING_COOKIE)?.value || ''} />
}
