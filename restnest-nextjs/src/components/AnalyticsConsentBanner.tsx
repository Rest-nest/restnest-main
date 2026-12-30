'use client'

import { useEffect, useState } from 'react'
import { getVisitorId } from '@/lib/analytics/client'
import { CONSENT_EVENT, CONSENT_POLICY_VERSION, hasConsentDecision, setAnalyticsConsent } from '@/lib/analytics/consent'

/**
 * Explicit analytics consent. No first-party events and no third-party
 * analytics scripts are loaded until the visitor chooses "Accept".
 */
export default function AnalyticsConsentBanner() {
  const [visible, setVisible] = useState(false)
  const [busy, setBusy] = useState(false)

  const analyticsConfigured =
    process.env.NEXT_PUBLIC_FIRST_PARTY_ANALYTICS_ENABLED === 'true' ||
    Boolean(process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID) ||
    Boolean(process.env.NEXT_PUBLIC_META_PIXEL_ID)
  const bannerEnabled = process.env.NEXT_PUBLIC_ANALYTICS_CONSENT_BANNER_ENABLED !== 'false'

  useEffect(() => {
    if (!analyticsConfigured || !bannerEnabled) return
    const update = () => setVisible(!hasConsentDecision())
    update()
    window.addEventListener(CONSENT_EVENT, update)
    window.addEventListener('storage', update)
    return () => {
      window.removeEventListener(CONSENT_EVENT, update)
      window.removeEventListener('storage', update)
    }
  }, [analyticsConfigured, bannerEnabled])

  async function choose(granted: boolean) {
    if (busy) return
    setBusy(true)
    setAnalyticsConsent(granted)
    setVisible(false)
    // The Supabase recorder uses local consent. Only the full Worker has a consent API.
    if (process.env.NEXT_PUBLIC_SYNC_ANALYTICS_CONSENT !== 'true') {
      setBusy(false)
      return
    }
    try {
      await fetch('/api/analytics/consent', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          visitorId: getVisitorId(),
          analytics: granted,
          policyVersion: CONSENT_POLICY_VERSION,
        }),
        keepalive: true,
        credentials: 'same-origin',
      })
    } catch {
      // Consent is already stored locally; a failed sync must not trap the visitor.
    } finally {
      setBusy(false)
    }
  }

  if (!visible) return null

  return (
    <div
      role="region"
      aria-label="Analytics consent"
      className="fixed inset-x-0 bottom-0 z-[100] border-t border-[#C9A14A]/40 bg-[#0f1113] px-5 py-4 text-white shadow-2xl"
    >
      <div className="mx-auto flex max-w-6xl flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <p className="max-w-3xl text-sm leading-relaxed text-white/80">
          We use first-party analytics to understand site usage. We only record these page views after your
          consent. Read our <a className="text-[#C9A14A] underline" href="/privacy-policy">privacy policy</a>.
        </p>
        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => choose(false)}
            className="rounded border border-white/30 px-4 py-2 text-sm font-medium transition hover:bg-white/10 disabled:opacity-50"
          >
            Decline
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => choose(true)}
            className="rounded bg-[#C9A14A] px-4 py-2 text-sm font-semibold text-[#111] transition hover:bg-[#d9b45f] disabled:opacity-50"
          >
            Accept analytics
          </button>
        </div>
      </div>
    </div>
  )
}
