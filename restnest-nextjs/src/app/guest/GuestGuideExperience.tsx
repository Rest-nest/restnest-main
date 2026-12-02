'use client'

import { useRef, useState } from 'react'
import GuestImage from './GuestImage'
import styles from './guest-guide.module.css'
import GuestHomeGuides from './GuestHomeGuides'
import GuestArrivalDeparture from './GuestArrivalDeparture'
import type { GuideSection } from '@/lib/guest-portal/guide-sections'

export interface GuestGuideData {
  timeZone?: string
  addressReleaseHours?: number
  addressAvailableAt?: string | null
  doorReleaseHours?: number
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

function dateLabel(date: string | null, time?: string | null) {
  if (!date) return 'To be confirmed'
  const parsed = new Date(`${date.slice(0, 10)}T12:00:00Z`)
  if (Number.isNaN(parsed.getTime())) return 'To be confirmed'
  const formatted = new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(parsed)
  const match = time?.match(/^(\d{1,2}):(\d{2})/)
  const hour = match ? Number(match[1]) : null
  const clock = hour != null && hour < 24 ? `${hour % 12 || 12}:${match![2]} ${hour < 12 ? 'am' : 'pm'}` : null
  return `${formatted}${clock ? ` · ${clock}` : ''}`
}

function releaseLabel(value: string | null | undefined, timeZone: string) {
  if (!value || Number.isNaN(Date.parse(value))) return null
  return new Intl.DateTimeFormat('en-CA', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short', timeZone }).format(new Date(value))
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
  const guideStart = useRef<HTMLDivElement>(null)
  const [filter, setFilter] = useState('All')
  const [copyMessage, setCopyMessage] = useState('')
  const firstName = guide.guestName.trim().split(/\s+/)[0] || 'Guest'
  const timeZone = guide.timeZone || 'America/Vancouver'
  const addressRelease = releaseLabel(guide.addressAvailableAt, timeZone)
  const doorRelease = releaseLabel(access?.status === 'locked' ? access.availableAt : null, timeZone)
  const addressPending = Boolean(guide.addressAvailableAt && Date.parse(guide.addressAvailableAt) > Date.now())
  const location = [...new Set([guide.areaName, guide.city].filter(Boolean))].join(' · ')
  const categories = ['All', ...new Set(guide.recommendations.map(item => item.category))]
  const recommendations = guide.recommendations.filter(item => filter === 'All' || item.category === filter)
  const nights = guide.checkIn && guide.checkOut ? Math.round((Date.parse(`${guide.checkOut.slice(0, 10)}T12:00:00Z`) - Date.parse(`${guide.checkIn.slice(0, 10)}T12:00:00Z`)) / 86400000) : null
  const go = (next: Section) => {
    const target = guideStart.current?.querySelector<HTMLElement>(`[data-guide-section="${next}"]`)
    if (!target) return
    target.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
    target.focus({ preventScroll: true })
  }
  const reveal = (id: string) => {
    const target = guideStart.current?.querySelector<HTMLDetailsElement>(`#${id}`)
    if (!target) return
    target.open = true
    target.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
    target.querySelector('summary')?.focus({ preventScroll: true })
  }
  async function copyValue(value: string, label: string) {
    try { await navigator.clipboard.writeText(value); setCopyMessage(`${label} copied`) }
    catch { setCopyMessage(`Could not copy ${label.toLowerCase()}. Please copy it manually.`) }
  }
  return <div ref={guideStart} className={styles.layout}>
    <div className={styles.content}>
      <section id="stay-guide-welcome" data-guide-section="welcome" tabIndex={-1} aria-label="Welcome" className={styles.guideSection}>
        <div className={styles.hero}>{guide.heroImageUrl ? <GuestImage className={styles.heroImage} src={guide.heroImageUrl} alt="" aria-hidden="true" fill sizes="(max-width: 700px) 100vw, (max-width: 1400px) 90vw, 1240px" loading="eager" fetchPriority="high" /> : null}<span className={styles.heroPill}>Your stay</span><p className={styles.heroEyebrow}>{location || 'RestNest hospitality'}</p><h2>Welcome, {firstName}.</h2><p>{guide.propertyName}</p></div>
        <div className={styles.bookingStrip}><div><small>CHECK-IN</small><strong>{dateLabel(guide.checkIn, guide.checkInTime)}</strong></div><div><small>CHECK-OUT</small><strong>{dateLabel(guide.checkOut, guide.checkOutTime)}</strong></div><div><small>YOUR STAY</small><strong>{nights && nights > 0 ? `${nights} ${nights === 1 ? 'night' : 'nights'}` : 'Dates to be confirmed'}</strong><span className={styles.timeZone}>{timeZone === 'America/Vancouver' ? 'Pacific time' : timeZone}</span></div></div>
        <div className={styles.grid}>
          <Card label="YOUR ARRIVAL ADDRESS" title="Property address">
            {guide.address ? <><p>{guide.address}</p>{!demo ? <div className={styles.accessActions}><button type="button" onClick={() => { void copyValue(guide.address, 'Address') }}>Copy address</button><a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(guide.address)}`} target="_blank" rel="noopener noreferrer">Directions ↗</a></div> : null}</> : addressPending && addressRelease ? <><p>Visible {guide.addressReleaseHours} hours before check-in.</p><p>Available {addressRelease}</p><span className={styles.lockedLabel}>Not yet available</span></> : <><p>Your arrival address is not available. Contact RestNest for assistance.</p><button type="button" onClick={onHelp}>Contact RestNest ↗</button></>}
          </Card>
          <Card label="YOUR ENTRY DETAILS" title="Door code">
            {access?.status === 'available' ? <><p className={styles.code}>{access.code}</p><button type="button" onClick={() => { void copyValue(access.code, 'Door code') }}>Copy code</button>{access.instruction ? <p>{access.instruction}</p> : null}</> : access?.status === 'locked' && doorRelease ? <>{guide.doorReleaseHours != null ? <p>Available {guide.doorReleaseHours} hours before check-in.</p> : null}<p>Available {doorRelease}</p><span className={styles.lockedLabel}>Not yet available</span></> : <><p>Your entry details are not available. Contact RestNest for assistance.</p><button type="button" onClick={onHelp}>Contact RestNest ↗</button></>}
          </Card>
        </div>
        {copyMessage ? <p role="status" className={styles.copyMessage}>{copyMessage}</p> : null}
        <div className={styles.quick}>
          <button type="button" onClick={() => go('arrival')}><span aria-hidden="true">↗</span><strong>Check-in</strong><small>{dateLabel(guide.checkIn, guide.checkInTime)}</small></button>
          <button type="button" onClick={() => reveal('stay-guide-parking')}><span aria-hidden="true">◇</span><strong>Parking</strong><small>Arrival instructions</small></button>
          <button type="button" onClick={() => reveal('stay-guide-wifi')}><span aria-hidden="true">◎</span><strong>Wi-Fi</strong><small>Network & password</small></button>
          <button type="button" onClick={() => go('arrival')}><span aria-hidden="true">↗</span><strong>Arrival & departure</strong><small>All the extra details</small></button>
        </div>
        <h2 className={styles.sectionTitle}>Everything for an easy arrival</h2><div className={styles.grid}><Card label="YOUR HOME" title="The little details, covered."><p>Find the available instructions for this home.</p><button onClick={() => go('home')}>Explore your home ↗</button></Card><Card label="THE NEIGHBOURHOOD" title={`A local guide${guide.areaName ? ` to ${guide.areaName}` : ''}.`}><p>Explore recommendations selected for your destination.</p><button onClick={() => go('area')}>Explore the area ↗</button></Card></div>
        {servicesEnabled ? <div className={styles.banner}><div><span className={styles.tag}>THOUGHTFULLY ARRANGED</span><h3>Let us take care of the details.</h3><p>Experiences and thoughtful extras for your stay.</p></div><button onClick={() => onExperiences()}>Meet your concierge ↗</button></div> : null}
      </section>
      <section id="stay-guide-arrival" data-guide-section="arrival" tabIndex={-1} aria-label="Arrival and departure" className={styles.guideSection}><span className={styles.tag}>THE ESSENTIALS</span><h2 className={styles.sectionTitle}>Arrive with ease.</h2><p className={styles.muted}>Your arrival and departure details, in one place.</p><GuestArrivalDeparture key={`${guide.propertyName}-${guide.checkIn}-${guide.checkOut}`} guide={guide} onHelp={onHelp} /><h3 className={styles.subsectionTitle}>Before you travel</h3><details open><summary>Address & directions</summary><p>{guide.address || 'Your address and directions are not yet available.'}</p></details><details id="stay-guide-parking"><summary>Parking & vehicle access</summary><p>{guide.parking || 'Parking instructions have not been published yet.'}</p></details><details><summary>Entry instructions</summary><p>{access?.status === 'available' ? access.instruction || 'Your door code is shown on the Welcome section.' : 'Your door code will appear on the Welcome page when released for this reservation.'}</p></details></section>
      <section id="stay-guide-home" data-guide-section="home" tabIndex={-1} aria-label="Your home" className={styles.guideSection}>
        <span className={styles.tag}>SETTLE IN</span><h2 className={styles.sectionTitle}>Your home, explained.</h2><p className={styles.muted}>Quick guides for a comfortable stay.</p>
        <GuestHomeGuides sections={(guide.sections ?? []).filter(item => (!item.kind || item.kind === 'guide') && !['hostaway-house-rules', 'hostaway-arrival', 'hostaway-checkout'].includes(item.id))} onHelp={onHelp} />
        <h3 className={styles.subsectionTitle}>House essentials</h3><details id="stay-guide-wifi"><summary>Wi-Fi & connection</summary><p>{guide.wifiName ? <>Network: {guide.wifiName}{guide.wifiPassword ? <> · Password: {guide.wifiPassword}</> : null}</> : 'Wi-Fi details have not been published yet.'}</p>{guide.wifiPassword ? <button type="button" className={styles.openGuide} onClick={() => { void copyValue(guide.wifiPassword, 'Wi-Fi password') }}>Copy password</button> : null}{copyMessage ? <p role="status">{copyMessage}</p> : null}</details>
        <details><summary>House rules & quiet hours</summary><p>{guide.houseRules || 'Please follow the rules shared with your booking.'}</p></details>
        {(guide.sections ?? []).filter(item => item.kind === 'essential').map(item => <details key={item.id}><summary>{item.title}</summary>{item.imageUrl ? <img className={styles.homeDialogImage} src={item.imageUrl} alt={item.imageAlt || item.title} loading="lazy" /> : null}<p className={styles.homeInstructions}>{item.instructions}</p>{item.steps?.length ? <ol className={styles.homeSteps}>{item.steps.map((step, index) => <li key={index}>{step}</li>)}</ol> : null}{item.videoUrl ? <a href={item.videoUrl} target="_blank" rel="noopener noreferrer">Video walkthrough ↗</a> : null}</details>)}
      </section>
      <section id="stay-guide-area" data-guide-section="area" tabIndex={-1} aria-label="Explore the area" className={styles.guideSection}>
        <span className={styles.tag}>A LITTLE LOCAL KNOWLEDGE</span>
        <h2 className={styles.sectionTitle}>{guide.areaName ? `Discover ${guide.areaName}.` : 'Explore the area.'}</h2>
        <p className={styles.muted}>Recommendations selected for your RestNest guide.</p>
        {guide.recommendations.length ? <>
          <div className={styles.filters} aria-label="Recommendation categories">{categories.map(category => <button type="button" key={category} aria-pressed={filter === category} className={filter === category ? styles.selected : ''} onClick={() => setFilter(category)}>{category}</button>)}</div>
          <div className={styles.grid}>{recommendations.map((item, index) => <article key={`${item.title}-${index}`} className={`${styles.card} ${styles.placeCard}`}>
            {item.imageUrl ? <GuestImage src={item.imageUrl} alt={item.imageAlt || item.title} width={1000} height={488} sizes="(max-width: 700px) 100vw, (max-width: 1400px) 45vw, 620px" loading="lazy" className={styles.placeImage} /> : null}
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
