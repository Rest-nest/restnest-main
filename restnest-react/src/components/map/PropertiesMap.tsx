import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { type Property } from '../../lib/queries';
import { mapStyles } from './mapStyles';
import {
  GOOGLE_MAPS_API_KEY,
  MAP_BOUNDS,
  DEFAULT_CENTER,
  ZOOM_CONFIG,
  MARKER_STYLES,
  MAP_THEME_STYLES,
  BOUNDS_PADDING,
  ANIMATION_TIMING,
  getGestureHandling
} from './mapConfig';
import {
  loadGoogleMaps,
  filterPropertiesWithCoords,
  calculateCenter,
  createPopupContent,
  getGoogleMaps,
  type PropertyWithCoords
} from './mapUtils';

// ===========================================
// Types
// ===========================================

interface PropertiesMapProps {
  properties: Property[];
  onPropertyHover?: (propertyId: string | null) => void;
  hoveredPropertyId?: string | null;
}

interface MapRefs {
  map: any;
  markers: Record<string, any>;
  infoWindow: any;
}

// ===========================================
// Icons
// ===========================================

const MapIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" d="M9 6.75V15m6-6v8.25m.503 3.498l4.875-2.437c.381-.19.622-.58.622-1.006V4.82c0-.836-.88-1.38-1.628-1.006l-3.869 1.934c-.317.159-.69.159-1.006 0L9.503 3.252a1.125 1.125 0 00-1.006 0L3.622 5.689C3.24 5.88 3 6.27 3 6.695V19.18c0 .836.88 1.38 1.628 1.006l3.869-1.934c.317-.159.69-.159 1.006 0l4.994 2.497c.317.158.69.158 1.006 0z" />
  </svg>
);

const ExpandIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 3.75v4.5m0-4.5h4.5m-4.5 0L9 9M3.75 20.25v-4.5m0 4.5h4.5m-4.5 0L9 15M20.25 3.75h-4.5m4.5 0v4.5m0-4.5L15 9m5.25 11.25h-4.5m4.5 0v-4.5m0 4.5L15 15" />
  </svg>
);

const CollapseIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" d="M9 9V4.5M9 9H4.5M9 9L3.75 3.75M9 15v4.5M9 15H4.5M9 15l-5.25 5.25M15 9h4.5M15 9V4.5M15 9l5.25-5.25M15 15h4.5M15 15v4.5m0-4.5l5.25 5.25" />
  </svg>
);

// ===========================================
// Sub-components
// ===========================================

interface MapHeaderProps {
  propertyCount: number;
  isExpanded: boolean;
  onToggleExpand: () => void;
}

const MapHeader = ({ propertyCount, isExpanded, onToggleExpand }: MapHeaderProps) => (
  <div className="map-header">
    <div className="map-header-content">
      <div className="map-title">
        <MapIcon />
        <span>Explore Our Locations</span>
      </div>
      <div className="map-count">
        {propertyCount} {propertyCount === 1 ? 'Property' : 'Properties'}
      </div>
    </div>
    <button
      className="expand-btn"
      onClick={onToggleExpand}
      aria-label={isExpanded ? 'Collapse map' : 'Expand map'}
      type="button"
    >
      {isExpanded ? <CollapseIcon /> : <ExpandIcon />}
    </button>
  </div>
);

const MapLoading = ({ isLoaded }: { isLoaded: boolean }) => (
  <div className={`map-loading ${isLoaded ? 'loaded' : ''}`}>
    <div className="loading-spinner" />
    <span>Loading map...</span>
  </div>
);

const MapLegend = () => (
  <div className="map-legend">
    <div className="legend-item">
      <div className="legend-marker" />
      <span>Click marker for details</span>
    </div>
  </div>
);

const MapError = ({ message }: { message: string }) => (
  <div className="properties-map-container">
    <div className="map-error">
      <MapIcon />
      <p>{message}</p>
    </div>
    <style>{mapStyles}</style>
  </div>
);

