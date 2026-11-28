function SkeletonBlock({
  className = '',
}: {
  className?: string
}) {
  return <div className={`animate-pulse bg-gray-200 rounded-md ${className}`.trim()} />
}

function PropertyCardSkeleton() {
  return (
    <div className="bg-white overflow-hidden shadow-sm border border-dark/10">
      <SkeletonBlock className="h-[200px] sm:h-[220px] md:h-[240px] rounded-none" />
      <div className="p-4">
        <SkeletonBlock className="h-6 w-3/4 mb-3" />
        <SkeletonBlock className="h-4 w-1/2 mb-4" />

        <div className="border-t border-dark/10 pt-3 mt-3">
          <div className="grid grid-cols-3 gap-2 mb-3">
            <div className="flex flex-col items-center">
              <SkeletonBlock className="h-5 w-5 mb-2 rounded-full" />
              <SkeletonBlock className="h-3 w-8 mb-1" />
              <SkeletonBlock className="h-3 w-10" />
            </div>
            <div className="flex flex-col items-center border-x border-dark/10">
              <SkeletonBlock className="h-5 w-5 mb-2 rounded-full" />
              <SkeletonBlock className="h-3 w-8 mb-1" />
              <SkeletonBlock className="h-3 w-10" />
            </div>
            <div className="flex flex-col items-center">
              <SkeletonBlock className="h-5 w-5 mb-2 rounded-full" />
              <SkeletonBlock className="h-3 w-8 mb-1" />
              <SkeletonBlock className="h-3 w-10" />
            </div>
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-dark/10">
            <SkeletonBlock className="h-3 w-10" />
            <SkeletonBlock className="h-5 w-24" />
          </div>
        </div>
      </div>
    </div>
  )
}

function ExperienceCardSkeleton() {
  return (
    <div className="bg-white shadow-lg p-6 md:p-8">
      <SkeletonBlock className="h-12 w-12 rounded-full mb-4" />
      <SkeletonBlock className="h-6 w-2/3 mb-3" />
      <SkeletonBlock className="h-4 w-full mb-2" />
      <SkeletonBlock className="h-4 w-5/6" />
    </div>
  )
}

