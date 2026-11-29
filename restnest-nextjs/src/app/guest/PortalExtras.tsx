'use client'

import GuestSkeleton from './GuestSkeleton'

import { FormEvent, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { demoBookings, demoOffers, PortalOffer, PortalRequest, supportTopics } from '@/lib/guest-portal/catalog'
import styles from './guest.module.css'

export type ExtraView = 'experiences' | 'help' | 'invoices'
const money = (value: number, currency = 'CAD') => new Intl.NumberFormat('en-CA', { style: 'currency', currency }).format(value)
const invoiceDate = (value: string | null | undefined) => value
  ? new Intl.DateTimeFormat('en-CA', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value.slice(0, 10)}T12:00:00Z`))
  : 'To be confirmed'

interface InvoiceStay {
  number: string
  listingName: string
  checkIn: string | null
  checkOut: string | null
}

interface InvoicePayment {
  currency: string
  total: number | null
  balance: number | null
  paid?: number | null
  paymentUrl?: string | null
}

export function PortalExtras({ view, demo, supportEnabled, paymentsEnabled, stay, payment, paymentLoading, paymentError, onPayments }: { view: ExtraView; demo: boolean; supportEnabled: boolean; paymentsEnabled: boolean; stay?: InvoiceStay | null; payment?: InvoicePayment | null; paymentLoading?: boolean; paymentError?: string; onPayments: () => void }) {
  const [offers, setOffers] = useState<PortalOffer[]>(demo ? demoOffers : [])
  const [requests, setRequests] = useState<PortalRequest[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [topic, setTopic] = useState<string>(supportTopics[0])
  const [message, setMessage] = useState('')
  const [selectedOffer, setSelectedOffer] = useState<PortalOffer | null>(null)
  const [requestOpen, setRequestOpen] = useState(false)
  const [invoice, setInvoice] = useState<(typeof demoBookings)[number] | null>(null)
  const [invoiceDetailsOpen, setInvoiceDetailsOpen] = useState(false)
  const requestDialog = useRef<HTMLDialogElement>(null)
  const invoiceDialog = useRef<HTMLDialogElement>(null)
  const requestId = useRef<string | null>(null)
  const mounted = useRef(true)

  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  useEffect(() => {
    if (demo || view === 'invoices' || (view === 'help' && !supportEnabled)) return
    const controller = new AbortController()
    setLoading(true); setError('')
    fetch(`/api/guest/${view === 'experiences' ? 'services' : 'support'}`, { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || 'Details unavailable.')
        if (!controller.signal.aborted) {
          if (view === 'experiences') setOffers(data.offers)
          else setRequests(data.requests)
        }
      }).catch(cause => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Details unavailable.') })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [demo, view, supportEnabled])

  useEffect(() => { if (requestOpen) requestDialog.current?.showModal(); else requestDialog.current?.close() }, [requestOpen])
  useEffect(() => { if (invoice) invoiceDialog.current?.showModal(); else invoiceDialog.current?.close() }, [invoice])
  useEffect(() => { setInvoiceDetailsOpen(false) }, [stay?.number])

  function openRequest(offer: PortalOffer | null = null) {
    setSelectedOffer(offer); setTopic(offer ? 'Concierge request' : supportTopics[0])
    setMessage(''); setError(''); requestId.current = null; setRequestOpen(true)
  }

  async function submitRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const text = message.trim()
    if (text.length < 10 || text.length > 2000) { setError('Please enter 10–2,000 characters.'); return }
    requestId.current ??= crypto.randomUUID()
    const id = requestId.current
    setLoading(true); setError('')
    try {
      const requestMessage = selectedOffer ? `${selectedOffer.title}: ${text}` : text
      if (requestMessage.length > 2000) throw new Error('Please shorten your message.')
      if (!demo) {
        const response = await fetch('/api/guest/support', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, topic, message: requestMessage, offerId: selectedOffer?.id ?? null }) })
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || 'Your request could not be saved.')
      }
      if (!mounted.current) return
      setRequests(previous => [{ id, topic, message: requestMessage, status: 'open', reply: null, created_at: new Date().toISOString() }, ...previous.filter(item => item.id !== id)])
      setNotice(demo ? 'Request saved for this session.' : 'Your request has been saved. Check Help for updates from your host.')
      setRequestOpen(false)
    } catch (cause) { if (mounted.current) setError(cause instanceof Error ? cause.message : 'Request unavailable.') }
    finally { if (mounted.current) setLoading(false) }
  }

  const stagingBooking = Boolean(stay?.number.startsWith('RN-STG-'))
  const paidAmount = payment?.paid ?? (payment?.total != null && payment.balance != null ? payment.total - payment.balance : null)
  const stayEnded = view === 'experiences' && error === 'Stay access has ended.'

  return <section className={styles.portalSection}>
    <p className={styles.eyebrow}>{view === 'experiences' ? 'Make more of your stay' : view === 'invoices' ? 'Your RestNest stays' : 'Your RestNest host'}</p>
    <h2>{view === 'experiences' ? 'A stay, made yours.' : view === 'invoices' ? 'Your invoices.' : 'We’re here for you.'}</h2>
    <p className={styles.sectionLead}>{view === 'experiences' ? 'A private chef, a quiet moment, a day out. Make the stay your own.' : view === 'invoices' ? 'Your booking documents, together in one place.' : 'A comfortable stay starts with a little support.'}</p>
    {loading && !requestOpen ? <GuestSkeleton variant={view === 'invoices' ? 'history' : 'cards'} label="Loading your guest services" /> : null}
    {error && !requestOpen && !stayEnded ? <p role="alert" className={styles.error}>{error}</p> : null}
    {notice ? <div role="status" aria-live="polite" className={styles.supportNotice}>
      <span className={styles.supportNoticeIcon} aria-hidden="true">✓</span>
      <div><strong>Request sent</strong><p>{notice}</p></div>
      <button type="button" onClick={() => setNotice('')} aria-label="Dismiss confirmation">×</button>
    </div> : null}

    {view === 'experiences' ? <>
      {stayEnded ? <div className={styles.conciergeEnded} role="status">
        <span className={styles.conciergeEndedIcon} aria-hidden="true">✓</span>
        <div><p className={styles.eyebrow}>Thank you for staying with us</p><h3>Your stay has ended.</h3>
          <p>{stay?.checkOut ? `Your check-out was ${invoiceDate(stay.checkOut)}. ` : ''}Concierge requests are available for upcoming and current stays. To arrange a service for another visit, select that booking from your booking history.</p>
          <a href="mailto:info@restnest.ca" className={styles.inlineLink}>Contact RestNest for assistance ↗</a>
        </div>
      </div> : <>
      <div className={styles.conciergeIntro}><strong>Thoughtfully arranged, just for you.</strong><p>Choose a service and share your preferences. Your host will confirm availability and the final quote before booking.</p><span>Reservation add-ons are available in Payments.</span></div>
      <div className={styles.conciergeServices}>{!error && offers.map(offer => <article key={offer.id} className={styles.conciergeService}>
        <div className={styles.conciergeServiceCopy}>
          <p className={styles.eyebrow}>{offer.category}</p><h3>{offer.title}</h3>
          {offer.description.length > 220 ? <details className={styles.conciergeDescription}><summary><span className={styles.conciergePreview}>{offer.description.slice(0, 220).replace(/\s+\S*$/, '')}…</span><span className={styles.conciergeReadMore}>View service details <span aria-hidden="true">+</span></span></summary><p>{offer.description}</p></details> : <p>{offer.description}</p>}
        </div>
        <div className={styles.conciergeServiceAction}><span className={styles.eyebrow}>{offer.priceCents == null ? 'Personalized quote' : 'Starting from'}</span>
          <strong>{offer.priceCents == null ? 'On request' : money(offer.priceCents / 100, offer.currency)}</strong>
          <small>{offer.priceCents == null ? 'Share your preferences for a tailored quote.' : `${offer.currency} · Final pricing, taxes and fees confirmed by your host.`}</small>
          {demo || supportEnabled ? <button type="button" className={styles.primaryAction} onClick={() => openRequest(offer)}>Request this service <span aria-hidden="true">↗</span></button> : <p>Contact your host to arrange this service.</p>}
        </div>
      </article>)}</div>
      {!loading && !error && offers.length === 0 ? <p className={styles.information}>Your host has not published services for this property yet.</p> : null}
      </>}
      <details className={styles.accordion}><summary>Explore your next RestNest stay</summary><p>Find your next RestNest home.</p><Link href="/properties" className={styles.inlineLink}>Explore the collection ↗</Link></details>
    </> : null}

    {view === 'help' ? <>
      <div className={styles.helpGrid}>
        <article className={styles.offerCard}><p className={styles.eyebrow}>Let’s take care of it</p><h3>What can we help with?</h3><p>Arrival questions, something in the home, or a special request for your stay.</p>
          {demo || supportEnabled ? <button type="button" className={styles.primaryAction} onClick={() => openRequest()}>Write a request</button> : <p>Use the host contact details provided with your booking.</p>}
        </article>
        <article className={styles.offerCard}><h3>A few quick answers</h3>
          <details className={styles.accordion}><summary>When will I receive my door code?</summary><p>Your door code becomes available 24 hours before check-in when your booking and entry details are confirmed. Open the Stay guide for access details.</p></details>
          <details className={styles.accordion}><summary>Can I arrive early or leave later?</summary><p>Ask your host before changing your arrival or departure time. Availability depends on the home’s preparation schedule.</p></details>
          <details className={styles.accordion}><summary>Where can I find my invoice?</summary><p>Use Invoices for booking documents. Your host can help when a document has not been published.</p></details>
        </article>
      </div>
      <p className={styles.information}>For an immediate emergency in Canada, call 911. Requests here are not an emergency service.</p>
      <h3 className={styles.sectionSubheading}>Your requests</h3>
      {requests.length === 0 ? <p className={styles.sectionLead}>No requests yet.</p> : requests.map(item => <article className={styles.requestCard} key={item.id}><div><strong>{item.topic}</strong><span className={styles.statusTag}>{item.status.replace('_', ' ')}</span></div><p>{item.message}</p>{item.reply ? <p className={styles.information}><strong>Your host:</strong> {item.reply}</p> : <small>Awaiting your host’s response.</small>}</article>)}
    </> : null}

    {view === 'invoices' ? demo ? <div className={styles.invoiceList}>{demoBookings.map(booking => <article className={styles.invoiceRow} key={booking.number}>
      <div><p className={styles.eyebrow}>{booking.number}</p><h3>{booking.listingName}</h3><p>{booking.checkIn} — {booking.checkOut}</p></div>
      <div><strong>{money(booking.total)}</strong><p>{booking.balance ? `${money(booking.balance)} remaining` : 'Paid in full'}</p></div>
      <button type="button" className={styles.signOut} onClick={() => setInvoice(booking)}>View booking summary</button>
    </article>)}</div> : <div className={styles.invoiceCollection}>
      <article className={styles.invoiceRecord}>
        <div className={styles.invoiceRecordSummary}>
          <div className={styles.invoiceRecordIdentity}>
            <p className={styles.eyebrow}>Reservation #{stay?.number ?? 'Unavailable'}</p>
            <h3>{stay?.listingName ?? 'Your RestNest stay'}</h3>
          </div>
          <div className={styles.invoiceRecordDates}>
            <span>Stay</span>
            <strong>{invoiceDate(stay?.checkIn)} — {invoiceDate(stay?.checkOut)}</strong>
          </div>
          <div className={styles.invoiceRecordTotal}>
            <span>Total</span>
            <strong>{payment?.total == null ? paymentLoading ? 'Loading…' : 'Unavailable' : money(payment.total, payment.currency)}</strong>
            <small>{payment?.balance == null ? stagingBooking ? 'Test booking' : 'Payment details' : payment.balance > 0 ? `${money(payment.balance, payment.currency)} remaining` : 'Paid in full'}</small>
          </div>
          <button type="button" className={styles.invoiceDetailsButton} aria-expanded={invoiceDetailsOpen} onClick={() => setInvoiceDetailsOpen(open => !open)}>
            {invoiceDetailsOpen ? 'Hide details' : 'View details'}
            <span aria-hidden="true">{invoiceDetailsOpen ? '−' : '+'}</span>
          </button>
        </div>
        {invoiceDetailsOpen ? <div className={styles.invoiceRecordDetails}>
          <div className={styles.invoiceStayDetails}>
            <div><span>Check-in</span><strong>{invoiceDate(stay?.checkIn)}</strong></div>
            <div><span>Check-out</span><strong>{invoiceDate(stay?.checkOut)}</strong></div>
          </div>
          {paymentLoading ? <GuestSkeleton variant="payments" label="Loading payment details" /> : null}
          {paymentError ? <p role="alert" className={styles.error}>{paymentError}</p> : null}
          {payment ? <div className={styles.invoiceMoney}>
            <div><span>Total</span><strong>{payment.total == null ? 'Unavailable' : money(payment.total, payment.currency)}</strong></div>
            <div><span>Paid</span><strong>{paidAmount == null ? 'Unavailable' : money(paidAmount, payment.currency)}</strong></div>
            <div><span>Remaining</span><strong>{payment.balance == null ? 'Unavailable' : money(payment.balance, payment.currency)}</strong></div>
          </div> : null}
          <div className={styles.invoiceDocuments}>
            <div><p className={styles.eyebrow}>Official documents</p><p>{stagingBooking ? 'Test booking — no official invoice or receipt is available.' : payment?.paymentUrl ? 'Your official Hostaway invoice, receipt and booking documents are available.' : 'No official invoice or receipt has been published for this reservation yet.'}</p></div>
            <div className={styles.invoiceActions}>{paymentsEnabled ? <button type="button" className={styles.primaryAction} onClick={onPayments}>View payment details</button> : null}{!stagingBooking && payment?.paymentUrl ? <a className={styles.signOut} href={payment.paymentUrl} target="_blank" rel="noopener noreferrer">Open Hostaway documents <span aria-hidden="true">↗</span></a> : null}</div>
          </div>
        </div> : null}
      </article>
    </div> : null}

    <dialog ref={requestDialog} className={`${styles.portalDialog} ${styles.serviceRequestDialog}`} onCancel={() => setRequestOpen(false)} onClose={() => setRequestOpen(false)} aria-labelledby="request-title" aria-describedby="request-intro">
      <div className={styles.dialogHeader}><div><p className={styles.eyebrow}>{selectedOffer ? 'Your RestNest concierge' : 'Your RestNest host'}</p><h3 id="request-title">{selectedOffer ? selectedOffer.title : 'A little help from your host'}</h3></div><button type="button" className={styles.dialogClose} disabled={loading} onClick={() => setRequestOpen(false)} aria-label="Close request">×</button></div>
      <p id="request-intro" className={styles.requestIntro}>{selectedOffer ? 'Tell us what you have in mind. We’ll help arrange the details for your stay.' : 'Share your question or request, and your host will help with the next steps.'}</p>
      <form onSubmit={submitRequest} className={`${styles.requestForm} ${styles.serviceRequestForm}`}>
        {selectedOffer ? <dl className={styles.requestContext}><div><dt>Request type</dt><dd>Concierge request</dd></div><div><dt>Starting price</dt><dd>{selectedOffer.priceCents == null ? 'On request' : `${money(selectedOffer.priceCents / 100, selectedOffer.currency)} ${selectedOffer.currency}`}</dd></div></dl> : <div className={styles.requestField}><label htmlFor="support-topic">What can we help with?</label><select id="support-topic" value={topic} onChange={event => setTopic(event.target.value)}>{supportTopics.map(value => <option key={value}>{value}</option>)}</select></div>}
        <div className={styles.requestField}><label htmlFor="support-message">{selectedOffer ? 'Your preferences' : 'Your message'} <span aria-hidden="true">*</span></label><p id="request-message-hint">{selectedOffer ? 'Include your preferred date and time, number of guests, and any special requirements.' : 'Add the details your host needs to help you. Please enter at least 10 characters.'}</p><textarea id="support-message" aria-describedby="request-message-hint request-message-count" autoFocus rows={5} minLength={10} maxLength={selectedOffer ? 1800 : 2000} required value={message} onChange={event => setMessage(event.target.value)} placeholder={selectedOffer ? 'For example: Dinner for 4 on November 12 at 7 pm. One guest is vegetarian…' : 'How can we help with your stay?'} /><small id="request-message-count" className={styles.requestCharacterCount}>{message.length} / {selectedOffer ? 1800 : 2000}</small></div>
        {!demo ? <div className={styles.requestReassurance}><strong>{selectedOffer ? 'A request, thoughtfully reviewed.' : 'We’re here to help.'}</strong><p>{selectedOffer ? 'Your host will confirm availability and the final price before booking. Sending this request does not charge you.' : 'Your host will review your message. You can follow the response in Help.'}</p></div> : null}
        {error ? <p role="alert" className={styles.error}>{error}</p> : null}
        <div className={styles.requestFooter}><button type="button" className={styles.requestCancel} disabled={loading} onClick={() => setRequestOpen(false)}>Cancel</button><button type="submit" className={styles.primaryAction} disabled={loading}>{loading ? 'Sending…' : demo ? 'Save request' : 'Send request'} <span aria-hidden="true">→</span></button></div>
      </form>
    </dialog>
    <dialog ref={invoiceDialog} className={`${styles.portalDialog} ${styles.printInvoice}`} onCancel={() => setInvoice(null)} onClose={() => setInvoice(null)} aria-labelledby="invoice-title">
      {invoice ? <><div className={styles.dialogHeader}><h3 id="invoice-title">Booking summary</h3><button type="button" className={styles.signOut} onClick={() => setInvoice(null)} aria-label="Close invoice">×</button></div>
        <p className={styles.eyebrow}>RestNest Hospitality</p><h3>{invoice.listingName}</h3><p>{invoice.guestName} · {invoice.number}</p><p>{invoice.checkIn} — {invoice.checkOut}</p>
        <div className={styles.invoiceRow}><span>Total stay</span><strong>{money(invoice.total)}</strong></div><div className={styles.invoiceRow}><span>Paid</span><strong>{money(invoice.total - invoice.balance)}</strong></div><div className={styles.invoiceRow}><span>Remaining</span><strong>{money(invoice.balance)}</strong></div>
        <button type="button" className={styles.primaryAction} onClick={() => window.print()}>Print / Save as PDF</button></> : null}
    </dialog>
  </section>
}

export function LocalRecommendations({ areaName, items }: { areaName: string | null; items: Array<{ category: string; title: string; description: string; url: string | null }> }) {
  const [category, setCategory] = useState('all')
  const categories = [...new Set(items.map(item => item.category))]
  const visible = category === 'all' ? items : items.filter(item => item.category === category)
  return <section className={styles.recommendations}><p className={styles.eyebrow}>The local edit</p><h3>A little more {areaName || 'local'}.</h3>
    <div className={styles.filterBar} aria-label="Recommendation categories">{['all', ...categories].map(value => <button type="button" key={value} aria-pressed={category === value} className={category === value ? styles.selectedFilter : ''} onClick={() => setCategory(value)}>{value}</button>)}</div>
    {visible.length ? <div className={styles.recommendationGrid}>{visible.map((item, index) => <article key={`${item.category}-${item.title}-${index}`}><span>{item.category}</span><h4>{item.title}</h4><p>{item.description}</p>{item.url && /^https?:\/\//i.test(item.url) ? <a href={item.url} target="_blank" rel="noopener noreferrer">Visit website ↗</a> : null}</article>)}</div> : <p className={styles.information}>Your host has not added recommendations in this category yet.</p>}
  </section>
}
