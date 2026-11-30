'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import GuestAccountMenu from '@/app/guest/GuestAccountMenu'

type GuestAccount = { guestName: string; expiresAt: string }

export function useHeaderGuestAccount(enabled: boolean) {
  const [account, setAccount] = useState<GuestAccount | null | undefined>(undefined)
  const [signingOut, setSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState('')

  useEffect(() => {
    if (!enabled) {
      setAccount(undefined)
      setSignOutError('')
      return
    }
    if (signingOut) return
    let request: AbortController | undefined

    async function refreshAccount() {
      request?.abort()
      const controller = new AbortController()
      request = controller
      try {
        const response = await fetch('/api/guest/account', { cache: 'no-store', signal: controller.signal })
        const result = response.ok ? await response.json() as { account: GuestAccount } : null
        if (controller.signal.aborted) return
        if (result) setAccount(result.account)
        else if (response.status === 401 || response.status === 403) setAccount(null)
        else setAccount(previous => previous ?? null)
      } catch {
        if (!controller.signal.aborted) setAccount(previous => previous ?? null)
      }
    }

    function refreshWhenVisible() {
      if (document.visibilityState === 'visible') void refreshAccount()
    }

    function refreshWhenRestored(event: PageTransitionEvent) {
      if (event.persisted) void refreshAccount()
    }

    void refreshAccount()
    document.addEventListener('visibilitychange', refreshWhenVisible)
    window.addEventListener('pageshow', refreshWhenRestored)
    return () => {
      request?.abort()
      document.removeEventListener('visibilitychange', refreshWhenVisible)
      window.removeEventListener('pageshow', refreshWhenRestored)
    }
  }, [enabled, signingOut])

  const expiresAt = account?.expiresAt
  useEffect(() => {
    if (!expiresAt) return
    const timer = window.setTimeout(() => {
      setAccount(previous => previous?.expiresAt === expiresAt ? null : previous)
    }, Math.max(0, new Date(expiresAt).getTime() - Date.now()))
    return () => window.clearTimeout(timer)
  }, [expiresAt])

  async function signOut() {
    setSigningOut(true)
    setSignOutError('')
    try {
      const response = await fetch('/api/guest/logout', { method: 'POST' })
      if (!response.ok) throw new Error('Sign out failed')
      setAccount(null)
    } catch {
      setSignOutError('Could not sign out. Please try again.')
      return false as const
    } finally {
      setSigningOut(false)
    }
  }

  return { account, signingOut, signOutError, signOut }
}

export default function HeaderGuestAccount({ isOverHero, guest }: {
  isOverHero: boolean
  guest: ReturnType<typeof useHeaderGuestAccount>
}) {
  const { account, signingOut, signOutError, signOut } = guest
  if (account === undefined) return <span aria-hidden="true" className="hidden size-11 lg:block" />
  if (account) return <GuestAccountMenu name={account.guestName} busy={signingOut} onSignOut={signOut} portalLink signOutError={signOutError} />

  return (
    <Link
      href="/guest"
      prefetch={false}
      className={`hidden items-center justify-center whitespace-nowrap border-2 px-4 py-3 text-sm font-bold tracking-wider transition-colors duration-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 lg:inline-flex xl:px-6 ${
        isOverHero
          ? 'border-white text-white hover:bg-white hover:text-dark focus-visible:outline-white'
          : 'border-gold text-dark hover:bg-gold/10 focus-visible:outline-gold'
      }`}
    >
      Guest sign in
    </Link>
  )
}
