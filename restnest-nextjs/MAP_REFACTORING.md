# PropertyMap Hydration Fix - Deep Analysis

## Root Cause Analysis

The hydration error was caused by multiple issues in the PropertyMap component:

1. **DOM rendered during SSR** - The map container div was being rendered on the server
2. **Conditional children caused mismatch** - `{!isLoaded && !error && (...)}` created different DOM on server vs client
3. **Google Maps DOM manipulation** - Direct DOM manipulation conflicted with React's reconciliation
4. **Ref attachment before hydration** - Refs were attached during render, before React hydration completed

## Refactoring Changes

### 1. Client-Only Rendering Pattern
```typescript
const [isMounted, setIsMounted] = useState(false)

useEffect(() => {
  setIsMounted(true)
  return () => {
    setIsMounted(false)
  }
}, [])

// Don't render anything on server or before mount
if (!isMounted) {
  return (
    <div style={{ height, width: '100%', background: '#f3f4f6' }} className="rounded-lg overflow-hidden" />
  )
}
```

**Why this works:**
- Server renders: Empty div with no children
- Client first render: Same empty div (matches server)
- Client after mount: Full map component with Google Maps
- No hydration mismatch because server HTML = initial client HTML

### 2. Google Maps Loading with Promise
```typescript
let googleMapsLoadPromise: Promise<void> | null = null
let isGoogleMapsLoading = false

function loadGoogleMaps(apiKey: string): Promise<void> {
  if (googleMapsLoadPromise) {
    return googleMapsLoadPromise // Return existing promise
  }
  // ... load script and return promise
}
```

**Benefits:**
- Single Google Maps script load across all map instances
- Promise-based loading prevents race conditions
- Proper error handling with timeout

### 3. Proper Initialization Order
```typescript
useEffect(() => {
  if (!isMounted) return // Wait for client mount

  loadGoogleMaps(apiKey)
    .then(() => initializeMap())
    .catch((err) => setError(err.message))

  return () => {
    // Cleanup markers and map instance
  }
}, [isMounted, initializeMap])
```

**Key improvements:**
- Google Maps only loads after component is mounted
- Map initialization happens after Google Maps is ready
- Proper cleanup prevents memory leaks

### 4. Marker Management
```typescript
const addMarkersToMap = useCallback((map: any) => {
  // Clear existing markers first
  markersRef.current.forEach(marker => {
    try {
      marker.setMap(null)
    } catch (e) {
      // Marker already removed
    }
  })
  markersRef.current = []

  // Add new markers
  properties.forEach(property => {
    // ... create and add markers
  })

  // Fit bounds to show all markers
  if (hasValidMarkers && !bounds.isEmpty()) {
    map.fitBounds(bounds)
  }
}, [properties, onPropertyClick])
```

**Why this matters:**
- Prevents duplicate markers when properties change
- Safe error handling prevents crashes
- Auto-fits map to show all properties

## Testing Checklist

- [x] Server starts without errors
- [x] Properties page loads without hydration errors
- [ ] Map loads correctly when clicking "Show Map"
- [ ] Property markers display at correct locations
- [ ] Marker click shows property info
- [ ] Map toggles show/hide correctly
- [ ] No console errors on page load
- [ ] No console errors when toggling map

## Remaining Considerations

1. **Location Data Format** - Properties must have location in format:
   ```typescript
   {
     "name": "Kelowna",
     "latitude": 49.9400555,
     "longitude": -119.4645897
   }
   ```

2. **Google Maps API Key** - Must be set in `.env.local`:
   ```
   NEXT_PUBLIC_GOOGLE_MAPS_API_KEY=your_key_here
   ```

3. **Performance** - Map only loads when shown (thanks to showMap state)

4. **Accessibility** - Map has proper error states and loading indicators

## Files Modified

1. `src/components/PropertyMap.tsx` - Complete rewrite
2. `src/components/ClientOnlyMap.tsx` - Added wrapper component
3. `src/components/PropertiesList.tsx` - Updated to use ClientOnlyMap wrapper

## Server

Running on: **http://localhost:3007**

## Next Steps

1. Test the map functionality in browser
2. Verify all property markers display correctly
3. Test marker click interactions
4. Verify no hydration errors in console
