import { type ReactNode, useEffect } from 'react';
import { Helmet } from 'react-helmet-async';
import MobileMenu from '../components/MobileMenu';
import ScrollToTop from '../components/ScrollToTop';
import DiscountPopup from '../components/DiscountPopup';
import StructuredData, { getOrganizationSchema, getWebsiteSchema } from '../components/StructuredData';
import { preloadImage } from '../lib/imageUtils';

// Lazy load GSAP and related libraries
let gsapInstance: typeof import('gsap').gsap | null = null;
let ScrollTriggerInstance: typeof import('gsap/ScrollTrigger').ScrollTrigger | null = null;
let SplitTypeInstance: any = null;

async function loadGSAP() {
  if (gsapInstance) return { gsap: gsapInstance, ScrollTrigger: ScrollTriggerInstance, SplitType: SplitTypeInstance };

  const [{ gsap }, { ScrollTrigger }, { default: SplitType }] = await Promise.all([
    import('gsap'),
    import('gsap/ScrollTrigger'),
    import('split-type')
  ]);

  gsap.registerPlugin(ScrollTrigger);

  gsapInstance = gsap;
  ScrollTriggerInstance = ScrollTrigger;
  SplitTypeInstance = SplitType;

  return { gsap, ScrollTrigger, SplitType };
}

// Default fallback values (matching index.html to prevent flash)
const DEFAULT_TITLE = 'RestNest | Luxury Vacation Rentals in British Columbia';
const DEFAULT_DESCRIPTION = "Discover British Columbia's premier luxury vacation rentals. RestNest offers exquisite properties in Kelowna, Whistler & Vancouver with exceptional amenities, concierge services, and unforgettable experiences.";
const DEFAULT_IMAGE = '/hero.avif';

interface LayoutProps {
  children: ReactNode;
  title?: string | null;
  description?: string | null;
  ogImage?: string | null;
  ogTitle?: string | null;
  ogDescription?: string | null;
  keywords?: string | null;
  canonicalUrl?: string | null;
  noindex?: boolean;
  nofollow?: boolean;
}

