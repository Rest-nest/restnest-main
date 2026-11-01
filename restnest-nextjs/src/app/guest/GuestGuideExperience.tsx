'use client'

import { useEffect, useRef, useState } from 'react'
import styles from './guest-guide.module.css'
import GuestHomeGuides from './GuestHomeGuides'
import GuestArrivalDeparture from './GuestArrivalDeparture'
import type { GuideSection } from '@/lib/guest-portal/guide-sections'

export interface GuestGuideData {
  heroImageUrl?: string | null
  city?: string | null
  area?: string | null
  checkInTime?: string | null
  checkOutTime?: string | null
  parking?: string
  sections?: GuideSection[]
  propertyName: string
  guestName: string
  checkIn: string | null
  checkOut: string | null
  areaName: string | null
  address: string
  checkInInstructions: string
  checkOutInstructions: string
  houseRules: string
  wifiName: string
  wifiPassword: string
  emergencyContact: string
  recommendations: Array<{ category: string; title: string; description: string; url: string | null; imageUrl?: string; imageAlt?: string; travelTime?: string; mapQuery?: string; photoCaption?: string }>
}

type Access = { status: 'locked'; availableAt: string } | { status: 'available'; code: string; instruction: string | null } | { status: 'unavailable' } | null
type Section = 'welcome' | 'arrival' | 'home' | 'area'
const tabs: Array<{ id: Section; label: string }> = [
  { id: 'welcome', label: 'Welcome' },
  { id: 'arrival', label: 'Arrival & departure' },
  { id: 'home', label: 'Your home' },
  { id: 'area', label: 'Explore the area' },
]

function dateLabel(date: string | null, time?: string | null) {
  if (!date) return 'To be confirmed'
  const parsed = new Date(`${date.slice(0, 10)}T12:00:00Z`)
  if (Number.isNaN(parsed.getTime())) return 'To be confirmed'
  const formatted = new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(parsed)
  return `${formatted}${time ? ` · ${time.slice(0, 5)}` : ''}`
}

function Card({ label, title, children }: { label: string; title: string; children: React.ReactNode }) {
  return <article className={styles.card}><span className={styles.tag}>{label}</span><h3>{title}</h3>{children}</article>
}

