'use client'

import { FormEvent, useState } from 'react'
import { useRouter } from 'next/navigation'

interface PropertyPasswordGateProps {
  slug: string
  title: string
  location: string
  imageUrl?: string | null
}

export default function PropertyPasswordGate({
  slug,
  title,
  location,
  imageUrl,
}: PropertyPasswordGateProps) {
  const router = useRouter()
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!password || submitting) return

    setSubmitting(true)
    setError('')

    try {
      const response = await fetch(`/api/properties/${encodeURIComponent(slug)}/access`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) {
        setError(result.error || 'We could not verify that password.')
        return
      }

      // Next.js preserves the current scroll position during router.refresh().
      // Reset it before and after the protected page replaces the access gate.
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
      router.refresh()
      window.requestAnimationFrame(() => {
        window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
      })
    } catch {
      setError('We could not verify that password. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="relative min-h-[calc(100vh-5rem)] overflow-hidden bg-[#eee9e1]">
      <div aria-hidden="true" className="absolute inset-0 scale-[1.035] blur-[12px]">
        <div className="relative h-[58vh] min-h-[430px] bg-[#b9b2a8]">
          {imageUrl ? (
            <div
              className="h-full w-full bg-cover bg-center"
              style={{ backgroundImage: `url(${JSON.stringify(imageUrl).slice(1, -1)})` }}
            />
          ) : (
            <div className="h-full w-full bg-gradient-to-br from-[#554d43] via-[#958875] to-[#d2c7b7]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/5 to-black/20" />
          <div className="absolute bottom-12 left-[8%] text-white">
            <div className="mb-3 h-5 w-36 rounded-full bg-white/70" />
            <div className="h-12 w-80 max-w-[70vw] rounded bg-white/85" />
          </div>
        </div>
        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-10 bg-white px-8 py-14 lg:grid-cols-[1fr_22rem]">
          <div className="space-y-6">
            <div className="h-9 w-2/5 rounded bg-[#c7b79f]" />
            <div className="h-4 w-full rounded bg-slate-200" />
            <div className="h-4 w-11/12 rounded bg-slate-200" />
            <div className="h-4 w-4/5 rounded bg-slate-200" />
            <div className="grid grid-cols-3 gap-4 pt-4">
              <div className="h-24 bg-[#eee9e1]" />
              <div className="h-24 bg-[#eee9e1]" />
              <div className="h-24 bg-[#eee9e1]" />
            </div>
          </div>
          <div className="h-72 rounded-sm border border-[#d6c7b0] bg-[#f8f5f0]" />
        </div>
      </div>

      <div className="absolute inset-0 bg-[#171a1d]/38 backdrop-blur-[2px]" />

      <div className="relative z-10 flex min-h-[calc(100vh-5rem)] items-center justify-center px-4 py-12">
        <section
          role="dialog"
          aria-modal="true"
          aria-labelledby="property-access-title"
          className="w-full max-w-md border border-white/70 bg-[#fffdf9]/95 p-7 shadow-[0_30px_90px_rgba(0,0,0,0.32)] backdrop-blur-xl sm:p-10"
        >
          <div className="mx-auto mb-6 flex h-14 w-14 items-center justify-center rounded-full border border-[#ac9576]/35 bg-[#ac9576]/10 text-[#8d7454]">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-7 w-7" aria-hidden="true">
              <rect x="5" y="10" width="14" height="10" rx="2" />
              <path d="M8 10V7a4 4 0 0 1 8 0v3" />
            </svg>
          </div>

          <div className="text-center">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.24em] text-[#9a8060]">Private listing</p>
            <h1 id="property-access-title" className="text-3xl font-light leading-tight text-[#222933]">{title}</h1>
            <p className="mt-2 text-sm text-[#222933]/55">{location}</p>
            <p className="mx-auto mt-5 max-w-sm text-sm leading-6 text-[#222933]/70">
              This property is available by invitation. Enter the password provided by RestNest to view the full listing.
            </p>
          </div>

          <form onSubmit={submit} className="mt-7">
            <label htmlFor="listing-password" className="mb-2 block text-xs font-semibold uppercase tracking-[0.12em] text-[#222933]/70">
              Listing password
            </label>
            <div className="relative">
              <input
                id="listing-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                autoFocus
                aria-invalid={Boolean(error)}
                aria-describedby={error ? 'listing-password-error' : undefined}
                className="h-[52px] w-full border border-[#222933]/20 bg-white px-4 py-3 pr-12 text-base text-[#222933] outline-none transition focus:border-[#ac9576] focus:ring-2 focus:ring-[#ac9576]/20"
                placeholder="Enter password"
              />
              <button
                type="button"
                onClick={() => setShowPassword((visible) => !visible)}
                className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-[#222933]/45 transition hover:text-[#222933]"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="h-5 w-5" aria-hidden="true">
                    <path d="m3 3 18 18M10.6 10.7a2 2 0 0 0 2.7 2.7M9.9 4.3A10.7 10.7 0 0 1 12 4c5 0 8.5 4.2 9.5 6-.4.8-1.3 2.1-2.6 3.3M6.2 6.2C4.4 7.4 3.2 9.1 2.5 10.5 3.5 12.3 7 16.5 12 16.5c.8 0 1.6-.1 2.3-.3" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="h-5 w-5" aria-hidden="true">
                    <path d="M2.5 12S6 6.5 12 6.5 21.5 12 21.5 12 18 17.5 12 17.5 2.5 12 2.5 12Z" />
                    <circle cx="12" cy="12" r="2.5" />
                  </svg>
                )}
              </button>
            </div>

            {error ? <p id="listing-password-error" className="mt-2 text-sm text-red-700" role="alert">{error}</p> : null}

            <button
              type="submit"
              disabled={!password || submitting}
              className="mt-5 flex w-full items-center justify-center bg-[#ac9576] px-5 py-3.5 text-sm font-semibold uppercase tracking-[0.12em] text-white shadow-[0_10px_26px_rgba(172,149,118,0.28)] transition hover:bg-[#947b5c] hover:shadow-[0_12px_30px_rgba(172,149,118,0.38)] disabled:cursor-not-allowed disabled:opacity-55"
            >
              {submitting ? 'Checking…' : 'View property'}
            </button>
          </form>

          <p className="mt-5 text-center text-xs leading-5 text-[#222933]/50">
            Need access? Contact the RestNest team for assistance.
          </p>
        </section>
      </div>
    </main>
  )
}
