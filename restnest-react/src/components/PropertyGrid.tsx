import { memo } from 'react';
import { type Property } from '../lib/queries';
import PropertyCard from './PropertyCard';

interface PropertyGridProps {
  properties: Property[];
  className?: string;
}

function PropertyGrid({ properties, className = '' }: PropertyGridProps) {
  if (!properties || properties.length === 0) {
    return (
      <div className="text-center py-12">
        <p className="text-gray-500 text-lg">No properties found.</p>
      </div>
    );
  }

  return (
    <div className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 ${className}`}>
      {properties.map((property, index) => (
        <PropertyCard
          key={property.id}
          property={property}
          index={index}
        />
      ))}
    </div>
  );
}

// Memoize to prevent re-renders when properties list hasn't changed
export default memo(PropertyGrid, (prevProps, nextProps) => {
  if (prevProps.properties.length !== nextProps.properties.length) {
    return false;
  }

  // Check if any property changed
  for (let i = 0; i < prevProps.properties.length; i++) {
    if (prevProps.properties[i].id !== nextProps.properties[i].id ||
        prevProps.properties[i].updated_at !== nextProps.properties[i].updated_at) {
      return false;
    }
  }

  return true;
});
