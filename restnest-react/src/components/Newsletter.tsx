import { useState, type FormEvent } from 'react';

interface NewsletterProps {
  title?: string;
  description?: string;
  buttonText?: string;
  showDivider?: boolean;
  animationEnabled?: boolean;
  source?: string;
}

export default function Newsletter({
  title = 'Stay informed about our new properties',
  description = "Subscribe to receive exclusive offers and updates on new luxury rentals before they're publicly listed.",
  buttonText = 'SUBSCRIBE',
  showDivider = false,
  animationEnabled = false,
  source = 'website'
}: NewsletterProps) {
  const [email, setEmail] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [response, setResponse] = useState<{ message: string; isSuccess: boolean } | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (!email) {
      setResponse({ message: 'Please enter your email address', isSuccess: false });
      return;
    }

    setIsSubmitting(true);
    setResponse(null);

    try {
      const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
      const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

      if (!supabaseUrl || !supabaseAnonKey) {
        throw new Error('Missing Supabase configuration');
      }

      const res = await fetch(`${supabaseUrl}/rest/v1/subscribers`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: supabaseAnonKey,
          Authorization: `Bearer ${supabaseAnonKey}`,
          Prefer: 'return=minimal'
        },
        body: JSON.stringify({
          email: email,
          source: source,
          status: 'active'
        })
      });

      if (res.ok) {
        setEmail('');
        setResponse({ message: 'Thank you for subscribing!', isSuccess: true });
        setTimeout(() => setResponse(null), 5000);
      } else {
        const errorText = await res.text();
        console.error('Subscription error:', errorText);
        setResponse({ message: 'Failed to subscribe. Please try again.', isSuccess: false });
      }
    } catch (error) {
      console.error('Error submitting form:', error);
      setResponse({ message: 'An error occurred. Please try again later.', isSuccess: false });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section className="py-24 bg-gray-50">
      <div className="container mx-auto px-8">
        <div className="max-w-2xl mx-auto text-center">
          <h2 className={`text-3xl md:text-4xl font-light mb-6 ${animationEnabled ? 'reveal-text' : ''}`}>{title}</h2>

          {showDivider && <div className="h-px w-16 bg-gold mx-auto mb-8"></div>}

          <p className={`text-dark/70 mb-8 ${animationEnabled ? 'fadeIn' : ''}`}>{description}</p>

          <form
            onSubmit={handleSubmit}
            className={`flex flex-col md:flex-row gap-4 ${animationEnabled ? 'fadeIn' : ''}`}
            style={animationEnabled ? { transitionDelay: '0.2s' } : {}}
          >
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Your email address"
              className="flex-1 border border-dark/20 p-4 focus:outline-none focus:border-gold transition-colors"
              required
            />
            <button
              type="submit"
              disabled={isSubmitting}
              className="bg-gold text-white px-8 py-4 transition-all duration-300 hover:bg-opacity-90 disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <svg
                    className="animate-spin -ml-1 mr-2 h-4 w-4 text-white inline-block"
                    xmlns="http://www.w3.org/2000/svg"
                    fill="none"
                    viewBox="0 0 24 24"
                  >
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                    ></path>
                  </svg>
                  Subscribing...
                </>
              ) : (
                buttonText
              )}
            </button>
          </form>

          <p
            className={`text-dark/50 text-sm mt-4 ${animationEnabled ? 'fadeIn' : ''}`}
            style={animationEnabled ? { transitionDelay: '0.3s' } : {}}
          >
            We respect your privacy and will never share your information.
          </p>

          {/* Success/Error messages */}
          {response && (
            <div className="mt-4">
              <div
                className={`p-3 rounded ${
                  response.isSuccess ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
                }`}
              >
                {response.message}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
