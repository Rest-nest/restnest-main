import { useState, useEffect, useRef } from 'react';

interface FilterBarProps {
  activeFilters: string[];
  activeCities: string[];
  activeAmenities: string[];
  minGuests: string;
  maxGuests: string;
  activeSort: string;
  cities: Array<{ name: string; value: string }>;
  onFilterChange: (filters: {
    locations: string[];
    amenities: string[];
    minGuests: string;
    maxGuests: string;
    sort: string;
  }) => void;
}

export default function FilterBar({
  activeCities,
  activeAmenities,
  minGuests,
  maxGuests,
  activeSort,
  cities,
  onFilterChange
}: FilterBarProps) {
  const [cityOpen, setCityOpen] = useState(false);
  const [guestsOpen, setGuestsOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);

  // Pending filter selections (before Apply is clicked)
  const [pendingCities, setPendingCities] = useState<string[]>(activeCities);
  const [pendingMinGuests, setPendingMinGuests] = useState(minGuests);
  const [pendingMaxGuests, setPendingMaxGuests] = useState(maxGuests);
  const [pendingSort, setPendingSort] = useState(activeSort);

  const cityRef = useRef<HTMLDivElement>(null);
  const guestsRef = useRef<HTMLDivElement>(null);
  const sortRef = useRef<HTMLDivElement>(null);

  // Sync pending state when active filters change from URL
  useEffect(() => {
    setPendingCities(activeCities);
  }, [activeCities]);

  useEffect(() => {
    setPendingMinGuests(minGuests);
    setPendingMaxGuests(maxGuests);
  }, [minGuests, maxGuests]);

  useEffect(() => {
    setPendingSort(activeSort);
  }, [activeSort]);

  // Close dropdowns when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (cityRef.current && !cityRef.current.contains(event.target as Node)) {
        setCityOpen(false);
      }
      if (guestsRef.current && !guestsRef.current.contains(event.target as Node)) {
        setGuestsOpen(false);
      }
      if (sortRef.current && !sortRef.current.contains(event.target as Node)) {
        setSortOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleCityToggle = (cityValue: string) => {
    const newCities = pendingCities.includes(cityValue)
      ? pendingCities.filter((c) => c !== cityValue)
      : [...pendingCities, cityValue];

    setPendingCities(newCities);
  };

  const handleMinGuestsChange = (value: string) => {
    const minVal = parseInt(value);
    const maxVal = parseInt(pendingMaxGuests);
    const newMax = minVal > maxVal ? value : pendingMaxGuests;

    setPendingMinGuests(value);
    if (newMax !== pendingMaxGuests) {
      setPendingMaxGuests(newMax);
    }
  };

  const handleMaxGuestsChange = (value: string) => {
    const minVal = parseInt(pendingMinGuests);
    const maxVal = parseInt(value);
    const newMin = maxVal < minVal ? value : pendingMinGuests;

    setPendingMaxGuests(value);
    if (newMin !== pendingMinGuests) {
      setPendingMinGuests(newMin);
    }
  };

  const handleSortChange = (sort: string) => {
    setSortOpen(false);
    setPendingSort(sort);
  };

  const handleApplyFilters = () => {
    onFilterChange({
      locations: pendingCities,
      amenities: activeAmenities,
      minGuests: pendingMinGuests,
      maxGuests: pendingMaxGuests,
      sort: pendingSort
    });

    // Close all dropdowns
    setCityOpen(false);
    setGuestsOpen(false);
    setSortOpen(false);
  };

  const handleClearFilters = () => {
    setPendingCities([]);
    setPendingMinGuests('1');
    setPendingMaxGuests('16');
    setPendingSort('recommended');

    onFilterChange({
      locations: [],
      amenities: [],
      minGuests: '1',
      maxGuests: '16',
      sort: 'recommended'
    });
  };

  // Check if there are pending changes
  const hasPendingChanges =
    JSON.stringify(pendingCities.sort()) !== JSON.stringify(activeCities.sort()) ||
    pendingMinGuests !== minGuests ||
    pendingMaxGuests !== maxGuests ||
    pendingSort !== activeSort;

  const hasActiveFilters = activeCities.length > 0 || minGuests !== '1' || maxGuests !== '16' || activeSort !== 'recommended';

  const getSortText = () => {
    switch (pendingSort) {
      case 'price-low':
        return 'Price: Low to High';
      case 'price-high':
        return 'Price: High to Low';
      case 'rating':
        return 'Top Rated';
      default:
        return 'Recommended';
    }
  };

  return (
    <div className="filter-bar bg-gradient-to-b from-white to-light/30 border-b border-gold/20">
      <div className="container mx-auto px-4 md:px-8 py-8">
        <div className="flex flex-wrap items-center gap-3 md:gap-4">
          {/* City Filter */}
          <div className="filter-dropdown relative" ref={cityRef}>
            <button
              type="button"
              onClick={() => {
                setCityOpen(!cityOpen);
                setGuestsOpen(false);
                setSortOpen(false);
              }}
              className={`group flex items-center gap-2 px-5 py-3 bg-white border border-dark/10 hover:border-gold/40 transition-all duration-300 shadow-sm hover:shadow-md ${
                cityOpen ? 'border-gold/60 shadow-md' : ''
              } ${pendingCities.length > 0 ? 'bg-gold/5 border-gold/40' : ''}`}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth="1.5"
                stroke="currentColor"
                className="w-5 h-5 text-gold"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M15 10.5a3 3 0 11-6 0 3 3 0 016 0z"
                />
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1115 0z"
                />
              </svg>
              <span className="text-dark font-light tracking-wide">City</span>
              {pendingCities.length > 0 && (
                <span className="ml-1 px-2 py-0.5 bg-gold text-white text-xs font-medium">
                  {pendingCities.length}
                </span>
              )}
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth="1.5"
                stroke="currentColor"
                className={`w-4 h-4 text-dark/50 transition-transform duration-300 ${cityOpen ? 'rotate-180' : ''}`}
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
              </svg>
            </button>
            {cityOpen && (
              <div className="absolute top-full left-0 mt-2 bg-white shadow-xl border border-gold/20 p-5 min-w-[280px] z-20 animate-fadeIn">
                <h4 className="text-sm font-medium text-dark/80 mb-3 tracking-wide uppercase">Select Cities</h4>
                <div className="space-y-3 max-h-[300px] overflow-y-auto">
                  {cities.map((city) => (
                    <label
                      key={city.value}
                      className="flex items-center gap-3 cursor-pointer group hover:bg-light/30 -mx-2 px-2 py-1.5 transition-colors"
                    >
                      <div className="relative">
                        <input
                          type="checkbox"
                          className="peer sr-only"
                          value={city.value}
                          checked={pendingCities.includes(city.value)}
                          onChange={() => handleCityToggle(city.value)}
                        />
                        <div className="w-5 h-5 border-2 border-dark/20 peer-checked:border-gold peer-checked:bg-gold transition-all duration-200"></div>
                        <svg
                          className="absolute top-0.5 left-0.5 w-4 h-4 text-white opacity-0 peer-checked:opacity-100 transition-opacity pointer-events-none"
                          xmlns="http://www.w3.org/2000/svg"
                          viewBox="0 0 20 20"
                          fill="currentColor"
                        >
                          <path
                            fillRule="evenodd"
                            d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                            clipRule="evenodd"
                          />
                        </svg>
                      </div>
                      <span className="text-dark/80 font-light group-hover:text-gold transition-colors">{city.name}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Guests Filter */}
          <div className="filter-dropdown relative" ref={guestsRef}>
            <button
              type="button"
              onClick={() => {
                setGuestsOpen(!guestsOpen);
                setCityOpen(false);
                setSortOpen(false);
              }}
              className={`group flex items-center gap-2 px-5 py-3 bg-white border border-dark/10 hover:border-gold/40 transition-all duration-300 shadow-sm hover:shadow-md ${
                guestsOpen ? 'border-gold/60 shadow-md' : ''
              }`}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth="1.5"
                stroke="currentColor"
                className="w-5 h-5 text-gold"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z"
                />
              </svg>
              <span className="text-dark font-light tracking-wide">Guests</span>
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth="1.5"
                stroke="currentColor"
                className={`w-4 h-4 text-dark/50 transition-transform duration-300 ${guestsOpen ? 'rotate-180' : ''}`}
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
              </svg>
            </button>
            {guestsOpen && (
              <div className="absolute top-full left-0 mt-2 bg-white shadow-xl border border-gold/20 p-5 min-w-[280px] z-20 animate-fadeIn">
                <h4 className="text-sm font-medium text-dark/80 mb-4 tracking-wide uppercase">Guest Count</h4>
                <div className="space-y-5">
                  <div>
                    <label htmlFor="min-guests" className="block text-xs text-dark/60 mb-2 uppercase tracking-wider font-medium">
                      Minimum Guests
                    </label>
                    <select
                      id="min-guests"
                      value={pendingMinGuests}
                      onChange={(e) => handleMinGuestsChange(e.target.value)}
                      className="w-full border border-dark/20 px-4 py-2.5 focus:outline-none focus:border-gold focus:ring-2 focus:ring-gold/20 transition-all bg-white text-dark font-light"
                    >
                      <option value="1">1 guest</option>
                      <option value="2">2 guests</option>
                      <option value="4">4 guests</option>
                      <option value="6">6 guests</option>
                      <option value="8">8 guests</option>
                      <option value="10">10 guests</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="max-guests" className="block text-xs text-dark/60 mb-2 uppercase tracking-wider font-medium">
                      Maximum Guests
                    </label>
                    <select
                      id="max-guests"
                      value={pendingMaxGuests}
                      onChange={(e) => handleMaxGuestsChange(e.target.value)}
                      className="w-full border border-dark/20 px-4 py-2.5 focus:outline-none focus:border-gold focus:ring-2 focus:ring-gold/20 transition-all bg-white text-dark font-light"
                    >
                      <option value="4">4 guests</option>
                      <option value="6">6 guests</option>
                      <option value="8">8 guests</option>
                      <option value="10">10 guests</option>
                      <option value="12">12 guests</option>
                      <option value="16">16+ guests</option>
                    </select>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Sort Filter */}
          <div className="filter-dropdown relative ml-auto" ref={sortRef}>
            <button
              type="button"
              onClick={() => {
                setSortOpen(!sortOpen);
                setCityOpen(false);
                setGuestsOpen(false);
              }}
              className={`group flex items-center gap-2 px-5 py-3 bg-white border border-dark/10 hover:border-gold/40 transition-all duration-300 shadow-sm hover:shadow-md ${
                sortOpen ? 'border-gold/60 shadow-md' : ''
              }`}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth="1.5"
                stroke="currentColor"
                className="w-5 h-5 text-gold"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M3 7.5L7.5 3m0 0L12 7.5M7.5 3v13.5m13.5 0L16.5 21m0 0L12 16.5m4.5 4.5V7.5"
                />
              </svg>
              <span className="text-dark font-light tracking-wide hidden sm:inline">Sort:</span>
              <span className="text-dark/70 font-light">{getSortText()}</span>
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth="1.5"
                stroke="currentColor"
                className={`w-4 h-4 text-dark/50 transition-transform duration-300 ${sortOpen ? 'rotate-180' : ''}`}
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
              </svg>
            </button>
            {sortOpen && (
              <div className="absolute top-full right-0 mt-2 bg-white shadow-xl border border-gold/20 p-3 min-w-[240px] z-20 animate-fadeIn">
                <div className="space-y-1">
                  {[
                    { value: 'recommended', label: 'Recommended' },
                    { value: 'price-low', label: 'Price: Low to High' },
                    { value: 'price-high', label: 'Price: High to Low' },
                    { value: 'rating', label: 'Top Rated' }
                  ].map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => handleSortChange(option.value)}
                      className={`w-full text-left px-4 py-2.5 transition-all duration-200 font-light tracking-wide ${
                        pendingSort === option.value
                          ? 'bg-gold text-white font-normal'
                          : 'text-dark/80 hover:bg-light/50 hover:text-gold'
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Apply Filters Button */}
          <button
            type="button"
            onClick={handleApplyFilters}
            disabled={!hasPendingChanges}
            className={`px-6 py-3 font-medium tracking-wide transition-all duration-300 ${
              hasPendingChanges
                ? 'bg-gold text-white hover:bg-gold/90 shadow-md hover:shadow-lg cursor-pointer'
                : 'bg-dark/10 text-dark/40 cursor-not-allowed'
            }`}
          >
            Apply Filters
          </button>

          {/* Clear Filters Button */}
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleClearFilters}
              className="px-5 py-3 text-dark/60 hover:text-gold transition-colors font-light tracking-wide"
            >
              Clear All
            </button>
          )}
        </div>
      </div>

      <style>{`
        @keyframes fadeIn {
          from {
            opacity: 0;
            transform: translateY(-10px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        .animate-fadeIn {
          animation: fadeIn 0.3s ease-out;
        }

        /* Custom scrollbar for dropdown */
        .filter-dropdown ::-webkit-scrollbar {
          width: 6px;
        }

        .filter-dropdown ::-webkit-scrollbar-track {
          background: #f1f1f1;
        }

        .filter-dropdown ::-webkit-scrollbar-thumb {
          background: #ac9576;
        }

        .filter-dropdown ::-webkit-scrollbar-thumb:hover {
          background: #8c7248;
        }
      `}</style>
    </div>
  );
}
