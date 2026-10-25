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
  return enabled ? <div className="mb-5 border border-gold/20 bg-gold/5 p-4 text-sm max-lg:rounded-lg"><p className="mb-2 text-dark/70">Local test only · No reservation or charge</p><Link className="font-semibold text-dark underline underline-offset-4 decoration-gold transition-colors hover:decoration-2 focus-visible:outline-dark focus-visible:outline-2 focus-visible:outline-offset-2" href={`/booking/checkout?property=${encodeURIComponent(propertyId)}`}>Open on-site checkout simulation ↗</Link></div> : null
}
