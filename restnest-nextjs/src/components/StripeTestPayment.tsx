'use client'

import { FormEvent, useEffect, useMemo, useState } from 'react'
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js'
import { loadStripe, StripeElementsOptions } from '@stripe/stripe-js'
import { checkoutRequest } from '@/lib/checkout/client'
import { publicAttempt } from '@/lib/checkout/domain'

type PublicAttempt = ReturnType<typeof publicAttempt>
type SetupResponse = { clientSecret: string; customerSessionClientSecret?: string; publishableKey: string; attempt: PublicAttempt }

function PaymentForm({ attempt, onAttempt }: { attempt: PublicAttempt; onAttempt: (next: PublicAttempt) => void }) {
  const stripe = useStripe()
  const elements = useElements()
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!stripe || !elements || submitting) return

    setSubmitting(true)
    setError('')
    const result = await stripe.confirmPayment({
      elements,
      confirmParams: { return_url: window.location.href },
      redirect: 'if_required',
    })

    if (result.error) {
      setError(result.error.message || 'Stripe could not complete this test payment.')
      setSubmitting(false)
      return
    }

    try {
      const response = await checkoutRequest<PublicAttempt>(`stripe/status?id=${encodeURIComponent(attempt.id)}`)
      onAttempt(response)
    } catch (statusError) {
      setError(statusError instanceof Error ? statusError.message : 'Payment status could not be refreshed.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="border border-dark/10 bg-white p-4 sm:p-5">
        <PaymentElement options={{ layout: 'tabs' }} />
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <button
        type="submit"
        disabled={!stripe || !elements || submitting}
        className="w-full bg-gold px-6 py-4 text-sm font-semibold uppercase tracking-[0.12em] text-white transition hover:bg-dark disabled:cursor-not-allowed disabled:opacity-55"
      >
        {submitting ? 'Processing test payment…' : `${attempt.quote.balanceDueDate ? 'Pay test deposit' : 'Pay test amount'} · ${money(attempt.dueNowCents)}`}
      </button>
      <p className="text-center text-xs leading-5 text-dark/50">
        Stripe Sandbox · Use a Stripe test card. No real charge will be made.
      </p>
    </form>
  )
}

export default function StripeTestPayment({ attempt, onAttempt }: { attempt: PublicAttempt; onAttempt: (next: PublicAttempt) => void }) {
  const [setup, setSetup] = useState<SetupResponse | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    setError('')
    checkoutRequest<SetupResponse>('stripe/payment-intent', { id: attempt.id })
      .then((response) => {
        if (!active) return
        setSetup(response)
        onAttempt(response.attempt)
      })
      .catch((setupError) => {
        if (active) setError(setupError instanceof Error ? setupError.message : 'Stripe Sandbox is unavailable.')
      })
    return () => { active = false }
  }, [attempt.id, onAttempt])

  const stripePromise = useMemo(() => setup ? loadStripe(setup.publishableKey) : null, [setup])
  const options = useMemo<StripeElementsOptions | undefined>(() => setup ? ({
    clientSecret: setup.clientSecret,
    customerSessionClientSecret: setup.customerSessionClientSecret,
    appearance: {
      theme: 'stripe',
      variables: {
        colorPrimary: '#ac9576',
        colorText: '#222933',
        colorDanger: '#b42318',
        borderRadius: '0px',
        fontFamily: 'inherit',
      },
      rules: {
        '.Input': { border: '1px solid rgba(34, 41, 51, 0.18)', boxShadow: 'none' },
        '.Input:focus': { border: '1px solid #ac9576', boxShadow: 'none' },
        '.Tab': { border: '1px solid rgba(34, 41, 51, 0.14)', boxShadow: 'none' },
        '.Tab--selected': { border: '1px solid #ac9576', boxShadow: 'none' },
      },
    },
  }) : undefined, [setup])

  if (error) return <p role="alert" className="border border-red-200 bg-red-50 p-4 text-sm leading-6 text-red-700">{error}</p>
  if (!stripePromise || !options) return <p className="py-6 text-sm text-dark/55">Preparing secure test payment…</p>

  return (
    <Elements stripe={stripePromise} options={options}>
      <PaymentForm attempt={setup?.attempt || attempt} onAttempt={onAttempt} />
    </Elements>
  )
}

function money(cents: number) {
  return new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' }).format(cents / 100)
}