export default function Layout({
  children,
  title,
  description,
  ogImage,
  ogTitle,
  ogDescription,
  keywords,
  canonicalUrl,
  noindex = false,
  nofollow = false
}: LayoutProps) {
  // Use provided values or fall back to defaults (matching index.html)
  const finalTitle = title || DEFAULT_TITLE;
  const finalDescription = description || DEFAULT_DESCRIPTION;
  const finalImage = ogImage || DEFAULT_IMAGE;

  useEffect(() => {
    let animationFrameId: number;
    let timeoutId: ReturnType<typeof setTimeout>;

    // Preload critical images (hero images, logos, etc.)
    const criticalImages = [
      '/hero.avif',
      // Add more critical images as needed
    ];

    criticalImages.forEach(src => {
      preloadImage(src, { width: 1920, quality: 85 }).catch(() => {
        // Silent fail - image will load normally
      });
    });

    // Handle smooth scrolling for anchor links (can run without GSAP)
    document.querySelectorAll('a[href^="#"]').forEach((anchor: Element) => {
      anchor.addEventListener('click', (e: Event) => {
        e.preventDefault();
        const href = (anchor as HTMLAnchorElement).getAttribute('href');
        if (href) {
          const target = document.querySelector(href) as HTMLElement;
          if (target) {
            window.scrollTo({
              top: target.offsetTop - 100,
              behavior: 'smooth'
            });
          }
        }
      });
    });

    // Ensure elements are visible even without JS
    timeoutId = setTimeout(() => {
      document.querySelectorAll('.fadeIn, .reveal-text').forEach((el) => {
        if (
          !el.classList.contains('visible') &&
          !el.closest('.property-gallery') &&
          !el.closest('#mobile-menu')
        ) {
          el.classList.add('visible');
        }
      });
    }, 2000);

    // Defer GSAP loading until browser is idle
    const initAnimations = async () => {
      try {
        const { gsap, ScrollTrigger, SplitType } = await loadGSAP();

        // Make hero section content visible immediately
        document.querySelectorAll('.hero-content .fadeIn, .hero-content .reveal-text')?.forEach((el) => {
          if (el) el.classList.add('visible');
        });

        // Split text for animations with a small delay to ensure DOM is ready
        animationFrameId = requestAnimationFrame(() => {
          setTimeout(() => {
            try {
              const textElements = document.querySelectorAll('.reveal-text:not(.visible)');
              if (textElements) {
                textElements.forEach((element) => {
                  // Skip if already processed or if element is null
                  if (!element || element.querySelector('.word')) return;

                  try {
                    new SplitType(element as HTMLElement, { types: 'chars,words' });

                    // Add animation only for elements not already visible
                    if (element.classList && !element.classList.contains('visible')) {
                      const observer = new IntersectionObserver(
                        (entries) => {
                          entries.forEach((entry) => {
                            if (entry.isIntersecting && entry.target && entry.target.classList) {
                              entry.target.classList.add('visible');

                              try {
                                // Add staggered animation to characters
                                const chars = entry.target.querySelectorAll('.char');
                                if (chars && chars.length > 0) {
                                  gsap.fromTo(
                                    chars,
                                    { y: '100%' },
                                    {
                                      y: 0,
                                      duration: 0.8,
                                      stagger: 0.02,
                                      ease: 'power3.out',
                                      delay: 0.1
                                    }
                                  );
                                }

                                // Stop observing after animation
                                observer.unobserve(entry.target);
                              } catch (error) {
                                // Silent error handling for animation issues
                              }
                            }
                          });
                        },
                        { threshold: 0.2 }
                      );

                      observer.observe(element);
                    }
                  } catch (error) {
                    // Silent error handling to prevent page crashes
                  }
                });
              }
            } catch (error) {
              console.error('Error in text animation:', error);
            }
          }, 100);
        });

        // Make fadeIn elements visible when they enter viewport
        const fadeElements = document.querySelectorAll('.fadeIn:not(.visible)');
        fadeElements.forEach((element) => {
          // Create scroll trigger for each fade element
          if (ScrollTrigger) {
            ScrollTrigger.create({
              trigger: element as HTMLElement,
              start: 'top 90%',
              onEnter: () => {
                // Add delay based on data attribute
                const baseDelay = parseFloat(element.getAttribute('data-delay') || '0') * 1000;
                setTimeout(() => {
                  element.classList.add('visible');
                }, baseDelay);
              }
            });
          }
        });

        // Simplified parallax for better performance
        const parallaxImages = document.querySelectorAll('.parallax-image');

        if (parallaxImages.length > 0 && window.innerWidth > 768) {
          parallaxImages.forEach((image) => {
            const intensity = parseFloat(image.getAttribute('data-parallax-intensity') || '0.1');

            if (image.parentElement) {
              gsap.to(image, {
                y: `${-50 * intensity}px`,
                ease: 'none',
                scrollTrigger: {
                  trigger: image.parentElement,
                  start: 'top bottom',
                  end: 'bottom top',
                  scrub: true
                }
              });
            }
          });
        }

        // Update ScrollTrigger
        if (ScrollTrigger) {
          ScrollTrigger.refresh();
        }

      } catch (error) {
        console.error('Error loading GSAP:', error);
      }
    };

    // Use requestIdleCallback if available, otherwise use setTimeout
    if ('requestIdleCallback' in window) {
      window.requestIdleCallback(() => initAnimations());
    } else {
      setTimeout(() => initAnimations(), 100);
    }

    return () => {
      clearTimeout(timeoutId);
      if (animationFrameId) {
        cancelAnimationFrame(animationFrameId);
      }
      if (ScrollTriggerInstance) {
        ScrollTriggerInstance.getAll().forEach((st: any) => st.kill());
      }
    };
  }, []);

  const robotsContent = `${noindex ? 'noindex' : 'index'},${nofollow ? 'nofollow' : 'follow'}`;

  return (
    <>
      <Helmet>
        <title>{finalTitle}</title>
        <meta name="description" content={finalDescription} />
        {keywords && <meta name="keywords" content={keywords} />}
        {canonicalUrl && <link rel="canonical" href={canonicalUrl} />}
        {(noindex || nofollow) && <meta name="robots" content={robotsContent} />}

        {/* Open Graph / Facebook */}
        <meta property="og:type" content="website" />
        <meta property="og:title" content={ogTitle || finalTitle} />
        <meta property="og:description" content={ogDescription || finalDescription} />
        <meta property="og:image" content={finalImage} />
        {canonicalUrl && <meta property="og:url" content={canonicalUrl} />}
        <meta property="og:site_name" content="RestNest" />
        <meta property="og:locale" content="en_CA" />

        {/* Twitter Card */}
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={ogTitle || finalTitle} />
        <meta name="twitter:description" content={ogDescription || finalDescription} />
        <meta name="twitter:image" content={finalImage} />

        {/* Additional SEO meta tags */}
        <meta name="author" content="RestNest" />
        <meta name="geo.region" content="CA-BC" />
        <meta name="geo.placename" content="British Columbia" />
      </Helmet>

      {/* Site-wide structured data */}
      <StructuredData data={[getOrganizationSchema(), getWebsiteSchema()]} />

      <MobileMenu />
      <DiscountPopup />
      <div className="noise-overlay"></div>
      {children}
      <ScrollToTop />
    </>
  );
}
