/**
 * Asks the public website (Next.js) to re-render its cached pages right away,
 * so changes made in the dashboard show up without waiting for the ISR window.
 *
 * Fails soft: if the call is not configured or fails, the website still
 * refreshes on its own within a minute.
 *
 * Env: VITE_PUBLIC_SITE_URL (e.g. https://restnest.ca) and VITE_REVALIDATE_SECRET
 * (must match REVALIDATE_SECRET on the Next.js server).
 */

const siteUrl = (import.meta.env.VITE_PUBLIC_SITE_URL as string | undefined)?.replace(/\/+$/, '');
const secret = import.meta.env.VITE_REVALIDATE_SECRET as string | undefined;

/** Pages that list properties (home + listing). */
export const PROPERTY_LIST_PATHS = ['/', '/properties'];

/** List pages plus the detail page of one property. */
export function propertyPaths(slug?: string | null): string[] {
  return slug ? [...PROPERTY_LIST_PATHS, `/properties/${slug}`] : [...PROPERTY_LIST_PATHS];
}

/** Resolves to true when the website confirmed the refresh. */
export async function revalidateWebsite(paths: string[] = PROPERTY_LIST_PATHS): Promise<boolean> {
  if (!siteUrl || !secret) {
    console.warn('Website revalidation skipped: VITE_PUBLIC_SITE_URL / VITE_REVALIDATE_SECRET are not set');
    return false;
  }

  try {
    const response = await fetch(`${siteUrl}/api/revalidate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-revalidate-secret': secret },
      body: JSON.stringify({ paths }),
    });

    if (!response.ok) {
      console.warn('Website revalidation failed:', response.status, await response.text());
      return false;
    }
    return true;
  } catch (error) {
    console.warn('Website revalidation failed:', error);
    return false;
  }
}
