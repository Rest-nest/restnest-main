'use client'

import dynamic from 'next/dynamic'
import { useEffect, useRef, useState } from 'react'
import type { PaymentSummary } from './GuestPortal'
import GuestPaymentActivity from './GuestPaymentActivity'
import styles from './guest.module.css'

const money = (amount: number, currency: string) =>
  new Intl.NumberFormat('en-CA', { style: 'currency', currency, currencyDisplay: 'code' }).format(amount)

const GuestInquiryFinalize = dynamic(() => import('./GuestInquiryFinalize'), {
  loading: () => <p role="status" className={styles.paymentHint}>Opening secure card entry…</p>,
})

export default function GuestInquiryOffer({ reservationId, payment, error, onRetry, onHelp }: {
  reservationId: string
  payment: PaymentSummary | null
  error: string
  onRetry: () => void
  onHelp: () => void
}) {
  const [open, setOpen] = useState(false)
  const [returnedIntent, setReturnedIntent] = useState<string | null>(null)
  const [returnError, setReturnError] = useState(false)
  const [savedLocally, setSavedLocally] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const savedMessage = useRef<HTMLParagraphElement>(null)
  const expired = payment?.inquiryExpired === true
  const pending = Boolean(payment?.inquiryFinalizationPending)
  const saved = savedLocally || Boolean(payment?.inquiryCardSaved)
  useEffect(() => {
    const url = new URL(window.location.href)
    if (url.searchParams.get('inquiry_card_return') !== '1' || url.searchParams.get('reservation') !== reservationId) return
    const intent = url.searchParams.get('inquiry_setup')
    if (intent) {
      setReturnedIntent(intent)
      setOpen(true)
    } else {
      setReturnError(true)
    }
    url.searchParams.delete('inquiry_card_return')
    url.searchParams.delete('inquiry_setup')
    window.history.replaceState(window.history.state, '', url)
  }, [reservationId])

  return <section className={styles.inquiryOffer} aria-labelledby="inquiry-offer-title">
    <div>
      <p className={styles.eyebrow}>Booking offer</p>
      <h2 id="inquiry-offer-title">Review your booking</h2>
      <div aria-live="polite" aria-atomic="true">
        {payment?.total != null ? <p className={styles.stayPaymentTotal}>{money(payment.total, payment.currency)}</p>
          : <p className={styles.paymentHint}>{error || (payment ? 'Booking total unavailable.' : 'Loading your booking offer…')}</p>}
        {payment?.total != null ? <p className={styles.paymentHint}>Booking total</p> : null}
      </div>
    </div>
    <div>
      {payment?.priceBreakdown?.length ? <details className={styles.inquiryBreakdown}>
        <summary>View price breakdown</summary>
        <dl>{payment.priceBreakdown.map((item, index) => <div key={`${item.title}-${index}`}><dt>{item.title}</dt>
          <dd>{money(item.amount, item.currency)}</dd></div>)}</dl>
      </details> : null}
      {payment?.charges?.length ? <GuestPaymentActivity charges={payment.charges} available={payment.chargesAvailable} /> : null}
      {expired ? <>
        <p className={styles.paymentHint}>This offer is no longer available. Contact RestNest for a new offer.</p>
        <div className={`${styles.stayPaymentActions} ${styles.inquiryActions}`}>
          <button type="button" className={styles.signOut} onClick={onHelp}>Contact RestNest</button>
        </div>
      </> : <>
        {saved ? <p ref={savedMessage} tabIndex={-1} role="status" className={styles.paymentHint}>
          <strong>Your card has been saved.</strong> RestNest will email you once your booking is confirmed.
        </p> : null}
        {payment && !open && !saved && !pending ? <p className={styles.paymentHint}>
          RestNest will review your request and email you once your booking is confirmed.
        </p> : null}
        {returnError ? <p role="alert" className={styles.error}>Your card verification did not complete. You can try again from this offer.</p> : null}
        <div className={`${styles.stayPaymentActions} ${styles.inquiryActions}`}>
          {!open && !saved && payment?.inquiryCardAvailable ? <button type="button" className={styles.primaryAction} ref={trigger} onClick={() => { setOpen(true); setReturnError(false) }}>
            Add card
          </button> : null}
          {!open && !payment?.inquiryCardAvailable && !saved && !pending && payment?.paymentUrl ? <a className={styles.primaryAction} href={payment.paymentUrl} target="_blank" rel="noopener noreferrer">
            Continue in Hostaway
          </a> : null}
          {!open && !pending && (saved || payment?.inquiryCardAvailable || payment?.paymentUrl || error) ? <button type="button" className={styles.signOut} onClick={onRetry}>
            {error ? 'Try again' : 'Check booking status'}
          </button> : null}
          {!open && !pending ? <button type="button" className={`${styles.signOut} ${styles.inquiryContact}`} onClick={onHelp}>Contact RestNest</button> : null}
        </div>
        {!open && !saved && !payment?.inquiryCardAvailable && payment?.paymentUrl ? <p className={styles.paymentHint}>Open Hostaway’s secure portal to review the options for this offer.</p> : null}
      </>}
    </div>
    {!expired && !saved && (open || pending) ? <GuestInquiryFinalize reservationId={reservationId} pending={pending}
      onSaved={() => {
        setSavedLocally(true)
        setOpen(false)
        setReturnedIntent(null)
        requestAnimationFrame(() => savedMessage.current?.focus())
      }}
      returnedIntent={returnedIntent} onConfirmed={() => window.location.reload()} onHelp={onHelp} onClose={() => {
        setOpen(false)
        setReturnedIntent(null)
        requestAnimationFrame(() => trigger.current?.focus())
      }} /> : null}
  </section>
}
