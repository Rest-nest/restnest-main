'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { getSessionId, getVisitorId } from '@/lib/analytics/client'
import { CONSENT_EVENT, hasAnalyticsConsent, readConsent } from '@/lib/analytics/consent'
import { publicPagePath, referrerOrigin } from '@/lib/analytics-track'

export default function AnalyticsBeacon() {
  const pathname = usePathname()
  useEffect(() => {
    const path = publicPagePath(pathname)
    if (!path) return
    let view: { id: string; session_id: string; visitor_id: string } | undefined
    let started = 0
    function send(fields: Record<string, unknown>) {
      void fetch('/api/analytics/pageview', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...view, ...fields, page_path: path, consent: readConsent() }),
        keepalive: true, referrerPolicy: 'no-referrer',
      }).catch(() => {})
    }
    function start() {
      if (!hasAnalyticsConsent()) {
        view = undefined
        return
      }
      if (view || !window.crypto?.randomUUID) return
      view = { id: crypto.randomUUID(), visitor_id: getVisitorId(), session_id: getSessionId() }
      started = Date.now()
      send({ page_title: document.title, referrer: referrerOrigin(document.referrer) })
    }
    function finish() {
      const seconds = Math.round((Date.now() - started) / 1000)
      if (view && seconds > 0 && hasAnalyticsConsent()) send({ duration_seconds: seconds })
      view = undefined
    }
    const timer = window.setTimeout(start, 0)
    window.addEventListener(CONSENT_EVENT, start)
    window.addEventListener('storage', start)
    window.addEventListener('pagehide', finish)
    window.addEventListener('pageshow', start)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener(CONSENT_EVENT, start)
      window.removeEventListener('storage', start)
      window.removeEventListener('pagehide', finish)
      window.removeEventListener('pageshow', start)
      finish()
    }
  }, [pathname])
  return null
}
