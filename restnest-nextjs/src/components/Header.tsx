'use client'

import { useState, useEffect, memo } from 'react'
import Link from 'next/link'
import Image from '@/components/OptimizedImage'
import { usePathname } from 'next/navigation'

interface HeaderProps {
  enableGuestSignIn?: boolean
  transparent?: boolean
  disableMegaMenus?: boolean
}

function Header({ transparent = false, disableMegaMenus = true, enableGuestSignIn = false }: HeaderProps) {
  const [isScrolled, setIsScrolled] = useState(false)
  const pathname = usePathname()

  // Auto-detect if we should be transparent (only on home page)
  const shouldBeTransparent = transparent || pathname === '/'
  const isOverHero = shouldBeTransparent && !isScrolled
  const showGuestSignIn = enableGuestSignIn && pathname !== '/guest'
  const navLinkSpacing = showGuestSignIn ? 'px-3 xl:px-5' : 'px-5'

  useEffect(() => {
    if (!shouldBeTransparent) return

    const handleScroll = () => {
      if (window.scrollY > 50) {
        setIsScrolled(true)
      } else {
        setIsScrolled(false)
      }
    }

    window.addEventListener('scroll', handleScroll)

    // Check initial scroll position
    if (window.scrollY > 50) {
      setIsScrolled(true)
    }

    return () => window.removeEventListener('scroll', handleScroll)
  }, [shouldBeTransparent])

  const headerClasses = `w-full z-50 transition-all duration-500 border-b ${
    shouldBeTransparent ? 'absolute top-0 left-0 border-white/10' : 'bg-white shadow-sm border-dark/5'
  } ${isScrolled && shouldBeTransparent ? 'bg-white/95 backdrop-blur-md shadow-sm border-dark/5' : ''}`

  const logoSrc = shouldBeTransparent && !isScrolled ? '/assets/Restnest.svg' : '/assets/Restnest-gold.svg'

  const linkClasses = (path: string) => {
    const isActive = pathname === path
    const baseClasses = 'hover:text-gold transition-all duration-300 relative after:absolute after:bottom-0 after:left-0 after:w-full after:h-0.5 after:bg-gold after:scale-x-0 hover:after:scale-x-100 after:transition-transform after:duration-300'
    const colorClasses = shouldBeTransparent && !isScrolled ? 'text-white' : pathname === '/guest' ? 'text-[#302a25]' : 'text-dark'
    const activeClasses = isActive ? 'text-gold after:scale-x-100' : ''
    return `${baseClasses} ${colorClasses} ${activeClasses}`
  }

  const toggleMobileMenu = () => {
    const event = new CustomEvent('toggleMobileMenu')
    window.dispatchEvent(event)
  }

  return (
    <header className={headerClasses} id="header">
      <div className="container mx-auto px-6 md:px-10 py-3 md:py-4 flex items-center justify-between">
        {/* Logo */}
        <Link prefetch={pathname === '/guest' ? false : undefined} href="/" className="flex-shrink-0 z-10 transition-transform hover:scale-105 duration-300">
          <Image
            id="header-logo"
            src={logoSrc}
            alt="RestNest - Luxury Vacation Rentals"
            width={44}
            height={44}
            sizes="44px"
            className="h-10 md:h-11 w-auto"
            style={{ width: 'auto' }}
            priority
          />
        </Link>

        {/* Main Navigation */}
        <nav className={`hidden lg:flex items-center gap-2 ${showGuestSignIn ? 'flex-1 justify-center' : 'absolute left-1/2 -translate-x-1/2'}`}>
          <Link
            prefetch={pathname === '/guest' ? false : undefined}
            href="/"
            className={`${linkClasses('/')} ${navLinkSpacing} py-2.5 font-semibold text-sm tracking-wide uppercase`}
          >
            Home
          </Link>

          <Link
            prefetch={pathname === '/guest' ? false : undefined}
            href="/properties"
            className={`${linkClasses('/properties')} ${navLinkSpacing} py-2.5 font-semibold text-sm tracking-wide uppercase`}
          >
            Properties
          </Link>

          <Link
            prefetch={pathname === '/guest' ? false : undefined}
            href="/experiences"
            className={`${linkClasses('/experiences')} ${navLinkSpacing} py-2.5 font-semibold text-sm tracking-wide uppercase`}
          >
            Experiences
          </Link>

          <Link
            prefetch={pathname === '/guest' ? false : undefined}
            href="/blog"
            className={`${linkClasses('/blog')} ${navLinkSpacing} py-2.5 font-semibold text-sm tracking-wide uppercase`}
          >
            Journal
          </Link>

          <Link
            prefetch={pathname === '/guest' ? false : undefined}
            href="/contact"
            className={`${linkClasses('/contact')} ${navLinkSpacing} py-2.5 font-semibold text-sm tracking-wide uppercase`}
          >
            Contact
          </Link>
        </nav>

        {/* CTA Button */}
        <div className={`flex items-center ml-auto lg:ml-0 ${showGuestSignIn ? 'shrink-0 gap-3 xl:gap-4' : 'gap-4'}`}>
          <Link
            prefetch={pathname === '/guest' ? false : undefined}
            href="/properties"
            className={`hidden lg:block bg-gold hover:bg-gold/90 text-white py-3 text-sm font-bold tracking-wider transition-all duration-300 shadow-md hover:shadow-lg uppercase border-2 border-gold hover:border-gold/90 ${showGuestSignIn ? 'whitespace-nowrap px-4 xl:px-6' : 'px-6'}`}
          >
            Book Your Stay
          </Link>
          {showGuestSignIn ? (
            <Link
              href="/guest"
              prefetch={false}
              className={`inline-flex items-center justify-center whitespace-nowrap border-2 px-3 py-2.5 text-sm font-bold tracking-wider transition-colors duration-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 lg:px-4 lg:py-3 xl:px-6 ${
                isOverHero
                  ? 'border-white text-white hover:bg-white hover:text-dark focus-visible:outline-white'
                  : 'border-gold text-dark hover:bg-gold/10 focus-visible:outline-gold'
              }`}
            >
              Guest sign in
            </Link>
          ) : null}
          <div id="guest-account-slot" className={showGuestSignIn ? 'empty:hidden' : undefined} />
        </div>

        {/* Mobile Menu Button */}
        <button
          onClick={toggleMobileMenu}
          className={`lg:hidden p-2 ${shouldBeTransparent && !isScrolled ? 'text-white' : pathname === '/guest' ? 'text-[#302a25]' : 'text-dark'}`}
          aria-label="Open navigation menu"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth="1.5"
            stroke="currentColor"
            className="w-6 h-6"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" />
          </svg>
        </button>
      </div>
    </header>
  )
}

export default memo(Header, (prevProps, nextProps) => {
  return prevProps.enableGuestSignIn === nextProps.enableGuestSignIn &&
         prevProps.transparent === nextProps.transparent &&
         prevProps.disableMegaMenus === nextProps.disableMegaMenus
})
