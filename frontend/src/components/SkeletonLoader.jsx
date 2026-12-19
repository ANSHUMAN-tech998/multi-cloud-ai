// src/components/SkeletonLoader.jsx

export default function SkeletonLoader({ type = 'overview' }) {
  if (type === 'overview') {
    return (
      <div className="p-6 space-y-6 animate-pulse select-none bg-[#F3F1FA] min-h-screen">
        {/* Top Hero Skeleton */}
        <div className="bg-white border border-[#E4E0F5] rounded-xl p-5 shadow-[0_1px_3px_rgba(0,0,0,0.05)] h-28 flex items-center justify-between">
          <div className="space-y-2">
            <div className="h-4 w-40 bg-purple-100/80 rounded-md"></div>
            <div className="h-8 w-24 bg-purple-200/70 rounded-md"></div>
          </div>
          <div className="h-10 w-36 bg-purple-100/70 rounded-lg"></div>
        </div>

        {/* Cards row */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[1, 2, 3].map((i) => (
            <div key={i} className="bg-white border border-[#E4E0F5] rounded-xl p-5 h-48 flex flex-col justify-between shadow-[0_1px_3px_rgba(0,0,0,0.05)]">
              <div className="flex justify-between items-center">
                <div className="h-6 w-24 bg-purple-100/80 rounded-md"></div>
                <div className="h-5 w-16 bg-purple-100/60 rounded-full"></div>
              </div>
              <div className="space-y-2 py-4">
                <div className="h-4 w-full bg-purple-50 rounded-md"></div>
                <div className="h-4 w-5/6 bg-purple-50 rounded-md"></div>
              </div>
              <div className="flex justify-between mt-2 pt-2 border-t border-purple-50">
                <div className="h-4 w-12 bg-purple-100/70 rounded-md"></div>
                <div className="h-4 w-16 bg-purple-100/70 rounded-md"></div>
              </div>
            </div>
          ))}
        </div>

        {/* Charts row */}
        <div className="bg-white border border-[#E4E0F5] rounded-xl p-5 h-80 flex flex-col justify-between shadow-[0_1px_3px_rgba(0,0,0,0.05)]">
          <div className="flex justify-between items-center mb-4">
            <div className="h-5 w-48 bg-purple-100/80 rounded-md"></div>
            <div className="h-6 w-32 bg-purple-100/60 rounded-md"></div>
          </div>
          <div className="flex-1 bg-[#F8F6FD] border border-purple-50 rounded-lg flex items-center justify-center">
            <div className="text-purple-400 text-xs font-semibold">Simulating Cloud Connections...</div>
          </div>
        </div>
      </div>
    );
  }

  // Fallback generic skeleton for other tabs
  return (
    <div className="p-6 space-y-6 animate-pulse select-none bg-[#F3F1FA] min-h-screen">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white border border-[#E4E0F5] rounded-xl p-5 h-96 flex flex-col justify-between shadow-[0_1px_3px_rgba(0,0,0,0.05)]">
          <div className="h-6 w-32 bg-purple-100/80 rounded-md mb-4"></div>
          <div className="flex-1 bg-[#F8F6FD] rounded-lg"></div>
        </div>
        <div className="bg-white border border-[#E4E0F5] rounded-xl p-5 h-96 flex flex-col justify-between shadow-[0_1px_3px_rgba(0,0,0,0.05)]">
          <div className="h-6 w-32 bg-purple-100/80 rounded-md mb-4"></div>
          <div className="flex-1 bg-[#F8F6FD] rounded-lg"></div>
        </div>
      </div>
      <div className="bg-white border border-[#E4E0F5] rounded-xl p-5 h-64 flex flex-col shadow-[0_1px_3px_rgba(0,0,0,0.05)]">
        <div className="h-6 w-48 bg-purple-100/80 rounded-md mb-4"></div>
        <div className="flex-1 bg-[#F8F6FD] rounded-lg"></div>
      </div>
    </div>
  );
}
