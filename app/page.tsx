import { redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { headers } from 'next/headers'

export default async function Home() {
  try {
    const session = await auth.api.getSession({ headers: await headers() })
    if (session?.user) {
      redirect('/dashboard')
    }
  } catch {}
  redirect('/login')
}
