import { Helmet } from 'react-helmet-async';

interface StructuredDataProps {
  data: Record<string, unknown> | Record<string, unknown>[];
}

/**
 * Renders JSON-LD structured data for SEO rich snippets
 */
export default function StructuredData({ data }: StructuredDataProps) {
  return (
    <Helmet>
      <script type="application/ld+json">
        {JSON.stringify(data)}
      </script>
    </Helmet>
  );
}

/**
 * Organization schema for site-wide branding
 */
export function getOrganizationSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'RestNest',
    url: 'https://restnest.ca',
    logo: 'https://restnest.ca/assets/Restnest-gold.svg',
    description: "British Columbia's premier luxury vacation rental company offering exquisite properties in Kelowna, Whistler & Vancouver.",
    address: {
      '@type': 'PostalAddress',
      addressLocality: 'Kelowna',
      addressRegion: 'BC',
      addressCountry: 'CA'
    },
    contactPoint: {
      '@type': 'ContactPoint',
      telephone: '+1-778-858-4942',
      contactType: 'customer service',
      email: 'info@restnest.ca',
      availableLanguage: ['English']
    },
    sameAs: [
      'https://www.instagram.com/restnest.collection/',
      'https://www.facebook.com/restnest'
    ]
  };
}

/**
 * WebSite schema with search action
 */
export function getWebsiteSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'RestNest',
    url: 'https://restnest.ca',
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: 'https://restnest.ca/properties?search={search_term_string}'
      },
      'query-input': 'required name=search_term_string'
    }
  };
}

/**
 * Breadcrumb schema generator
 */
export function getBreadcrumbSchema(items: { name: string; url: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: item.url
    }))
  };
}

interface PropertySchemaParams {
  name: string;
  description: string;
  url: string;
  image: string;
  location: string;
  pricePerNight: number;
  bedrooms: number;
  bathrooms: number;
  maxGuests: number;
  amenities?: string[];
  latitude?: number | null;
  longitude?: number | null;
}

/**
 * VacationRental/LodgingBusiness schema for properties
 */
export function getPropertySchema(params: PropertySchemaParams) {
  const schema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': ['VacationRental', 'LodgingBusiness'],
    name: params.name,
    description: params.description,
    url: params.url,
    image: params.image,
    address: {
      '@type': 'PostalAddress',
      addressLocality: params.location,
      addressRegion: 'BC',
      addressCountry: 'CA'
    },
    priceRange: `$${params.pricePerNight}+ per night`,
    numberOfRooms: params.bedrooms,
    numberOfBathroomsTotal: params.bathrooms,
    occupancy: {
      '@type': 'QuantitativeValue',
      maxValue: params.maxGuests
    },
    amenityFeature: params.amenities?.map(amenity => ({
      '@type': 'LocationFeatureSpecification',
      name: amenity,
      value: true
    })),
    offers: {
      '@type': 'Offer',
      priceSpecification: {
        '@type': 'UnitPriceSpecification',
        price: params.pricePerNight,
        priceCurrency: 'CAD',
        unitCode: 'DAY'
      }
    }
  };

  // Add geo coordinates if available
  if (params.latitude && params.longitude) {
    schema.geo = {
      '@type': 'GeoCoordinates',
      latitude: params.latitude,
      longitude: params.longitude
    };
  }

  return schema;
}

interface BlogPostSchemaParams {
  title: string;
  description: string;
  url: string;
  image: string;
  author: string;
  publishDate: string;
  modifiedDate?: string;
  category?: string;
}

/**
 * Article schema for blog posts
 */
export function getBlogPostSchema(params: BlogPostSchemaParams) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: params.title,
    description: params.description,
    url: params.url,
    image: params.image,
    author: {
      '@type': 'Person',
      name: params.author
    },
    publisher: {
      '@type': 'Organization',
      name: 'RestNest',
      logo: {
        '@type': 'ImageObject',
        url: 'https://restnest.ca/assets/Restnest-gold.svg'
      }
    },
    datePublished: params.publishDate,
    dateModified: params.modifiedDate || params.publishDate,
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': params.url
    },
    articleSection: params.category
  };
}

interface ExperienceSchemaParams {
  name: string;
  description: string;
  url: string;
  image: string;
  location?: string;
  duration?: string;
  price?: number;
  category?: string;
}

/**
 * TouristAttraction/Event schema for experiences
 */
export function getExperienceSchema(params: ExperienceSchemaParams) {
  const schema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'TouristAttraction',
    name: params.name,
    description: params.description,
    url: params.url,
    image: params.image,
    isAccessibleForFree: false
  };

  if (params.location) {
    schema.address = {
      '@type': 'PostalAddress',
      addressLocality: params.location,
      addressRegion: 'BC',
      addressCountry: 'CA'
    };
  }

  if (params.price) {
    schema.offers = {
      '@type': 'Offer',
      price: params.price,
      priceCurrency: 'CAD'
    };
  }

  if (params.category) {
    schema.touristType = params.category;
  }

  return schema;
}

/**
 * FAQ schema for FAQ page
 */
export function getFAQSchema(faqs: { question: string; answer: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map(faq => ({
      '@type': 'Question',
      name: faq.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: faq.answer
      }
    }))
  };
}

/**
 * LocalBusiness schema for contact page
 */
export function getLocalBusinessSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    name: 'RestNest Luxury Vacation Rentals',
    image: 'https://restnest.ca/assets/Restnest-gold.svg',
    url: 'https://restnest.ca',
    telephone: '+1-778-858-4942',
    email: 'info@restnest.ca',
    address: {
      '@type': 'PostalAddress',
      addressLocality: 'Kelowna',
      addressRegion: 'BC',
      addressCountry: 'CA'
    },
    openingHoursSpecification: {
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
      opens: '00:00',
      closes: '23:59'
    },
    priceRange: '$$$$'
  };
}
