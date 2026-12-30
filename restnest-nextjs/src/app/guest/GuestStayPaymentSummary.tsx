import type { PaymentSummary } from './GuestPortal'
import styles from './guest.module.css'

export default function GuestStayPaymentSummary({ payment, loading, error, showPaymentAction, onDetails, onFinalize, onRetry }: {
  payment: PaymentSummary | null
  loading: boolean
  error: string
  showPaymentAction: boolean
  onDetails: () => void
  onFinalize: () => void
  onRetry: () => void
}) {
  const formatter = payment ? new Intl.NumberFormat('en-CA', { style: 'currency', currency: payment.currency, currencyDisplay: 'code' }) : null
  const total = payment?.total != null && Number.isFinite(payment.total) ? formatter?.format(payment.total) : null
  const balance = payment?.balance != null && Number.isFinite(payment.balance) ? formatter?.format(payment.balance) : null
  const paymentAction = showPaymentAction && (payment?.directBalancePending
    ? 'Check payment status'
    : payment?.directBalanceAvailable && (payment.balance ?? 0) > 0 ? 'Finalize payment' : null)

  return (
    <section className={styles.stayPayment} aria-labelledby="stay-payment-title">
      <div className={styles.stayPaymentFigures}>
        <h2 id="stay-payment-title">Booking total</h2>
        <div aria-live="polite" aria-atomic="true">
          {total ? <p className={styles.stayPaymentTotal}>{total}</p>
            : <p className={styles.stayPaymentMessage}>{loading ? 'Loading booking total…' : error || 'Booking total unavailable.'}</p>}
          {balance && payment?.balance !== 0 ? <p className={styles.stayPaymentBalance}>Remaining balance <strong>{balance}</strong></p> : null}
          {balance && payment?.balance === 0 ? <p className={styles.stayPaymentBalance}>No balance due</p> : null}
        </div>
      </div>
      <div className={styles.stayPaymentActions}>
        {paymentAction ? <button type="button" className={styles.primaryAction} onClick={onFinalize}>{paymentAction}</button> : null}
        <button type="button" className={paymentAction ? styles.signOut : styles.primaryAction} onClick={onDetails}>View payment breakdown</button>
        {error && !payment ? <button type="button" className={styles.signOut} onClick={onRetry}>Retry loading total</button> : null}
      </div>
    </section>
  )
}
