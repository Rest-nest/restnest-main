'use client'

import { FormEvent, useEffect, useRef, useState } from 'react'
import styles from './guest.module.css'
import rewardsStyles from './rewards.module.css'
import GuestSkeleton from './GuestSkeleton'

interface Rewards {
  balance: number
  reserved: number
  entries: Array<{ id: string; points: number; kind: string; description: string; created_at: string }>
  redemptions: Array<{ id: string; reservation_id: string; points: number; credit_cents: number; status: string; created_at: string }>
}

export default function GuestRewards() {
  const [rewards, setRewards] = useState<Rewards | null>(null)
  const [error, setError] = useState('')
  const [points, setPoints] = useState('')
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [rulesOpen, setRulesOpen] = useState(false)
  const [activityPage, setActivityPage] = useState(1)
  const [requestPage, setRequestPage] = useState(1)
  const requestId = useRef<string | null>(null)
  const rulesDialog = useRef<HTMLDialogElement>(null)
  const load = () => fetch('/api/guest/rewards', { cache: 'no-store' }).then(async response => {
    const data = await response.json()
    if (!response.ok) throw new Error(data.error || 'Rewards are unavailable.')
    setRewards(data)
  })
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/guest/rewards', { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || 'Rewards are unavailable.')
        if (!controller.signal.aborted) setRewards(data)
      })
      .catch(cause => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Rewards are unavailable.') })
    return () => controller.abort()
  }, [])
  useEffect(() => {
    if (rulesOpen) rulesDialog.current?.showModal()
    else rulesDialog.current?.close()
  }, [rulesOpen])
  async function redeem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setNotice('')
    const value = Number(points)
    if (!Number.isSafeInteger(value) || value < 100 || value % 100 !== 0) { setError('Enter at least 100 points, in multiples of 100.'); return }
    requestId.current ??= crypto.randomUUID()
    setSaving(true)
    try {
      const response = await fetch('/api/guest/rewards', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ points: value, requestId: requestId.current }) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Points could not be reserved.')
      setNotice(`${value.toLocaleString('en-CA')} points are reserved. RestNest will apply the ${new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' }).format(data.creditCad)} credit to the eligible accommodation amount.`)
      setPoints(''); requestId.current = null
      await load()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Points could not be reserved.') }
    finally { setSaving(false) }
  }
  const pageSize = 5
  const activityPages = Math.max(1, Math.ceil((rewards?.entries.length ?? 0) / pageSize))
  const currentPage = Math.min(activityPage, activityPages)
  const requestPages = Math.max(1, Math.ceil((rewards?.redemptions.length ?? 0) / pageSize))
  const currentRequestPage = Math.min(requestPage, requestPages)
  const requestedPoints = Number(points)
  const validPoints = Number.isSafeInteger(requestedPoints) && requestedPoints >= 100 && requestedPoints % 100 === 0 && requestedPoints <= (rewards?.balance ?? 0)
  const currency = (amount: number) => new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' }).format(amount)
  const date = (value: string) => new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(value))
  return <section className={styles.detailSection} aria-label="RestNest rewards">
    <div className={rewardsStyles.header}><div><p className={styles.eyebrow}>RestNest rewards</p><h2>Every stay brings more.</h2><p className={rewardsStyles.intro}>A little more to look forward to, with every completed stay.</p></div><button type="button" className={styles.rulesLink} onClick={() => setRulesOpen(true)}>View program rules ↗</button></div>
    {!rewards && !error ? <GuestSkeleton label="Loading your points" /> : null}
    {error ? <p role="alert" className={styles.error}>{error}</p> : null}
    {rewards ? <>
      <div className={rewardsStyles.wallet}>
        <div className={rewardsStyles.walletPrimary}><span>Available points</span><strong>{rewards.balance.toLocaleString('en-CA')}</strong><small>Ready for your next eligible stay</small></div>
        <div><span>Rewards value</span><strong>{currency(rewards.balance / 100)}</strong><small>CAD · 100 points = $1</small></div>
        <div><span>Reserved points</span><strong>{rewards.reserved.toLocaleString('en-CA')}</strong><small>{rewards.reserved ? 'Awaiting confirmation from RestNest' : 'No points currently reserved'}</small></div>
      </div>
      <div className={rewardsStyles.redeemLayout}>
        <div className={rewardsStyles.explainer}><p className={styles.eyebrow}>Make the most of your points</p><h3>Put your rewards toward your stay.</h3><p>Earn 2 points per CAD $1 of eligible accommodation after a completed stay.</p><p>Points can cover up to 10% of eligible accommodation. Taxes and fees remain payable.</p><p className={rewardsStyles.confirmation}>Your request is reviewed by RestNest. Your booking balance changes once the credit is confirmed.</p></div>
        <form className={rewardsStyles.redeemForm} onSubmit={redeem} aria-labelledby="redeem-heading"><h3 id="redeem-heading">Use your points</h3><label htmlFor="reward-points">Points to use</label><div className={rewardsStyles.pointsInput}><input id="reward-points" type="number" min="100" step="100" max={Math.floor(rewards.balance / 100) * 100} value={points} onChange={event => { setPoints(event.target.value); requestId.current = null }} placeholder="e.g. 1,000" required disabled={saving || rewards.balance < 100} aria-describedby="reward-points-hint" /><span>points</span></div><p id="reward-points-hint" className={rewardsStyles.hint}>{rewards.balance < 100 ? 'You need at least 100 available points to request a credit.' : 'Minimum 100 points. Enter multiples of 100.'}</p><div className={rewardsStyles.creditPreview}><span>Requested credit</span><strong>{currency(validPoints ? requestedPoints / 100 : 0)} <small>CAD</small></strong></div><button type="submit" className={styles.primaryAction} disabled={saving || !validPoints}>{saving ? 'Reserving points…' : 'Request points credit'} <span aria-hidden="true">→</span></button><small className={rewardsStyles.hint}>Subject to your booking’s eligible accommodation limit.</small></form>
      </div>
      {notice ? <p role="status" className={styles.notice}>{notice}</p> : null}
      {rewards.redemptions.length ? <details className={rewardsStyles.requests}><summary>Points requests <span>{rewards.redemptions.length}</span></summary>{rewards.redemptions.slice((currentRequestPage - 1) * pageSize, currentRequestPage * pageSize).map(item => <article key={item.id} className={rewardsStyles.activityRow}><div><strong>Booking #{item.reservation_id}</strong><p>{item.status.replaceAll('_', ' ')} · {date(item.created_at)}</p></div><span className={rewardsStyles.pointsDelta}>{item.points.toLocaleString('en-CA')} <small>points</small></span></article>)}{requestPages > 1 ? <nav aria-label="Points request pages" className={rewardsStyles.pagination}><button type="button" disabled={currentRequestPage === 1} onClick={() => setRequestPage(currentRequestPage - 1)}>Previous</button><span>Page {currentRequestPage} of {requestPages}</span><button type="button" disabled={currentRequestPage === requestPages} onClick={() => setRequestPage(currentRequestPage + 1)}>Next</button></nav> : null}</details> : null}
      <section className={rewardsStyles.activity} aria-labelledby="points-activity-heading"><div className={rewardsStyles.activityHeading}><div><h3 id="points-activity-heading">Points activity</h3><p>Your recent earnings and adjustments.</p></div><span>{rewards.entries.length} entries</span></div>
        {rewards.entries.length === 0 ? <p className={rewardsStyles.empty}>Your points activity will appear here after an eligible completed stay.</p> : <>{rewards.entries.slice((currentPage - 1) * pageSize, currentPage * pageSize).map(entry => <article key={entry.id} className={rewardsStyles.activityRow}><span className={rewardsStyles.activitySymbol} aria-hidden="true">{entry.points < 0 ? '−' : '+'}</span><div><strong>{entry.points < 0 && entry.description.startsWith('Completed stay') ? entry.description.replace('Completed stay', 'Stay points adjustment') : entry.description}</strong><p>{date(entry.created_at)} · {entry.kind.replaceAll('_', ' ')}</p></div><span className={rewardsStyles.pointsDelta}>{entry.points > 0 ? '+' : ''}{entry.points.toLocaleString('en-CA')} <small>points</small></span></article>)}<nav className={rewardsStyles.pagination} aria-label="Points activity pages"><span aria-live="polite">{(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, rewards.entries.length)} of {rewards.entries.length}</span><div><button type="button" disabled={currentPage === 1} onClick={() => setActivityPage(currentPage - 1)} aria-label="Previous points activity page">← Previous</button><button type="button" disabled={currentPage === activityPages} onClick={() => setActivityPage(currentPage + 1)} aria-label="Next points activity page">Next →</button></div></nav></>}
      </section>
    </> : null}
    <dialog ref={rulesDialog} className={`${styles.portalDialog} ${styles.rulesDialog}`} onCancel={() => setRulesOpen(false)} onClose={() => setRulesOpen(false)} aria-labelledby="rewards-rules-title">
      <div className={styles.dialogHeader}>
        <div><p className={styles.eyebrow}>RestNest rewards</p><h3 id="rewards-rules-title">Rewards Program rules</h3></div>
        <button type="button" className={styles.dialogClose} onClick={() => setRulesOpen(false)} aria-label="Close Rewards Program rules">×</button>
      </div>
      <div className={styles.rulesContent}>
        <section><h4>Earning points</h4><p>Members earn 2 points for every CAD $1 of eligible accommodation cost after an eligible stay is completed.</p></section>
        <section><h4>Eligible spending</h4><p>Points are based on eligible accommodation charges. Taxes, service fees, deposits and other excluded charges do not earn points.</p></section>
        <section><h4>Using points</h4><p>Every 100 points may be requested as CAD $1 toward eligible accommodation purchases. Requests must be made in increments of 100 points.</p></section>
        <section><h4>Redemption limit</h4><p>Points may cover up to 10% of the eligible accommodation cost. Taxes and fees remain payable.</p></section>
        <section><h4>Confirmation</h4><p>A points request does not change a booking immediately. RestNest reviews and confirms the credit before it is applied to the reservation balance.</p></section>
        <section><h4>Account activity</h4><p>Your available balance, reserved points and points activity appear in this Rewards workspace.</p></section>
      </div>
      <button type="button" className={styles.primaryAction} onClick={() => setRulesOpen(false)}>Done</button>
    </dialog>
  </section>
}
