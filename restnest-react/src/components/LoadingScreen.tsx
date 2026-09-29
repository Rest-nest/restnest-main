import { useEffect, useState } from 'react';

export default function LoadingScreen() {
  // Check if we should show loading screen immediately
  const shouldShowInitially = !sessionStorage.getItem('initialLoadComplete');

  const [isLoaded, setIsLoaded] = useState(!shouldShowInitially);
  const [animateIn, setAnimateIn] = useState(false);
  const [shouldRender, setShouldRender] = useState(shouldShowInitially);

  useEffect(() => {
    // Only show loading screen on initial page load
    const hasLoaded = sessionStorage.getItem('initialLoadComplete');

    if (hasLoaded) {
      // Skip loading screen on internal navigation - already handled by initial state
      return;
    } else {
      // First time visit - show loading screen
      // Hide header during loading
      document.body.classList.add('loading-active');
      sessionStorage.setItem('initialLoadComplete', 'true');

      // Preload critical images
      const criticalImages = [
        '/hero.avif'
      ];

      Promise.all(
        criticalImages.map((src) => {
          return new Promise((resolve) => {
            const img = new Image();
            img.src = src;
            img.onload = resolve;
            img.onerror = resolve; // Continue even if there's an error
          });
        })
      ).then(() => {
        // Start animations once images are loaded
        setTimeout(() => {
          setAnimateIn(true);

          // Hide loading screen after animations
          setTimeout(() => {
            setIsLoaded(true);
            // Show header when loading completes
            document.body.classList.remove('loading-active');

            // Remove from DOM after transition completes
            setTimeout(() => {
              setShouldRender(false);
            }, 1200);
          }, 3000);
        }, 100);
      });
    }
  }, []);

  if (!shouldRender) return null;

  return (
    <div
      id="loading-screen"
      className={`fixed inset-0 flex flex-col items-center justify-center bg-dark z-[9999] transition-opacity duration-[1200ms] ${
        isLoaded ? 'opacity-0 invisible pointer-events-none' : 'opacity-100 visible pointer-events-auto'
      }`}
      style={{
        backgroundImage:
          "url(\"data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' fill-rule='evenodd'%3E%3Cg fill='%23ac9576' fill-opacity='0.05'%3E%3Cpath d='M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E\")",
        backgroundPosition: '0 0'
      }}
    >
      <div
        className={`loading-animation w-[120px] h-[2px] bg-white/[0.08] relative overflow-hidden transition-opacity duration-800 delay-[400ms] ${
          animateIn ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <div className="gold-bar absolute top-0 left-0 h-full w-[30%] bg-gradient-to-r from-[#8c7248] via-[#ac9576] to-[#d4bc86] shadow-[0_0_8px_rgba(172,149,118,0.5)] animate-[loadingAnimation_1.2s_infinite_cubic-bezier(0.4,0.0,0.2,1)]" />
      </div>

      <style>{`
        @keyframes loadingAnimation {
          0% {
            left: -30%;
          }
          100% {
            left: 100%;
          }
        }
      `}</style>
    </div>
  );
}
