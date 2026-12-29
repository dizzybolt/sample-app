import { VerifyForm } from '@/components/auth-forms'
import { pendingLogin } from '@/lib/auth/device'

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  const invite = (await searchParams).mode === 'invite'
  return <VerifyForm initialInvite={invite} initialRequest={invite ? null : await pendingLogin()} />
}
