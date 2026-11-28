import Link from 'next/link'

interface PageLayoutProps {
  children: React.ReactNode
}

export default function PageLayout({ children }: PageLayoutProps) {
  return (
    <>
      {/* Header */}
      <header className="bg-white border-b border-gray-200 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center py-4">
            <Link href="/" className="text-2xl font-serif font-medium text-dark">
              RestNest
            </Link>
            <nav className="hidden md:flex space-x-8">
              <Link href="/properties" className="text-dark hover:text-gold transition-colors">
                Properties
              </Link>
              <Link href="/experiences" className="text-dark hover:text-gold transition-colors">
                Experiences
              </Link>
              <Link href="/blog" className="text-dark hover:text-gold transition-colors">
                Blog
              </Link>
              <Link href="/about" className="text-dark hover:text-gold transition-colors">
                About
              </Link>
              <Link href="/contact" className="text-dark hover:text-gold transition-colors">
                Contact
              </Link>
            </nav>
          </div>
        </div>
      </header>

      {/* Main Content */}
      {children}

      {/* Footer */}
      <footer className="bg-dark text-white py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid md:grid-cols-4 gap-8">
            <div>
              <h3 className="text-xl font-serif mb-4">RestNest</h3>
              <p className="text-gray-400">
                Luxury vacation rentals in British Columbia
              </p>
            </div>
            <div>
              <h4 className="font-semibold mb-4">Quick Links</h4>
              <ul className="space-y-2">
                <li>
                  <Link href="/properties" className="text-gray-400 hover:text-gold">
                    Properties
                  </Link>
                </li>
                <li>
                  <Link href="/experiences" className="text-gray-400 hover:text-gold">
                    Experiences
                  </Link>
                </li>
                <li>
                  <Link href="/blog" className="text-gray-400 hover:text-gold">
                    Blog
                  </Link>
                </li>
              </ul>
            </div>
            <div>
              <h4 className="font-semibold mb-4">Company</h4>
              <ul className="space-y-2">
                <li>
                  <Link href="/about" className="text-gray-400 hover:text-gold">
                    About
                  </Link>
                </li>
                <li>
                  <Link href="/contact" className="text-gray-400 hover:text-gold">
                    Contact
                  </Link>
                </li>
                <li>
                  <Link href="/management" className="text-gray-400 hover:text-gold">
                    Management
                  </Link>
                </li>
              </ul>
            </div>
            <div>
              <h4 className="font-semibold mb-4">Legal</h4>
              <ul className="space-y-2">
                <li>
                  <Link href="/privacy-policy" className="text-gray-400 hover:text-gold">
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link href="/terms" className="text-gray-400 hover:text-gold">
                    Terms of Service
                  </Link>
                </li>
                <li>
                  <Link href="/booking-policy" className="text-gray-400 hover:text-gold">
                    Booking Policy
                  </Link>
                </li>
              </ul>
            </div>
          </div>
          <div className="border-t border-gray-700 mt-8 pt-8 text-center text-gray-400">
            <p>&copy; 2025 RestNest. All rights reserved.</p>
          </div>
        </div>
      </footer>
    </>
  )
}
