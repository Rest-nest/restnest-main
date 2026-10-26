'use client'

import { useState } from 'react'

const dateKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const displayDate = (value: string) => value ? new Date(`${value}T12:00:00`).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Select date'
const focus = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark focus-visible:ring-inset'

/** Property-calendar styling with local date selection only; no live availability claims. */
export default function CheckoutCalendar({ checkIn, checkOut, onChange }: {
  checkIn: string
  checkOut: string
  onChange: (checkIn: string, checkOut: string) => void
}) {
  const [month, setMonth] = useState(() => new Date(`${checkIn}T12:00:00`))
  const [mode, setMode] = useState<'checkIn' | 'checkOut'>('checkIn')
  const today = new Date()
  const todayKey = dateKey(today)
  const year = month.getFullYear()
  const monthIndex = month.getMonth()
  const padding = new Date(year, monthIndex, 1).getDay()
  const days = new Date(year, monthIndex + 1, 0).getDate()
  const previousDisabled = year < today.getFullYear() || (year === today.getFullYear() && monthIndex <= today.getMonth())

  function select(value: string) {
    if (mode === 'checkIn' || !checkIn || value <= checkIn) {
      onChange(value, '')
      setMode('checkOut')
    } else {
      onChange(checkIn, value)
      setMode('checkIn')
    }
  }

  return <div>
    <div className="mb-3 grid grid-cols-2 gap-3 text-sm">
      {(['checkIn', 'checkOut'] as const).map(kind => <button key={kind} type="button" aria-pressed={mode === kind} onClick={() => setMode(kind)} className={`min-w-0 border-2 p-2.5 text-left transition-colors ${focus} ${mode === kind ? 'border-gold bg-gold/5' : 'border-dark/10 hover:border-gold/50'}`}>
        <span className="mb-1 block text-xs text-dark/60">{kind === 'checkIn' ? 'Check-in' : 'Check-out'}</span>
        <span className="block text-sm text-dark">{displayDate(kind === 'checkIn' ? checkIn : checkOut)}</span>
      </button>)}
    </div>
    <div className="border-2 border-dark/10 bg-white" aria-label="Stay dates calendar">
      <div className="flex items-center justify-between border-b border-dark/10 bg-gold/5 p-2">
        <button type="button" onClick={() => setMonth(new Date(year, monthIndex - 1, 1))} disabled={previousDisabled} aria-label="Previous month" className={`p-2 transition-colors hover:bg-gold/10 disabled:cursor-not-allowed disabled:opacity-30 ${focus}`}>
          <svg className="h-5 w-5 text-dark" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
        </button>
        <h3 className="font-semibold text-dark" aria-live="polite">{month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</h3>
        <button type="button" onClick={() => setMonth(new Date(year, monthIndex + 1, 1))} aria-label="Next month" className={`p-2 transition-colors hover:bg-gold/10 ${focus}`}>
          <svg className="h-5 w-5 text-dark" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
        </button>
      </div>
      <p aria-live="polite" className="border-b border-dark/10 bg-gold/5 px-3 py-1.5 text-center text-xs text-dark/70">{mode === 'checkIn' ? 'Select your check-in date' : 'Select check-out (min. 1 night)'}</p>
      <div className="grid grid-cols-7 border-b border-dark/10">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => <div key={day} className="py-1.5 text-center text-[10px] font-semibold uppercase tracking-wide text-dark/50 sm:text-xs">{day}</div>)}
      </div>
      <div className="grid grid-cols-7 gap-0.5 p-1.5">
        {Array.from({ length: padding }, (_, index) => <div key={`empty-${index}`} className="h-11 md:h-10" />)}
        {Array.from({ length: days }, (_, index) => {
          const date = new Date(year, monthIndex, index + 1)
          const value = dateKey(date)
          const past = value < todayKey
          const selected = value === checkIn || value === checkOut
          const inRange = checkIn && checkOut && value > checkIn && value < checkOut
          return <button key={value} type="button" disabled={past} aria-label={date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })} aria-pressed={selected} onClick={() => select(value)} className={`relative flex h-11 min-w-0 md:h-10 flex-col items-center justify-center text-sm transition-colors ${focus} ${past ? 'cursor-not-allowed bg-dark/5 text-dark/30' : selected ? 'bg-gold font-semibold text-white hover:bg-gold/90' : inRange ? 'bg-gold/20 text-dark hover:bg-gold/30' : 'text-dark hover:bg-gold/20'}`}>
            <span className="font-medium">{index + 1}</span>
            {selected && <span className="text-[9px] uppercase tracking-wide">{value === checkIn ? 'In' : 'Out'}</span>}
          </button>
        })}
      </div>
      <div className="border-t border-dark/10 bg-dark/5 p-2">
        <p className="text-xs leading-relaxed text-dark/60">Simulation dates only · Live availability is not shown.</p>
        {(checkIn || checkOut) && <button type="button" onClick={() => { onChange('', ''); setMode('checkIn') }} className={`mt-2 w-full text-center text-sm text-dark underline underline-offset-4 hover:text-gold ${focus}`}>Clear selection</button>}
      </div>
    </div>
  </div>
}
