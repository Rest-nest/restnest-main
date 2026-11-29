import styles from './skeleton.module.css'

type SkeletonVariant = 'stay' | 'guide' | 'payments' | 'history' | 'cards'

export default function GuestSkeleton({ variant = 'cards', label = 'Loading your stay' }: { variant?: SkeletonVariant; label?: string }) {
  const hero = variant === 'stay' || variant === 'guide'
  return <div className={styles.root} role="status" aria-label={label} aria-busy="true">
    <span className={styles.srOnly}>{label}</span>
    <div aria-hidden="true" className={styles.content}>
      <div className={`${styles.bone} ${styles.heading}`} />
      {hero ? <><div className={`${styles.bone} ${styles.hero}`} /><div className={styles.strip}>{[0, 1, 2].map(item => <div key={item}><div className={`${styles.bone} ${styles.short}`} /><div className={styles.bone} /></div>)}</div></> : null}
      {variant === 'history' ? <div className={styles.rows}>{[0, 1, 2].map(item => <div className={styles.row} key={item}><div><div className={`${styles.bone} ${styles.short}`} /><div className={styles.bone} /><div className={`${styles.bone} ${styles.short}`} /></div><div className={`${styles.bone} ${styles.action}`} /></div>)}</div> : <div className={styles.grid}>{[0, 1].map(item => <div className={styles.card} key={item}><div className={`${styles.bone} ${styles.short}`} /><div className={`${styles.bone} ${styles.title}`} /><div className={styles.bone} /><div className={`${styles.bone} ${styles.short}`} />{variant === 'payments' ? <><div className={styles.bone} /><div className={styles.bone} /></> : null}</div>)}</div>}
    </div>
  </div>
}
