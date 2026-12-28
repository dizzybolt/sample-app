import { VerifyForm } from '@/components/auth-forms'
export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  return <VerifyForm initialRecovery={(await searchParams).mode === 'recovery'} />
}
