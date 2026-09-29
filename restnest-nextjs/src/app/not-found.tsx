import Link from 'next/link'

export default function NotFound() {
  return (
    <main className="min-h-screen flex items-center justify-center bg-gray-50">
      <div className="text-center px-4">
        <h1 className="text-6xl font-serif text-dark mb-4">404</h1>
        <h2 className="text-2xl font-serif text-dark mb-4">Page Not Found</h2>
        <p className="text-gray-600 mb-8">
          Sorry, we couldn&apos;t find the page you&apos;re looking for.
        </p>
        <div className="flex gap-4 justify-center">
          <Link
            href="/"
            className="inline-block bg-gold text-white px-6 py-3 rounded-lg font-medium hover:bg-opacity-90 transition-colors"
          >
            Go Home
          </Link>
          <Link
            href="/properties"
            className="inline-block border-2 border-gold text-gold px-6 py-3 rounded-lg font-medium hover:bg-gold hover:text-white transition-colors"
          >
            Browse Properties
          </Link>
        </div>
      </div>
    </main>
  )
}
