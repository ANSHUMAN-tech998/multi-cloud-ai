// frontend/src/components/amazon/AmazonZeroSubModal.jsx
import { X, ShieldCheck, CheckCircle2, DollarSign, Lock, Cloud, Zap, ArrowRight } from 'lucide-react';

export default function AmazonZeroSubModal({ isOpen, onClose }) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-4 select-none font-sans">
      
      {/* Backdrop */}
      <div 
        onClick={onClose}
        className="fixed inset-0 bg-black/80 backdrop-blur-sm transition-opacity"
      />

      {/* Modal Dialog */}
      <div className="relative bg-[#1a222f] border border-[#2d3b4e] rounded-xl shadow-2xl max-w-2xl w-full p-6 space-y-6 text-slate-100 z-10 my-8">
        
        {/* Header */}
        <div className="flex items-start justify-between border-b border-[#2d3b4e] pb-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400">
              <ShieldCheck size={24} />
            </div>
            <div>
              <h2 className="text-xl font-bold text-white">
                Zero-Subscription Architecture
              </h2>
              <p className="text-xs text-emerald-400 font-mono font-medium">
                100% Pay-As-You-Go • No Monthly Licenses • No Prime Lock-in
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-[#232f3e]"
          >
            <X size={20} />
          </button>
        </div>

        {/* Core Pillars */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          
          <div className="p-3.5 rounded-lg bg-[#131921] border border-[#2d3b4e] space-y-1.5">
            <div className="flex items-center gap-2 text-amber-400 font-bold text-xs font-mono">
              <DollarSign size={15} />
              <span>Zero Monthly Fees</span>
            </div>
            <p className="text-xs text-slate-300">
              Unlike legacy DR solutions that charge recurring monthly fees, Multi-Cloud AI has no subscription model.
            </p>
          </div>

          <div className="p-3.5 rounded-lg bg-[#131921] border border-[#2d3b4e] space-y-1.5">
            <div className="flex items-center gap-2 text-cyan-400 font-bold text-xs font-mono">
              <Cloud size={15} />
              <span>Direct Cloud Billing</span>
            </div>
            <p className="text-xs text-slate-300">
              All infrastructure runs on your native AWS account (Mumbai &amp; Singapore). You only pay AWS per second of compute.
            </p>
          </div>

          <div className="p-3.5 rounded-lg bg-[#131921] border border-[#2d3b4e] space-y-1.5">
            <div className="flex items-center gap-2 text-purple-400 font-bold text-xs font-mono">
              <Zap size={15} />
              <span>All AI Features Included</span>
            </div>
            <p className="text-xs text-slate-300">
              XGBoost ML failure prediction, 80% decision gate, and 6-stage automated pipeline are fully unlocked.
            </p>
          </div>

          <div className="p-3.5 rounded-lg bg-[#131921] border border-[#2d3b4e] space-y-1.5">
            <div className="flex items-center gap-2 text-emerald-400 font-bold text-xs font-mono">
              <Lock size={15} />
              <span>Open &amp; Sovereign</span>
            </div>
            <p className="text-xs text-slate-300">
              Full sovereignty over code, telemetry streams, and Terraform configurations with zero vendor lock-in.
            </p>
          </div>

        </div>

        {/* Comparison Table */}
        <div className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 font-mono">
            Model Comparison:
          </h3>
          <div className="overflow-x-auto rounded-lg border border-[#2d3b4e] bg-[#131921]">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#232f3e] text-slate-300 font-mono">
                <tr>
                  <th className="p-2.5">Feature</th>
                  <th className="p-2.5 text-slate-400">Legacy DR SaaS</th>
                  <th className="p-2.5 text-amber-400 font-bold">Multi-Cloud AI (Zero-Sub)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2d3b4e] text-slate-300">
                <tr>
                  <td className="p-2.5 font-medium">Monthly Subscription</td>
                  <td className="p-2.5 text-rose-400 line-through">$3,500 / month</td>
                  <td className="p-2.5 text-emerald-400 font-bold font-mono">$0.00 (Zero Subscription)</td>
                </tr>
                <tr>
                  <td className="p-2.5 font-medium">ML Anomaly Detection</td>
                  <td className="p-2.5 text-slate-400">Enterprise Add-on ($$$)</td>
                  <td className="p-2.5 text-emerald-400 font-bold font-mono">Included (XGBoost v1.0)</td>
                </tr>
                <tr>
                  <td className="p-2.5 font-medium">Contract Lock-in</td>
                  <td className="p-2.5 text-rose-400">12–36 Months Required</td>
                  <td className="p-2.5 text-emerald-400 font-bold font-mono">0 Days (Pure On-Demand)</td>
                </tr>
                <tr>
                  <td className="p-2.5 font-medium">Infrastructure Control</td>
                  <td className="p-2.5 text-slate-400">Proprietary Black Box</td>
                  <td className="p-2.5 text-emerald-400 font-bold font-mono">100% Native AWS/IaC</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Footer Button */}
        <div className="pt-2 flex justify-end">
          <button
            onClick={onClose}
            className="btn-amazon-primary font-bold px-6 py-2.5 text-xs shadow-md"
          >
            <span>Acknowledge &amp; Continue to Console</span>
          </button>
        </div>

      </div>

    </div>
  );
}
