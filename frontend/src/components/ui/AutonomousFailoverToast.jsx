import { useState, useEffect } from 'react';
import { Bot, ArrowRight, X, RefreshCw } from 'lucide-react';

export default function AutonomousFailoverToast({ 
  migration, 
  currentCloud, 
  onNavigateToMigration 
}) {
  const { isMigrating, sourceCloud, targetCloud, elapsedTime, progress } = migration || {};
  const [isDismissed, setIsDismissed] = useState(false);
  const [wasMigrating, setWasMigrating] = useState(false);

  // When a migration starts, reset dismissal and make visible
  useEffect(() => {
    if (isMigrating && !wasMigrating) {
      setIsDismissed(false);
      setWasMigrating(true);
    } else if (!isMigrating && wasMigrating) {
      setWasMigrating(false);
    }
  }, [isMigrating, wasMigrating]);

  if (!isMigrating || isDismissed) return null;

  return (
    <aside 
      aria-label="Autonomous Migration Alert"
      className="fixed bottom-5 right-5 z-50 max-w-sm w-full bg-white border border-[#E4E0F5] rounded-xl p-4 shadow-[0_10px_30px_rgba(147,51,234,0.18)] transition-all duration-300 animate-slide-up"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-lg bg-purple-600 text-white flex items-center justify-center shrink-0 shadow-sm shadow-purple-500/25">
            <Bot size={18} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-ping"></span>
              <h4 className="text-xs font-bold uppercase tracking-wider text-purple-700">
                Autonomous Failover In Progress
              </h4>
            </div>
            <p className="text-xs font-semibold text-slate-800 mt-0.5">
              Workloads migrating: <span className="text-purple-700 font-bold">{sourceCloud || currentCloud}</span> &rarr; <span className="text-purple-700 font-bold">{targetCloud}</span>
            </p>
          </div>
        </div>

        <button
          onClick={() => setIsDismissed(true)}
          className="text-slate-400 hover:text-slate-600 p-1 rounded-md transition-colors"
          title="Dismiss notification"
        >
          <X size={14} />
        </button>
      </div>

      <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
        <div className="flex items-center gap-1.5 text-slate-500 font-mono text-[11px]">
          <RefreshCw size={11} className="animate-spin text-purple-600" />
          <span>Elapsed: {elapsedTime}s</span>
        </div>

        <button
          onClick={onNavigateToMigration}
          className="text-xs font-bold text-purple-600 hover:text-purple-700 flex items-center gap-1 transition-transform group"
        >
          <span>Open Migration View</span>
          <ArrowRight size={13} className="group-hover:translate-x-0.5 transition-transform" />
        </button>
      </div>
    </aside>
  );
}
