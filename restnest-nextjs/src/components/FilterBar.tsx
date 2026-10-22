'use client'

import { useEffect, useRef, useState } from 'react'

interface FilterBarProps {
  activeCities: string[]
  activeSort: string
  cities: Array<{ name: string; value: string }>
  onFilterChange: (filters: { locations: string[]; sort: string }) => void
}

export default function FilterBar({ activeCities, activeSort, cities, onFilterChange }: FilterBarProps) {
  const [pendingCity, setPendingCity] = useState(activeCities[0] || '')
  const [pendingSort, setPendingSort] = useState(activeSort)
  const [sortOpen, setSortOpen] = useState(false)
  const sortRef = useRef<HTMLDivElement>(null)

  useEffect(() => setPendingCity(activeCities[0] || ''), [activeCities])
  useEffect(() => setPendingSort(activeSort), [activeSort])

  useEffect(() => {
    const closeSort = (event: MouseEvent) => {
      if (sortRef.current && !sortRef.current.contains(event.target as Node)) setSortOpen(false)
    }
    document.addEventListener('mousedown', closeSort)
    return () => document.removeEventListener('mousedown', closeSort)
  }, [])

  const getSortText = () => {
    if (pendingSort === 'price-low') return 'Price: Low to High'
    if (pendingSort === 'price-high') return 'Price: High to Low'
    return 'Recommended'
  }

  const hasPendingChanges = pendingCity !== (activeCities[0] || '') || pendingSort !== activeSort
  const hasActiveSelection = activeCities.length > 0 || activeSort !== 'recommended'

  const applyFilters = () => {
    onFilterChange({ locations: pendingCity ? [pendingCity] : [], sort: pendingSort })
    setSortOpen(false)
  }

  const clearFilters = () => {
    setPendingCity('')
    setPendingSort('recommended')
    onFilterChange({ locations: [], sort: 'recommended' })
    setSortOpen(false)
  }

  return (
    <div className="border-b border-gold/20 bg-gradient-to-b from-white to-light/30">
      <div className="container mx-auto px-4 py-7 md:px-8 md:py-8">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="mb-3 text-[11px] font-medium uppercase tracking-[0.2em] text-dark/45">Select a city</p>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Filter properties by city">
              {cities.map((city) => {
                const selected = pendingCity === city.value
                return (
                  <button
                    key={city.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setPendingCity(selected ? '' : city.value)}
                    className={`min-h-11 border px-5 py-2.5 text-sm tracking-wide transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/40 focus-visible:ring-offset-2 ${
                      selected
                        ? 'border-gold bg-gold text-white shadow-[0_8px_24px_rgba(172,149,118,0.24)]'
                        : 'border-dark/15 bg-white text-dark/75 hover:border-gold/60 hover:text-gold'
                    }`}
                  >
                    {city.name}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-end lg:flex-shrink-0">
            <div className="relative" ref={sortRef}>
              <p className="mb-3 text-[11px] font-medium uppercase tracking-[0.2em] text-dark/45 sm:hidden">Sort properties</p>
              <button
                type="button"
                onClick={() => setSortOpen((open) => !open)}
                aria-haspopup="listbox"
                aria-expanded={sortOpen}
                className={`flex min-h-11 w-full items-center justify-between gap-3 whitespace-nowrap border bg-white px-5 py-2.5 text-sm tracking-wide transition-all duration-200 sm:w-[275px] ${
                  sortOpen ? 'border-gold shadow-md' : 'border-dark/15 hover:border-gold/60'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2 whitespace-nowrap text-dark/75">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-5 w-5 text-gold" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 7.5 7.5 3m0 0L12 7.5M7.5 3v13.5m13.5 0L16.5 21m0 0L12 16.5m4.5 4.5V7.5" />
                  </svg>
                  <span><span className="text-dark/45">Sort:</span> {getSortText()}</span>
                </span>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className={`h-4 w-4 text-dark/45 transition-transform ${sortOpen ? 'rotate-180' : ''}`} aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
                </svg>
              </button>

              {sortOpen ? (
                <div className="absolute right-0 top-full z-20 mt-2 w-full min-w-[245px] border border-gold/20 bg-white p-2 shadow-xl" role="listbox">
                  {[
                    { value: 'recommended', label: 'Recommended' },
                    { value: 'price-low', label: 'Price: Low to High' },
                    { value: 'price-high', label: 'Price: High to Low' },
                  ].map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      role="option"
                      aria-selected={pendingSort === option.value}
                      onClick={() => {
                        setPendingSort(option.value)
                        setSortOpen(false)
                      }}
                      className={`w-full px-4 py-2.5 text-left text-sm tracking-wide transition-colors ${
                        pendingSort === option.value ? 'bg-gold text-white' : 'text-dark/75 hover:bg-light/60 hover:text-gold'
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <button
              type="button"
              onClick={applyFilters}
              disabled={!hasPendingChanges}
              className={`min-h-11 px-6 py-2.5 text-sm font-medium tracking-wide transition-all duration-200 ${
                hasPendingChanges
                  ? 'bg-gold text-white shadow-md hover:bg-gold/90 hover:shadow-lg'
                  : 'cursor-not-allowed bg-gold/45 text-white/90'
              }`}
            >
              Apply Filters
            </button>

            {hasActiveSelection ? (
              <button type="button" onClick={clearFilters} className="min-h-11 px-3 py-2.5 text-sm tracking-wide text-dark/55 transition-colors hover:text-gold">
                Clear
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  )
}
