'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import Image from '@/components/OptimizedImage'

export default function MobileMenu({ showGuestSignIn }: { showGuestSignIn: boolean }) {
  const [isOpen, setIsOpen] = useState(false)
  const [isMounted, setIsMounted] = useState(false)

  // Wait for mount to prevent hydration issues
  useEffect(() => {
    setIsMounted(true)
  }, [])

  useEffect(() => {
    const handleToggle = () => {
      setIsOpen((prev) => !prev)
    }

    window.addEventListener('toggleMobileMenu', handleToggle)

    return () => {
      window.removeEventListener('toggleMobileMenu', handleToggle)
    }
  }, [])

  useEffect(() => {
    if (!isMounted) return

    if (isOpen) {
      document.body.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = ''
    }

    return () => {
      document.body.style.overflow = ''
    }
  }, [isOpen, isMounted])

  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        setIsOpen(false)
      }
    }

    document.addEventListener('keydown', handleEscape)

    return () => {
      document.removeEventListener('keydown', handleEscape)
    }
  }, [isOpen])

  const handleLinkClick = () => {
    setIsOpen(false)
  }

  return (
    <div id="mobile-menu" className={`fixed inset-0 z-[100] ${isOpen ? 'pointer-events-auto' : 'pointer-events-none'}`}>
      {/* Dark overlay */}
      <div
        onClick={() => setIsOpen(false)}
        className={`overlay absolute inset-0 bg-dark transition-opacity duration-500 ${isOpen ? 'opacity-60' : 'opacity-0'}`}
      />

      {/* Menu container */}
      <div
        className={`menu-container absolute top-0 right-0 h-full w-[85%] max-w-sm bg-white transform transition-transform duration-500 shadow-2xl flex flex-col ${isOpen ? 'translate-x-0' : 'translate-x-full'}`}
      >
        {/* Menu header */}
        <div className="flex justify-between items-center p-6 border-b border-dark/10">
          <div className="text-dark">
            <Image
              src="/assets/Restnest-gold.svg"
              alt="RestNest Logo"
              width={131}
              height={32}
              sizes="131px"
              className="h-8 w-auto"
              style={{ width: 'auto' }}
            />
          </div>
          <button onClick={() => setIsOpen(false)} className="p-2 text-dark hover:text-gold transition-colors">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth="1.5"
              stroke="currentColor"
              className="w-6 h-6"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Menu links */}
        <nav className="flex-1 overflow-y-auto p-6">
          <ul className="space-y-6">
            <li>
              <Link
                href="/"
                onClick={handleLinkClick}
                className="block text-xl text-dark py-3 border-b border-dark/10 transition-colors hover:text-gold"
              >
                Home
              </Link>
            </li>
            <li>
              <Link
                href="/properties"
                onClick={handleLinkClick}
                className="block text-xl text-dark py-3 border-b border-dark/10 transition-colors hover:text-gold"
              >
                Properties
              </Link>
            </li>
            <li>
              <Link
                href="/blog"
                onClick={handleLinkClick}
                className="block text-xl text-dark py-3 border-b border-dark/10 transition-colors hover:text-gold"
              >
                Journal
              </Link>
            </li>
            <li>
              <Link
                href="/experiences"
                onClick={handleLinkClick}
                className="block text-xl text-dark py-3 border-b border-dark/10 transition-colors hover:text-gold"
              >
                Experience
              </Link>
            </li>
            <li>
              <Link
                href="/contact"
                onClick={handleLinkClick}
                className="block text-xl text-dark py-3 border-b border-dark/10 transition-colors hover:text-gold"
              >
                Contact
              </Link>
            </li>
          </ul>
        </nav>

        {/* Menu footer */}
        <div className="p-6 border-t border-dark/10">
          {showGuestSignIn ? (
            <Link
              href="/guest"
              prefetch={false}
              tabIndex={isOpen ? undefined : -1}
              onClick={handleLinkClick}
              className="mb-3 block w-full border border-gold px-6 py-3 text-center text-dark transition-colors hover:bg-gold/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dark"
            >
              Guest sign in
            </Link>
          ) : null}
          <Link
            href="/contact"
            onClick={handleLinkClick}
            className="block w-full px-6 py-3 bg-gold text-white text-center hover:bg-opacity-90 transition-colors"
          >
            Book Now
          </Link>

          {/* Social links */}
          <div className="flex justify-center mt-6 space-x-4">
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
  )
}
