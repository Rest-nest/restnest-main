'use client'

import { useEffect, useRef, useState } from 'react'
import type { GuestGuideData } from './GuestGuideExperience'
import styles from './guest-guide.module.css'

export default function GuestArrivalDeparture({ guide, onHelp }: { guide: GuestGuideData; onHelp: () => void }) {
  const [selected, setSelected] = useState<'arrival' | 'departure' | null>(null)
  const [completed, setCompleted] = useState<Record<string, boolean>>({})
  const dialog = useRef<HTMLDialogElement>(null)
  const custom = guide.sections?.find(item => item.kind === selected)
  const departure = selected === 'departure'
  const instructions = departure ? guide.checkOutInstructions || custom?.instructions : guide.checkInInstructions || custom?.instructions
  const steps = custom?.steps ?? []
  const time = departure ? guide.checkOutTime : guide.checkInTime
  const date = departure ? guide.checkOut : guide.checkIn
  const formattedDate = date && !Number.isNaN(Date.parse(date)) ? new Intl.DateTimeFormat('en-CA', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${date.slice(0, 10)}T12:00:00Z`)) : null
  const formatTime = (value?: string | null) => {
    if (!value) return null
    const [hours, minutes] = value.split(':').map(Number)
    return Number.isFinite(hours) && Number.isFinite(minutes) ? `${hours % 12 || 12}:${String(minutes).padStart(2, '0')} ${hours < 12 ? 'am' : 'pm'}` : value
  }
  useEffect(() => {
    if (!selected) return
    const modal = dialog.current
    const overflow = document.body.style.overflow
    modal?.showModal()
    document.body.style.overflow = 'hidden'
    return () => { modal?.close(); document.body.style.overflow = overflow }
  }, [selected])

  return <>
    <div className={styles.grid}>
      <article className={styles.card}><span className={styles.tag}>ARRIVAL</span><h3>Check-in{guide.checkInTime ? ` · ${formatTime(guide.checkInTime)}` : ''}</h3><p>Your arrival instructions and access details, in one place.</p><button type="button" className={styles.openGuide} onClick={() => setSelected('arrival')}>View arrival instructions ↗</button></article>
      <article className={styles.card}><span className={styles.tag}>DEPARTURE</span><h3>Check-out{guide.checkOutTime ? ` · ${formatTime(guide.checkOutTime)}` : ''}</h3><p>A few simple steps before you leave.</p><button type="button" className={styles.openGuide} onClick={() => setSelected('departure')}>View departure checklist ↗</button></article>
    </div>
    {selected ? <dialog ref={dialog} className={styles.homeDialog} aria-labelledby="arrival-departure-heading" onCancel={() => setSelected(null)} onClick={event => { if (event.target === event.currentTarget) setSelected(null) }}>
      <div className={styles.homeDialogBody}>
        <header className={styles.homeDialogHeader}><span className={styles.tag}>YOUR RESTNEST GUIDE</span><button autoFocus type="button" className={styles.homeDialogClose} aria-label="Close instructions" onClick={() => setSelected(null)}>×</button></header>
        <h2 id="arrival-departure-heading">{departure ? 'Before you head home' : 'Welcome to your stay'}</h2>
        <p>{departure ? 'Check-out' : 'Check-in'}{formattedDate ? `: ${formattedDate}` : ''}{time ? ` · ${formatTime(time)}` : ''}</p>
        {custom?.imageUrl ? <img className={styles.homeDialogImage} src={custom.imageUrl} alt={custom.imageAlt || custom.title} /> : null}
        <p className={styles.homeInstructions}>{instructions || (departure ? 'Departure instructions have not been published yet. Please contact RestNest for assistance.' : 'Arrival instructions are not yet available. Check back closer to arrival or contact RestNest.')}</p>
        {custom?.instructions && custom.instructions !== instructions ? <p className={styles.homeInstructions}>{custom.instructions}</p> : null}
        {steps.length ? departure ? <><div className={styles.departureChecklist}>{steps.map((step, index) => {
          const key = `${custom?.id}-${index}-${step}`
          return <label key={key}><input type="checkbox" checked={Boolean(completed[key])} onChange={event => setCompleted(current => ({ ...current, [key]: event.target.checked }))} /><span>{step}</span></label>
        })}</div><p className={styles.checklistNote}>For your own reference. Ticking these items does not notify RestNest or change your booking.</p></> : <ol className={styles.homeSteps}>{steps.map((step, index) => <li key={index}>{step}</li>)}</ol> : null}
        {custom?.videoUrl ? <a className={styles.openGuide} href={custom.videoUrl} target="_blank" rel="noopener noreferrer">Video walkthrough ↗</a> : null}
        <div><button type="button" className={styles.openGuide} onClick={() => { setSelected(null); onHelp() }}>Need help? Contact RestNest ↗</button></div>
      </div>
    </dialog> : null}
  </>
}
