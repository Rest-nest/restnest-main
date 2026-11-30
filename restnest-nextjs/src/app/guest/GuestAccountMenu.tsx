'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'

export default function GuestAccountMenu({ name, busy, onSignOut, onInvoices, onHistory, portalLink, signOutError }: {
  name: string
  busy: boolean
  onSignOut: () => Promise<void | false>
  onInvoices?: () => void
  onHistory?: () => void
  portalLink?: boolean
  signOutError?: string
}) {
  const [target, setTarget] = useState<HTMLElement | null>(null)
  const [open, setOpen] = useState(false)
  const container = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const initials = name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase() || 'G'

  useEffect(() => {
    if (!portalLink) setTarget(document.getElementById('guest-account-slot'))
  }, [portalLink])
  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => {
      if (!container.current?.contains(event.target as Node)) setOpen(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setOpen(false); trigger.current?.focus() }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  const menu = (
    <div ref={container} className="relative" onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false)
    }}>
      <button ref={trigger} type="button" aria-label={`Guest account: ${name}`} aria-expanded={open}
        aria-controls="guest-account-panel" onClick={() => setOpen(value => !value)}
        className="flex h-11 w-11 items-center justify-center rounded-full border border-gold/50 bg-[#f7f4ef] text-sm font-semibold tracking-wide text-[#302a25] transition-colors hover:bg-[#ede6dc] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold">
        {initials}
      </button>
      {open ? <div id="guest-account-panel" className="absolute right-0 top-full z-[60] mt-3 w-64 border border-gold/20 bg-white p-5 text-[#302a25] shadow-xl">
        <p className="text-xs uppercase tracking-widest text-stone-500">Your account</p>
        <p className="mt-2 break-words text-sm font-semibold">{name}</p>
        {portalLink ? <Link href="/guest" prefetch={false} onClick={() => setOpen(false)} className="mt-4 block border-t border-gold/20 pt-4 text-sm text-[#302a25] hover:text-gold focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold">Guest portal</Link> : null}
        {onInvoices ? <button type="button" onClick={() => { onInvoices(); setOpen(false) }} className="mt-4 w-full border-t border-gold/20 pt-4 text-left text-sm text-[#302a25] hover:text-gold focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold">Invoices</button> : null}
        {onHistory ? <button type="button" onClick={() => { onHistory(); setOpen(false) }} className="mt-4 w-full border-t border-gold/20 pt-4 text-left text-sm text-[#302a25] hover:text-gold focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold">Booking history</button> : null}
        <button type="button" disabled={busy} onClick={() => { void onSignOut().then(result => { if (result !== false) setOpen(false) }) }}
          className="mt-4 w-full border-t border-gold/20 pt-4 text-left text-sm text-[#302a25] hover:text-gold disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold">
          {busy ? 'Signing out…' : 'Sign out'}
        </button>
        {signOutError ? <p role="alert" className="mt-2 text-xs text-red-700">{signOutError}</p> : null}
      </div> : null}
    </div>
  )
  return portalLink ? menu : target ? createPortal(menu, target) : null
}
