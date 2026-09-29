import { useEffect } from 'react';
import Layout from '../layouts/Layout';
import Header from '../components/Header';
import Footer from '../components/Footer';
import { usePageSEO } from '../hooks/useSEO';

export default function PrivacyPolicy() {
  // Get SEO settings from Supabase cache
  const seoSettings = usePageSEO('/privacy-policy');

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const title = "Privacy Policy | RestNest Luxury Properties";
  const description = "RestNest privacy policy. Learn how we protect your personal information and maintain the highest standards of data security for our luxury rental guests.";

  return (
    <Layout
      title={seoSettings?.meta_title || title}
      description={seoSettings?.meta_description || description}
      ogTitle={seoSettings?.og_title || undefined}
      ogDescription={seoSettings?.og_description || undefined}
      ogImage={seoSettings?.og_image_url || undefined}
      keywords={seoSettings?.keywords || undefined}
      canonicalUrl={seoSettings?.canonical_url || "https://restnest.ca/privacy-policy"}
      noindex={seoSettings?.noindex}
      nofollow={seoSettings?.nofollow}
    >
      <Header transparent={false} />

      <main className="pt-32 pb-16 md:pb-24">
        <div className="container mx-auto px-4 md:px-8">
          <div className="max-w-4xl mx-auto">
            <h1 className="text-3xl md:text-4xl font-light mb-8">Privacy Policy</h1>
            <div className="prose prose-lg max-w-none">
              <p className="text-dark/70 mb-8">Last updated: May 15, 2025</p>

              <h2 className="text-2xl font-light mb-4 mt-8">1. Introduction</h2>
              <p className="mb-6">RestNest Luxury Properties ("we," "our," or "us") values your privacy and is committed to protecting your personal information. This Privacy Policy describes how we collect, use, disclose, and safeguard your information when you visit our website, use our mobile application, or engage with our services to book or inquire about our luxury vacation rentals.</p>

              <h2 className="text-2xl font-light mb-4 mt-8">2. Information We Collect</h2>
              <p className="mb-4">We collect several types of information from and about users of our services:</p>
              <ul className="list-disc ml-6 mb-6 text-dark/70">
                <li><strong>Personal Identifiers:</strong> Name, email address, postal address, phone number, and government-issued ID for verification purposes</li>
                <li><strong>Payment Information:</strong> Credit card details, billing information, and transaction history</li>
                <li><strong>Profile Information:</strong> Preferences, booking history, and communication preferences</li>
                <li><strong>Communications:</strong> Records of your inquiries, correspondence, and feedback</li>
                <li><strong>Device and Usage Data:</strong> IP address, browser type, device type, and browsing patterns when you interact with our website or app</li>
              </ul>

              <h2 className="text-2xl font-light mb-4 mt-8">3. How We Use Your Information</h2>
              <p className="mb-4">We use the information we collect for various purposes, including:</p>
              <ul className="list-disc ml-6 mb-6 text-dark/70">
                <li>Processing and managing your property reservations</li>
                <li>Verifying your identity and processing payments</li>
                <li>Communicating with you about your bookings, inquiries, and account</li>
                <li>Providing customer support and responding to your requests</li>
                <li>Personalizing your experience and recommending properties that match your preferences</li>
                <li>Sending you marketing communications about promotions, new properties, and services (with your consent)</li>
                <li>Improving our website, services, and business operations</li>
                <li>Analyzing usage patterns and trends to enhance user experience</li>
                <li>Preventing fraudulent activity and enhancing security</li>
                <li>Complying with legal obligations and industry regulations</li>
              </ul>

              <h2 className="text-2xl font-light mb-4 mt-8">4. Information Sharing and Disclosure</h2>
              <p className="mb-4">We may share your information with:</p>
              <ul className="list-disc ml-6 mb-6 text-dark/70">
                <li><strong>Property Owners:</strong> Information necessary to facilitate your booking and stay</li>
                <li><strong>Service Providers:</strong> Third parties that help us operate our business and provide services (payment processors, marketing partners, customer support, etc.)</li>
                <li><strong>Business Partners:</strong> Companies we partner with to offer integrated services or promotions</li>
                <li><strong>Legal Authorities:</strong> When required by law, court order, or governmental regulation</li>
                <li><strong>Corporate Transactions:</strong> In connection with a merger, acquisition, or sale of assets</li>
              </ul>
              <p className="mb-6">We do not sell your personal information to third parties for their own marketing purposes.</p>

              <h2 className="text-2xl font-light mb-4 mt-8">5. Cookie Policy</h2>
              <p className="mb-6">We use cookies and similar tracking technologies to enhance your browsing experience, analyze site traffic, and personalize content. You can manage your cookie preferences through your browser settings. For more information about the cookies we use, please see our separate Cookie Policy.</p>

              <h2 className="text-2xl font-light mb-4 mt-8">6. Data Security</h2>
              <p className="mb-6">We implement appropriate technical, administrative, and physical safeguards designed to protect your personal information from unauthorized access, disclosure, alteration, and destruction. However, no data transmission or storage system is 100% secure. If you have reason to believe your interaction with us is no longer secure, please contact us immediately.</p>

              <h2 className="text-2xl font-light mb-4 mt-8">7. Your Privacy Rights</h2>
              <p className="mb-4">Depending on your location, you may have certain rights regarding your personal information, including:</p>
              <ul className="list-disc ml-6 mb-6 text-dark/70">
                <li>The right to access and receive a copy of your personal information</li>
                <li>The right to correct inaccurate or incomplete information</li>
                <li>The right to request deletion of your personal information</li>
                <li>The right to restrict or object to certain processing activities</li>
                <li>The right to data portability</li>
                <li>The right to withdraw consent (where processing is based on consent)</li>
                <li>The right to lodge a complaint with a supervisory authority</li>
              </ul>
              <p className="mb-6">To exercise these rights, please contact us using the information provided below. We will respond to your request within the timeframe required by applicable law.</p>

              <h2 className="text-2xl font-light mb-4 mt-8">8. Children's Privacy</h2>
              <p className="mb-6">Our services are not directed to individuals under the age of 18. We do not knowingly collect personal information from children. If you believe a child has provided us with personal information, please contact us, and we will take steps to delete such information.</p>

              <h2 className="text-2xl font-light mb-4 mt-8">9. Changes to This Privacy Policy</h2>
              <p className="mb-6">We may update this Privacy Policy from time to time to reflect changes in our practices or for other operational, legal, or regulatory reasons. We will notify you of any material changes by posting the updated Privacy Policy on our website and updating the "Last updated" date. Your continued use of our services after such modifications constitute your acknowledgment of the modified Privacy Policy.</p>

              <h2 className="text-2xl font-light mb-4 mt-8">10. Contact Us</h2>
              <p className="mb-6">If you have any questions, concerns, or requests regarding this Privacy Policy or our privacy practices, please contact us at:</p>
              <ul className="list-none mb-6 text-dark/70">
                <li><strong>Email:</strong> privacy@restnest.ca</li>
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
