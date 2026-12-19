// frontend/src/components/panels/FutureScopePanel.jsx
import { 
  Compass, 
  Cloud, 
  ArrowRight, 
  Layers, 
  Cpu, 
  Database, 
  ShieldCheck, 
  Sparkles, 
  Lock, 
  Workflow, 
  CheckCircle2,
  GitBranch
} from 'lucide-react';

export default function FutureScopePanel() {
  const futureArchitectures = [
    {
      id: 'aws-to-gcp',
      title: 'AWS → Google Cloud Platform (GCP)',
      tag: 'Heterogeneous Compute',
      tagColor: 'bg-blue-500/10 text-blue-400 border-blue-500/30',
      description: 'Cross-cloud container failover between Amazon EKS (Elastic Kubernetes Service) and Google GKE (Google Kubernetes Engine).',
      points: [
        'Real-time object storage sync from Amazon S3 to Google Cloud Storage (GCS)',
        'Container image replication via multi-cloud Docker registry',
        'Anthos / Istio service mesh for unified cross-cloud ingress routing'
      ]
    },
    {
      id: 'aws-to-azure',
      title: 'AWS → Microsoft Azure',
      tag: 'Enterprise Redundancy',
      tagColor: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/30',
      description: 'Cross-provider disaster recovery bridging AWS VPC to Microsoft Azure VNet with Global Traffic Manager routing.',
      points: [
        'Heterogeneous DB replication from PostgreSQL RDS to Azure Cosmos/Flexible Server',
        'Azure Front Door / Traffic Manager dynamic DNS weighted steering',
        'Cross-cloud IAM role federation via OIDC & Terraform orchestration'
      ]
    },
    {
      id: 'multicloud-failover',
      title: 'Autonomous Multi-Cloud AI Failover',
      tag: 'Self-Healing AI',
      tagColor: 'bg-purple-500/10 text-purple-400 border-purple-500/30',
      description: 'AI-driven cost & latency arbitrage across AWS, Azure, and GCP simultaneously to achieve 99.999% global uptime.',
      points: [
        'Multi-agent reinforcement learning for predictive zero-downtime failover',
        'Carbon-aware and spot-pricing arbitrage engine across 3 hyper-scalers',
        'Unified telemetry lake ingesting CloudWatch, Azure Monitor & GCP Cloud Ops'
      ]
    }
  ];

  return (
    <div className="p-5 sm:p-7 max-w-7xl mx-auto space-y-8 select-none">
      
      {/* 1. Header with Phase 2 Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-2 border-b border-[#1E293B]">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-purple-500/10 text-purple-400 border border-purple-500/20">
              <Compass size={20} />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-bold text-slate-100 font-mono tracking-tight">
                  Future Scope — Phase 2 Multi-Cloud
                </h1>
                <span className="text-[10px] font-bold font-mono px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/40 uppercase">
                  Roadmap / Planned
                </span>
              </div>
              <p className="text-xs text-slate-400 font-mono mt-0.5">
                Heterogeneous cloud-to-cloud workload migration &amp; autonomous failover
              </p>
            </div>
          </div>
        </div>

        {/* Phase Badge */}
        <div className="flex items-center gap-2 text-xs font-mono">
          <span className="text-slate-400">Architecture Stage:</span>
          <span className="px-2.5 py-1 rounded bg-[#111827] text-purple-300 border border-[#223049] font-bold">
            Phase 2 Design
          </span>
        </div>
      </div>

      {/* 2. Critical Presentation Notice Banner */}
      <div className="bg-purple-950/30 border-2 border-purple-500/40 rounded-2xl p-5 shadow-xl relative overflow-hidden">
        <div className="flex items-start gap-3.5">
          <div className="p-2.5 rounded-xl bg-purple-500/20 text-purple-300 border border-purple-500/40 shrink-0">
            <Lock size={20} />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-slate-100 font-mono">
              Phase 2 Scope Notice • Planned Future Work
            </h3>
            <p className="text-xs text-slate-300 font-mono leading-relaxed">
              Phase 2 will extend the current same-cloud cross-region migration architecture to support migration across different cloud providers. 
              The architectures detailed below represent planned enhancements for future iterations and are <strong>not part of the current Phase 1 demo implementation</strong>.
            </p>
          </div>
        </div>
      </div>

      {/* 3. Architecture Evolution Comparison (Phase 1 vs Phase 2) */}
      <div className="bg-[#111827]/90 border border-[#223049] rounded-2xl p-6 shadow-xl space-y-4">
        <div className="border-b border-[#1C273D] pb-3">
          <h2 className="text-sm font-bold text-slate-100 font-mono flex items-center gap-2">
            <GitBranch size={16} className="text-amber-400" />
            Architectural Evolution: Phase 1 vs Phase 2
          </h2>
          <p className="text-[11px] text-slate-400 font-mono">
            How the current single-cloud foundation scales to multi-cloud resilience
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          
          {/* Phase 1 Current Box */}
          <div className="bg-[#161F30] border-2 border-amber-500/40 rounded-xl p-5 shadow-lg space-y-3">
            <div className="flex items-center justify-between">
              <span className="px-2.5 py-0.5 rounded text-xs font-bold font-mono bg-amber-500/10 text-amber-400 border border-amber-500/30 uppercase">
                Phase 1 — CURRENT / DEMO SCOPE
              </span>
              <span className="text-[10px] font-mono text-emerald-400 font-bold">✓ Implemented</span>
            </div>

            <h4 className="text-base font-bold text-slate-100 font-mono">
              Same Cloud, Cross-Region Migration
            </h4>

            {/* Visual Representation */}
            <div className="bg-[#0B0F17] rounded-lg p-3.5 border border-[#223049] flex items-center justify-between font-mono text-xs">
              <div className="text-center">
                <span className="text-[10px] text-slate-400 block">PRIMARY</span>
                <strong className="text-amber-400">AWS Mumbai</strong>
                <span className="text-[10px] text-slate-400 block">(ap-south-1)</span>
              </div>
              <div className="flex flex-col items-center px-2">
                <span className="text-[10px] text-slate-400">Replication</span>
                <ArrowRight size={16} className="text-amber-400 my-0.5" />
              </div>
              <div className="text-center">
                <span className="text-[10px] text-slate-400 block">REPLICA</span>
                <strong className="text-cyan-400">AWS Singapore</strong>
                <span className="text-[10px] text-slate-400 block">(ap-southeast-1)</span>
              </div>
            </div>

            <p className="text-[11px] text-slate-400 font-mono leading-relaxed">
              Demonstrates complete automated failure prediction, read-replica synchronization, and DNS traffic steering within the AWS ecosystem.
            </p>
          </div>

          {/* Phase 2 Future Box */}
          <div className="bg-[#161F30] border-2 border-purple-500/40 rounded-xl p-5 shadow-lg space-y-3">
            <div className="flex items-center justify-between">
              <span className="px-2.5 py-0.5 rounded text-xs font-bold font-mono bg-purple-500/10 text-purple-300 border border-purple-500/30 uppercase">
                Phase 2 — FUTURE SCOPE ONLY
              </span>
              <span className="text-[10px] font-mono text-purple-400 font-bold">Planned</span>
            </div>

            <h4 className="text-base font-bold text-slate-100 font-mono">
              Heterogeneous Multi-Cloud Migration
            </h4>

            {/* Visual Representation */}
            <div className="bg-[#0B0F17] rounded-lg p-3.5 border border-[#223049] flex items-center justify-between font-mono text-xs">
              <div className="text-center">
                <span className="text-[10px] text-slate-400 block">SOURCE</span>
                <strong className="text-amber-400">AWS Cloud</strong>
                <span className="text-[10px] text-slate-400 block">(EC2 / EKS)</span>
              </div>
              <div className="flex flex-col items-center px-2">
                <span className="text-[10px] text-purple-400">Multi-Cloud Mesh</span>
                <ArrowRight size={16} className="text-purple-400 my-0.5" />
              </div>
              <div className="text-center">
                <span className="text-[10px] text-slate-400 block">TARGET</span>
                <strong className="text-blue-400">GCP / Azure</strong>
                <span className="text-[10px] text-slate-400 block">(GKE / AKS)</span>
              </div>
            </div>

            <p className="text-[11px] text-slate-400 font-mono leading-relaxed">
              Extends pipeline to cross-provider container orchestration, storage bridging, and vendor-agnostic failover across hyper-scalers.
            </p>
          </div>

        </div>
      </div>

      {/* 4. Three Future Direction Deep Dives */}
      <div className="space-y-4">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-300 font-mono flex items-center gap-2">
          <Sparkles size={14} className="text-purple-400" />
          Planned Multi-Cloud Target Vectors
        </h2>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {futureArchitectures.map(arch => (
            <div 
              key={arch.id}
              className="bg-[#111827]/90 border border-[#223049] rounded-xl p-5 shadow-lg space-y-3.5 relative flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold font-mono uppercase border ${arch.tagColor}`}>
                    {arch.tag}
                  </span>
                  <span className="text-[10px] font-mono text-slate-400">Design Spec</span>
                </div>

                <h3 className="text-sm font-bold text-slate-100 font-mono">
                  {arch.title}
                </h3>

                <p className="text-xs text-slate-300 font-mono mt-2 leading-relaxed">
                  {arch.description}
                </p>
              </div>

              <div className="bg-[#0B0F17] rounded-lg p-3 border border-[#223049] space-y-2 text-[11px] font-mono">
                {arch.points.map((pt, i) => (
                  <div key={i} className="flex items-start gap-2 text-slate-400">
                    <span className="text-purple-400 mt-0.5">•</span>
                    <span>{pt}</span>
                  </div>
                ))}
              </div>

              <div className="pt-2 border-t border-[#1C273D] text-[10px] font-mono text-slate-400 flex items-center justify-between">
                <span>Status: In Architectural Design</span>
                <span className="text-purple-400">Phase 2 Target</span>
              </div>
            </div>
          ))}
        </div>
      </div>

    </div>
  );
}
