'use client'

import { useEffect, useRef, useState } from 'react'
import type { GuideSection } from '@/lib/guest-portal/guide-sections'
import styles from './guest-guide.module.css'

export default function GuestHomeGuides({ sections, onHelp }: { sections: GuideSection[]; onHelp: () => void }) {
  const [selected, setSelected] = useState<GuideSection | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!selected) return
    const modal = dialog.current
    const previousOverflow = document.body.style.overflow
    modal?.showModal()
    document.body.style.overflow = 'hidden'
    return () => { modal?.close(); document.body.style.overflow = previousOverflow }
  }, [selected])

  return <>
    {sections.length ? <div className={styles.grid}>{sections.map(item => <article key={item.id} className={`${styles.card} ${styles.placeCard}`}>
      {item.imageUrl ? <img src={item.imageUrl} alt={item.imageAlt || item.title} loading="lazy" className={styles.placeImage} /> : null}
      <div className={styles.placeBody}><span className={styles.tag}>HOME GUIDE</span><h3>{item.title}</h3>
        <p className={styles.guideExcerpt}>{item.instructions || 'Open this guide for instructions for your home.'}</p>
        <button type="button" className={styles.openGuide} onClick={() => setSelected(item)}>Open guide <span aria-hidden="true">↗</span></button>
      </div>
    </article>)}</div> : <p className={styles.empty}>Property instructions have not been published yet.</p>}
    {selected ? <dialog ref={dialog} className={styles.homeDialog} aria-labelledby="home-guide-heading" onCancel={() => setSelected(null)} onClick={event => { if (event.target === event.currentTarget) setSelected(null) }}>
      <div className={styles.homeDialogBody}>
        <header className={styles.homeDialogHeader}><span className={styles.tag}>YOUR RESTNEST GUIDE</span><button type="button" autoFocus className={styles.homeDialogClose} aria-label="Close guide" onClick={() => setSelected(null)}>×</button></header>
        <h2 id="home-guide-heading">{selected.title}</h2>
        {selected.imageUrl ? <img className={styles.homeDialogImage} src={selected.imageUrl} alt={selected.imageAlt || selected.title} /> : null}
        {selected.instructions ? <p className={styles.homeInstructions}>{selected.instructions}</p> : null}
        {selected.steps?.length ? <ol className={styles.homeSteps}>{selected.steps.map((step, index) => <li key={index}>{step}</li>)}</ol> : null}
        {selected.videoUrl ? <div className={styles.homeVideo}><h3>Video walkthrough</h3>{/\.mp4(?:\?|$)/i.test(selected.videoUrl) ? <video src={selected.videoUrl} controls playsInline preload="none" aria-label={`${selected.title} video walkthrough`} /> : null}<a href={selected.videoUrl} target="_blank" rel="noopener noreferrer">Open video ↗</a></div> : null}
        <button type="button" className={styles.openGuide} onClick={() => { setSelected(null); onHelp() }}>Need help? Contact RestNest ↗</button>
      </div>
    </dialog> : null}
  </>
}
