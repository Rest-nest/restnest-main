'use client'

import { useEffect, useState } from 'react'
import { formatDateLocal, getCalendar, type CalendarDay } from '@/lib/hostaway-client'

interface HostawayCalendarProps {
  listingId: number
  defaultPrice?: number
  onDateSelect: (checkIn: Date | null, checkOut: Date | null) => void
  externalCheckIn: Date | null
  externalCheckOut: Date | null
}

const monthsPerRequest = 4
const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const monthLabel = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' })
const dateLabel = new Intl.DateTimeFormat('en-US', { dateStyle: 'full' })

function shiftMonth(date: Date, offset = 0) {
  return new Date(date.getFullYear(), date.getMonth() + offset, 1)
}

function parseDay(value: string) {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year, month - 1, day)
}

export default function HostawayCalendar({
  listingId,
  defaultPrice = 0,
  onDateSelect,
  externalCheckIn,
  externalCheckOut,
}: HostawayCalendarProps) {
  const [initialMonth] = useState(() => shiftMonth(externalCheckIn || new Date()))
  const [requestedMonth, setRequestedMonth] = useState(initialMonth)
  const [viewedMonth, setViewedMonth] = useState<Date | null>(externalCheckIn ? initialMonth : null)
  const [dates, setDates] = useState(new Map<string, CalendarDay>())
  const [loadedMonths, setLoadedMonths] = useState(new Set<string>())
  const [retry, setRetry] = useState(0)
  const [fetchError, setFetchError] = useState<string | null>(null)
  const [selectionError, setSelectionError] = useState<string | null>(null)

  const today = formatDateLocal(new Date())
  const checkIn = externalCheckIn ? formatDateLocal(externalCheckIn) : null
  const checkOut = externalCheckOut ? formatDateLocal(externalCheckOut) : null
  const selectingCheckout = Boolean(checkIn && !checkOut)
  const currentMonth = viewedMonth || initialMonth
  const monthStart = formatDateLocal(currentMonth)
  const nextMonth = shiftMonth(currentMonth, 1)
  const nextMonthStart = formatDateLocal(nextMonth)
  const requestedMonthKey = formatDateLocal(requestedMonth)
  const monthLoaded = loadedMonths.has(monthStart)
  const loading = !monthLoaded && fetchError !== requestedMonthKey
  const error = !monthLoaded && fetchError === requestedMonthKey
  const monthDays = Array.from(dates.values()).filter(day => day.date >= monthStart && day.date < nextMonthStart && day.date >= today && day.isAvailable)
  const minStay = checkIn ? dates.get(checkIn)?.minimumStay ?? 1 : null
  const nextAvailableDay = Array.from(dates.values())
    .filter(day => day.date >= nextMonthStart && day.isAvailable)
    .sort((a, b) => a.date.localeCompare(b.date))[0]

  useEffect(() => {
    let active = true
    const lastDay = new Date(requestedMonth.getFullYear(), requestedMonth.getMonth() + monthsPerRequest, 0)

    getCalendar(listingId, requestedMonthKey, formatDateLocal(lastDay), defaultPrice)
      .then(data => {
        if (!active) return
        setDates(previous => {
          const updated = new Map(previous)
          for (const date of previous.keys()) {
            if (date >= requestedMonthKey && date <= formatDateLocal(lastDay)) updated.delete(date)
          }
          for (const day of data) updated.set(day.date, day)
          return updated
        })
        setLoadedMonths(previous => {
          const updated = new Set(previous)
          for (let offset = 0; offset < monthsPerRequest; offset++) {
            updated.add(formatDateLocal(shiftMonth(requestedMonth, offset)))
          }
          return updated
        })
        const firstAvailable = data
          .filter(day => day.date >= today && day.isAvailable)
          .sort((a, b) => a.date.localeCompare(b.date))[0]
        setViewedMonth(previous => previous || (firstAvailable ? shiftMonth(parseDay(firstAvailable.date)) : initialMonth))
      })
      .catch(() => {
        if (active) setFetchError(requestedMonthKey)
      })

    return () => { active = false }
  }, [defaultPrice, initialMonth, listingId, requestedMonth, requestedMonthKey, retry, today])

  function showMonth(month: Date) {
    setViewedMonth(month)
    setSelectionError(null)
    if (!loadedMonths.has(formatDateLocal(month))) {
      setFetchError(null)
      setRequestedMonth(month)
    }
  }

  function selectDay(day: CalendarDay) {
    setSelectionError(null)
    const clickedDate = parseDay(day.date)
    if (!externalCheckIn || !checkIn || checkOut || day.date <= checkIn) {
      onDateSelect(clickedDate, null)
      return
    }

    const cursor = new Date(externalCheckIn)
    let nights = 0
    while (formatDateLocal(cursor) < day.date) {
      if (!dates.get(formatDateLocal(cursor))?.isAvailable) {
        setSelectionError('Choose a stay with no unavailable nights in between.')
        return
      }
      nights += 1
      cursor.setDate(cursor.getDate() + 1)
    }
    if (nights < (minStay ?? 1)) {
      setSelectionError('Choose at least ' + minStay + ' nights for this check-in date.')
      return
    }

    onDateSelect(externalCheckIn, clickedDate)
  }

  const daysInMonth = new Date(nextMonth.getFullYear(), nextMonth.getMonth(), 0).getDate()
  const canGoBack = monthStart > formatDateLocal(shiftMonth(new Date()))
  const selectionPrompt = selectingCheckout
    ? 'Select check-out' + (minStay && minStay > 1 ? ' · ' + minStay + '-night minimum' : '')
    : checkOut ? 'Stay dates selected' : 'Select check-in'

  return (
    <div className="border border-dark/15 bg-white">
      <div className="flex items-center justify-between border-b border-dark/10 bg-gold/5 px-1">
        <button
          type="button"
          onClick={() => showMonth(shiftMonth(currentMonth, -1))}
          className="flex size-11 items-center justify-center text-dark enabled:hover:bg-gold/10 disabled:opacity-30"
          disabled={!canGoBack || loading}
          aria-label="Previous month"
        >
          <svg className="size-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="m15 19-7-7 7-7" />
          </svg>
        </button>
        <h3 className="text-base font-semibold text-dark" aria-live="polite">{monthLabel.format(currentMonth)}</h3>
        <button
          type="button"
          onClick={() => showMonth(nextMonth)}
          className="flex size-11 items-center justify-center text-dark enabled:hover:bg-gold/10 disabled:opacity-30"
          disabled={loading}
          aria-label="Next month"
        >
          <svg className="size-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="m9 5 7 7-7 7" />
          </svg>
        </button>
      </div>

      {loading ? (
        <div className="p-3" role="status">
          <span className="sr-only">Loading availability</span>
          <div className="grid grid-cols-7 gap-1.5 motion-safe:animate-pulse" aria-hidden="true">
            {Array.from({ length: 35 }, (_, index) => <div key={index} className="h-9 bg-dark/5" />)}
          </div>
        </div>
      ) : error ? (
        <div className="p-4 text-center text-sm" role="status">
          <p>Availability could not be loaded for this month.</p>
          <button type="button" className="mt-2 min-h-10 font-semibold underline" onClick={() => {
            setFetchError(null)
            setRetry(previous => previous + 1)
          }}>Try again</button>
        </div>
      ) : (
        <>
          <div className="border-b border-dark/10 px-3 py-2">
            <p className="text-sm font-semibold text-dark">{selectionPrompt}</p>
            <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-dark/75">
              <li className="flex items-center gap-1"><span className="size-2.5 border border-dark/30 bg-white" aria-hidden="true" />Available</li>
              <li className="flex items-center gap-1"><span className="size-2.5 border border-dark/10 bg-dark/10" aria-hidden="true" />Unavailable</li>
              <li className="flex items-center gap-1"><span className="size-2.5 bg-gold" aria-hidden="true" />Selected</li>
            </ul>
          </div>
          {monthDays.length === 0 ? (
            <div className="p-4 text-sm text-dark/80" role="status">
              <p>No dates available in {monthLabel.format(currentMonth)}.</p>
              {nextAvailableDay && (
                <button type="button" className="mt-1 min-h-10 font-semibold underline" onClick={() => showMonth(shiftMonth(parseDay(nextAvailableDay.date)))}>
                  Jump to next available dates
                </button>
              )}
            </div>
          ) : (
            <div className="p-2">
              <div className="mb-1 grid grid-cols-7 text-center text-xs text-dark/65" aria-hidden="true">
                {weekdays.map(day => <span key={day}>{day}</span>)}
              </div>
              <div className="grid grid-cols-7 gap-1">
                {Array.from({ length: currentMonth.getDay() }, (_, index) => <span key={index} />)}
                {Array.from({ length: daysInMonth }, (_, index) => {
                  const dayNumber = index + 1
                  const date = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), dayNumber)
                  const key = formatDateLocal(date)
                  const day = dates.get(key)
                  const available = Boolean(day?.isAvailable && key >= today)
                  const endpoint = key === checkIn ? 'Check-in' : key === checkOut ? 'Check-out' : null
                  const inRange = Boolean(checkIn && checkOut && key > checkIn && key < checkOut)
                  const style = endpoint ? 'bg-gold font-semibold text-white' : inRange ? 'bg-gold/20' : available ? 'border-dark/10 hover:border-gold hover:bg-gold/10' : 'bg-dark/5 text-dark/55 line-through'
                  return (
                    <button
                      key={key}
                      type="button"
                      disabled={!available}
                      aria-pressed={Boolean(endpoint || inRange)}
                      aria-label={dateLabel.format(date) + ', ' + (endpoint || (available ? 'available' : 'unavailable'))}
                      onClick={() => { if (day) selectDay(day) }}
                      className={'flex min-h-9 flex-col items-center justify-center border border-transparent px-0.5 text-sm leading-tight lg:min-h-10 ' + style}
                    >
                      {dayNumber}
                      {endpoint ? <small className="text-[9px] uppercase">{endpoint === 'Check-in' ? 'In' : 'Out'}</small>
                        : available && day && day.price > 0 && <small className="text-[9px] text-dark/70">${day.price.toLocaleString('en-US')}</small>}
                    </button>
                  )
                })}
              </div>
            </div>
          )}
          {selectionError && <p className="px-3 pb-2 text-xs text-red-700" role="alert">{selectionError}</p>}
          {checkIn && (
            <div className="flex flex-wrap items-center justify-between gap-x-2 border-t border-dark/10 px-3 text-xs text-dark/75">
              <span>{parseDay(checkIn).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}{checkOut ? ' – ' + parseDay(checkOut).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ' · Check-in'}</span>
              <button type="button" className="min-h-10 font-semibold underline" onClick={() => {
                setSelectionError(null)
                onDateSelect(null, null)
              }}>Clear dates</button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
