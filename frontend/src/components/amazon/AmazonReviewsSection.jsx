// frontend/src/components/amazon/AmazonReviewsSection.jsx
import { useState } from 'react';
import { Star, CheckCircle2, ThumbsUp, ShieldCheck, UserCheck, MessageSquare, Terminal } from 'lucide-react';

export default function AmazonReviewsSection() {
  const [helpfulVotes, setHelpfulVotes] = useState({ 1: 42, 2: 29, 3: 56 });
  const [voted, setVoted] = useState({});

  const handleHelpful = (id) => {
    if (voted[id]) return;
    setHelpfulVotes(prev => ({ ...prev, [id]: prev[id] + 1 }));
    setVoted(prev => ({ ...prev, [id]: true }));
  };

  const reviews = [
    {
      id: 1,
      author: 'Vikram S. (Principal SRE)',
      badge: 'Verified Cloud Architect',
      rating: 5,
      title: 'Autonomous 42-second failover saved our production workload from a Mumbai network outage',
      date: 'Reviewed in India on September 22, 2026',
      verified: true,
      content: 'We tested the 6-stage cross-region failover pipeline with simulated packet loss. The system automatically validated our Singapore RDS read replica (<4ms delta), staged the container, verified HTTP 200 canary probes, and switched Route 53 DNS weights seamlessly. Zero dropped sessions.',
      helpfulCount: helpfulVotes[1]
    },
    {
      id: 2,
      author: 'Sarah Jenkins (VP of Infrastructure)',
      badge: 'Verified Enterprise User',
      rating: 5,
      title: 'The zero-subscription model is a breath of fresh air compared to legacy DR vendors',
      date: 'Reviewed in Singapore on September 15, 2026',
      verified: true,
      content: 'Most disaster recovery tools charge thousands of dollars per month in recurring subscription fees just to sit idle. Multi-Cloud AI gives us autonomous ML failure prediction and cross-region execution on 100% pay-as-you-go AWS infrastructure. No license keys, no contracts.',
      helpfulCount: helpfulVotes[2]
    },
    {
      id: 3,
      author: 'Alexandre Roy (DevOps Lead)',
      badge: 'Verified Telemetry Auditor',
      rating: 5,
      title: 'XGBoost 80% decision gate flagged memory degradation 14 minutes before outage',
      date: 'Reviewed in Global Cloud Hub on September 8, 2026',
      verified: true,
      content: 'The real-time telemetry streaming into the XGBoost v1.0.0 model detected an anomalous heap memory growth vector and latency spike. The advisory popped up right in our alerts cart with 1-click mitigation. Truly proactive reliability engineering.',
      helpfulCount: helpfulVotes[3]
    }
  ];

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 select-none border-t border-[#2d3b4e]">
      
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* Left (4 cols): Customer Review Summary */}
        <div className="lg:col-span-4 space-y-4">
          <h2 className="text-xl font-bold text-white">
            Customer Reviews &amp; Operational Reports
          </h2>

          {/* Average Rating */}
          <div className="flex items-center gap-3">
            <div className="flex items-center text-[#ff9900]">
              {[...Array(5)].map((_, i) => (
                <Star key={i} size={20} className="fill-[#ff9900]" />
              ))}
            </div>
            <span className="text-xl font-bold text-white">4.95 out of 5</span>
          </div>
          <p className="text-xs text-slate-400">1,420 global enterprise verification runs</p>

          {/* Star Distribution Bars */}
          <div className="space-y-2 text-xs">
            {[
              { star: 5, pct: 95 },
              { star: 4, pct: 4 },
              { star: 3, pct: 1 },
              { star: 2, pct: 0 },
              { star: 1, pct: 0 }
            ].map(row => (
              <div key={row.star} className="flex items-center gap-2">
                <span className="text-[#007185] hover:text-[#febd69] cursor-pointer w-12 shrink-0">
                  {row.star} star
                </span>
                <div className="flex-1 h-4 bg-[#131921] rounded-full overflow-hidden border border-[#2d3b4e]">
                  <div 
                    className="h-full bg-[#ff9900] rounded-full"
                    style={{ width: `${row.pct}%` }}
                  />
                </div>
                <span className="w-8 text-right font-mono text-slate-400">{row.pct}%</span>
              </div>
            ))}
          </div>

          {/* Review By Feature */}
          <div className="pt-4 border-t border-[#2d3b4e] space-y-2">
            <h3 className="text-xs font-bold uppercase text-slate-300 font-mono">
              By Feature Rating
            </h3>
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between items-center text-slate-300">
                <span>Zero Downtime Failover</span>
                <span className="text-[#ff9900] font-bold">5.0 ★</span>
              </div>
              <div className="flex justify-between items-center text-slate-300">
                <span>Database Sync Integrity</span>
                <span className="text-[#ff9900] font-bold">4.9 ★</span>
              </div>
              <div className="flex justify-between items-center text-slate-300">
                <span>AI Risk Prediction Accuracy</span>
                <span className="text-[#ff9900] font-bold">4.8 ★</span>
              </div>
              <div className="flex justify-between items-center text-slate-300">
                <span>Zero-Subscription Value</span>
                <span className="text-[#ff9900] font-bold">5.0 ★</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right (8 cols): Verified Reviews List */}
        <div className="lg:col-span-8 space-y-6">
          <div className="flex items-center justify-between border-b border-[#2d3b4e] pb-3">
            <h3 className="text-base font-bold text-white">
              Top Reviews from Cloud Engineers &amp; Reliability Ops
            </h3>
            <span className="text-xs text-slate-400 font-mono">
              Verified Telemetry Audit Logs
            </span>
          </div>

          <div className="space-y-6">
            {reviews.map(rev => (
              <div key={rev.id} className="space-y-2 text-xs border-b border-[#2d3b4e]/60 pb-5">
                
                {/* User Info */}
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-full bg-[#232f3e] border border-[#3a4553] flex items-center justify-center text-slate-300 font-bold text-xs">
                    {rev.author[0]}
                  </div>
                  <span className="font-bold text-white text-xs">{rev.author}</span>
                  <span className="text-[10px] px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 font-mono font-bold flex items-center gap-1">
                    <UserCheck size={11} /> {rev.badge}
                  </span>
                </div>

                {/* Rating & Title */}
                <div className="flex items-center gap-2">
                  <div className="flex items-center text-[#ff9900]">
                    {[...Array(rev.rating)].map((_, i) => (
                      <Star key={i} size={13} className="fill-[#ff9900]" />
                    ))}
                  </div>
                  <h4 className="font-bold text-white text-xs sm:text-sm">
                    {rev.title}
                  </h4>
                </div>

                {/* Date */}
                <p className="text-[11px] text-slate-400">
                  {rev.date}
                </p>

                {/* Verified Purchase / Run */}
                {rev.verified && (
                  <p className="text-[#e47911] font-bold text-[11px] flex items-center gap-1">
                    <CheckCircle2 size={12} className="text-[#ff9900]" />
                    Verified Multi-Cloud Telemetry Execution
                  </p>
                )}

                {/* Review Body */}
                <p className="text-slate-300 text-xs sm:text-sm leading-relaxed">
                  {rev.content}
                </p>

                {/* Helpful Button Bar */}
                <div className="flex items-center gap-3 pt-2">
                  <span className="text-[11px] text-slate-400">
                    {rev.helpfulCount} people found this helpful
                  </span>
                  <button
                    onClick={() => handleHelpful(rev.id)}
                    className={`btn-amazon-dark text-xs py-1 px-3 ${voted[rev.id] ? 'bg-emerald-600/30 text-emerald-300 border-emerald-500/40' : ''}`}
                  >
                    <ThumbsUp size={12} />
                    <span>{voted[rev.id] ? 'Helpful (Voted)' : 'Helpful'}</span>
                  </button>
                  <button className="text-[11px] text-slate-500 hover:text-slate-300">
                    Report
                  </button>
                </div>

              </div>
            ))}
          </div>

        </div>

      </div>

    </section>
  );
}