export default function Loading() {
  return (
    <main className="bg-white">
      <section className="h-screen w-full relative flex items-center justify-center bg-gray-100">
        <div className="absolute inset-0">
          <SkeletonBlock className="h-full w-full rounded-none" />
        </div>

        <div className="absolute inset-0 flex flex-col items-center justify-center px-4">
          <SkeletonBlock className="h-12 md:h-16 lg:h-24 w-[80%] max-w-5xl mb-6" />
          <SkeletonBlock className="h-px w-24 mb-8 bg-gray-300 rounded-none" />
          <SkeletonBlock className="h-5 md:h-6 w-[70%] max-w-2xl" />
        </div>

        <div className="absolute bottom-12 left-0 right-0 flex justify-center">
          <div className="flex flex-col items-center">
            <SkeletonBlock className="h-3 w-16 mb-4" />
            <SkeletonBlock className="w-12 h-12 rounded-full" />
          </div>
        </div>
      </section>

      <section className="py-16 md:py-32 bg-white">
        <div className="container mx-auto px-4 md:px-8">
          <SkeletonBlock className="h-10 md:h-12 w-72 mb-3" />
          <SkeletonBlock className="h-px w-16 mb-8 md:mb-16 bg-gray-300 rounded-none" />
        </div>

        <div className="container mx-auto px-4 md:px-8">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 md:gap-8">
            {Array.from({ length: 4 }).map((_, index) => (
              <PropertyCardSkeleton key={index} />
            ))}
          </div>
        </div>

        <div className="container mx-auto px-4 md:px-8 mt-12">
          <div className="flex items-center">
            <SkeletonBlock className="h-4 w-48 mr-4" />
            <SkeletonBlock className="h-px w-12 bg-gray-300 rounded-none" />
          </div>
        </div>
      </section>

      <section className="py-16 md:py-32 bg-gray-50">
        <div className="container mx-auto px-4 md:px-8">
          <div className="flex flex-col items-center">
            <SkeletonBlock className="h-10 md:h-12 w-56 mb-3" />
            <SkeletonBlock className="h-px w-16 mb-8 md:mb-16 bg-gray-300 rounded-none" />
            <SkeletonBlock className="h-5 w-full max-w-2xl mb-2" />
            <SkeletonBlock className="h-5 w-[85%] max-w-xl mb-12" />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
            <SkeletonBlock className="h-[400px] lg:h-[500px] rounded-none" />
            <SkeletonBlock className="h-[400px] lg:h-[500px] rounded-none" />
          </div>
        </div>
      </section>

      <section className="py-16 md:py-32 bg-white overflow-hidden">
        <div className="container mx-auto px-4 md:px-8">
          <div className="max-w-3xl mx-auto text-center mb-16">
            <SkeletonBlock className="h-10 md:h-12 w-72 mx-auto mb-4" />
            <SkeletonBlock className="h-px w-16 mx-auto mb-6 bg-gray-300 rounded-none" />
            <SkeletonBlock className="h-5 w-full max-w-xl mx-auto" />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-center">
            <div className="space-y-6 md:space-y-12 order-2 lg:order-1">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
                <ExperienceCardSkeleton />
                <ExperienceCardSkeleton />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
                <ExperienceCardSkeleton />
                <ExperienceCardSkeleton />
              </div>
              <div className="flex items-center mt-8">
                <SkeletonBlock className="h-4 w-52 mr-4" />
                <SkeletonBlock className="h-px w-12 bg-gray-300 rounded-none" />
              </div>
            </div>

            <div className="relative order-1 lg:order-2">
              <SkeletonBlock className="h-[400px] md:h-[600px] lg:h-[700px] rounded-none" />
              <SkeletonBlock className="absolute -bottom-4 -left-4 w-24 h-24 md:w-32 md:h-32 rounded-none" />
            </div>
          </div>
        </div>
      </section>

      <section className="py-16 md:py-32 bg-gray-50">
        <div className="container mx-auto px-4 md:px-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-12 md:gap-16 items-center">
            <div>
              <SkeletonBlock className="h-10 md:h-12 w-64 mb-3" />
              <SkeletonBlock className="h-px w-16 mb-8 bg-gray-300 rounded-none" />

              <div className="space-y-8">
                {Array.from({ length: 3 }).map((_, index) => (
                  <div key={index} className="border-l-2 border-gray-300 pl-6">
                    <SkeletonBlock className="h-6 w-40 mb-2" />
                    <SkeletonBlock className="h-4 w-full mb-2" />
                    <SkeletonBlock className="h-4 w-5/6" />
                  </div>
                ))}
              </div>
            </div>

            <div className="relative h-[500px] md:h-[600px]">
              <SkeletonBlock className="h-full w-full rounded-none" />
              <SkeletonBlock className="absolute -bottom-8 -right-8 w-48 h-48 rounded-none" />
            </div>
          </div>
        </div>
      </section>

      <section className="relative py-24 min-h-[70vh] md:min-h-screen bg-gray-100">
        <div className="absolute inset-0">
          <SkeletonBlock className="h-full w-full rounded-none" />
        </div>

        <div className="relative flex items-center justify-center min-h-[50vh] md:min-h-[70vh] px-4 md:px-8">
          <div className="text-center w-full max-w-4xl">
            <SkeletonBlock className="h-10 md:h-14 lg:h-16 w-full mb-4" />
            <SkeletonBlock className="h-10 md:h-14 lg:h-16 w-5/6 mx-auto mb-8" />
            <SkeletonBlock className="h-12 w-64 mx-auto rounded-none" />
          </div>
        </div>
      </section>
    </main>
  )
}