// ===========================================
// Main Component
// ===========================================

export default function PropertiesMap({
  properties,
  onPropertyHover,
  hoveredPropertyId
}: PropertiesMapProps) {
  // Refs
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const refsRef = useRef<MapRefs>({
    map: null,
    markers: {},
    infoWindow: null
  });

  // State
  const [isMapLoaded, setIsMapLoaded] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [activePropertyId, setActivePropertyId] = useState<string | null>(null);

  // Memoized filtered properties
  const propertiesWithCoords = useMemo(
    () => filterPropertiesWithCoords(properties),
    [properties]
  );

  // ===========================================
  // Marker Management
  // ===========================================

  const getMarkerIcon = useCallback((isActive: boolean) => {
    const google = getGoogleMaps();
    const style = isActive ? MARKER_STYLES.active : MARKER_STYLES.default;
    return {
      path: google.maps.SymbolPath.CIRCLE,
      ...style
    };
  }, []);

  const updateMarkerStyle = useCallback((markerId: string, isActive: boolean) => {
    const marker = refsRef.current.markers[markerId];
    if (marker) {
      marker.setIcon(getMarkerIcon(isActive));
      marker.setZIndex(isActive ? 1000 : 1);
    }
  }, [getMarkerIcon]);

  const handleMarkerClick = useCallback((property: PropertyWithCoords) => {
    const { map, infoWindow, markers } = refsRef.current;
    const marker = markers[property.id];

    if (!map || !infoWindow || !marker) return;

    // Update active state
    setActivePropertyId(property.id);

    // Style marker as active
    marker.setIcon(getMarkerIcon(true));
    marker.setZIndex(1000);

    // Close existing and pan
    infoWindow.close();
    map.panTo(property.coordinates);

    // Open popup with delay for smooth animation
    setTimeout(() => {
      infoWindow.setContent(createPopupContent(property));
      infoWindow.open({ map, anchor: marker, shouldFocus: false });
    }, ANIMATION_TIMING.popupDelay);
  }, [getMarkerIcon]);

  const handleMarkerMouseOver = useCallback((propertyId: string) => {
    onPropertyHover?.(propertyId);
    updateMarkerStyle(propertyId, true);
  }, [onPropertyHover, updateMarkerStyle]);

  const handleMarkerMouseOut = useCallback((propertyId: string) => {
    onPropertyHover?.(null);
    const isActive = propertyId === activePropertyId;
    updateMarkerStyle(propertyId, isActive);
  }, [onPropertyHover, activePropertyId, updateMarkerStyle]);

  const createMarker = useCallback((property: PropertyWithCoords) => {
    const google = getGoogleMaps();
    const { map } = refsRef.current;

    const marker = new google.maps.Marker({
      map,
      position: property.coordinates,
      title: property.title,
      icon: getMarkerIcon(false),
      optimized: true
    });

    // Event listeners
    marker.addListener('click', () => handleMarkerClick(property));
    marker.addListener('mouseover', () => handleMarkerMouseOver(property.id));
    marker.addListener('mouseout', () => handleMarkerMouseOut(property.id));

    return marker;
  }, [getMarkerIcon, handleMarkerClick, handleMarkerMouseOver, handleMarkerMouseOut]);

  const clearMarkers = useCallback(() => {
    Object.values(refsRef.current.markers).forEach((marker: any) => {
      marker.setMap(null);
    });
    refsRef.current.markers = {};
  }, []);

  // ===========================================
  // Map Initialization
  // ===========================================

  useEffect(() => {
    if (!mapContainerRef.current || refsRef.current.map) return;

    if (!GOOGLE_MAPS_API_KEY) {
      setMapError('Google Maps API key not configured');
      return;
    }

    let isMounted = true;

    loadGoogleMaps()
      .then(() => {
        if (!isMounted || !mapContainerRef.current) return;

        const google = getGoogleMaps();
        const center = calculateCenter(propertiesWithCoords, DEFAULT_CENTER);

        // Create map
        const map = new google.maps.Map(mapContainerRef.current, {
          center,
          zoom: ZOOM_CONFIG.default,
          minZoom: ZOOM_CONFIG.min,
          maxZoom: ZOOM_CONFIG.max,
          restriction: {
            latLngBounds: MAP_BOUNDS,
            strictBounds: true
          },
          disableDefaultUI: true,
          zoomControl: true,
          zoomControlOptions: {
            position: google.maps.ControlPosition.LEFT_BOTTOM
          },
          scrollwheel: true,
          gestureHandling: getGestureHandling(),
          styles: MAP_THEME_STYLES
        });

        // Create info window
        const infoWindow = new google.maps.InfoWindow({
          maxWidth: 320,
          disableAutoPan: false
        });

        // Store refs
        refsRef.current.map = map;
        refsRef.current.infoWindow = infoWindow;

        // Close info window on map click
        map.addListener('click', () => {
          infoWindow.close();
          setActivePropertyId(null);
        });

        // Fit bounds when ready
        google.maps.event.addListenerOnce(map, 'idle', () => {
          if (!isMounted) return;
          setIsMapLoaded(true);

          if (propertiesWithCoords.length > 1) {
            const bounds = new google.maps.LatLngBounds();
            propertiesWithCoords.forEach(p => bounds.extend(p.coordinates));
            map.fitBounds(bounds, BOUNDS_PADDING);
          } else if (propertiesWithCoords.length === 1) {
            map.panTo(propertiesWithCoords[0].coordinates);
            map.setZoom(ZOOM_CONFIG.singleProperty);
          }
        });
      })
      .catch(error => {
        console.error('Failed to load Google Maps:', error);
        if (isMounted) {
          setMapError('Failed to load map. Please try again later.');
        }
      });

    return () => {
      isMounted = false;
      clearMarkers();
      refsRef.current = { map: null, markers: {}, infoWindow: null };
    };
  }, []);

  // ===========================================
  // Marker Updates
  // ===========================================

  useEffect(() => {
    if (!isMapLoaded || !refsRef.current.map) return;

    clearMarkers();

    propertiesWithCoords.forEach(property => {
      refsRef.current.markers[property.id] = createMarker(property);
    });
  }, [isMapLoaded, propertiesWithCoords, createMarker, clearMarkers]);

  // ===========================================
  // Hover Sync (from property cards)
  // ===========================================

  useEffect(() => {
    if (!isMapLoaded) return;

    Object.keys(refsRef.current.markers).forEach(id => {
      const isActive = id === hoveredPropertyId || id === activePropertyId;
      updateMarkerStyle(id, isActive);
    });
  }, [hoveredPropertyId, activePropertyId, isMapLoaded, updateMarkerStyle]);

  // ===========================================
  // Expand/Collapse Handler
  // ===========================================

  useEffect(() => {
    if (!refsRef.current.map) return;

    const google = getGoogleMaps();
    const timeoutId = setTimeout(() => {
      google.maps.event.trigger(refsRef.current.map, 'resize');
    }, ANIMATION_TIMING.resizeDelay);

    return () => clearTimeout(timeoutId);
  }, [isExpanded]);

  // ===========================================
  // Render
  // ===========================================

  // Don't render if no properties with coordinates
  if (propertiesWithCoords.length === 0) {
    return null;
  }

  // Show error state
  if (mapError) {
    return <MapError message={mapError} />;
  }

  return (
    <>
      <div className={`properties-map-container ${isExpanded ? 'expanded' : ''}`}>
        <MapHeader
          propertyCount={propertiesWithCoords.length}
          isExpanded={isExpanded}
          onToggleExpand={() => setIsExpanded(!isExpanded)}
        />

        <div ref={mapContainerRef} className="map-element" />

        <MapLoading isLoaded={isMapLoaded} />
        <MapLegend />
      </div>

      <style>{mapStyles}</style>
    </>
  );
}
