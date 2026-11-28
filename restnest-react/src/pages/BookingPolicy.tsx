import { useEffect } from 'react';
import Layout from '../layouts/Layout';
import Header from '../components/Header';
import Footer from '../components/Footer';
import { usePageSEO } from '../hooks/useSEO';

export default function BookingPolicy() {
  // Get SEO settings from Supabase cache
  const seoSettings = usePageSEO('/booking-policy');

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const title = "Booking and Cancellation Policies | RestNest Luxury Properties";
  const description = "RestNest booking policies and terms. Learn about our reservation process, cancellation policy, and guest requirements for luxury vacation rentals in BC.";

  return (
    <Layout
      title={seoSettings?.meta_title || title}
      description={seoSettings?.meta_description || description}
      ogTitle={seoSettings?.og_title || undefined}
      ogDescription={seoSettings?.og_description || undefined}
      ogImage={seoSettings?.og_image_url || undefined}
      keywords={seoSettings?.keywords || undefined}
      canonicalUrl={seoSettings?.canonical_url || "https://restnest.ca/booking-policy"}
      noindex={seoSettings?.noindex}
      nofollow={seoSettings?.nofollow}
    >
      <Header transparent={false} />

      <main className="pt-32 pb-16 md:pb-24">
        <div className="container mx-auto px-4 md:px-8">
          <div className="max-w-4xl mx-auto">
            <h1 className="text-3xl md:text-4xl font-light mb-8">Booking and Cancellation Policies</h1>
            <div className="prose prose-lg max-w-none">
              <p className="text-dark/70 mb-8">Last updated: May 15, 2025</p>

              <p className="mb-6">Thank you for choosing RestNest Luxury Properties. Please read our booking and cancellation policies carefully before making a reservation. By booking with us, you agree to these terms and conditions.</p>

              <h2 className="text-2xl font-light mb-4 mt-8">1. Reservation and Payment Terms</h2>

              <h3 className="text-xl font-light mb-3">1.1 Booking Process</h3>
              <ul className="list-disc ml-6 mb-6 text-dark/70">
                <li>Reservations can be made through our website, by phone, or by email</li>
                <li>A valid credit card is required to secure all reservations</li>
                <li>You must be at least 25 years of age to book a property</li>
                <li>Confirmation of your booking will be sent via email upon receipt of the required payment</li>
              </ul>

              <h3 className="text-xl font-light mb-3">1.2 Payment Schedule</h3>
              <ul className="list-disc ml-6 mb-6 text-dark/70">
                <li>50% deposit is required at the time of booking to secure your reservation</li>
                <li>The remaining balance is due 60 days prior to your arrival date</li>
                <li>For reservations made within 60 days of arrival, full payment is required at the time of booking</li>
                <li>All payments are processed in Canadian Dollars (CAD)</li>
              </ul>

              <h3 className="text-xl font-light mb-3">1.3 Accepted Payment Methods</h3>
              <ul className="list-disc ml-6 mb-6 text-dark/70">
                <li>Major credit cards (Visa, MasterCard, American Express)</li>
                <li>Electronic funds transfer</li>
                <li>Wire transfer (for international guests)</li>
              </ul>

              <h2 className="text-2xl font-light mb-4 mt-8">2. Security Deposit</h2>
              <ul className="list-disc ml-6 mb-6 text-dark/70">
                <li>A security deposit of $1,000 - $5,000 (depending on the property) is required</li>
                <li>The security deposit is held as a pre-authorization on your credit card</li>
                <li>The deposit will be released within 7 days after check-out, subject to a satisfactory inspection</li>
                <li>Any damages, excessive cleaning needs, or missing items will be charged against the security deposit</li>
                <li>If damages exceed the security deposit amount, you will be responsible for the additional costs</li>
              </ul>

              <h2 className="text-2xl font-light mb-4 mt-8">3. Cancellation Policy</h2>

              <h3 className="text-xl font-light mb-3">3.1 Standard Cancellation Terms</h3>
              <ul className="list-disc ml-6 mb-6 text-dark/70">
                <li>60+ days before arrival: Full refund minus a 10% administrative fee</li>
                <li>30-59 days before arrival: 50% refund of the total reservation amount</li>
                <li>Fewer than 30 days before arrival: No refund</li>
                <li>Early departure does not warrant any refund</li>
              </ul>

              <h3 className="text-xl font-light mb-3">3.2 Peak Season and Holiday Cancellations</h3>
              <ul className="list-disc ml-6 mb-6 text-dark/70">
                <li>Bookings during peak seasons (July-August, December 15-January 5) and holidays have a 90-day cancellation policy</li>
                <li>90+ days before arrival: Full refund minus a 10% administrative fee</li>
                <li>60-89 days before arrival: 50% refund of the total reservation amount</li>
                <li>Fewer than 60 days before arrival: No refund</li>
              </ul>

              <h3 className="text-xl font-light mb-3">3.3 Exceptional Circumstances</h3>
              <p className="mb-6">In the event of extenuating circumstances beyond your control (such as severe weather events, natural disasters, or government-mandated travel restrictions), we will review cancellation requests on a case-by-case basis and may offer:</p>
              <ul className="list-disc ml-6 mb-6 text-dark/70">
                <li>Rebooking for alternative dates (subject to availability)</li>
                <li>Credit for a future stay to be used within 12 months</li>
                <li>Partial or full refund, at our discretion</li>
              </ul>
              <p className="mb-6">We strongly recommend purchasing comprehensive travel insurance to protect against unforeseen events.</p>

              <h2 className="text-2xl font-light mb-4 mt-8">4. Changes to Reservations</h2>
              <ul className="list-disc ml-6 mb-6 text-dark/70">
                <li>Requests to change reservation dates must be made at least 60 days prior to arrival</li>
                <li>Date changes are subject to availability and may incur a $100 administrative fee</li>
                <li>Shortened stays will be subject to our cancellation policy</li>
                <li>Extended stays are subject to availability and will be charged at the applicable rate</li>
              </ul>

              <h2 className="text-2xl font-light mb-4 mt-8">5. Check-in and Check-out Procedures</h2>
              <ul className="list-disc ml-6 mb-6 text-dark/70">
                <li>Check-in time: 4:00 PM</li>
                <li>Check-out time: 11:00 AM</li>
                <li>Early check-in may be available (subject to availability) for an additional fee of $100</li>
                <li>Late check-out may be available (subject to availability) for an additional fee of $100</li>
                <li>Requests for early check-in or late check-out must be made at least 48 hours in advance</li>
                <li>Check-in instructions will be provided 24-48 hours before arrival via email</li>
              </ul>

              <h2 className="text-2xl font-light mb-4 mt-8">6. House Rules and Guest Responsibilities</h2>
              <ul className="list-disc ml-6 mb-6 text-dark/70">
                <li>Strictly no smoking inside any of our properties</li>
                <li>No unauthorized parties, events, or gatherings</li>
                <li>Maximum occupancy limits must be strictly adhered to</li>
                <li>Quiet hours: 10:00 PM to 8:00 AM</li>
                <li>Pets are only allowed in designated pet-friendly properties with prior approval and pet fee payment</li>
                <li>Guests are responsible for the proper use of all amenities and facilities</li>
                <li>Any damages must be reported immediately</li>
                <li>All garbage must be disposed of properly before departure</li>
              </ul>

              <h2 className="text-2xl font-light mb-4 mt-8">7. Property Care and Maintenance</h2>
              <ul className="list-disc ml-6 mb-6 text-dark/70">
                <li>Guests are responsible for the property during their stay</li>
                <li>Please treat the property and its contents with respect</li>
                <li>Follow all posted instructions for amenities such as hot tubs, fireplaces, and appliances</li>
                <li>Report any maintenance issues or damages promptly</li>
                <li>RestNest staff may enter the property during your stay to address maintenance issues with reasonable notice</li>
                <li>For emergency maintenance issues, we reserve the right to enter without prior notice</li>
              </ul>

              <h2 className="text-2xl font-light mb-4 mt-8">8. Amenities and Services</h2>
              <ul className="list-disc ml-6 mb-6 text-dark/70">
                <li>All amenities listed for each property are subject to availability and may change without notice</li>
                <li>Temporary interruption of utilities or services does not warrant refunds</li>
                <li>Additional services (private chef, housekeeping, etc.) require advance booking</li>
                <li>Complimentary concierge services are available to assist with activity planning and recommendations</li>
              </ul>

              <h2 className="text-2xl font-light mb-4 mt-8">9. Travel Insurance</h2>
              <p className="mb-6">We strongly recommend that all guests purchase comprehensive travel insurance to protect against unexpected events, including but not limited to:</p>
              <ul className="list-disc ml-6 mb-6 text-dark/70">
                <li>Trip cancellation or interruption</li>
                <li>Medical emergencies</li>
                <li>Travel delays</li>
                <li>Lost or damaged baggage</li>
              </ul>

              <h2 className="text-2xl font-light mb-4 mt-8">10. Liability and Disclaimer</h2>
              <ul className="list-disc ml-6 mb-6 text-dark/70">
                <li>RestNest is not responsible for injuries, accidents, illnesses, or property damage that occur during your stay</li>
                <li>Use of recreational facilities (pools, hot tubs, etc.) is at your own risk</li>
                <li>We are not liable for any loss or damage to personal belongings</li>
                <li>Guests are responsible for their own insurance coverage</li>
              </ul>

              <h2 className="text-2xl font-light mb-4 mt-8">11. Contact Information</h2>
              <p className="mb-4">For questions about our booking policies, please contact us:</p>
              <ul className="list-none mb-6 text-dark/70">
                <li><strong>Email:</strong> bookings@restnest.ca</li>
                <li><strong>Phone:</strong> 778-858-4942</li>
              </ul>
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </Layout>
  );
}
