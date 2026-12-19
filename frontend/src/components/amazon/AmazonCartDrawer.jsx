// frontend/src/components/amazon/AmazonCartDrawer.jsx
import { useState } from 'react';
import { 
  X, 
  ShoppingCart, 
  Trash2, 
  CheckCircle2, 
  ShieldCheck, 
  Play, 
  Zap, 
  AlertTriangle, 
  Clock, 
  Server,
  ArrowRight
} from 'lucide-react';

export default function AmazonCartDrawer({
  isOpen,
  onClose,
  alerts = [],
  onTriggerMigration,
  isMigrating,
  onNavigateTab
}) {
  const [cartAlerts, setCartAlerts] = useState(
    alerts && alerts.length > 0 ? alerts : [
      {
        id: 1,
        alert_type: 'LATENCY_SPIKE',
        severity: 'WARNING',
        description: 'Ingress packet latency spiked above 45ms baseline on AWS Mumbai (ap-south-1)',
        detected_at: new Date(Date.now() - 15 * 60000).toISOString()
      },
      {
        id: 2,
        alert_type: 'PREDICTED_RISK',
        severity: 'WARNING',
        description: 'ML Failure probability elevated to 48.68% (Decision Gate: 80%)',
        detected_at: new Date(Date.now() - 5 * 60000).toISOString()
      }
    ]
  );

  if (!isOpen) return null;

  const handleRemoveItem = (id) => {
    setCartAlerts(prev => prev.filter(item => item.id !== id));
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden select-none font-sans">
      
      {/* Dark Backdrop */}
      <div 
        onClick={onClose}
        className="absolute inset-0 bg-black/70 backdrop-blur-xs transition-opacity"
      />

      {/* Slide-over Panel (Right) */}
      <div className="fixed inset-y-0 right-0 max-w-full flex pl-10">
        <div className="w-screen max-w-md bg-[#1a222f] border-l border-[#2d3b4e] shadow-2xl flex flex-col justify-between">
          
          {/* Header */}
          <div className="p-4 bg-[#131921] border-b border-[#2d3b4e] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShoppingCart size={20} className="text-[#ff9900]" />
              <h2 className="text-base font-bold text-white">
                Active Alerts &amp; Incident Cart
              </h2>
              <span className="text-xs px-2 py-0.5 rounded-full bg-[#f08804] text-[#131921] font-bold">
                {cartAlerts.length}
              </span>
            </div>

            <button
              onClick={onClose}
              className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-[#232f3e]"
            >
              <X size={20} />
            </button>
          </div>

          {/* Cart Content */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            
            {/* Subtotal & Checkout Card */}
            <div className="bg-[#131921] p-4 rounded-lg border border-[#2d3b4e] space-y-3">
              <div className="flex items-baseline justify-between">
                <span className="text-xs text-slate-300">Subtotal ({cartAlerts.length} incidents):</span>
                <span className="text-xl font-bold text-white font-mono">$0.00</span>
              </div>
              <p className="text-[11px] text-emerald-400 font-semibold flex items-center gap-1">
                <ShieldCheck size={13} />
                <span>100% Zero-Subscription Pay-As-You-Go</span>
              </p>

              <button
                onClick={() => {
                  onTriggerMigration();
                  onClose();
                }}
                disabled={isMigrating || cartAlerts.length === 0}
                className="w-full btn-amazon-primary font-bold py-2.5 text-sm shadow-md"
              >
                <Play size={14} className={isMigrating ? 'animate-spin' : 'fill-black'} />
                <span>{isMigrating ? 'Executing Failover...' : 'Proceed to 1-Click Failover'}</span>
              </button>
            </div>

            {/* Cart Items List */}
            <div className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 font-mono">
                Items in Incident Cart:
              </h3>

              {cartAlerts.length === 0 ? (
                <div className="p-8 text-center bg-[#131921] rounded-lg border border-[#2d3b4e] text-slate-400 space-y-2">
                  <CheckCircle2 size={32} className="mx-auto text-emerald-400" />
                  <p className="text-sm font-bold text-white">Your Incident Cart is Empty</p>
                  <p className="text-xs">No unresolved failure alerts or risk triggers currently pending.</p>
                </div>
              ) : (
                cartAlerts.map(item => (
                  <div 
                    key={item.id}
                    className="bg-[#131921] p-3.5 rounded-lg border border-[#2d3b4e] space-y-2 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-0.5">
                        <span className={`text-[10px] font-bold px-1.5 py-0.2 rounded uppercase ${
                          item.severity === 'CRITICAL' ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30' :
                          'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                        }`}>
                          {item.severity || 'WARNING'} • {item.alert_type?.replace(/_/g, ' ') || 'SYSTEM ALERT'}
                        </span>
                        <h4 className="font-bold text-white text-xs sm:text-sm mt-1">
                          {item.description}
                        </h4>
                      </div>
                      <span className="font-bold text-white font-mono shrink-0">$0.00</span>
                    </div>

                    <div className="text-[11px] text-slate-400 flex items-center justify-between pt-1">
                      <span className="text-[#007600] font-semibold">In Stock (Actionable)</span>
                      <span>{new Date(item.detected_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                    </div>

                    {/* Item Actions */}
                    <div className="pt-2 border-t border-[#2d3b4e] flex items-center justify-between">
                      <button
                        onClick={() => {
                          onNavigateTab('migration');
                          onClose();
                        }}
                        className="text-xs font-semibold text-[#007185] hover:text-[#febd69] hover:underline"
                      >
                        Inspect in Pipeline &rarr;
                      </button>

                      <button
                        onClick={() => handleRemoveItem(item.id)}
                        className="text-slate-400 hover:text-rose-400 p-1 rounded"
                        title="Dismiss alert"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

          </div>

          {/* Footer Banner */}
          <div className="p-4 bg-[#131921] border-t border-[#2d3b4e] text-xs text-slate-400 space-y-2">
            <div className="flex items-center gap-1.5 text-slate-300 font-semibold">
              <ShieldCheck size={14} className="text-emerald-400" />
              <span>Amazon-Style Zero Subscription Model</span>
            </div>
            <p className="text-[11px] leading-tight">
              Pay only for the exact compute seconds consumed during failover tests. No recurring fees or Prime tiers.
            </p>
          </div>

        </div>
      </div>

    </div>
  );
}
