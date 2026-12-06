import { guestChargeStatus, isCancelledGuestCharge, isScheduledGuestCharge } from '@/lib/guest-portal/payment-activity'
import type { PaymentSummary } from './GuestPortal'
import styles from './guest.module.css'

type Charge = NonNullable<PaymentSummary['charges']>[number]
const dateFormat = new Intl.DateTimeFormat('en-CA', { dateStyle: 'medium', timeZone: 'UTC' })
const scheduledWithDate = (charge: Charge) => Boolean(charge.date) && isScheduledGuestCharge(charge.status)
const labels: Record<string, string> = {
  awaiting: 'Scheduled', scheduled: 'Scheduled', upcoming: 'Scheduled', pending: 'Pending',
  paid: 'Paid', succeeded: 'Paid', successful: 'Paid', failed: 'Failed', refunded: 'Refunded',
  processing: 'Processing', paused: 'Paused', due: 'Due', unpaid: 'Unpaid', overdue: 'Overdue',
}

export default function GuestPaymentActivity({ charges = [], available }: { charges?: Charge[]; available?: boolean }) {
  const visible = charges.filter(charge => !isCancelledGuestCharge(charge.status))
  const dateKey = (charge: Charge) => charge.date ?? ''
  const scheduled = visible.filter(scheduledWithDate)
    .sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999'))
  const history = visible.filter(charge => !scheduledWithDate(charge))
    .sort((a, b) => dateKey(b).localeCompare(dateKey(a)))

  function list(items: Charge[]) {
    return <ul className={styles.guestPaymentList}>
      {items.map(charge => {
        const day = charge.date?.slice(0, 10)
        const date = day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? new Date(`${day}T00:00:00Z`) : null
        const status = guestChargeStatus(charge.status)
        const method = charge.paymentMethod.replaceAll('_', ' ')
        return <li key={charge.id} className={styles.guestPaymentItem}>
          <div>
            <strong>{charge.title}</strong>
            <p>
              {date && Number.isFinite(date.getTime()) ? <time dateTime={day}>{dateFormat.format(date)}</time> : null}
              {method !== 'Not specified' ? <span className={styles.guestPaymentMethod}>{method}</span> : null}
            </p>
          </div>
          <div>
            <strong>{new Intl.NumberFormat('en-CA', { style: 'currency', currency: charge.currency }).format(charge.amount)}</strong>
            <span className={styles.guestPaymentStatus} data-status={status}>{status === 'awaiting' && !charge.date ? 'Awaiting payment' : labels[status] ?? 'Status unavailable'}</span>
          </div>
        </li>
      })}
    </ul>
  }

  return <>
    {scheduled.length ? <section aria-label="Scheduled payments"><h4 className={styles.paymentActivityTitle}>Scheduled payments</h4>{list(scheduled)}</section> : null}
    {history.length || !scheduled.length ? <section aria-label="Payment activity"><h4 className={styles.paymentActivityTitle}>Payment activity</h4>
      {history.length ? list(history) : available ? <p className={styles.paymentHint}>No payment activity to show.</p> : null}
      {available === false ? <p className={styles.paymentHint}>Payment activity is temporarily unavailable. Your reservation balance is shown above.</p> : null}
    </section> : null}
  </>
}
