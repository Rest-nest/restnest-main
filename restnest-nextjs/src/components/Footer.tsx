'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { MouseEvent } from 'react'
import { trackEmailClick } from '@/lib/analytics'

export default function Footer() {
  const pathname = usePathname()

  const handleSamePageLinkClick = (href: string) => (e: MouseEvent<HTMLAnchorElement>) => {
    if (pathname !== href) return

    e.preventDefault()
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleEmailClick = (e: MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault()
    trackEmailClick('info@restnest.ca')
    window.location.href = 'mailto:info@restnest.ca'
  }

  const handlePhoneClick = (e: MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault()
    window.location.href = 'tel:77885849422'
  }

  return (
    <footer className="bg-white pt-16 pb-8 relative z-10">
      <div className="container mx-auto px-4 md:px-8">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8 md:gap-12">
          <div>
            <div className="text-2xl tracking-widest mb-6">
              REST<span className="font-light">NEST</span>
            </div>
            <p className="text-dark/60 text-sm mb-4">
              British Columbia's most exclusive luxury rentals.
            </p>
          </div>

          <div>
            <h3 className="text-gold text-sm tracking-wider mb-6">LINKS</h3>
            <ul className="space-y-3">
              <li>
                <Link prefetch={pathname === '/guest' ? false : undefined} href="/booking-policy" scroll className="text-dark/60 hover:text-gold transition-colors" onClick={handleSamePageLinkClick('/booking-policy')}>
                  Booking Policy
                </Link>
              </li>
              <li>
                <Link prefetch={pathname === '/guest' ? false : undefined} href="/collective-rentals" scroll className="text-dark/60 hover:text-gold transition-colors" onClick={handleSamePageLinkClick('/collective-rentals')}>
                  Collective Rentals
                </Link>
              </li>
              <li>
                <Link prefetch={pathname === '/guest' ? false : undefined} href="/privacy-policy" scroll className="text-dark/60 hover:text-gold transition-colors" onClick={handleSamePageLinkClick('/privacy-policy')}>
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link prefetch={pathname === '/guest' ? false : undefined} href="/travel-insurance" scroll className="text-dark/60 hover:text-gold transition-colors" onClick={handleSamePageLinkClick('/travel-insurance')}>
                  Travel Insurance
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-gold text-sm tracking-wider mb-6">COMPANY</h3>
            <ul className="space-y-3">
              <li>
                <Link prefetch={pathname === '/guest' ? false : undefined} href="/about" scroll className="text-dark/60 hover:text-gold transition-colors" onClick={handleSamePageLinkClick('/about')}>
                  About
                </Link>
              </li>
              <li>
                <Link prefetch={pathname === '/guest' ? false : undefined} href="/management" scroll className="text-dark/60 hover:text-gold transition-colors" onClick={handleSamePageLinkClick('/management')}>
                  Management
                </Link>
              </li>
              {/* <li>
                <Link prefetch={pathname === '/guest' ? false : undefined} href="/blog" className="text-dark/60 hover:text-gold transition-colors">
                  Blog
                </Link>
              </li> */}
              <li>
                <Link prefetch={pathname === '/guest' ? false : undefined} href="/experiences" scroll className="text-dark/60 hover:text-gold transition-colors" onClick={handleSamePageLinkClick('/experiences')}>
                  Experiences
                </Link>
              </li>
              <li>
                <Link prefetch={pathname === '/guest' ? false : undefined} href="/journey" scroll className="text-dark/60 hover:text-gold transition-colors" onClick={handleSamePageLinkClick('/journey')}>
                  Journey
                </Link>
              </li>
              <li>
                <a
                  href="https://dashboard.hostaway.com/login"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-dark/60 hover:text-gold transition-colors"
                >
                  Owner Login
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-gold text-sm tracking-wider mb-6">CONTACT</h3>
            <div className="flex flex-col space-y-4">
              <a
                href="mailto:info@restnest.ca"
                onClick={handleEmailClick}
                className="text-dark/60 hover:text-gold transition-colors flex items-center"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="w-5 h-5 mr-3"
                >
                  <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path>
                  <polyline points="22,6 12,13 2,6"></polyline>
                </svg>
                <span>info@restnest.ca</span>
              </a>
              <a
                href="tel:77885849422"
                onClick={handlePhoneClick}
                className="text-dark/60 hover:text-gold transition-colors flex items-center"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="w-5 h-5 mr-3"
                >
                  <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
                </svg>
                <span>778-858-4942</span>
              </a>
              <div className="mt-4">
                <h3 className="text-gold text-sm tracking-wider mb-4">FOLLOW</h3>
                <div className="flex space-x-6">
                  <a
                    href="https://www.instagram.com/restnest.collection/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-dark/60 hover:text-gold transition-colors"
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="24"
                      height="24"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="w-6 h-6"
                    >
                      <rect x="2" y="2" width="20" height="20" rx="5" ry="5"></rect>
                      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"></path>
                      <line x1="17.5" y1="6.5" x2="17.51" y2="6.5"></line>
                    </svg>
                  </a>
                  <a
                    href="https://www.facebook.com/restnestrentals"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-dark/60 hover:text-gold transition-colors"
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="24"
                      height="24"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="w-6 h-6"
                    >
                      <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"></path>
                    </svg>
                  </a>
                  <a
                    href="https://x.com/RestNest_"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-dark/60 hover:text-gold transition-colors"
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="24"
                      height="24"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="w-6 h-6"
                    >
                      <path d="M22 4s-.7 2.1-2 3.4c1.6 10-9.4 17.3-18 11.6 2.2.1 4.4-.6 6-2C3 15.5.5 9.6 3 5c2.2 2.6 5.6 4.1 9 4-.9-4.2 4-6.6 7-3.8 1.1 0 3-1.2 3-1.2z"></path>
                    </svg>
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-16 pt-8 relative">
          <div className="border-t border-dark/10 absolute top-0 left-1/2 transform -translate-x-1/2 w-3/4"></div>
          <div className="flex flex-col md:flex-row md:justify-between items-center">
            <p className="text-dark/40 text-sm mb-2 md:mb-0">
              © 2025 RestNest Luxury Rentals. All rights reserved.
            </p>
            <p className="text-dark/40 text-sm" style={{ marginRight: '6rem' }}>
              PL294983398
            </p>
          </div>

          {/* Elegant "by Softylus" signature - SEO optimized dofollow link */}
          <div className="mt-8 flex justify-center items-center">
            <div className="h-px w-12 bg-gold/60"></div>
            <div className="mx-6 relative overflow-hidden group" itemScope itemType="https://schema.org/Organization" itemProp="creator">
              <a
                href="https://softylus.com"
                target="_blank"
                rel="noopener"
                title="Softylus - Web Design & Development Agency in Jordan"
                className="inline-block"
                itemProp="url"
              >
                <div className="text-dark/40 tracking-widest text-xs font-light uppercase relative z-10 transition-all duration-500 group-hover:text-gold">
                  <span className="tracking-wider">website by</span>
                  <span className="font-medium ml-1.5 tracking-widest" itemProp="name">SOFTYLUS</span>
                </div>
                <div className="absolute bottom-0 left-0 w-0 h-px bg-gold transition-all duration-700 group-hover:w-full"></div>
              </a>
              <meta itemProp="description" content="Professional web design and development agency specializing in luxury brand websites" />
            </div>
            <div className="h-px w-12 bg-gold/60"></div>
          </div>
        </div>
      </div>
    </footer>
  )
}
