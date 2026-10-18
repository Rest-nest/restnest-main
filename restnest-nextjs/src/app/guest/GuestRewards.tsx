'use client'

import { FormEvent, useEffect, useRef, useState } from 'react'
import styles from './guest.module.css'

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
  return <section className={styles.detailSection} aria-label="RestNest rewards">
    <p className={styles.eyebrow}>RestNest rewards</p><h2>Every stay brings more.</h2>
    <p>Earn 2 points for every CAD $1 of eligible accommodation cost after a completed stay. Redeem 100 points for CAD $1 toward eligible accommodation purchases. Taxes and other fees are excluded.</p>
    <button type="button" className={styles.rulesLink} onClick={() => setRulesOpen(true)}>Review Rewards Program rules</button>
    {!rewards && !error ? <p role="status">Loading your points…</p> : null}
    {error ? <p role="alert" className={styles.error}>{error}</p> : null}
    {rewards ? <>
      <div className={styles.moneyGrid}><div><span>Available points</span><strong>{rewards.balance.toLocaleString('en-CA')}</strong></div><div><span>Equivalent rewards value</span><strong>{new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' }).format(rewards.balance / 100)}</strong></div>{rewards.reserved > 0 ? <div><span>Reserved points</span><strong>{rewards.reserved.toLocaleString('en-CA')}</strong></div> : null}</div>
      <form className={styles.requestForm} onSubmit={redeem}><label htmlFor="reward-points">Use points toward this accommodation</label><input id="reward-points" type="number" min="100" step="100" max={rewards.balance} value={points} onChange={event => setPoints(event.target.value)} placeholder="100" required /><p className={styles.stayNote}>Up to 10% of the eligible accommodation cost. Taxes and fees remain payable. RestNest confirms the credit before it changes your booking balance.</p><button type="submit" className={styles.primaryAction} disabled={saving || rewards.balance < 100}>{saving ? 'Reserving points…' : 'Request points credit'}</button></form>
      {notice ? <p role="status" className={styles.notice}>{notice}</p> : null}
      {rewards.redemptions.length ? <><h3>Points requests</h3>{rewards.redemptions.map(item => <article key={item.id} className={styles.historyItem}><div><strong>Booking #{item.reservation_id}</strong><p>{item.status} · {new Date(item.created_at).toLocaleDateString('en-CA')}</p></div><span>{item.points.toLocaleString('en-CA')} points</span></article>)}</> : null}
      <h3>Points activity</h3>
      {rewards.entries.length === 0 ? <p>No points activity yet.</p> : rewards.entries.map(entry => <article key={entry.id} className={styles.historyItem}><div><strong>{entry.description}</strong><p>{new Date(entry.created_at).toLocaleDateString('en-CA')}</p></div><span>{entry.points > 0 ? '+' : ''}{entry.points.toLocaleString('en-CA')} points</span></article>)}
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
