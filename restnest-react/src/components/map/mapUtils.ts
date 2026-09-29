// Map utility functions

import { type Property } from '../../lib/queries';
import { getLocationDetails } from '../../lib/supabase';
import { getCardImageUrl } from '../../lib/imageUtils';
import { GOOGLE_MAPS_API_KEY } from './mapConfig';

// Type for coordinates
export interface Coordinates {
  lat: number;
  lng: number;
}

// Type for property with coordinates
export interface PropertyWithCoords extends Property {
  coordinates: Coordinates;
}

/**
 * Load Google Maps script dynamically
 */
export const loadGoogleMaps = (): Promise<void> => {
  return new Promise((resolve, reject) => {
    // Already loaded
    if ((window as any).google?.maps) {
      resolve();
      return;
    }

    // Script already exists, wait for it
    const existingScript = document.getElementById('google-maps-script');
    if (existingScript) {
      const handleLoad = () => {
        existingScript.removeEventListener('load', handleLoad);
        resolve();
      };
      existingScript.addEventListener('load', handleLoad);
      return;
    }

    // Create and load script
    const script = document.createElement('script');
    script.id = 'google-maps-script';
    script.src = `https://maps.googleapis.com/maps/api/js?key=${GOOGLE_MAPS_API_KEY}`;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load Google Maps'));
    document.head.appendChild(script);
  });
};

/**
 * Filter properties that have valid coordinates
 */
export const filterPropertiesWithCoords = (properties: Property[]): PropertyWithCoords[] => {
  return properties
    .map(property => {
      const loc = getLocationDetails(property.location);

      // Debug logging for properties without coordinates
      if (!loc.latitude || !loc.longitude) {
        console.log(`[Map] Property "${property.title}" missing coordinates:`, {
          location: loc.name,
          latitude: loc.latitude,
          longitude: loc.longitude,
          rawLocation: property.location
        });
        return null;
      }

      // Convert latitude/longitude to numbers in case they're stored as strings
      const lat = typeof loc.latitude === 'string' ? parseFloat(loc.latitude) : loc.latitude;
      const lng = typeof loc.longitude === 'string' ? parseFloat(loc.longitude) : loc.longitude;

      // Validate coordinates
      if (!lat || !lng || isNaN(lat) || isNaN(lng)) {
        console.log(`[Map] Property "${property.title}" has invalid coordinates:`, { lat, lng });
        return null;
      }

      return {
        ...property,
        coordinates: { lat, lng }
      };
    })
    .filter((p): p is PropertyWithCoords => p !== null);
};

/**
 * Calculate center point from properties
 */
export const calculateCenter = (properties: PropertyWithCoords[], defaultCenter: Coordinates): Coordinates => {
  if (properties.length === 0) {
    return defaultCenter;
  }

  const totalLat = properties.reduce((sum, p) => sum + p.coordinates.lat, 0);
  const totalLng = properties.reduce((sum, p) => sum + p.coordinates.lng, 0);

  return {
    lat: totalLat / properties.length,
    lng: totalLng / properties.length
  };
};

/**
 * Get property image URL
 */
export const getPropertyImageUrl = (property: Property): string => {
  if (property.property_images && property.property_images.length > 0) {
    const sortedImages = [...property.property_images].sort((a, b) => a.order_index - b.order_index);
    return getCardImageUrl(sortedImages[0].image_url);
  }

  if (property.featured_image_url) {
    return getCardImageUrl(property.featured_image_url);
  }

  return '';
};

/**
 * Create InfoWindow HTML content
 */
export const createPopupContent = (property: Property): string => {
  const imageUrl = getPropertyImageUrl(property);
  const priceType = property.price_type === 'month' ? 'mo' : 'night';
  const locationName = getLocationDetails(property.location).name;
  const price = property.price_per_night?.toLocaleString() || '0';

  return `
    <div class="map-popup">
      ${imageUrl ? `
        <div class="popup-image-wrapper">
          <img src="${imageUrl}" alt="${escapeHtml(property.title)}" class="popup-image" loading="lazy" />
          <div class="popup-image-overlay"></div>
        </div>
      ` : ''}
      <div class="popup-content">
        <h3 class="popup-title">${escapeHtml(property.title)}</h3>
        <p class="popup-location">${escapeHtml(locationName)}</p>
        <div class="popup-divider"></div>
        <div class="popup-details">
          <span>${property.bedrooms} bed</span>
          <span class="separator">•</span>
          <span>${property.bathrooms} bath</span>
          <span class="separator">•</span>
          <span>${property.max_guests} guests</span>
        </div>
        <div class="popup-price">$${price}<span>/${priceType}</span></div>
        <a href="/properties/${property.slug}" class="popup-link">View Property</a>
      </div>
    </div>
  `;
};

/**
 * Escape HTML to prevent XSS
 */
const escapeHtml = (text: string): string => {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
};

/**
 * Get Google Maps reference
 */
export const getGoogleMaps = (): any => {
  return (window as any).google;
};
