import { memo, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { MapPin, Users, Bed, Bath } from 'lucide-react';
import ResponsiveImage from './ResponsiveImage';
import { getLocationDetails } from '../lib/supabase';
import { type Property } from '../lib/queries';

interface PropertyCardProps {
  property: Property;
  index?: number;
  showLocation?: boolean;
  className?: string;
}

function PropertyCard({ property, index = 0, showLocation = true, className = '' }: PropertyCardProps) {
  // Memoize image processing to avoid re-sorting on every render
  const propertyImages = useMemo(() => {
    const images: string[] = [];

    if (property.property_images && property.property_images.length > 0) {
      const sortedImages = [...property.property_images].sort((a, b) => a.order_index - b.order_index);
      sortedImages.forEach((img) => {
        const url = img.image_url;
        if (url && !images.includes(url)) {
          images.push(url);
        }
      });
    }

    if (images.length === 0 && property.featured_image_url) {
      images.push(property.featured_image_url);
    }

    return images;
  }, [property.property_images, property.featured_image_url]);

  // Memoize location details
  const location = useMemo(() => {
    return getLocationDetails(property.location);
  }, [property.location]);

  const displayImage = propertyImages[0] || 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?ixlib=rb-4.0.3';

  return (
    <Link
      to={`/properties/${property.slug}`}
      className={`group block ${className}`}
      style={{ animationDelay: `${index * 100}ms` }}
    >
      <div className="relative overflow-hidden rounded-lg shadow-lg group-hover:shadow-2xl transition-all duration-300">
        {/* Optimized Image */}
        <div className="aspect-[4/3] overflow-hidden">
          <ResponsiveImage
            src={displayImage}
            alt={property.title}
            className="w-full h-full group-hover:scale-110 transition-transform duration-500"
            priority={index < 2}
          />
        </div>

        {/* Featured Badge */}
        {property.is_featured && (
          <div className="absolute top-3 left-3 bg-gold text-white px-3 py-1 rounded-full text-xs font-semibold uppercase tracking-wide">
            Featured
          </div>
        )}

        {/* Overlay */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />

        {/* Content */}
        <div className="absolute bottom-0 left-0 right-0 p-4 text-white">
          <h3 className="text-lg font-semibold mb-1 line-clamp-1">{property.title}</h3>

          {showLocation && (
            <div className="flex items-center text-sm text-white/90">
              <MapPin className="h-4 w-4 mr-1 flex-shrink-0" />
              <span className="truncate">{location.name}</span>
            </div>
          )}

          {/* Amenities */}
          <div className="flex items-center gap-3 mt-2 text-sm text-white/90">
            {property.bedrooms && (
              <div className="flex items-center">
                <Bed className="h-4 w-4 mr-1" />
                <span>{property.bedrooms} bed{property.bedrooms !== 1 ? 's' : ''}</span>
              </div>
            )}
            {property.bathrooms && (
              <div className="flex items-center">
                <Bath className="h-4 w-4 mr-1" />
                <span>{property.bathrooms} bath{property.bathrooms !== 1 ? 's' : ''}</span>
              </div>
            )}
            {property.max_guests && (
              <div className="flex items-center">
                <Users className="h-4 w-4 mr-1" />
                <span>{property.max_guests} guest{property.max_guests !== 1 ? 's' : ''}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </Link>
  );
}

// Export memoized version to prevent unnecessary re-renders
export default memo(PropertyCard, (prevProps, nextProps) => {
  return prevProps.property.id === nextProps.property.id &&
         prevProps.property.updated_at === nextProps.property.updated_at &&
         prevProps.showLocation === nextProps.showLocation;
});
