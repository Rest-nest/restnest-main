import { useEffect } from 'react';
import Layout from '../layouts/Layout';
import Header from '../components/Header';
import Footer from '../components/Footer';
import { usePageSEO } from '../hooks/useSEO';

export default function Terms() {
  // Get SEO settings from Supabase cache
  const seoSettings = usePageSEO('/terms');

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const title = "Terms of Service | RestNest Luxury Properties";
  const description = "Terms of Service for RestNest luxury vacation rentals. Review our booking terms, house rules, payment policies, and guest responsibilities.";

  return (
    <Layout
      title={seoSettings?.meta_title || title}
      description={seoSettings?.meta_description || description}
      ogTitle={seoSettings?.og_title || undefined}
      ogDescription={seoSettings?.og_description || undefined}
      ogImage={seoSettings?.og_image_url || undefined}
      keywords={seoSettings?.keywords || undefined}
      canonicalUrl={seoSettings?.canonical_url || "https://restnest.ca/terms"}
      noindex={seoSettings?.noindex}
      nofollow={seoSettings?.nofollow}
    >
      <Header transparent={false} />

      <main className="pt-32 pb-16 md:pb-24">
        <div className="container mx-auto px-4 md:px-8">
          <div className="max-w-4xl mx-auto">
            <h1 className="text-3xl md:text-4xl font-light mb-8">Terms of Service</h1>
            <div className="prose prose-lg max-w-none">
              <p className="text-dark/70 mb-8">Effective Date: January 1, 2025</p>

              <h2 className="text-2xl font-light mb-4 mt-8">1. Acceptance of Terms</h2>
              <p className="mb-6">By accessing and using the RestNest Luxury Properties website, mobile application, or services ("Services"), you accept and agree to be bound by these Terms of Service ("Terms"). If you do not agree to these Terms, please do not use our Services. We reserve the right to modify these Terms at any time, and such modifications shall be effective immediately upon posting.</p>

              <h2 className="text-2xl font-light mb-4 mt-8">2. Booking and Reservations</h2>
              <h3 className="text-xl font-light mb-3">2.1 Booking Process</h3>
              <p className="mb-4">When you book a property through RestNest, you are entering into a rental agreement with the property owner. RestNest acts as an intermediary facilitating these transactions. All bookings are subject to availability and confirmation.</p>

              <h3 className="text-xl font-light mb-3">2.2 Eligibility</h3>
              <p className="mb-4">You must be at least 25 years of age to make a booking. By making a reservation, you represent that you are legally authorized to enter into binding contracts.</p>

              <h3 className="text-xl font-light mb-3">2.3 Accuracy of Information</h3>
              <p className="mb-6">You agree to provide accurate, current, and complete information during the booking process. Any false or misleading information may result in the cancellation of your reservation without refund.</p>

              <h2 className="text-2xl font-light mb-4 mt-8">3. Payment Terms</h2>
              <h3 className="text-xl font-light mb-3">3.1 Payment Methods</h3>
              <p className="mb-4">We accept major credit cards and other payment methods as specified on our platform. Full payment is required to confirm your booking unless otherwise specified.</p>

              <h3 className="text-xl font-light mb-3">3.2 Security Deposits</h3>
              <p className="mb-4">A security deposit may be required for certain properties. This deposit will be refunded within 14 days after checkout, subject to property inspection and any applicable deductions for damages or violations of house rules.</p>

              <h3 className="text-xl font-light mb-3">3.3 Taxes and Fees</h3>
              <p className="mb-6">All prices displayed include applicable taxes unless otherwise stated. Additional fees such as cleaning fees, resort fees, or local taxes may apply and will be clearly disclosed before booking confirmation.</p>

              <h2 className="text-2xl font-light mb-4 mt-8">4. Cancellation and Refund Policy</h2>
              <h3 className="text-xl font-light mb-3">4.1 Guest Cancellations</h3>
              <ul className="list-disc ml-6 mb-4 text-dark/70">
                <li>More than 30 days before check-in: Full refund minus a processing fee</li>
                <li>15-30 days before check-in: 50% refund</li>
                <li>Less than 15 days before check-in: No refund</li>
              </ul>

              <h3 className="text-xl font-light mb-3">4.2 RestNest Cancellations</h3>
              <p className="mb-6">If we need to cancel your booking due to circumstances beyond our control, we will provide a full refund or offer alternative accommodation of equal or greater value, subject to availability.</p>

              <h2 className="text-2xl font-light mb-4 mt-8">5. Guest Responsibilities and House Rules</h2>
              <h3 className="text-xl font-light mb-3">5.1 Property Care</h3>
              <p className="mb-4">Guests are responsible for treating the property with care and respect. Any damages beyond normal wear and tear will be charged to the guest.</p>

              <h3 className="text-xl font-light mb-3">5.2 Occupancy Limits</h3>
              <p className="mb-4">The number of guests must not exceed the maximum occupancy stated in the property listing. Unauthorized guests may result in immediate termination of your stay without refund.</p>

              <h3 className="text-xl font-light mb-3">5.3 Prohibited Activities</h3>
              <ul className="list-disc ml-6 mb-6 text-dark/70">
                <li>Smoking in non-smoking properties</li>
                <li>Hosting parties or events without prior approval</li>
                <li>Illegal activities of any kind</li>
                <li>Disturbing neighbors or violating noise ordinances</li>
                <li>Bringing pets to non-pet-friendly properties</li>
              </ul>

              <h2 className="text-2xl font-light mb-4 mt-8">6. Liability and Disclaimers</h2>
              <h3 className="text-xl font-light mb-3">6.1 Limitation of Liability</h3>
              <p className="mb-4">RestNest's liability for any claim arising out of or relating to these Terms or your use of our Services shall not exceed the amount paid by you for the specific booking giving rise to such claim.</p>

              <h3 className="text-xl font-light mb-3">6.2 Property Conditions</h3>
              <p className="mb-4">While we strive to ensure accurate property descriptions and photos, we cannot guarantee that all information is completely accurate. Properties are subject to change without notice.</p>

              <h3 className="text-xl font-light mb-3">6.3 Assumption of Risk</h3>
              <p className="mb-6">Guests acknowledge that the use of recreational facilities such as pools, hot tubs, fitness equipment, and other amenities is at their own risk. RestNest is not responsible for injuries or accidents that occur during your stay.</p>

              <h2 className="text-2xl font-light mb-4 mt-8">7. Indemnification</h2>
              <p className="mb-6">You agree to indemnify, defend, and hold harmless RestNest, its affiliates, partners, officers, directors, agents, contractors, licensors, and employees from any claims, damages, losses, liabilities, costs, and expenses arising from your violation of these Terms, your use of the Services, or your violation of any rights of another party.</p>

              <h2 className="text-2xl font-light mb-4 mt-8">8. Intellectual Property</h2>
              <p className="mb-6">All content on our platform, including text, graphics, logos, images, and software, is the property of RestNest or its content suppliers and is protected by copyright, trademark, and other intellectual property laws. You may not reproduce, distribute, or create derivative works without our express written permission.</p>

              <h2 className="text-2xl font-light mb-4 mt-8">9. Privacy</h2>
              <p className="mb-6">Your use of our Services is also governed by our Privacy Policy. By using our Services, you consent to the collection and use of your information as described in our Privacy Policy.</p>

              <h2 className="text-2xl font-light mb-4 mt-8">10. Dispute Resolution</h2>
              <h3 className="text-xl font-light mb-3">10.1 Governing Law</h3>
              <p className="mb-4">These Terms shall be governed by and construed in accordance with the laws of British Columbia, Canada, without regard to its conflict of law provisions.</p>

              <h3 className="text-xl font-light mb-3">10.2 Arbitration</h3>
              <p className="mb-6">Any dispute arising from or relating to these Terms or your use of our Services shall be resolved through binding arbitration in accordance with the rules of the British Columbia International Commercial Arbitration Centre.</p>

              <h2 className="text-2xl font-light mb-4 mt-8">11. Force Majeure</h2>
              <p className="mb-6">RestNest shall not be liable for any failure or delay in performance under these Terms which is due to fire, flood, earthquake, pandemic, governmental action, war, terrorism, or other unforeseeable cause that is beyond our reasonable control.</p>

              <h2 className="text-2xl font-light mb-4 mt-8">12. Severability</h2>
              <p className="mb-6">If any provision of these Terms is found to be invalid or unenforceable, the remaining provisions shall continue to be valid and enforceable to the fullest extent permitted by law.</p>

              <h2 className="text-2xl font-light mb-4 mt-8">13. Entire Agreement</h2>
              <p className="mb-6">These Terms constitute the entire agreement between you and RestNest regarding the use of our Services and supersede all prior agreements and understandings, whether written or oral.</p>

              <h2 className="text-2xl font-light mb-4 mt-8">14. Contact Information</h2>
              <p className="mb-6">For questions about these Terms of Service, please contact us at:</p>
              <ul className="list-none mb-6 text-dark/70">
                <li><strong>RestNest Luxury Properties</strong></li>
                <li><strong>Email:</strong> legal@restnest.ca</li>
                <li><strong>Phone:</strong> 778-858-4942</li>
                <li><strong>Address:</strong> Kelowna, British Columbia, Canada</li>
              </ul>

              <p className="text-dark/70 italic">By using our Services, you acknowledge that you have read, understood, and agree to be bound by these Terms of Service.</p>
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </Layout>
  );
}
