import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import Layout from '../layouts/Layout';
import Header from '../components/Header';
import Footer from '../components/Footer';

export default function Property404() {
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  return (
    <Layout
      title="Property Not Found | RestNest Luxury Properties"
      description="The property you're looking for doesn't exist or may have been removed."
      noindex={true}
      nofollow={true}
    >
      <Header transparent={false} />

      <div className="container mx-auto px-4 md:px-8 py-24 md:py-32 text-center">
        <h1 className="text-3xl md:text-4xl lg:text-5xl font-light mb-6">Property Not Found</h1>
        <p className="text-lg text-dark/70 mb-8">
          The property you're looking for doesn't exist or may have been removed.
        </p>
        <Link
          to="/properties"
          className="inline-block px-8 md:px-12 py-3 md:py-4 bg-gold text-white hover:bg-opacity-90 transition-all duration-300"
        >
          View All Properties
        </Link>
      </div>

      <Footer />
    </Layout>
  );
}
