import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import Layout from '../layouts/Layout';
import Header from '../components/Header';
import Footer from '../components/Footer';

export default function LodgingRouter() {
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  return (
    <Layout
      title="Select Your Region | RestNest"
      description="Find your perfect RestNest property. Search luxury vacation rentals by location, amenities, and preferences across British Columbia's premier destinations."
      canonicalUrl="https://restnest.ca/lodging-router"
      noindex={true}
    >
      <Header transparent={false} />

      <main className="min-h-[80vh] flex items-center justify-center bg-gray-50 py-16">
        <div className="container mx-auto px-4 max-w-4xl mt-5 md:mt-16">
          <div className="text-center mb-12">
            <h1 className="text-3xl md:text-4xl lg:text-5xl font-light mb-4 tracking-wider">
              Let's Get Started!
            </h1>
            <div className="h-px w-16 bg-gold mx-auto my-6"></div>
            <p className="text-lg text-dark/70 max-w-xl mx-auto">
              Select your country of residence to continue to our insurance partner portal.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mt-10">
            {/* US / International Option */}
            <a
              href="https://restnesthospitalityus.archinsurancesolutions.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="block"
            >
              <div className="bg-white hover:shadow-lg transition-all duration-300 rounded overflow-hidden h-full flex flex-col">
                <div className="p-8 flex-grow flex flex-col items-center justify-center">
                  <div className="w-24 h-24 mb-6 flex items-center justify-center">
                    <img
                      src="https://upload.wikimedia.org/wikipedia/commons/a/a9/Flag_of_the_United_States_%28DoS_ECA_Color_Standard%29.svg"
                      alt="United States Flag"
                      loading="lazy"
                    />
                  </div>
                  <h3 className="text-2xl font-light mb-3 text-center">Resident of the United States</h3>
                  <p className="text-dark/60 text-center mb-6">or International Visitor</p>
                  <div className="py-3 px-6 bg-gold text-white inline-block rounded-full hover:bg-gold/90 transition-colors">
                    Continue to US Portal
                  </div>
                </div>
              </div>
            </a>

            {/* Canadian Option */}
            <a
              href="https://restnesthospitalityca.archinsurancesolutions.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="block"
            >
              <div className="bg-white hover:shadow-lg transition-all duration-300 rounded overflow-hidden h-full flex flex-col">
                <div className="p-8 flex-grow flex flex-col items-center justify-center">
                  <div className="w-24 h-24 mb-6 flex items-center justify-center">
                    <img
                      src="https://upload.wikimedia.org/wikipedia/commons/d/d9/Flag_of_Canada_%28Pantone%29.svg"
                      alt="Canadian Flag"
                      loading="lazy"
                    />
                  </div>
                  <h3 className="text-2xl font-light mb-3 text-center">Resident of Canada</h3>
                  <p className="text-dark/60 text-center mb-6">Canadian portal for residents</p>
                  <div className="py-3 px-6 bg-gold text-white inline-block rounded-full hover:bg-gold/90 transition-colors">
                    Continue to Canadian Portal
                  </div>
                </div>
              </div>
            </a>
          </div>

          {/* Legal Disclaimers */}
          <div className="bg-gray-50 p-8 md:p-10 mb-12 text-sm text-dark/60 leading-relaxed">
            <h3 className="text-lg font-medium text-dark mb-4">Important Information</h3>

            <p className="mb-4">
              <strong>Canadian Residents:</strong> Insurance benefits under the travel protection plan is underwritten by Arch Insurance Canada, Ltd. The information provided is only a brief description of the important features of the travel protection plan. Any description, summary or highlights of coverage on this website or a brochure are for general informational purposes only. It is not a contract of insurance. The terms and conditions of the insurance benefits plan, including restrictions, limitations and exclusions, are set forth in the insurance policy issued. The policy is subject to the laws of the jurisdiction in which the policy is delivered. Coverage may not be available in all provinces or certain terms may be different if required by provincial law.
            </p>

            <p>
              <strong>US Residents:</strong> The Arch Insurance Solutions mark is used by Arch Insurance Company and owned by its parent company, Arch Capital Group (U.S.). Insurance coverages are underwritten by Arch Insurance Company, NAIC #11150, under certain policy series, including LTP 2013 and amendments thereto. Certain terms, conditions, restrictions and exclusions apply and coverages may vary in certain states. In the event of any conflict between your policy terms and coverage descriptions on this website, the terms and conditions of your policy shall govern.
            </p>
          </div>

          <div className="text-center">
            <Link to="/travel-insurance" className="inline-flex items-center text-dark group">
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-5 h-5 mr-2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" />
              </svg>
              <span className="group-hover:text-gold transition-colors">RETURN TO TRAVEL INSURANCE INFORMATION</span>
            </Link>
          </div>
        </div>
      </main>

      <Footer />
    </Layout>
  );
}
