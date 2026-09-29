export function PageLoader() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-white">
      <div className="flex flex-col items-center gap-4">
        {/* Animated logo/loader */}
        <div className="relative w-16 h-16">
          <div className="absolute inset-0 border-4 border-gold/20 rounded-full"></div>
          <div className="absolute inset-0 border-4 border-transparent border-t-gold rounded-full animate-spin"></div>
        </div>
        <p className="text-gray-600 text-sm animate-pulse">Loading...</p>
      </div>
    </div>
  );
}
