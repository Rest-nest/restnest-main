'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import HostawayCheckout, { type Review } from '@/components/HostawayCheckout'
import { readHostawayCheckoutAccess, readHostawayCheckoutStay, requestHostawayCheckout, type HostawayCheckoutAccess, type Stay } from '@/lib/checkout/hostaway-browser'

type CheckoutState =
  | { stay: Stay; review: Review }
  | { recovery: HostawayCheckoutAccess }
  | { message: string; retry?: boolean }

export default function LiveCheckout({ slug }: { slug: string }) {
  const propertyPath = `/properties/${encodeURIComponent(slug)}`
  const bookingDetailsUrl = `${propertyPath}?booking=details#booking-section`
  const [state, setState] = useState<CheckoutState | null>(null)
  const [retry, setRetry] = useState(0)
  const [paymentStep, setPaymentStep] = useState(false)

  useEffect(() => {
    const recovery = readHostawayCheckoutAccess(propertyPath)
    if (recovery) {
      setState({ recovery })
      setPaymentStep(true)
      return
    }

    const stay = readHostawayCheckoutStay(propertyPath)
    if (!stay) {
      setState({ message: 'Select your dates and enter your contact details on the property page.' })
      return
    }

    const controller = new AbortController()
    const { checkIn, checkOut, guests } = stay
    requestHostawayCheckout<Review>(propertyPath, { action: 'review', checkIn, checkOut, guests }, controller.signal)
      .then(review => { if (!controller.signal.aborted) setState({ stay, review }) })
      .catch(error => {
        if (!controller.signal.aborted) setState({ message: error instanceof Error ? error.message : 'Checkout is temporarily unavailable.', retry: true })
      })
    return () => controller.abort()
  }, [propertyPath, retry])

  return <main className="min-h-screen bg-white">
    <div className="mx-auto max-w-6xl px-4 py-12 md:px-8 md:py-16">
      <Link href={bookingDetailsUrl} className="text-sm text-dark/70 underline underline-offset-4 hover:text-dark">← Back to property</Link>
      <p className="mt-10 text-xs uppercase tracking-[0.25em] text-gold">RestNest · checkout</p>
      <h1 className="mt-3 text-3xl font-light text-dark md:text-5xl">Your next stay, all in one place.</h1>
      <ol className="mt-8 flex flex-wrap gap-4 border-b border-gold/20 pb-6 text-sm md:gap-8" aria-label="Checkout steps">
        {['Review', 'Payment'].map((label, index) => {
          const active = index === Number(paymentStep)
          return <li key={label} className="flex items-center gap-2" aria-current={active ? 'step' : undefined}>
            <span className={`flex h-8 w-8 shrink-0 items-center justify-center border-2 text-xs font-semibold ${index <= Number(paymentStep) ? 'border-gold bg-gold text-white' : 'border-dark/20 text-dark/50'}`}>{index + 1}</span>
            <span className={active ? 'font-semibold text-dark' : 'text-dark/60'}>{label}</span>
          </li>
        })}
      </ol>
      {state && !('message' in state) ? <HostawayCheckout
        propertyPath={propertyPath}
        checkout={'stay' in state ? state : null}
        recovery={'recovery' in state ? state.recovery : null}
        onPaymentStep={() => setPaymentStep(true)}
        onBack={() => window.location.assign(bookingDetailsUrl)}
      /> : <section className="mt-8 max-w-2xl space-y-4 border-2 border-dark/10 p-6 md:p-8" aria-live="polite">
        <h2 className="text-2xl font-light text-dark">{state ? 'Review unavailable' : 'Preparing your review'}</h2>
        {state && <>
          <p className="text-sm text-dark/70">{state.message}</p>
          {state.retry && <button type="button" className="mr-5 text-sm underline" onClick={() => { setState(null); setRetry(value => value + 1) }}>Try again</button>}
          <Link href={bookingDetailsUrl} className="text-sm underline">Back to booking details</Link>
        </>}
      </section>}
    </div>
  </main>
}