export default function GuestGuideExperience({ guide, access, demo, servicesEnabled, onExperiences, onHelp }: {
  guide: GuestGuideData
  access: Access
  demo: boolean
  servicesEnabled: boolean
  onExperiences: () => void
  onHelp: () => void
}) {
  const [section, setSection] = useState<Section>('welcome')
  const guideStart = useRef<HTMLDivElement>(null)
  const navRef = useRef<HTMLElement>(null)
  const [filter, setFilter] = useState('All')
  const [copyMessage, setCopyMessage] = useState('')
  const firstName = guide.guestName.trim().split(/\s+/)[0] || 'Guest'
  const categories = ['All', ...new Set(guide.recommendations.map(item => item.category))]
  const recommendations = guide.recommendations.filter(item => filter === 'All' || item.category === filter)
  const nights = guide.checkIn && guide.checkOut ? Math.round((Date.parse(`${guide.checkOut.slice(0, 10)}T12:00:00Z`) - Date.parse(`${guide.checkIn.slice(0, 10)}T12:00:00Z`)) / 86400000) : null
  const go = (next: Section) => {
    const target = guideStart.current?.querySelector<HTMLElement>(`[data-guide-section="${next}"]`)
    if (!target) return
    setSection(next)
    target.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
    target.focus({ preventScroll: true })
  }
  useEffect(() => {
    let frame = 0
    const updateSection = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const sections = guideStart.current?.querySelectorAll<HTMLElement>('[data-guide-section]')
        if (!sections?.length) return
        const mobile = window.matchMedia('(max-width: 1000px)').matches
        const threshold = mobile ? (navRef.current?.getBoundingClientRect().height ?? 70) + 30 : 130
        let current: Section = 'welcome'
        sections.forEach(node => {
          if (node.getBoundingClientRect().top <= threshold) current = node.dataset.guideSection as Section
        })
        setSection(current)
      })
    }
    updateSection()
    window.addEventListener('scroll', updateSection, { passive: true })
    window.addEventListener('resize', updateSection)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', updateSection)
      window.removeEventListener('resize', updateSection)
    }
  }, [])
  async function copyValue(value: string, label: string) {
    try { await navigator.clipboard.writeText(value); setCopyMessage(`${label} copied`) }
    catch { setCopyMessage(`Could not copy ${label.toLowerCase()}. Please copy it manually.`) }
  }
  return <div ref={guideStart} className={styles.layout}>
    <nav ref={navRef} className={styles.nav} aria-label="Stay guide sections">
      {tabs.map((tab, index) => <button key={tab.id} type="button" className={section === tab.id ? styles.current : ''} onClick={() => go(tab.id)} aria-current={section === tab.id ? 'location' : undefined} aria-controls={`stay-guide-${tab.id}`}><span aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>{tab.label}</button>)}
    </nav>
    <div className={styles.content}>
      <section id="stay-guide-welcome" data-guide-section="welcome" tabIndex={-1} aria-label="Welcome" className={styles.guideSection}>
        <div className={styles.hero}>{guide.heroImageUrl ? <img className={styles.heroImage} src={guide.heroImageUrl} alt="" aria-hidden="true" /> : null}<span className={styles.heroPill}>Your stay</span><p className={styles.heroEyebrow}>{[guide.areaName, guide.city].filter(Boolean).join(' · ') || 'RestNest hospitality'}</p><h2>Your stay, made simple.</h2><p>{guide.propertyName} / Prepared for {firstName}</p></div>
        <div className={styles.bookingStrip}><div><small>CHECK-IN</small><strong>{dateLabel(guide.checkIn, guide.checkInTime)}</strong></div><div><small>CHECK-OUT</small><strong>{dateLabel(guide.checkOut, guide.checkOutTime)}</strong></div><div><small>YOUR STAY</small><strong>{nights && nights > 0 ? `${nights} nights` : 'Dates to be confirmed'}</strong></div></div>
        <div className={styles.grid}><Card label="YOUR ARRIVAL ADDRESS" title="Property address"><p>{guide.address || 'Your address is not yet available. Check back closer to arrival.'}</p>{guide.address && !demo ? <div className={styles.accessActions}><button type="button" onClick={() => { void copyValue(guide.address, 'Address') }}>Copy address</button><a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(guide.address)}`} target="_blank" rel="noopener noreferrer">Directions</a></div> : null}</Card><Card label="YOUR ENTRY DETAILS" title="Door code">{access?.status === 'available' ? <><p className={styles.code}>{access.code}</p><button type="button" onClick={() => { void copyValue(access.code, 'Door code') }}>Copy code</button>{access.instruction ? <p>{access.instruction}</p> : null}</> : <p>{access?.status === 'locked' ? 'Available closer to check-in.' : 'Your entry code is not yet available.'}</p>}</Card></div>
        {copyMessage ? <p role="status" className={styles.copyMessage}>{copyMessage}</p> : null}
        <div className={styles.quick}>
          <button type="button" onClick={() => go('arrival')}>01 <strong>Arrival details</strong><small>Check-in and parking</small></button>
          <button type="button" onClick={() => go('home')}>02 <strong>Wi-Fi & home</strong><small>Settle in with ease</small></button>
          <button type="button" onClick={() => go('area')}>03 <strong>Explore the area</strong><small>Your local recommendations</small></button>
        </div>
        <h2>Everything for an easy arrival</h2><div className={styles.grid}><Card label="YOUR HOME" title="The little details, covered."><p>Find the available instructions for this home.</p><button onClick={() => go('home')}>Explore your home ↗</button></Card><Card label="THE NEIGHBOURHOOD" title={`A local guide${guide.areaName ? ` to ${guide.areaName}` : ''}.`}><p>Explore recommendations selected for your destination.</p><button onClick={() => go('area')}>Explore the area ↗</button></Card></div>
        {servicesEnabled ? <div className={styles.banner}><div><span className={styles.tag}>THOUGHTFULLY ARRANGED</span><h3>Let us take care of the details.</h3><p>Experiences and thoughtful extras for your stay.</p></div><button onClick={() => onExperiences()}>Meet your concierge ↗</button></div> : null}
      </section>
      <section id="stay-guide-arrival" data-guide-section="arrival" tabIndex={-1} aria-label="Arrival and departure" className={styles.guideSection}><span className={styles.tag}>THE ESSENTIALS</span><h1>Arrive with ease.</h1><p className={styles.muted}>Your arrival and departure details, in one place.</p><GuestArrivalDeparture key={`${guide.propertyName}-${guide.checkIn}-${guide.checkOut}`} guide={guide} onHelp={onHelp} /><h2>Before you travel</h2><details open><summary>Address & directions</summary><p>{guide.address || 'Your address and directions are not yet available.'}</p></details><details><summary>Parking & vehicle access</summary><p>{guide.parking || 'Parking instructions have not been published yet.'}</p></details><details><summary>Entry instructions</summary><p>{access?.status === 'available' ? access.instruction || 'Your door code is shown on the Welcome section.' : 'Your door code will appear on the Welcome page when released for this reservation.'}</p></details></section>
      <section id="stay-guide-home" data-guide-section="home" tabIndex={-1} aria-label="Your home" className={styles.guideSection}>
        <span className={styles.tag}>SETTLE IN</span><h1>Your home, explained.</h1><p className={styles.muted}>Quick guides for a comfortable stay.</p>
        <GuestHomeGuides sections={(guide.sections ?? []).filter(item => (!item.kind || item.kind === 'guide') && !['hostaway-house-rules', 'hostaway-arrival', 'hostaway-checkout'].includes(item.id))} onHelp={onHelp} />
        <h2>House essentials</h2><details><summary>Wi-Fi & connection</summary><p>{guide.wifiName ? <>Network: {guide.wifiName}{guide.wifiPassword ? <> · Password: {guide.wifiPassword}</> : null}</> : 'Wi-Fi details have not been published yet.'}</p>{guide.wifiPassword ? <button type="button" className={styles.openGuide} onClick={() => { void copyValue(guide.wifiPassword, 'Wi-Fi password') }}>Copy password</button> : null}{copyMessage ? <p role="status">{copyMessage}</p> : null}</details>
        <details><summary>House rules & quiet hours</summary><p>{guide.houseRules || 'Please follow the rules shared with your booking.'}</p></details>
        {(guide.sections ?? []).filter(item => item.kind === 'essential').map(item => <details key={item.id}><summary>{item.title}</summary>{item.imageUrl ? <img className={styles.homeDialogImage} src={item.imageUrl} alt={item.imageAlt || item.title} loading="lazy" /> : null}<p className={styles.homeInstructions}>{item.instructions}</p>{item.steps?.length ? <ol className={styles.homeSteps}>{item.steps.map((step, index) => <li key={index}>{step}</li>)}</ol> : null}{item.videoUrl ? <a href={item.videoUrl} target="_blank" rel="noopener noreferrer">Video walkthrough ↗</a> : null}</details>)}
      </section>
      <section id="stay-guide-area" data-guide-section="area" tabIndex={-1} aria-label="Explore the area" className={styles.guideSection}>
        <span className={styles.tag}>A LITTLE LOCAL KNOWLEDGE</span>
        <h1>{guide.areaName ? `Discover ${guide.areaName}.` : 'Explore the area.'}</h1>
        <p className={styles.muted}>Recommendations selected for your RestNest guide.</p>
        {guide.recommendations.length ? <>
          <div className={styles.filters} aria-label="Recommendation categories">{categories.map(category => <button type="button" key={category} aria-pressed={filter === category} className={filter === category ? styles.selected : ''} onClick={() => setFilter(category)}>{category}</button>)}</div>
          <div className={styles.grid}>{recommendations.map((item, index) => <article key={`${item.title}-${index}`} className={`${styles.card} ${styles.placeCard}`}>
            {item.imageUrl ? <img src={item.imageUrl} alt={item.imageAlt || item.title} loading="lazy" className={styles.placeImage} /> : null}
            <div className={styles.placeBody}>
              <span className={styles.tag}>{item.category}</span><h3>{item.title}</h3>
              <strong className={styles.whyLabel}>Why we’d suggest it</strong><p>{item.description}</p>
              {item.travelTime ? <p className={styles.travel}>{item.travelTime}</p> : null}
              <div className={styles.accessActions}>
                {item.url ? <a href={item.url} target="_blank" rel="noopener noreferrer">Website ↗</a> : null}
                <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(item.mapQuery || [item.title, guide.areaName].filter(Boolean).join(' '))}`} target="_blank" rel="noopener noreferrer">View on map ↗</a>
              </div>
              {item.photoCaption ? <small className={styles.photoCaption}>{item.photoCaption}</small> : null}
            </div>
          </article>)}</div>
        </> : <p className={styles.empty}>Local recommendations have not been published yet.</p>}
      </section>
      <div className={styles.contactBand}><span>Need a hand with your stay?</span><button type="button" onClick={onHelp}>Contact RestNest</button></div>
      <footer className={styles.footer}>RESTNEST HOSPITALITY</footer>
    </div>
  </div>
}
