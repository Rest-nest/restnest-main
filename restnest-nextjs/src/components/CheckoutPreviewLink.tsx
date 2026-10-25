'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'

export default function CheckoutPreviewLink({ propertyId }: { propertyId: string }) {
  const [enabled, setEnabled] = useState(false)
  useEffect(() => {
    let active = true
    fetch('/api/checkout/config', { cache: 'no-store' }).then(response => response.json())
      .then(value => { if (active) setEnabled(value.mock === true) }).catch(() => {})
    return () => { active = false }
  }, [])
  return enabled ? <div className="mb-5 rounded-lg border border-gold/30 bg-gold/10 p-4 text-sm"><p className="mb-2 text-dark/70">Local test only · No reservation or charge</p><Link className="font-semibold text-dark underline underline-offset-4" href={`/booking/checkout?property=${encodeURIComponent(propertyId)}`}>Open on-site checkout simulation ↗</Link></div> : null
}
