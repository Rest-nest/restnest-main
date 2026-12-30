'use client'

import { useEffect, useRef, useState } from 'react'
import styles from './guest.module.css'

type SavedCard = { id: string; brand: string; last4: string; expiryMonth: number; expiryYear: number }

const cardLabel = (card: SavedCard) => `${card.brand.toUpperCase()} ending in ${card.last4}`
const cardExpiry = (card: SavedCard) => `${String(card.expiryMonth).padStart(2, '0')}/${card.expiryYear}`

export default function GuestSavedCards() {
  const [cards, setCards] = useState<SavedCard[] | null>(null)
  const [enabled, setEnabled] = useState(false)
  const [live, setLive] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [selectedCard, setSelectedCard] = useState<SavedCard | null>(null)
  const [removing, setRemoving] = useState(false)
  const [removeError, setRemoveError] = useState('')
  const [notice, setNotice] = useState('')
  const addButton = useRef<HTMLButtonElement>(null)
  const removeDialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/guest/payments/cards', { signal: controller.signal })
      .then(async response => {
        if (response.status === 404 || response.status === 401) return
        setEnabled(true)
        if (!response.ok) throw new Error('Saved cards could not be loaded.')
        const result = await response.json()
        setCards(result.cards)
        setLive(result.live === true)
      })
      .catch(reason => { if (!controller.signal.aborted) setError(reason.message) })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (!selectedCard) return
    const dialog = removeDialog.current
    dialog?.showModal()
    return () => { dialog?.close() }
  }, [selectedCard])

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

  function closeRemoveDialog() {
    removeDialog.current?.close()
    setSelectedCard(null)
  }

  async function removeCard() {
    if (!selectedCard || removing) return
    setRemoving(true)
    setRemoveError('')
    try {
      const response = await fetch('/api/guest/payments/cards', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cardId: selectedCard.id }),
      })
      if (response.status === 401) throw new Error('Sign in again to manage your saved cards.')
      if (response.status === 404) throw new Error('This card is no longer available. Refresh the page to update your list.')
      if (!response.ok) throw new Error('We couldn’t remove this card. Please try again.')
      closeRemoveDialog()
      addButton.current?.focus()
      setCards(current => current?.filter(card => card.id !== selectedCard.id) ?? null)
      setNotice(`${cardLabel(selectedCard)} was removed.`)
    } catch (cause) {
      setRemoveError(cause instanceof Error && !(cause instanceof TypeError) ? cause.message : 'We couldn’t remove this card. Please try again.')
    } finally {
      setRemoving(false)
    }
  }

  if (!enabled) return null
  return (
    <article className={styles.paymentPanel}>
      <div className={`${styles.paymentPanelHeading} ${styles.savedCardsHeading}`}>
        <h3>Cards for future bookings</h3>
        <button ref={addButton} type="button" className={styles.signOut} disabled={busy} onClick={() => void addCard()}>
          <span aria-hidden="true">+</span> {busy ? 'Opening Stripe…' : 'Add a card'}
        </button>
      </div>
      <p className={styles.paymentHint}>{live ? 'Save a card for future RestNest checkouts. Any scheduled booking payments stay in place if you remove a card here.' : 'Save a test card with Stripe Sandbox for future checkouts.'}</p>
      {cards?.length ? (
        <ul className={styles.savedCardsList}>
          {cards.map(card => (
            <li key={card.id} className={styles.savedCardRow}>
              <div>
                <p className={styles.savedCardName}>{cardLabel(card)}</p>
                <p className={styles.savedCardExpiry}>Expires {cardExpiry(card)}</p>
              </div>
              <button
                type="button"
                className={styles.savedCardRemove}
                aria-label={`Remove ${cardLabel(card)}, expires ${cardExpiry(card)}`}
                onClick={() => {
                  setSelectedCard(card)
                  setRemoveError('')
                  setNotice('')
                }}
              >Remove</button>
            </li>
          ))}
        </ul>
      ) : cards ? <p className={styles.savedCardsEmpty}>No cards saved for future bookings.</p> : null}
      {notice ? <p role="status" className={styles.paymentHint}>{notice}</p> : null}
      {error ? <p role="alert" className={styles.savedCardsError}>{error}</p> : null}

      <dialog
        ref={removeDialog}
        className={styles.savedCardDialog}
        aria-labelledby="remove-saved-card-title"
        aria-describedby="remove-saved-card-description"
        onCancel={event => { event.preventDefault(); if (!removing) closeRemoveDialog() }}
      >
        <h3 id="remove-saved-card-title">Remove saved card?</h3>
        <p id="remove-saved-card-description" className={styles.paymentHint}>
          {selectedCard ? <>Remove <strong>{cardLabel(selectedCard)}</strong> (expires {cardExpiry(selectedCard)}) from your account. You can add it again for a future checkout.</> : null}
        </p>
        {removeError ? <p role="alert" className={styles.savedCardsError}>{removeError}</p> : null}
        <div className={styles.paymentPanelActions}>
          <button type="button" className={styles.signOut} disabled={removing} onClick={closeRemoveDialog}>Keep card</button>
          <button type="button" className={styles.primaryAction} disabled={removing} onClick={() => void removeCard()}>{removing ? 'Removing…' : 'Remove card'}</button>
        </div>
      </dialog>
    </article>
  )
}
