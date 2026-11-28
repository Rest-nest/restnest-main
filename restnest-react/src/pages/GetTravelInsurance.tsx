import { useEffect } from 'react';
import Layout from '../layouts/Layout';
import Header from '../components/Header';
import Footer from '../components/Footer';
import { usePageSEO } from '../hooks/useSEO';

export default function GetTravelInsurance() {
  // Get SEO settings from Supabase cache
  const seoSettings = usePageSEO('/get-travel-insurance');

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const title = "Get Travel Insurance | RestNest Luxury Properties";
  const description = "Select your country of residence to access travel insurance options for your RestNest vacation rental. Protect your trip with comprehensive coverage.";

  return (
    <Layout
      title={seoSettings?.meta_title || title}
      description={seoSettings?.meta_description || description}
      ogTitle={seoSettings?.og_title || undefined}
      ogDescription={seoSettings?.og_description || undefined}
      ogImage={seoSettings?.og_image_url || undefined}
      keywords={seoSettings?.keywords || undefined}
      canonicalUrl={seoSettings?.canonical_url || "https://restnest.ca/get-travel-insurance"}
      noindex={seoSettings?.noindex}
      nofollow={seoSettings?.nofollow}
    >
      <Header transparent={false} />

      {/* Main Selection Section */}
      <section className="min-h-[80vh] flex items-center justify-center bg-gray-50 py-20">
        <div className="container mx-auto px-4 md:px-8">
          <div className="max-w-4xl mx-auto">
            {/* Header */}
            <div className="text-center mb-16">
              <h1 className="text-4xl md:text-5xl lg:text-6xl font-light mb-6 text-dark leading-tight">
                Let's Get Started!
              </h1>

              <div className="h-px w-24 bg-gold mx-auto mb-8"></div>

              <p className="text-dark/80 text-lg md:text-xl max-w-2xl mx-auto leading-relaxed">
                Select your country of residence to continue to our insurance partner portal.
              </p>
            </div>

            {/* Country Selection Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 max-w-3xl mx-auto">
              {/* US/International Card */}
              <div className="bg-white rounded-lg shadow-lg p-10 text-center transition-transform duration-300 hover:-translate-y-1 hover:shadow-xl">
                {/* US Flag */}
                <div className="mb-6 flex justify-center">
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 50 30"
                    className="w-24 h-14 shadow-sm rounded"
                  >
                    {/* US Flag SVG */}
                    <rect width="50" height="30" fill="#ffffff"/>
                    {/* Red stripes */}
                    <g fill="#bf0a30">
                      <rect y="0" width="50" height="2.31"/>
                      <rect y="4.62" width="50" height="2.31"/>
                      <rect y="9.24" width="50" height="2.31"/>
                      <rect y="13.85" width="50" height="2.31"/>
                      <rect y="18.46" width="50" height="2.31"/>
                      <rect y="23.08" width="50" height="2.31"/>
                      <rect y="27.69" width="50" height="2.31"/>
                    </g>
                    {/* Blue canton */}
                    <rect y="0" width="20" height="16.15" fill="#002868"/>
                    {/* Stars (simplified representation) */}
                    <g fill="#ffffff">
                      <circle cx="3.5" cy="2.5" r="1.2"/>
                      <circle cx="7" cy="2.5" r="1.2"/>
                      <circle cx="10.5" cy="2.5" r="1.2"/>
                      <circle cx="14" cy="2.5" r="1.2"/>
                      <circle cx="17.5" cy="2.5" r="1.2"/>
                      <circle cx="5.25" cy="5.5" r="1.2"/>
                      <circle cx="8.75" cy="5.5" r="1.2"/>
                      <circle cx="12.25" cy="5.5" r="1.2"/>
                      <circle cx="15.75" cy="5.5" r="1.2"/>
                      <circle cx="3.5" cy="8.5" r="1.2"/>
                      <circle cx="7" cy="8.5" r="1.2"/>
                      <circle cx="10.5" cy="8.5" r="1.2"/>
                      <circle cx="14" cy="8.5" r="1.2"/>
                      <circle cx="17.5" cy="8.5" r="1.2"/>
                      <circle cx="5.25" cy="11.5" r="1.2"/>
                      <circle cx="8.75" cy="11.5" r="1.2"/>
                      <circle cx="12.25" cy="11.5" r="1.2"/>
                      <circle cx="15.75" cy="11.5" r="1.2"/>
                      <circle cx="3.5" cy="14.5" r="1.2"/>
                      <circle cx="7" cy="14.5" r="1.2"/>
                      <circle cx="10.5" cy="14.5" r="1.2"/>
                      <circle cx="14" cy="14.5" r="1.2"/>
                      <circle cx="17.5" cy="14.5" r="1.2"/>
                    </g>
                  </svg>
                </div>

                <h2 className="text-xl md:text-2xl font-medium text-dark mb-2">
                  Resident of the United States
                </h2>

                <p className="text-dark/60 text-sm md:text-base mb-8">
                  or International Visitor
                </p>

                <a
                  href="https://restnesthospitalityus.archinsurancesolutions.com/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block w-full px-8 py-4 bg-gold text-white text-sm font-medium tracking-wide uppercase rounded hover:bg-gold/90 transition-all duration-300 shadow-md hover:shadow-lg"
                >
                  Continue to US Portal
                </a>
              </div>

              {/* Canada Card */}
              <div className="bg-white rounded-lg shadow-lg p-10 text-center transition-transform duration-300 hover:-translate-y-1 hover:shadow-xl">
                {/* Canadian Flag */}
                <div className="mb-6 flex justify-center">
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 50 25"
                    className="w-24 h-12 shadow-sm rounded"
                  >
                    <rect width="50" height="25" fill="#ffffff"/>
                    <rect x="0" width="12.5" height="25" fill="#ff0000"/>
                    <rect x="37.5" width="12.5" height="25" fill="#ff0000"/>
                    {/* Maple leaf (simplified) */}
                    <g fill="#ff0000" transform="translate(25, 12.5)">
                      <path d="M0 -9 L2 -3 L8 -3 L3 1 L5 7 L0 3 L-5 7 L-3 1 L-8 -3 L-2 -3 Z"/>
                    </g>
                  </svg>
                </div>

                <h2 className="text-xl md:text-2xl font-medium text-dark mb-2">
                  Resident of Canada
                </h2>

                <p className="text-dark/60 text-sm md:text-base mb-8">
                  Canadian portal for residents
                </p>

                <a
                  href="https://restnesthospitalityca.archinsurancesolutions.com/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block w-full px-8 py-4 bg-gold text-white text-sm font-medium tracking-wide uppercase rounded hover:bg-gold/90 transition-all duration-300 shadow-md hover:shadow-lg"
                >
                  Continue to Canadian Portal
                </a>
              </div>
            </div>

            {/* Additional Info */}
            <div className="text-center mt-12">
              <p className="text-dark/60 text-sm leading-relaxed max-w-2xl mx-auto">
                By continuing to our insurance partner portal, you will be redirected to Arch Insurance Solutions, where you can select and purchase travel insurance tailored to your needs.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* WhatsApp Button */}
      <div className="flex fixed left-8 bottom-8 z-50">
        <a
          href="https://wa.me/17788584942"
          target="_blank"
          rel="noopener noreferrer"
          className="bg-[#25D366] rounded-full w-16 h-16 flex items-center justify-center shadow-lg hover:scale-110 transition-transform duration-300"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="currentColor" className="text-white">
            <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z"/>
          </svg>
        </a>
      </div>

      <Footer />
    </Layout>
  );
}
