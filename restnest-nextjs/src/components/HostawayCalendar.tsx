'use client'

import { useEffect, useMemo, useState } from 'react'
import { formatDateLocal, getCalendar, type CalendarDay } from '@/lib/hostaway-client'
import { eligibleDepartures, parseCalendarDate } from '@/lib/hostaway-calendar'

interface HostawayCalendarProps {
  listingId: number
  defaultPrice?: number
  onDateSelect: (checkIn: Date | null, checkOut: Date | null) => void
  externalCheckIn: Date | null
  externalCheckOut: Date | null
}

const monthsPerRequest = 4
const initialSearchMonths = 12
const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const monthLabel = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' })
const dateLabel = new Intl.DateTimeFormat('en-US', { dateStyle: 'full' })

function shiftMonth(date: Date, offset = 0) {
  return new Date(date.getFullYear(), date.getMonth() + offset, 1)
}

const shortDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' })

export default function HostawayCalendar({
  listingId,
  defaultPrice = 0,
  onDateSelect,
  externalCheckIn,
  externalCheckOut,
}: HostawayCalendarProps) {
  const [initialMonth] = useState(() => shiftMonth(externalCheckIn || new Date()))
  const [request, setRequest] = useState(() => ({ month: initialMonth, searchAhead: !externalCheckIn }))
  const [viewedMonth, setViewedMonth] = useState<Date | null>(externalCheckIn ? initialMonth : null)
  const [dates, setDates] = useState(new Map<string, CalendarDay>())
  const [loadedMonths, setLoadedMonths] = useState(new Set<string>())
  const [retry, setRetry] = useState(0)
  const [fetchError, setFetchError] = useState<string | null>(null)

  const today = formatDateLocal(new Date())
  const checkIn = externalCheckIn ? formatDateLocal(externalCheckIn) : null
  const checkOut = externalCheckOut ? formatDateLocal(externalCheckOut) : null
  const selectingCheckout = Boolean(checkIn && !checkOut)
  const currentMonth = viewedMonth || initialMonth
  const monthStart = formatDateLocal(currentMonth)
  const nextMonth = shiftMonth(currentMonth, 1)
  const nextMonthStart = formatDateLocal(nextMonth)
  const requestedMonthKey = formatDateLocal(request.month)
  const monthLoaded = loadedMonths.has(monthStart)
  const loading = !monthLoaded && fetchError !== requestedMonthKey
  const error = !monthLoaded && fetchError === requestedMonthKey
  const arrivalDates = useMemo(() => {
    return Array.from(dates.keys()).filter(key => key >= today && !eligibleDepartures(dates, key).next().done).sort()
  }, [dates, today])
  const selectableDates = selectingCheckout && checkIn ? Array.from(eligibleDepartures(dates, checkIn)) : arrivalDates
  const selectable = new Set(selectableDates)
  const hasDatesInMonth = selectableDates.some(key => key >= monthStart && key < nextMonthStart)
  const nextAvailableDate = selectableDates.find(key => key >= nextMonthStart)
  const minStay = checkIn ? dates.get(checkIn)?.minimumStay : undefined

  useEffect(() => {
    let active = true
    async function loadAvailability() {
      const fetched = new Map<string, CalendarDay>()
      const months = new Set<string>()
      let firstArrival: string | undefined
      const monthsToCheck = request.searchAhead ? initialSearchMonths : monthsPerRequest
      for (let offset = 0; offset < monthsToCheck; offset += monthsPerRequest) {
        const from = formatDateLocal(shiftMonth(request.month, offset))
        // Include the following month so stays can cross the edge of a loaded range.
        const end = shiftMonth(request.month, offset + monthsPerRequest + 1)
        end.setDate(0)
        const data = await getCalendar(listingId, from, formatDateLocal(end), defaultPrice)
        if (!active) return

        for (const day of data) fetched.set(day.date, day)
        for (let index = 0; index < monthsPerRequest; index++) {
          months.add(formatDateLocal(shiftMonth(request.month, offset + index)))
        }
        if (request.searchAhead) {
          const searchEnd = formatDateLocal(shiftMonth(request.month, offset + monthsPerRequest))
          firstArrival = Array.from(fetched.keys()).sort().find(key =>
            key >= today && key < searchEnd && !eligibleDepartures(fetched, key).next().done
          )
          if (firstArrival) break
        }
      }

      setDates(previous => {
        const updated = new Map(previous)
        const end = formatDateLocal(shiftMonth(request.month, months.size + 1))
        for (const key of updated.keys()) {
          if (key >= requestedMonthKey && key < end) updated.delete(key)
        }
        for (const [key, day] of fetched) updated.set(key, day)
        return updated
      })
      setLoadedMonths(previous => new Set([...previous, ...months]))
      setViewedMonth(previous => previous ?? (firstArrival ? shiftMonth(parseCalendarDate(firstArrival)) : initialMonth))
    }

    loadAvailability().catch(() => {
      if (active) setFetchError(requestedMonthKey)
    })

    return () => { active = false }
  }, [defaultPrice, initialMonth, listingId, request, requestedMonthKey, retry, today])

  function showMonth(month: Date) {
    setViewedMonth(month)
    if (!loadedMonths.has(formatDateLocal(month))) {
      setFetchError(null)
      setRequest({ month, searchAhead: false })
    }
  }

  function selectDay(key: string) {
    const clickedDate = parseCalendarDate(key)
    if (selectingCheckout && externalCheckIn) {
      onDateSelect(externalCheckIn, clickedDate)
      return
    }

    onDateSelect(clickedDate, null)
    const firstDeparture = eligibleDepartures(dates, key).next().value
    if (firstDeparture && firstDeparture >= nextMonthStart) {
      showMonth(shiftMonth(parseCalendarDate(firstDeparture)))
    }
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
            <p className="text-sm font-semibold text-dark" aria-live="polite">{selectionPrompt}</p>
            <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-dark/75">
              <li className="flex items-center gap-1"><span className="size-2.5 border border-dark/30 bg-white" aria-hidden="true" />Available</li>
              <li className="flex items-center gap-1"><span className="size-2.5 border border-dark/10 bg-dark/10" aria-hidden="true" />Unavailable</li>
              <li className="flex items-center gap-1"><span className="size-2.5 bg-gold" aria-hidden="true" />Selected</li>
            </ul>
          </div>
          {!hasDatesInMonth && (
            <div className="p-4 text-sm text-dark/80" role="status">
              <p>No {selectingCheckout ? 'check-outs for this stay' : 'available check-ins'} in {monthLabel.format(currentMonth)}.</p>
              {nextAvailableDate && (
                <button type="button" className="mt-1 min-h-10 font-semibold underline" onClick={() => showMonth(shiftMonth(parseCalendarDate(nextAvailableDate)))}>
                  View {monthLabel.format(parseCalendarDate(nextAvailableDate))}
                </button>
              )}
            </div>
          )}
          {(hasDatesInMonth || (checkIn && checkIn >= monthStart && checkIn < nextMonthStart) || (checkOut && checkOut >= monthStart && checkOut < nextMonthStart)) && (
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
                  const available = selectable.has(key)
                  const endpoint = key === checkIn ? 'Check-in' : key === checkOut ? 'Check-out' : null
                  const inRange = Boolean(checkIn && checkOut && key > checkIn && key < checkOut)
                  const style = endpoint ? 'bg-gold font-semibold text-dark' : inRange ? 'bg-gold/20' : available ? 'border-dark/10 text-dark hover:border-gold hover:bg-gold/10' : 'bg-dark/5 text-dark/55 line-through'
                  return (
                    <button
                      key={key}
                      type="button"
                      disabled={!available}
                      aria-pressed={Boolean(endpoint || inRange)}
                      aria-label={dateLabel.format(date) + ', ' + (endpoint || (available ? 'available' : 'unavailable'))}
                      onClick={() => selectDay(key)}
                      className={'flex min-h-11 flex-col items-center justify-center border border-transparent px-0.5 text-sm leading-tight focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-dark ' + style}
                    >
                      {dayNumber}
                      {endpoint ? <small className="text-[9px] uppercase">{endpoint === 'Check-in' ? 'In' : 'Out'}</small>
                        : !selectingCheckout && available && day && day.price > 0 && <small className="text-[10px] text-dark/75">${day.price.toLocaleString('en-US')}</small>}
                    </button>
                  )
                })}
              </div>
            </div>
          )}
          {checkIn && (
            <div className="flex flex-wrap items-center justify-between gap-x-2 border-t border-dark/10 px-3 text-xs text-dark/75">
              <span>{shortDate.format(parseCalendarDate(checkIn))}{checkOut ? ' – ' + shortDate.format(parseCalendarDate(checkOut)) : ' · Check-in'}</span>
              <button type="button" className="min-h-11 font-semibold underline" onClick={() => onDateSelect(null, null)}>Clear dates</button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
