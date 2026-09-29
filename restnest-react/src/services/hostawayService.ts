// Hostaway API Service for Frontend

export interface CalendarDay {
  date: string;
  isAvailable: boolean;
  price: number;
  minimumStay: number;
}

export interface PriceBreakdown {
  basePrice: number;
  cleaningFee: number;
  taxAmount: number;
  totalPrice: number;
  currency: string;
  nights: number;
  pricePerNight: number;
}

export interface BookingRequest {
  listingId: number;
  checkIn: string;
  checkOut: string;
  guests: number;
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  // Pricing (optional - Hostaway can calculate if not provided)
  totalPrice?: number;
  basePrice?: number;
  cleaningFee?: number;
  taxAmount?: number;
  currency?: string;
}

export interface BookingResponse {
  reservationId: string;
  checkoutUrl: string;
}

interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
}

interface CalendarApiDay {
  date: string;
  isAvailable: number;
  minimumStay: number;
  maximumStay?: number;
  status: string;
  price?: number;
  // Additional fields from Hostaway calendar API
  isBaseMinimumStay?: number;
  availableCount?: number;
  reservationId?: number | null;
}

interface HostawayApiResponse<T> {
  status: string;
  result: T;
}

// Token cache
let cachedToken: string | null = null;
let tokenExpiry: number = 0;

const getAccessToken = async (): Promise<string> => {
  // Return cached token if still valid (with 5-minute buffer)
  if (cachedToken && Date.now() < tokenExpiry - 300000) {
    return cachedToken;
  }

  const clientId = import.meta.env.VITE_HOSTAWAY_CLIENT_ID;
  const clientSecret = import.meta.env.VITE_HOSTAWAY_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error('Hostaway API credentials not configured');
  }

  const response = await fetch('/api/hostaway/v1/accessTokens', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Cache-Control': 'no-cache',
    },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: clientId,
      client_secret: clientSecret,
      scope: 'general',
    }),
  });

  if (!response.ok) {
    throw new Error('Failed to get access token');
  }

  const data: TokenResponse = await response.json();
  cachedToken = data.access_token;
  tokenExpiry = Date.now() + (data.expires_in * 1000);

  return cachedToken;
};

export const getCalendar = async (
  listingId: number,
  startDate: string,
  endDate: string,
  defaultPrice: number = 0
): Promise<CalendarDay[]> => {
  const token = await getAccessToken();

  // Fetch calendar data (includes availability and may include pricing)
  const calendarResponse = await fetch(
    `/api/hostaway/v1/listings/${listingId}/calendar?startDate=${startDate}&endDate=${endDate}`,
    {
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
        'Cache-Control': 'no-cache',
      },
    }
  );

  if (!calendarResponse.ok) {
    const errorText = await calendarResponse.text();
    console.error('Hostaway calendar error:', errorText);
    throw new Error('Failed to fetch calendar data');
  }

  const calendarData: HostawayApiResponse<CalendarApiDay[]> = await calendarResponse.json();

  // Map calendar data - use price from API or fallback to default
  const calendar: CalendarDay[] = (calendarData.result || []).map((day) => ({
    date: day.date,
    isAvailable: day.isAvailable === 1,
    price: day.price || defaultPrice,
    minimumStay: day.minimumStay || 1,
  }));

  return calendar;
};

