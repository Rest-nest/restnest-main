import { getPageMetadata } from '@/lib/seo'

export async function generateMetadata() {
  return getPageMetadata('/get-travel-insurance', {
    title: 'Get Travel Insurance | RestNest Luxury Properties',
    description:
      'Select your country of residence to access travel insurance options for your RestNest vacation rental. Protect your trip with comprehensive coverage.',
    keywords:
      'get travel insurance, travel insurance quote, buy travel insurance, trip insurance, RestNest insurance',
  })
}

export default function GetTravelInsurancePage() {
  return (
    <main className="min-h-screen">
      <section className="min-h-[80vh] flex items-center justify-center bg-gray-50 py-20">
        <div className="container mx-auto px-4 md:px-8">
          <div className="max-w-4xl mx-auto">
            <div className="text-center mb-16">
              <h1 className="text-4xl md:text-5xl lg:text-6xl font-light mb-6 text-dark leading-tight">
                Let&apos;s Get Started!
              </h1>

              <div className="h-px w-24 bg-gold mx-auto mb-8"></div>

              <p className="text-dark/80 text-lg md:text-xl max-w-2xl mx-auto leading-relaxed">
                Select your country of residence to continue to our insurance partner portal.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 max-w-3xl mx-auto">
              <div className="bg-white rounded-lg shadow-lg p-10 text-center transition-transform duration-300 hover:-translate-y-1 hover:shadow-xl">
                <div className="mb-6 flex justify-center">
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 50 30"
                    className="w-24 h-14 shadow-sm rounded"
                  >
                    <rect width="50" height="30" fill="#ffffff" />
                    <g fill="#bf0a30">
                      <rect y="0" width="50" height="2.31" />
                      <rect y="4.62" width="50" height="2.31" />
                      <rect y="9.24" width="50" height="2.31" />
                      <rect y="13.85" width="50" height="2.31" />
                      <rect y="18.46" width="50" height="2.31" />
                      <rect y="23.08" width="50" height="2.31" />
                      <rect y="27.69" width="50" height="2.31" />
                    </g>
                    <rect y="0" width="20" height="16.15" fill="#002868" />
                    <g fill="#ffffff">
                      <circle cx="3.5" cy="2.5" r="1.2" />
                      <circle cx="7" cy="2.5" r="1.2" />
                      <circle cx="10.5" cy="2.5" r="1.2" />
                      <circle cx="14" cy="2.5" r="1.2" />
                      <circle cx="17.5" cy="2.5" r="1.2" />
                      <circle cx="5.25" cy="5.5" r="1.2" />
                      <circle cx="8.75" cy="5.5" r="1.2" />
                      <circle cx="12.25" cy="5.5" r="1.2" />
                      <circle cx="15.75" cy="5.5" r="1.2" />
                      <circle cx="3.5" cy="8.5" r="1.2" />
                      <circle cx="7" cy="8.5" r="1.2" />
                      <circle cx="10.5" cy="8.5" r="1.2" />
                      <circle cx="14" cy="8.5" r="1.2" />
                      <circle cx="17.5" cy="8.5" r="1.2" />
                      <circle cx="5.25" cy="11.5" r="1.2" />
                      <circle cx="8.75" cy="11.5" r="1.2" />
                      <circle cx="12.25" cy="11.5" r="1.2" />
                      <circle cx="15.75" cy="11.5" r="1.2" />
                      <circle cx="3.5" cy="14.5" r="1.2" />
                      <circle cx="7" cy="14.5" r="1.2" />
                      <circle cx="10.5" cy="14.5" r="1.2" />
                      <circle cx="14" cy="14.5" r="1.2" />
                      <circle cx="17.5" cy="14.5" r="1.2" />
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

              <div className="bg-white rounded-lg shadow-lg p-10 text-center transition-transform duration-300 hover:-translate-y-1 hover:shadow-xl">
                <div className="mb-6 flex justify-center">
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 50 25"
                    className="w-24 h-12 shadow-sm rounded"
                  >
                    <rect width="50" height="25" fill="#ffffff" />
                    <rect x="0" width="12.5" height="25" fill="#ff0000" />
                    <rect x="37.5" width="12.5" height="25" fill="#ff0000" />
                    <g fill="#ff0000" transform="translate(25, 12.5)">
                      <path d="M0 -9 L2 -3 L8 -3 L3 1 L5 7 L0 3 L-5 7 L-3 1 L-8 -3 L-2 -3 Z" />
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

            <div className="text-center mt-12">
              <p className="text-dark/60 text-sm leading-relaxed max-w-2xl mx-auto">
                By continuing to our insurance partner portal, you will be redirected to Arch Insurance Solutions, where you can select and purchase travel insurance tailored to your needs.
              </p>
            </div>
          </div>
        </div>
      </section>
    </main>
  )
}
