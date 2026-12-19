// frontend/src/components/amazon/AmazonFooter.jsx
import { Globe, ShieldCheck, ArrowUp } from 'lucide-react';
import AmazonLogo from './AmazonLogo';

export default function AmazonFooter({
  onNavigateTab,
  onOpenZeroSubModal,
  backendStatus
}) {
  const scrollToTop = () => {
    window.scrollTo({
      top: 0,
      behavior: 'smooth'
    });
  };

  return (
    <footer className="w-full select-none font-sans text-white text-xs mt-12">
      
      {/* 1. "Back to Top" Clickable Bar */}
      <button
        onClick={scrollToTop}
        className="w-full bg-[#37475a] hover:bg-[#485769] py-3.5 text-center text-xs font-semibold text-white transition-colors cursor-pointer flex items-center justify-center gap-1.5"
      >
        <ArrowUp size={14} />
        <span>Back to top</span>
      </button>

      {/* 2. 4-Column Main Footer Links (#232f3e) */}
      <div className="bg-[#232f3e] px-6 sm:px-12 py-10 border-b border-[#3a4553]">
        <div className="max-w-7xl mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
          
          {/* Col 1: Get to Know Us */}
          <div className="space-y-3">
            <h4 className="font-bold text-sm text-white font-mono">
              Get to Know Multi-Cloud AI
            </h4>
            <ul className="space-y-2 text-slate-300">
              <li>
                <button onClick={() => onNavigateTab('dashboard')} className="hover:underline text-left">
                  Autonomous Failure Prediction
                </button>
              </li>
              <li>
                <button onClick={onOpenZeroSubModal} className="hover:underline text-left text-emerald-400 font-semibold flex items-center gap-1">
                  <ShieldCheck size={12} /> Zero-Subscription Policy
                </button>
              </li>
              <li>
                <button onClick={() => onNavigateTab('predictions-alerts')} className="hover:underline text-left">
                  XGBoost v1.0.0 ML Research
                </button>
              </li>
              <li>
                <button onClick={() => onNavigateTab('migration')} className="hover:underline text-left">
                  6-Stage Zero-Downtime SOP
                </button>
              </li>
              <li>
                <span className="text-slate-400">Phase 1: AWS Cross-Region</span>
              </li>
            </ul>
          </div>

          {/* Col 2: Cloud Infrastructure */}
          <div className="space-y-3">
            <h4 className="font-bold text-sm text-white font-mono">
              Cloud Infrastructure
            </h4>
            <ul className="space-y-2 text-slate-300">
              <li>
                <button onClick={() => onNavigateTab('metrics')} className="hover:underline text-left">
                  AWS Mumbai (ap-south-1 Primary)
                </button>
              </li>
              <li>
                <button onClick={() => onNavigateTab('migration')} className="hover:underline text-left">
                  AWS Singapore (ap-southeast-1 Target)
                </button>
              </li>
              <li>
                <button onClick={() => onNavigateTab('future-scope')} className="hover:underline text-left">
                  Google Cloud Platform (Phase 2)
                </button>
              </li>
              <li>
                <button onClick={() => onNavigateTab('future-scope')} className="hover:underline text-left">
                  Microsoft Azure (Phase 2)
                </button>
              </li>
              <li>
                <span className="text-slate-400">Heterogeneous Multi-Cloud Mesh</span>
              </li>
            </ul>
          </div>

          {/* Col 3: Telemetry & Reliability */}
          <div className="space-y-3">
            <h4 className="font-bold text-sm text-white font-mono">
              Telemetry &amp; Reliability
            </h4>
            <ul className="space-y-2 text-slate-300">
              <li>
                <button onClick={() => onNavigateTab('metrics')} className="hover:underline text-left">
                  Live CloudWatch Telemetry
                </button>
              </li>
              <li>
                <button onClick={() => onNavigateTab('migration')} className="hover:underline text-left">
                  PostgreSQL 15 Multi-AZ Replica
                </button>
              </li>
              <li>
                <button onClick={() => onNavigateTab('predictions-alerts')} className="hover:underline text-left">
                  80.00% Operational Gate Threshold
                </button>
              </li>
              <li>
                <button onClick={() => onNavigateTab('deals')} className="hover:underline text-left">
                  Incident Triage &amp; Alert Cart
                </button>
              </li>
              <li>
                <span className="text-slate-400">Canary Health Probes (HTTP 200)</span>
              </li>
            </ul>
          </div>

          {/* Col 4: Help, Security & Status */}
          <div className="space-y-3">
            <h4 className="font-bold text-sm text-white font-mono">
              Help, Security &amp; Specs
            </h4>
            <ul className="space-y-2 text-slate-300">
              <li>
                <div className="flex items-center gap-1.5 font-mono">
                  <span>Backend API (:8000):</span>
                  <span className={backendStatus?.connected ? 'text-emerald-400 font-bold' : 'text-amber-400'}>
                    {backendStatus?.connected ? 'Connected' : 'Demo Mode'}
                  </span>
                </div>
              </li>
              <li>
                <button onClick={onOpenZeroSubModal} className="hover:underline text-left">
                  Pay-As-You-Go Transparency
                </button>
              </li>
              <li>
                <button onClick={() => onNavigateTab('future-scope')} className="hover:underline text-left">
                  Terraform IaC Blueprints
                </button>
              </li>
              <li>
                <button onClick={() => onNavigateTab('migration')} className="hover:underline text-left">
                  Automated 1-Click Rollback
                </button>
              </li>
              <li>
                <span className="text-slate-400 font-mono">SLA: 99.999% Resilience</span>
              </li>
            </ul>
          </div>

        </div>
      </div>

      {/* 3. Mid Strip: Logo, Language & Zero Sub Badge (#131921) */}
      <div className="bg-[#131921] py-6 px-4 border-b border-[#2d3b4e] flex flex-wrap items-center justify-center gap-4 sm:gap-6">
        <AmazonLogo size="sm" onClick={() => onNavigateTab('dashboard')} />

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 px-3 py-1 rounded border border-[#3a4553] text-slate-300 text-xs">
            <Globe size={13} />
            <span>English</span>
          </div>

          <div className="flex items-center gap-1.5 px-3 py-1 rounded border border-[#3a4553] text-slate-300 text-xs">
            <span>🇮🇳 India (ap-south-1)</span>
          </div>

          <button
            onClick={onOpenZeroSubModal}
            className="flex items-center gap-1.5 px-3 py-1 rounded border border-emerald-500/40 bg-emerald-500/10 text-emerald-300 text-xs font-bold hover:bg-emerald-500/20"
          >
            <ShieldCheck size={13} className="text-emerald-400" />
            <span>Zero Subscription</span>
          </button>
        </div>
      </div>

      {/* 4. Bottom Services Grid & Copyright (#131921) */}
      <div className="bg-[#131921] py-8 px-4 text-center">
        <div className="max-w-4xl mx-auto grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 text-left mb-6 text-[11px]">
          <div>
            <span className="font-bold text-slate-200 block">Amazon EC2</span>
            <span className="text-slate-400 text-[10px]">Compute Fleet</span>
          </div>
          <div>
            <span className="font-bold text-slate-200 block">CloudWatch</span>
            <span className="text-slate-400 text-[10px]">Telemetry Stream</span>
          </div>
          <div>
            <span className="font-bold text-slate-200 block">Route 53</span>
            <span className="text-slate-400 text-[10px]">DNS Traffic Steering</span>
          </div>
          <div>
            <span className="font-bold text-slate-200 block">XGBoost ML</span>
            <span className="text-slate-400 text-[10px]">Failure Risk Model</span>
          </div>
          <div>
            <span className="font-bold text-slate-200 block">Aurora PostgreSQL</span>
            <span className="text-slate-400 text-[10px]">Zero Replica Lag</span>
          </div>
          <div>
            <span className="font-bold text-slate-200 block">Phase 2 Multi-Cloud</span>
            <span className="text-slate-400 text-[10px]">GCP &amp; Azure Mesh</span>
          </div>
        </div>

        <div className="space-y-1 text-[11px] text-slate-400">
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button onClick={onOpenZeroSubModal} className="hover:underline">Zero Subscription Model</button>
            <span>•</span>
            <button onClick={() => onNavigateTab('migration')} className="hover:underline">Failover Conditions of Use</button>
            <span>•</span>
            <button onClick={() => onNavigateTab('metrics')} className="hover:underline">Telemetry Privacy Notice</button>
            <span>•</span>
            <button onClick={() => onNavigateTab('future-scope')} className="hover:underline">Multi-Cloud Open Standards</button>
          </div>
          <p className="text-[10px] text-slate-500 font-mono pt-2">
            © 2026 Multi-Cloud AI Platform. Open Pay-As-You-Go Architecture. Amazon layout theme demonstration.
          </p>
        </div>
      </div>

    </footer>
  );
}
