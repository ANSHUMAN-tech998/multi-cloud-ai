import { useState } from 'react';
import { HelpCircle } from 'lucide-react';

const DEFINITIONS = {
  SLO: 'Service Level Objective: Target reliability & performance threshold (e.g. latency < 100ms) maintained across clusters.',
  canary: 'Canary Validation: Routing a small 2-5% slice of live requests to verify error rates before total cutover.',
  headroom: 'Cluster Headroom: Spare CPU and memory capacity available on the target node to absorb migrated workloads without throttling.',
  dns_weight: 'DNS Weight: Traffic routing distribution ratio configured at the edge to transition user requests seamlessly without downtime.',
  'dns weight': 'DNS Weight: Traffic routing distribution ratio configured at the edge to transition user requests seamlessly without downtime.'
};

export default function InfoTooltip({ 
  term = null, 
  text = null, 
  children = null, 
  position = 'top' 
}) {
  const [isVisible, setIsVisible] = useState(false);

  const tooltipContent = text || (term && DEFINITIONS[term.toLowerCase()]) || (term && DEFINITIONS[term]) || 'Telemetry Diagnostic Signal';

  const positionClasses = {
    top: 'bottom-full left-1/2 -translate-x-1/2 mb-2',
    bottom: 'top-full left-1/2 -translate-x-1/2 mt-2',
    left: 'right-full top-1/2 -translate-y-1/2 mr-2',
    right: 'left-full top-1/2 -translate-y-1/2 ml-2'
  }[position] || 'bottom-full left-1/2 -translate-x-1/2 mb-2';

  return (
    <span 
      className="relative inline-flex items-center group cursor-help select-none"
      onMouseEnter={() => setIsVisible(true)}
      onMouseLeave={() => setIsVisible(false)}
      onFocus={() => setIsVisible(true)}
      onBlur={() => setIsVisible(false)}
      tabIndex={0}
      role="tooltip"
      aria-label={tooltipContent}
    >
      {children ? (
        <span className="border-b border-dotted border-purple-400 hover:border-purple-600 transition-colors">
          {children}
        </span>
      ) : (
        <span className="inline-flex items-center justify-center h-3.5 w-3.5 rounded-full bg-purple-50 hover:bg-purple-100 text-purple-600 border border-purple-200 text-[10px] font-bold transition-all ml-1 shrink-0">
          ?
        </span>
      )}

      {/* Tooltip Bubble */}
      {isVisible && (
        <span className={`absolute ${positionClasses} z-50 w-56 sm:w-64 p-2.5 bg-white text-slate-700 text-[11px] font-medium leading-snug rounded-lg border border-[#E4E0F5] shadow-[0_6px_20px_rgba(147,51,234,0.14)] pointer-events-none animate-fadeIn transition-all`}>
          <span className="text-purple-700 font-bold uppercase tracking-wider text-[10px] block mb-0.5">
            {term ? term.toUpperCase() : 'Operational Term'}
          </span>
          {tooltipContent}
        </span>
      )}
    </span>
  );
}