export const getPriceCalculation = async (
  listingId: number,
  startDate: string,
  endDate: string,
  numberOfGuests: number = 1
): Promise<PriceBreakdown> => {
  const token = await getAccessToken();

  // Use Hostaway's reservation price calculation endpoint
  const response = await fetch('/api/hostaway/v1/reservationPrice', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
      'Cache-Control': 'no-cache',
    },
    body: JSON.stringify({
      listingMapId: listingId,
      arrivalDate: startDate,
      departureDate: endDate,
      numberOfGuests: numberOfGuests,
    }),
  });

  if (!response.ok) {
    // Price calculation endpoint may not be available for all properties
    // Fall back to default pricing in the calling code
    throw new Error('Failed to calculate price');
  }

  interface PriceComponent {
    name: string;
    title?: string;
    value: number;
    total?: number;
    isIncluded?: boolean;
    isTax?: boolean;
    isPercentage?: boolean;
  }

  interface PriceResult {
    // Direct price fields
    price?: number;
    basePrice?: number;
    totalPrice?: number;
    cleaningFee?: number;
    extraGuestFee?: number;
    securityDeposit?: number;
    // Tax fields - Hostaway uses various names
    taxes?: number;
    taxAmount?: number;
    taxesAmount?: number;
    tax?: number;
    totalTax?: number;
    vatAmount?: number;
    gstAmount?: number;
    // Currency
    currency?: string;
    // Price components breakdown array
    components?: PriceComponent[];
    priceComponents?: PriceComponent[];
    fees?: PriceComponent[];
    // Additional fields
    [key: string]: unknown;
  }

  const data: HostawayApiResponse<PriceResult> = await response.json();

  // Log full response for debugging
  console.log('Hostaway price calculation response:', JSON.stringify(data.result, null, 2));

  const result = data.result;

  // Calculate nights from dates
  const start = new Date(startDate);
  const end = new Date(endDate);
  const nights = Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));

  // Extract pricing
  let basePrice = 0;
  let cleaningFee = 0;
  let taxAmount = 0;

  // Check for components/priceComponents/fees arrays
  const componentsArray = result.components || result.priceComponents || result.fees || [];

  if (Array.isArray(componentsArray) && componentsArray.length > 0) {
    for (const component of componentsArray) {
      const name = (component.name || component.title || '').toLowerCase();
      const value = component.value || component.total || 0;

      // Check if it's explicitly marked as tax
      if (component.isTax) {
        taxAmount += value;
      } else if (name.includes('accommodation') || name.includes('base') || name.includes('rent') || name.includes('night') || name.includes('price')) {
        basePrice += value;
      } else if (name.includes('clean')) {
        cleaningFee += value;
      } else if (name.includes('tax') || name.includes('vat') || name.includes('gst') || name.includes('hst') || name.includes('levy')) {
        taxAmount += value;
      }
    }
  }

  // Fallback to direct fields if components didn't provide data
  if (basePrice === 0) {
    basePrice = result.basePrice || result.price || 0;
  }
  if (cleaningFee === 0) {
    cleaningFee = result.cleaningFee || 0;
  }
  if (taxAmount === 0) {
    taxAmount = result.totalTax || result.taxes || result.taxAmount || result.taxesAmount || result.tax || result.vatAmount || result.gstAmount || 0;
  }

  const totalPrice = result.totalPrice || (basePrice + cleaningFee + taxAmount);

  console.log('Parsed pricing:', { basePrice, cleaningFee, taxAmount, totalPrice });

  return {
    basePrice,
    cleaningFee,
    taxAmount,
    totalPrice,
    currency: result.currency || 'CAD',
    nights,
    pricePerNight: nights > 0 ? Math.round(basePrice / nights) : 0,
  };
};

export const createBooking = async (booking: BookingRequest): Promise<BookingResponse> => {
  const token = await getAccessToken();

  const response = await fetch('/api/hostaway/v1/reservations', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      listingMapId: booking.listingId,
      channelId: 2000, // Direct booking / Website channel
      source: 'direct',
      guestName: booking.guestName,
      guestEmail: booking.guestEmail,
      guestPhone: booking.guestPhone,
      numberOfGuests: booking.guests,
      arrivalDate: booking.checkIn,
      departureDate: booking.checkOut,
      status: 'inquiry',
      // Include pricing - send basePrice to let Hostaway calculate taxes
      // Don't send totalPrice as Hostaway will calculate it from basePrice + taxes
      ...(booking.basePrice && { basePrice: booking.basePrice }),
      ...(booking.cleaningFee && { cleaningFee: booking.cleaningFee }),
      ...(booking.currency && { currency: booking.currency }),
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error('Hostaway booking error:', errorText);
    throw new Error('Failed to create reservation');
  }

  interface ReservationResult {
    id: string | number;
    guestPortalUrl?: string;
    guestAccessToken?: string;
    guestPortalAccessToken?: string;
    // Log full response to see available fields
    [key: string]: unknown;
  }

  const data: HostawayApiResponse<ReservationResult> = await response.json();

  // Log the full response to see what fields are available
  console.log('Hostaway reservation response:', JSON.stringify(data.result, null, 2));

  const reservationId = String(data.result.id);

  // Use guest portal URL if available, otherwise construct it with token if provided
  let checkoutUrl: string;
  if (data.result.guestPortalUrl) {
    checkoutUrl = data.result.guestPortalUrl;
  } else if (data.result.guestAccessToken) {
    checkoutUrl = `https://guest-portal.hostaway.com/${reservationId}/${data.result.guestAccessToken}`;
  } else {
    // Fallback to confirmation page if no payment URL available
    checkoutUrl = `/booking/confirmation?reservation=${reservationId}`;
  }

  return {
    reservationId,
    checkoutUrl,
  };
};

// Clear token cache (useful for testing or re-authentication)
export const clearTokenCache = (): void => {
  cachedToken = null;
  tokenExpiry = 0;
};
