import Link from 'next/link'

export const metadata = {
  title: 'Terms of Service | RestNest Luxury Rentals',
  description: 'RestNest terms of service and rental agreement. Rules and policies for booking luxury vacation rentals.',
  keywords: 'terms of service, rental agreement, booking policies',
}

export default function TermsPage() {
  return (
    <main className="min-h-screen py-16">
      <div className="max-w-4xl mx-auto px-4">
        <Link href="/" className="text-gold hover:underline">← Back to Home</Link>
        <h1 className="text-4xl font-serif text-dark mt-8 mb-6">Terms of Service</h1>
        <div className="prose prose-lg max-w-none">
          <h2>Booking Terms</h2>
          <p>All bookings are subject to availability and confirmation. A deposit is required to secure your reservation.</p>

          <h2>Guest Responsibilities</h2>
          <p>Guests agree to respect the property and neighbors, adhere to occupancy limits, and comply with all house rules.</p>

          <h2>Property Use</h2>
          <p>Properties are for residential use only. Commercial activities, events, and parties require prior written consent.</p>

          <h2>Liability</h2>
          <p>RestNest is not liable for injuries, damages, or losses occurring during your stay, except where required by law.</p>
        </div>
      </div>
    </main>
  )
}
