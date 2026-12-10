'use client'

import { useRef, useState, type FormEvent } from 'react'
import { AddressElement, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js'

const button = 'min-h-12 bg-gold px-5 py-3 text-sm font-semibold text-white hover:bg-gold/90 disabled:opacity-50'

export default function CheckoutCardForm({ due, direct, balanceOnly, onVerified, consent, submitLabel, returnUrl, onBusy, billingAddress }: {
  direct?: boolean
  balanceOnly?: boolean
  onVerified: (setupIntentId: string) => Promise<void>
  returnUrl?: string
  onBusy?: (busy: boolean) => void
  billingAddress?: boolean
} & ({ due: string; consent?: string; submitLabel?: string } | { due?: never; consent: string; submitLabel: string })) {
  const stripe = useStripe()
  const elements = useElements()
  const running = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!stripe || !elements || running.current) return
    running.current = true
    setBusy(true)
    onBusy?.(true)
    setError('')
    try {
      const returnAddress = returnUrl ?? (window.location.origin + window.location.pathname + window.location.search)
      if (direct) {
        const result = await stripe.confirmPayment({ elements, redirect: 'if_required', confirmParams: { return_url: returnAddress } })
        if (result.error || result.paymentIntent?.status !== 'requires_capture') {
          throw new Error(result.error?.message || 'The card could not be authorized.')
        }
        await onVerified(result.paymentIntent.id)
      } else {
        const result = await stripe.confirmSetup({ elements, redirect: 'if_required', confirmParams: { return_url: returnAddress } })
        if (result.error || result.setupIntent?.status !== 'succeeded') {
          throw new Error(result.error?.message || 'The card could not be verified.')
        }
        await onVerified(result.setupIntent.id)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Checkout is temporarily unavailable.')
    } finally {
      running.current = false
      setBusy(false)
      onBusy?.(false)
    }
  }

  return <form onSubmit={submit} className="space-y-4">
    <PaymentElement options={billingAddress ? { fields: { billingDetails: { address: 'never', name: 'never' } } } : undefined} />
    {billingAddress ? <AddressElement options={{ mode: 'billing' }} /> : null}
    <p className="text-sm text-dark/70">{consent ?? (direct ? `By continuing, you authorize the payment of ${due}.` : `By continuing, you authorize the payment of ${due} and any remaining balance on the date shown.`)}</p>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    <button type="submit" disabled={!stripe || !elements || busy} className={button}>
      {busy ? 'Processing…' : submitLabel ?? (balanceOnly ? `Pay ${due}` : `Confirm booking · ${due}`)}
    </button>
  </form>
}
