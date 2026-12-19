// frontend/src/components/amazon/AmazonLogo.jsx
import React from 'react';
import { Cloud, Cpu } from 'lucide-react';

export default function AmazonLogo({ size = 'md', onClick }) {
  const isSmall = size === 'sm';
  const isLarge = size === 'lg';

  return (
    <div 
      onClick={onClick}
      className="flex items-center gap-2.5 cursor-pointer select-none group focus:outline-none rounded-lg px-2 py-1 transition-all hover:bg-white/5"
      title="Multi-Cloud AI Console"
    >
      {/* High-Tech Cloud AI Icon */}
      <div className="relative flex items-center justify-center">
        <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#ff9900] via-[#f08804] to-[#e67a00] p-1.5 shadow-md shadow-amber-500/20 flex items-center justify-center text-slate-950 transform group-hover:scale-105 transition-transform">
          <Cloud size={18} className="stroke-[2.5]" />
        </div>
        <div className="absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full bg-[#131921] border border-amber-400/60 flex items-center justify-center">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
        </div>
      </div>

      {/* Typography */}
      <div className="flex flex-col leading-none">
        <div className="flex items-center gap-1">
          <span className={`font-extrabold tracking-tight text-white ${isSmall ? 'text-sm' : isLarge ? 'text-2xl' : 'text-base sm:text-lg'}`}>
            Multi-Cloud
          </span>
          <span className={`font-black tracking-wider px-1.5 py-0.5 rounded bg-gradient-to-r from-[#ff9900] to-[#febd69] text-slate-950 shadow-sm ${isSmall ? 'text-[10px]' : isLarge ? 'text-sm' : 'text-xs'}`}>
            AI
          </span>
        </div>
        <span className="text-[10px] font-medium text-slate-400 tracking-wider mt-0.5 font-mono">
          Cloud Console
        </span>
      </div>
    </div>
  );
}

