// Map configuration constants

export const GOOGLE_MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

// Western Canada bounds (BC + Alberta + buffer)
export const MAP_BOUNDS = {
  north: 62,
  south: 46,
  west: -145,
  east: -105
} as const;

// Default center (Vancouver, BC)
export const DEFAULT_CENTER = {
  lat: 49.2827,
  lng: -123.1207
} as const;

// Zoom constraints
export const ZOOM_CONFIG = {
  default: 7,
  min: 5,
  max: 18,
  singleProperty: 11
} as const;

// Marker styles
export const MARKER_STYLES = {
  default: {
    fillColor: '#C9A961',
    fillOpacity: 1,
    strokeColor: '#1a1a1a',
    strokeWeight: 2,
    scale: 10
  },
  active: {
    fillColor: '#ffffff',
    fillOpacity: 1,
    strokeColor: '#C9A961',
    strokeWeight: 3,
    scale: 12
  }
} as const;

// Dark luxury theme for Google Maps
export const MAP_THEME_STYLES = [
  { elementType: 'geometry', stylers: [{ color: '#212121' }] },
  { elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#757575' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#212121' }] },
  { featureType: 'administrative', elementType: 'geometry', stylers: [{ color: '#757575' }] },
  { featureType: 'administrative.country', elementType: 'labels.text.fill', stylers: [{ color: '#9e9e9e' }] },
  { featureType: 'administrative.province', elementType: 'labels.text.fill', stylers: [{ color: '#C9A961' }] },
  { featureType: 'administrative.locality', elementType: 'labels.text.fill', stylers: [{ color: '#bdbdbd' }] },
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'road', elementType: 'geometry.fill', stylers: [{ color: '#2c2c2c' }] },
  { featureType: 'road', elementType: 'labels.text.fill', stylers: [{ color: '#8a8a8a' }] },
  { featureType: 'road.arterial', elementType: 'geometry', stylers: [{ color: '#373737' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#3c3c3c' }] },
  { featureType: 'road.highway.controlled_access', elementType: 'geometry', stylers: [{ color: '#4e4e4e' }] },
  { featureType: 'road.local', elementType: 'labels.text.fill', stylers: [{ color: '#616161' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#000000' }] },
  { featureType: 'water', elementType: 'labels.text.fill', stylers: [{ color: '#3d3d3d' }] }
];

// Fit bounds padding
export const BOUNDS_PADDING = {
  top: 80,
  bottom: 60,
  left: 60,
  right: 60
} as const;

// Animation timings (ms)
export const ANIMATION_TIMING = {
  popupDelay: 150,
  resizeDelay: 400
} as const;

// Mobile detection helper
export const isMobileDevice = (): boolean => {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(max-width: 768px)').matches ||
         window.matchMedia('(pointer: coarse)').matches;
};

// Get gesture handling based on device
export const getGestureHandling = (): 'cooperative' | 'greedy' => {
  return isMobileDevice() ? 'greedy' : 'cooperative';
};
