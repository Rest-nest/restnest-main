import { Link } from 'react-router-dom';
import StructuredData, { getBreadcrumbSchema } from './StructuredData';

interface BreadcrumbItem {
  label: string;
  href?: string;
}

interface BreadcrumbsProps {
  items: BreadcrumbItem[];
  className?: string;
}

/**
 * Breadcrumbs component with JSON-LD schema for SEO
 */
export default function Breadcrumbs({ items, className = '' }: BreadcrumbsProps) {
  // Build schema items with full URLs
  const schemaItems = items.map((item) => ({
    name: item.label,
    url: item.href
      ? `https://restnest.ca${item.href}`
      : `https://restnest.ca${window.location.pathname}`
  }));

  return (
    <>
      <StructuredData data={getBreadcrumbSchema(schemaItems)} />
      <nav aria-label="Breadcrumb" className={`text-sm ${className}`}>
        <ol className="flex items-center flex-wrap gap-2">
          {items.map((item, index) => (
            <li key={index} className="flex items-center">
              {index > 0 && (
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                  strokeWidth={1.5}
                  stroke="currentColor"
                  className="w-4 h-4 mx-2 text-dark/40"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                </svg>
              )}
              {item.href && index < items.length - 1 ? (
                <Link
                  to={item.href}
                  className="text-dark/60 hover:text-gold transition-colors"
                >
                  {item.label}
                </Link>
              ) : (
                <span className="text-dark/80 font-medium">{item.label}</span>
              )}
            </li>
          ))}
        </ol>
      </nav>
    </>
  );
}
