// Hostaway API Service for Admin Panel

export interface HostawayListing {
  id: number;
  name: string;
  address: string;
  city: string;
  state: string;
  countryCode: string;
  zipcode: string;
  bedrooms: number;
  bathrooms: number;
  maxGuests: number;
  propertyTypeId: number;
}

interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
}

interface HostawayApiResponse<T> {
  status: string;
  result: T;
}

// Token cache
let cachedToken: string | null = null;
let tokenExpiry: number = 0;

export const getAccessToken = async (): Promise<string> => {
  // Return cached token if still valid (with 5-minute buffer)
  if (cachedToken && Date.now() < tokenExpiry - 300000) {
    return cachedToken;
  }

  const clientId = import.meta.env.VITE_HOSTAWAY_CLIENT_ID;
  const clientSecret = import.meta.env.VITE_HOSTAWAY_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error('Hostaway API credentials not configured. Please add VITE_HOSTAWAY_CLIENT_ID and VITE_HOSTAWAY_CLIENT_SECRET to your .env file.');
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
    const errorText = await response.text();
    console.error('Hostaway auth error:', errorText);
    throw new Error('Failed to get Hostaway access token. Please check your API credentials.');
  }

  const data: TokenResponse = await response.json();
  cachedToken = data.access_token;
  tokenExpiry = Date.now() + (data.expires_in * 1000);

  return cachedToken;
};

export const getListings = async (): Promise<HostawayListing[]> => {
  const token = await getAccessToken();

  const response = await fetch('/api/hostaway/v1/listings', {
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
      'Cache-Control': 'no-cache',
    },
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error('Hostaway listings error:', errorText);
    throw new Error('Failed to fetch Hostaway listings');
  }

  const data: HostawayApiResponse<HostawayListing[]> = await response.json();
  return data.result || [];
};

export const getListingDetails = async (listingId: number): Promise<HostawayListing> => {
  const token = await getAccessToken();

  const response = await fetch(`/api/hostaway/v1/listings/${listingId}`, {
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
      'Cache-Control': 'no-cache',
    },
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error('Hostaway listing details error:', errorText);
    throw new Error('Failed to fetch Hostaway listing details');
  }

  const data: HostawayApiResponse<HostawayListing> = await response.json();
  return data.result;
};

// Clear token cache (useful for testing or re-authentication)
export const clearTokenCache = (): void => {
  cachedToken = null;
  tokenExpiry = 0;
};
