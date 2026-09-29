import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import { Suspense } from 'react';
import { SEOProvider } from './contexts/SEOContext';
import { PageLoader } from './components/ui/PageLoader';
import { PageTracker } from './hooks/usePageTracker';
import MetaPixelTracker from './components/MetaPixelTracker';

// Direct imports for all pages (no lazy loading)
import Home from './pages/Home';
import Properties from './pages/Properties';
import PropertyPage from './pages/PropertyPage';
import About from './pages/About';
import Contact from './pages/Contact';
import Journey from './pages/Journey';
import CollectiveRentals from './pages/CollectiveRentals';
import Management from './pages/Management';
import FAQ from './pages/FAQ';
import BookingPolicy from './pages/BookingPolicy';
import PrivacyPolicy from './pages/PrivacyPolicy';
import Terms from './pages/Terms';
import TravelInsurance from './pages/TravelInsurance';
import GetTravelInsurance from './pages/GetTravelInsurance';
import Experiences from './pages/Experiences';
import ExperienceDetail from './pages/ExperienceDetail';
import Blog from './pages/Blog';
import BlogPost from './pages/BlogPost';
import Property404 from './pages/Property404';
import LodgingRouter from './pages/LodgingRouter';
import BookingConfirmation from './pages/BookingConfirmation';

function App() {
  return (
    <HelmetProvider>
      <Router>
        <MetaPixelTracker />
        <SEOProvider>
          <PageTracker>
            <Suspense fallback={<PageLoader />}>
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/about" element={<About />} />
                <Route path="/contact" element={<Contact />} />
                <Route path="/journey" element={<Journey />} />
                <Route path="/collective-rentals" element={<CollectiveRentals />} />
                <Route path="/management" element={<Management />} />
                <Route path="/faq" element={<FAQ />} />
                <Route path="/booking-policy" element={<BookingPolicy />} />
                <Route path="/privacy-policy" element={<PrivacyPolicy />} />
                <Route path="/terms" element={<Terms />} />
                <Route path="/travel-insurance" element={<TravelInsurance />} />
                <Route path="/get-travel-insurance" element={<GetTravelInsurance />} />
                <Route path="/properties" element={<Properties />} />
                <Route path="/properties/:slug" element={<PropertyPage />} />
                <Route path="/experiences" element={<Experiences />} />
                <Route path="/experiences/:slug" element={<ExperienceDetail />} />
                <Route path="/blog" element={<Blog />} />
                <Route path="/blog/:slug" element={<BlogPost />} />
                <Route path="/properties/404" element={<Property404 />} />
                <Route path="/lodging-router" element={<LodgingRouter />} />
                <Route path="/booking/confirmation" element={<BookingConfirmation />} />
              </Routes>
            </Suspense>
          </PageTracker>
        </SEOProvider>
      </Router>
    </HelmetProvider>
  );
}

export default App;
