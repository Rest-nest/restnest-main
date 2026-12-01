import type { PaymentSummary } from './GuestPortal'
import GuestSavedCards from './GuestSavedCards'
import styles from './guest.module.css'

const money = (value: number | null | undefined, currency: string) => value == null ? 'Unavailable' : new Intl.NumberFormat('en-CA', { style: 'currency', currency }).format(value)

export default function GuestPaymentsOverview({ payment, demo, onHelp }: { payment: PaymentSummary; demo: boolean; onHelp: () => void }) {
  const paid = payment.paid ?? (payment.total != null && payment.balance != null ? Math.max(0, payment.total - payment.balance) : null)
  const settled = payment.balance === 0 && paid != null && paid > 0
  const balanceDeadline = payment.balanceDueDate && paid != null && paid > 0 && payment.balance != null && payment.balance > 0
    ? new Intl.DateTimeFormat('en-CA', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${payment.balanceDueDate}T00:00:00Z`))
    : null
  return <div className={styles.paymentsLayout}>
    <div className={styles.paymentsMain}>
      <article className={styles.paymentPanel}>
        <div className={styles.paymentPanelHeading}><h3>Payments & documents</h3>{!demo ? <a className={styles.signOut} href="/api/guest/payments/summary" download>Download invoice summary <span aria-hidden="true">↓</span></a> : null}</div>
        <div className={styles.paymentPaid}><div><span>Paid to date</span><strong>{money(paid, payment.currency)}</strong></div><span className={styles.bookingBadge}>{settled ? 'Paid in full' : paid != null && paid > 0 ? 'Partially paid' : 'Awaiting payment'}</span></div>
        <div className={styles.paymentBalance}><div><strong>Remaining balance</strong><span>{settled ? 'Your stay is fully paid.' : balanceDeadline ? `Balance due ${balanceDeadline}.` : 'The outstanding amount for this reservation.'}</span></div><strong>{money(payment.balance, payment.currency)}</strong></div>
        <h4 className={styles.paymentActivityTitle}>Payment activity</h4>
        {payment.charges?.map(charge => <div key={charge.id} className={styles.paymentActivityRow}><div><strong>{charge.title}</strong><p>{charge.paymentMethod.replaceAll('_', ' ')} · {charge.status}{charge.date ? ` · ${charge.date.slice(0, 10)}` : ''}</p></div><strong>{money(charge.amount, charge.currency)}</strong></div>)}
        {payment.chargesAvailable && !payment.charges?.length ? <p className={styles.paymentHint}>No transactions are recorded for this booking yet.</p> : null}
        {payment.chargesAvailable === false ? <p className={styles.paymentHint}>Payment activity is temporarily unavailable. Your reservation balance is shown above.</p> : null}
      </article>
      <article className={styles.paymentPanel}><p className={styles.eyebrow}>Here when you need us</p><h3>Payment assistance</h3>
        <p className={styles.paymentHint}>{payment.paymentUrl ? 'Complete outstanding payments and view official documents through your secure booking portal.' : 'Contact your host for payment arrangements or help with your booking documents.'}</p>
        <div className={styles.paymentPanelActions}>
          {payment.paymentUrl && payment.balance != null && payment.balance > 0 ? <a className={styles.primaryAction} href={payment.paymentUrl} target="_blank" rel="noopener noreferrer">Continue to secure payment ↗</a> : null}
          {payment.paymentUrl ? <a className={styles.signOut} href={payment.paymentUrl} target="_blank" rel="noopener noreferrer">Official documents & add-ons ↗</a> : null}
          <button type="button" className={styles.signOut} onClick={onHelp}>Contact RestNest</button>
        </div>
      </article>
      {!demo ? <GuestSavedCards /> : null}
    </div>
    <aside className={`${styles.paymentPanel} ${styles.paymentCost}`} aria-label="Cost of your stay"><p className={styles.eyebrow}>Your reservation</p><h3>Cost of your stay</h3>
      <dl>{payment.priceBreakdown?.length ? payment.priceBreakdown.map((item, index) => <div key={`${item.title}-${index}`}><dt>{item.title}</dt><dd>{money(item.amount, item.currency)}</dd></div>) : <div><dt>Reservation total</dt><dd>{money(payment.total, payment.currency)}</dd></div>}
        <div className={styles.paymentTotal}><dt>Total {payment.currency}</dt><dd>{money(payment.total, payment.currency)}</dd></div>
        <div><dt>Paid</dt><dd>{money(paid, payment.currency)}</dd></div><div><dt>Outstanding</dt><dd>{money(payment.balance, payment.currency)}</dd></div>
      </dl><p className={styles.paymentHint}>Amounts reflect your reservation. The invoice summary includes the pricing details available for this booking.</p>
    </aside>
  </div>
}
