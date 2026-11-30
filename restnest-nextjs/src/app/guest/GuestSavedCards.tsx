'use client'

import { useEffect, useState } from 'react'
import styles from './guest.module.css'

export default function GuestSavedCards() {
  const [cards, setCards] = useState<Array<{ id: string; brand: string; last4: string }>>([])
  const [enabled, setEnabled] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/guest/payments/cards', { signal: controller.signal })
      .then(async response => {
        if (response.status === 404 || response.status === 401) return
        setEnabled(true)
        if (!response.ok) throw new Error('Saved cards could not be loaded.')
        setCards((await response.json()).cards)
      })
      .catch(reason => { if (!controller.signal.aborted) setError(reason.message) })
    return () => controller.abort()
  }, [])

  async function addCard() {
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/guest/payments/cards', { method: 'POST' })
      const result = await response.json()
      if (!response.ok || !result.url) throw new Error(result.error || 'Card setup is unavailable.')
      window.location.assign(result.url)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Card setup is unavailable.')
      setBusy(false)
    }
  }

  if (!enabled) return null
  return <article className={styles.paymentPanel}>
    <h3>Saved cards</h3>
    <p className={styles.paymentHint}>Save a test card in Stripe Sandbox to use on a future checkout.</p>
    {cards.map(card => <p key={card.id}>{card.brand.toUpperCase()} ending in {card.last4}</p>)}
    <button type="button" className={styles.signOut} disabled={busy} onClick={() => void addCard()}>{busy ? 'Opening Stripe?' : 'Add a card'}</button>
    {error ? <p role="alert">{error}</p> : null}
  </article>
}
