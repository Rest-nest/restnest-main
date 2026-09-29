import { useState, useEffect, useCallback } from 'react';
import { getCalendar, type CalendarDay } from '../services/hostawayService';

interface HostawayCalendarProps {
  listingId: number;
  defaultPrice?: number;
  onDateSelect: (checkIn: Date | null, checkOut: Date | null) => void;
  onPriceUpdate?: (pricePerNight: number) => void;
  externalCheckIn?: Date | null;
  externalCheckOut?: Date | null;
  onRefreshChange?: (isRefreshing: boolean) => void;
}

type SelectionMode = 'checkIn' | 'checkOut';

// Helper to format date as YYYY-MM-DD in local timezone (not UTC)
const formatDateLocal = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const HostawayCalendar = ({
  listingId,
  defaultPrice = 0,
  onDateSelect,
  onPriceUpdate,
  externalCheckIn,
  externalCheckOut,
  onRefreshChange
}: HostawayCalendarProps) => {
  const [calendar, setCalendar] = useState<CalendarDay[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectionError, setSelectionError] = useState<string | null>(null);
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedCheckIn, setSelectedCheckIn] = useState<Date | null>(null);
  const [selectedCheckOut, setSelectedCheckOut] = useState<Date | null>(null);
  const [selectionMode, setSelectionMode] = useState<SelectionMode>('checkIn');
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [selectedCheckInMinStay, setSelectedCheckInMinStay] = useState<number>(1);

  const fetchCalendarData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      // Fetch 2 months of data for smooth navigation
      const startDate = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), 1);
      const endDate = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 2, 0);

      const data = await getCalendar(
        listingId,
        formatDateLocal(startDate),
        formatDateLocal(endDate),
        defaultPrice
      );

      setCalendar(data);
    } catch (err) {
      setError('Unable to load availability. Please try again.');
      console.error('Calendar fetch error:', err);
    } finally {
      setLoading(false);
    }
  }, [listingId, currentMonth, defaultPrice]);

  useEffect(() => {
    fetchCalendarData();
  }, [fetchCalendarData]);

  // Sync with external date selections
  useEffect(() => {
    if (externalCheckIn !== selectedCheckIn) {
      setSelectedCheckIn(externalCheckIn || null);
      if (!externalCheckIn) {
        // Reset minimum stay when check-in is cleared
        setSelectedCheckInMinStay(1);
      }
      if (externalCheckIn && !externalCheckOut) {
        setSelectionMode('checkOut');
      }
    }
    if (externalCheckOut !== selectedCheckOut) {
      setSelectedCheckOut(externalCheckOut || null);
      if (externalCheckOut) {
        setSelectionMode('checkIn');
        // Trigger a refresh when checkout is selected
        setRefreshTrigger(prev => prev + 1);
      }
    }
  }, [externalCheckIn, externalCheckOut, selectedCheckIn, selectedCheckOut]);

  // Force calendar refresh when checkout is selected
  useEffect(() => {
    if (refreshTrigger > 0) {
      // Notify parent that we're refreshing
      onRefreshChange?.(true);

      // Briefly show loading state to indicate refresh
      setLoading(true);
      const timer = setTimeout(() => {
        fetchCalendarData().finally(() => {
          // Notify parent that refresh is complete
          onRefreshChange?.(false);
          // After refresh, trigger price update
          if (selectedCheckIn && selectedCheckOut && onPriceUpdate) {
            // Small delay to ensure calendar state is updated
            setTimeout(() => {
              const startStr = formatDateLocal(selectedCheckIn);
              const endStr = formatDateLocal(selectedCheckOut);
              const selectedDays = calendar.filter(day => {
                return day.date >= startStr && day.date < endStr;
              });

              if (selectedDays.length > 0) {
                const prices = selectedDays.map(day => day.price).filter(price => price > 0 && price < 10000);
                if (prices.length > 0) {
                  const avgPrice = prices.reduce((sum, price) => sum + price, 0) / prices.length;
                  const finalPrice = Math.round(avgPrice);
                  if (finalPrice > 0 && finalPrice < 10000) {
                    onPriceUpdate(finalPrice);
                  } else {
                    onPriceUpdate(defaultPrice);
                  }
                } else {
                  onPriceUpdate(defaultPrice);
                }
              }
            }, 50);
          }
        });
      }, 100);
      return () => {
        clearTimeout(timer);
        onRefreshChange?.(false);
      };
    }
  }, [refreshTrigger, fetchCalendarData, onRefreshChange, selectedCheckIn, selectedCheckOut, calendar, defaultPrice, onPriceUpdate]);

  // Update price when dates change
  useEffect(() => {
    if (selectedCheckIn && selectedCheckOut && onPriceUpdate) {
      const startStr = formatDateLocal(selectedCheckIn);
      const endStr = formatDateLocal(selectedCheckOut);

      // Calculate average price for selected range
      const selectedDays = calendar.filter(day => {
        return day.date >= startStr && day.date < endStr;
      });

      if (selectedDays.length > 0) {
        const prices = selectedDays.map(day => day.price).filter(price => price > 0 && price < 10000); // Filter out unrealistic prices
        if (prices.length > 0) {
          const avgPrice = prices.reduce((sum, price) => sum + price, 0) / prices.length;
          const finalPrice = Math.round(avgPrice);
          // Only update if the price is reasonable
          if (finalPrice > 0 && finalPrice < 10000) {
            onPriceUpdate(finalPrice);
          } else {
            // Fallback to default price if calculated price is unrealistic
            onPriceUpdate(defaultPrice);
          }
        } else {
          // No valid prices found, use default
          onPriceUpdate(defaultPrice);
        }
      }
    }
  }, [selectedCheckIn, selectedCheckOut, calendar, onPriceUpdate, defaultPrice]);

  // Clear selection error after a few seconds
  useEffect(() => {
    if (selectionError) {
      const timer = setTimeout(() => setSelectionError(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [selectionError]);

  const handleDateClick = (day: CalendarDay) => {
    if (!day.isAvailable) {
      setSelectionError('This date is not available');
      return;
    }

    // Clear any previous error
    setSelectionError(null);

    // Parse the date string to create a local date
    const [year, month, dayNum] = day.date.split('-').map(Number);
    const clickedDate = new Date(year, month - 1, dayNum);

    if (selectionMode === 'checkIn') {
      // Store the minimum stay for this check-in date
      const minStay = day.minimumStay || 1;
      setSelectedCheckInMinStay(minStay);
      setSelectedCheckIn(clickedDate);
      setSelectedCheckOut(null);
      setSelectionMode('checkOut');
      onDateSelect(clickedDate, null);
    } else {
      // Check-out selection
      const checkInStr = formatDateLocal(selectedCheckIn!);

      // If clicked date is same as or before check-in, restart selection
      if (day.date <= checkInStr) {
        // Store the minimum stay for this new check-in date
        const minStay = day.minimumStay || 1;
        setSelectedCheckInMinStay(minStay);
        setSelectedCheckIn(clickedDate);
        setSelectedCheckOut(null);
        setSelectionMode('checkOut');
        onDateSelect(clickedDate, null);
        return;
      }

      // Calculate nights
      const nights = Math.round((clickedDate.getTime() - selectedCheckIn!.getTime()) / (1000 * 60 * 60 * 24));

      // Validate minimum stay using the stored value
      // This ensures validation works even when navigating between months
      if (nights < selectedCheckInMinStay) {
        setSelectionError(`Minimum stay is ${selectedCheckInMinStay} night${selectedCheckInMinStay > 1 ? 's' : ''}`);
        return;
      }

      // Check if all days in range are available
      const daysInRange = calendar.filter(d => d.date >= checkInStr && d.date < day.date);
      const unavailableDays = daysInRange.filter(d => !d.isAvailable);

      if (unavailableDays.length > 0) {
        setSelectionError('Some dates in this range are unavailable');
        return;
      }

      setSelectedCheckOut(clickedDate);
      setSelectionMode('checkIn');
      onDateSelect(selectedCheckIn, clickedDate);
    }
  };

  const handlePrevMonth = () => {
    const today = new Date();
    const prevMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1);

    // Don't allow going before current month
    if (prevMonth.getFullYear() < today.getFullYear() ||
      (prevMonth.getFullYear() === today.getFullYear() && prevMonth.getMonth() < today.getMonth())) {
      return;
    }

    setCurrentMonth(prevMonth);
  };

  const handleNextMonth = () => {
    setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1));
  };

  const handleRetry = () => {
    setCurrentMonth(new Date());
    fetchCalendarData();
  };

  const handleClearSelection = () => {
    setSelectedCheckIn(null);
    setSelectedCheckOut(null);
    setSelectionMode('checkIn');
    setSelectionError(null);
    setSelectedCheckInMinStay(1);
    onDateSelect(null, null);
  };

  // Get minimum price from available dates
  const availableDays = calendar.filter(d => d.isAvailable && d.price > 0);
  const minPrice = availableDays.length > 0
    ? Math.min(...availableDays.map(d => d.price))
    : defaultPrice;

  // Get minimum stay from check-in date or general minimum
  const getMinStayForCheckIn = () => {
    if (selectedCheckIn) {
      // Use the stored minimum stay from when check-in was selected
      // This persists even when navigating to different months
      return selectedCheckInMinStay;
    }
    return availableDays.length > 0 ? Math.min(...availableDays.map(d => d.minimumStay)) : 1;
  };

  const minStay = getMinStayForCheckIn();

  // Check if date is in selected range
  const isInRange = (dateStr: string): boolean => {
    if (!selectedCheckIn || !selectedCheckOut) return false;
    const checkInStr = formatDateLocal(selectedCheckIn);
    const checkOutStr = formatDateLocal(selectedCheckOut);
    return dateStr > checkInStr && dateStr < checkOutStr;
  };

  // Generate calendar grid
  const generateCalendarDays = () => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const startPadding = firstDay.getDay();
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const days: (CalendarDay | null)[] = [];

    // Add empty cells for padding
    for (let i = 0; i < startPadding; i++) {
      days.push(null);
    }

    // Add days of the month
    for (let day = 1; day <= lastDay.getDate(); day++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const calendarDay = calendar.find(d => d.date === dateStr);
      const currentDate = new Date(year, month, day);

      if (calendarDay) {
        // Mark past dates as unavailable
        if (currentDate < today) {
          days.push({ ...calendarDay, isAvailable: false });
        } else {
          days.push(calendarDay);
        }
      } else {
        // If no calendar data, create a default day entry
        // Mark as available by default if it's a future date and we have no data
        const isAvailable = currentDate >= today;
        days.push({
          date: dateStr,
          isAvailable,
          price: defaultPrice,
          minimumStay: 1,
        });
      }
    }

    return days;
  };

  const calendarDays = generateCalendarDays();

  if (loading) {
    return (
      <div className="animate-pulse bg-dark/5 border-2 border-dark/10 p-6 flex flex-col items-center justify-center min-h-[320px]">
        <div className="w-8 h-8 border-2 border-gold border-t-transparent rounded-full animate-spin mb-4" />
        <span className="text-dark/60 text-sm">Loading availability...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-50 border-2 border-red-200 p-6 text-center">
        <svg className="w-12 h-12 mx-auto mb-4 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
        </svg>
        <p className="text-red-600 mb-4 font-medium">{error}</p>
        <div className="flex gap-3 justify-center">
          <a
            href="/contact"
            className="px-4 py-2 border-2 border-red-300 text-red-600 hover:bg-red-100 transition-colors text-sm font-medium"
          >
            Contact Us
          </a>
          <button
            onClick={handleRetry}
            className="px-4 py-2 bg-red-600 text-white hover:bg-red-700 transition-colors text-sm font-medium"
          >
            Try Again
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="border-2 border-dark/10 bg-white">
      {/* Calendar Header */}
      <div className="flex items-center justify-between p-4 border-b border-dark/10 bg-gold/5">
        <button
          onClick={handlePrevMonth}
          className="p-2 hover:bg-gold/10 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
          disabled={currentMonth.getMonth() === new Date().getMonth() && currentMonth.getFullYear() === new Date().getFullYear()}
          aria-label="Previous month"
          tabIndex={0}
        >
          <svg className="w-5 h-5 text-dark" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
        </button>
        <h3 className="font-semibold text-dark">
          {currentMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
        </h3>
        <button
          onClick={handleNextMonth}
          className="p-2 hover:bg-gold/10 transition-colors"
          aria-label="Next month"
          tabIndex={0}
        >
          <svg className="w-5 h-5 text-dark" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
          </svg>
        </button>
      </div>

      {/* Selection Instructions or Error */}
      <div className={`px-4 py-2 border-b border-dark/10 text-center ${selectionError ? 'bg-red-50' : 'bg-gold/5'}`}>
        {selectionError ? (
          <p className="text-xs text-red-600 font-medium">{selectionError}</p>
        ) : (
          <p className="text-xs text-dark/70">
            {selectionMode === 'checkIn'
              ? 'Select your check-in date'
              : `Select check-out (min. ${minStay} night${minStay > 1 ? 's' : ''})`
            }
          </p>
        )}
      </div>

      {/* Day Headers */}
      <div className="grid grid-cols-7 border-b border-dark/10">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
          <div key={day} className="text-center text-xs font-semibold text-dark/50 py-2 uppercase tracking-wide">
            {day}
          </div>
        ))}
      </div>

      {/* Calendar Grid */}
      <div className="grid grid-cols-7 p-2 gap-1">
        {calendarDays.map((day, index) => {
          if (!day) {
            return <div key={`empty-${index}`} className="aspect-square" />;
          }

          const [year, month, dayNum] = day.date.split('-').map(Number);
          const dateObj = new Date(year, month - 1, dayNum);
          const isCheckIn = selectedCheckIn && day.date === formatDateLocal(selectedCheckIn);
          const isCheckOut = selectedCheckOut && day.date === formatDateLocal(selectedCheckOut);
          const inRange = isInRange(day.date);

          return (
            <button
              key={day.date}
              onClick={() => handleDateClick(day)}
              disabled={!day.isAvailable}
              aria-label={`${day.isAvailable ? 'Available' : 'Unavailable'}: ${dateObj.toLocaleDateString()}, $${day.price}`}
              tabIndex={day.isAvailable ? 0 : -1}
              className={`
                aspect-square flex flex-col items-center justify-center text-sm transition-all relative
                ${day.isAvailable
                  ? 'hover:bg-gold/20 cursor-pointer'
                  : 'bg-dark/5 text-dark/30 cursor-not-allowed'
                }
                ${isCheckIn || isCheckOut ? 'bg-gold text-white font-semibold' : ''}
                ${inRange ? 'bg-gold/20' : ''}
              `}
            >
              <span className="font-medium">{dayNum}</span>
              {day.isAvailable && day.price > 0 && !isCheckIn && !isCheckOut && (
                <span className="text-[10px] text-dark/50">${day.price}</span>
              )}
              {(isCheckIn || isCheckOut) && (
                <span className="text-[9px] uppercase tracking-wide">
                  {isCheckIn ? 'In' : 'Out'}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Price & Info Footer */}
      <div className="p-4 border-t border-dark/10 bg-dark/5">
        <div className="flex justify-between items-center mb-3">
          <div>
            <p className="text-xs text-dark/50 uppercase tracking-wide mb-1">Starting from</p>
            <p className="text-lg font-semibold text-gold">${minPrice}<span className="text-sm text-dark/50 font-normal">/night</span></p>
          </div>
          <div className="text-right">
            <p className="text-xs text-dark/50 uppercase tracking-wide mb-1">Minimum Stay</p>
            <p className="text-lg font-semibold text-dark">{minStay} <span className="text-sm text-dark/50 font-normal">night{minStay > 1 ? 's' : ''}</span></p>
          </div>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap gap-4 text-xs pt-3 border-t border-dark/10">
          <div className="flex items-center gap-1.5">
            <span className="w-4 h-4 bg-white border border-dark/20" />
            <span className="text-dark/60">Available</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-4 h-4 bg-dark/10" />
            <span className="text-dark/60">Unavailable</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-4 h-4 bg-gold" />
            <span className="text-dark/60">Selected</span>
          </div>
        </div>

        {/* Clear Selection Button */}
        {(selectedCheckIn || selectedCheckOut) && (
          <button
            onClick={handleClearSelection}
            className="mt-3 w-full text-center text-sm text-gold hover:text-gold/80 underline"
          >
            Clear selection
          </button>
        )}
      </div>
    </div>
  );
};

export default HostawayCalendar;
