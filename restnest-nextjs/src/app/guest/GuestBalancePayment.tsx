'use client'

import { Elements } from '@stripe/react-stripe-js'
import { loadStripe } from '@stripe/stripe-js'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import CheckoutCardForm from '@/components/CheckoutCardForm'
import type { HostawayCheckoutAccess } from '@/lib/checkout/hostaway-browser'
import styles from './guest.module.css'

type Setup = HostawayCheckoutAccess & { clientSecret: string; publishableKey: string; customerSessionClientSecret?: string }
type Status = { state: string }

async function request<T>(body: Record<string, unknown>): Promise<T> {
  const response = await fetch('/api/guest/payments/finalize', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || !result) throw new Error(result?.error || 'Payment is temporarily unavailable.')
  return result
}

export default function GuestBalancePayment({ amountCents, due, deadline, pending, onPaid, onClose }: {
  amountCents: number; due: string; deadline: string | null; pending?: boolean; onPaid: () => void; onClose: () => void
}) {
  const [setup, setSetup] = useState<Setup | null>(null)
  const [submitted, setSubmitted] = useState(Boolean(pending))
  const [busy, setBusy] = useState(!pending)
  const [error, setError] = useState('')
  const running = useRef(false)
  const started = useRef(false)
  const stripe = useMemo(() => setup ? loadStripe(setup.publishableKey) : null, [setup])

  const submit = useCallback(async (action: 'setup' | 'capture' | 'status') => {
    if (running.current) return
    running.current = true
    setBusy(true)
    setError('')
    try {
      if (action === 'setup') {
        setSetup(await request<Setup>({ action, amountCents }))
      } else {
        setSubmitted(true)
        const { state } = await request<Status>({ action, attemptId: setup?.attemptId, token: setup?.token })
        if (state === 'paid' || state === 'refresh') onPaid()
        if (state === 'not_submitted' || state === 'cancelled') {
          setSetup(null)
          setSubmitted(false)
          setError('The payment did not complete. Review the balance before trying again.')
        }
      }
    } catch (err) { setError(err instanceof Error ? err.message : 'Payment is temporarily unavailable.') }
    finally { setBusy(false); running.current = false }
  }, [amountCents, setup, onPaid])

  useEffect(() => {
    if (pending || started.current) return
    started.current = true
    void submit('setup')
  }, [pending, submit])

  return <section className={styles.paymentPanel} aria-label="Finalize payment">
    <h4>Finalize payment</h4>
    {!pending ? <dl><dt>Pay now</dt><dd>{due}</dd>{deadline ? <><dt>Due date</dt><dd>{deadline}</dd></> : null}
      <dt>Remaining after payment</dt><dd>CA$0.00</dd></dl> : null}
    {error ? <p role="alert">{error}</p> : null}
    {submitted ? <>
      <p role="status">Check your payment status before starting another payment.</p>
      <button type="button" className={styles.primaryAction} disabled={busy} onClick={() => void submit('status')}>Check payment status</button>
    </> : stripe && setup ? <Elements stripe={stripe} options={{ clientSecret: setup.clientSecret, customerSessionClientSecret: setup.customerSessionClientSecret }}>
      <CheckoutCardForm due={due} direct balanceOnly onVerified={() => submit('capture')} />
    </Elements> : busy || !error ? <p role="status" className={styles.paymentHint}>Loading secure card details…</p>
      : <button type="button" className={styles.primaryAction} onClick={() => void submit('setup')}>Retry loading card details</button>}
    <button type="button" className={styles.signOut} disabled={busy} onClick={onClose}>{submitted ? 'Close' : 'Cancel'}</button>
  </section>
}
