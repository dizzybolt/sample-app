import { redirect } from 'next/navigation'
import { PasswordForm } from '@/components/auth-forms'
import { createClient } from '@/lib/supabase/server'
import { accessState } from '@/lib/auth/access'
export default async function PasswordPage() {
  const client = await createClient()
  const { data: { user } } = await client.auth.getUser()
  if (!user) redirect('/login')
  const access = await client.rpc('claim_registered_user')
  if (access.error || accessState(access.data) === 'denied') redirect('/auth/denied')
  return <PasswordForm />
}
