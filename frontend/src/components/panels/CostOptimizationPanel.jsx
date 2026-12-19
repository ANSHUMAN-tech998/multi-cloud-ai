import { 
  ResponsiveContainer, 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  Legend 
} from 'recharts';
import { 
  TrendingDown, 
  AlertCircle, 
  PiggyBank, 
  CheckCircle2, 
  Database, 
  Cpu, 
  HardDrive 
} from 'lucide-react';
import MetricCard from '../ui/MetricCard';
import AnimatedNumber from '../ui/AnimatedNumber';

export default function CostOptimizationPanel({ data, onApplyRecommendation }) {
  const { costOptimizations, currentCloud, clouds, summary } = data;
  const { recommendations = [] } = costOptimizations;

  const totalCurrentCost = summary.totalCost;
  
  const activeSavings = recommendations
    .filter(rec => rec.applied)
    .reduce((sum, rec) => sum + rec.savings, 0);
  
  const potentialSavings = recommendations
    .filter(rec => !rec.applied)
    .reduce((sum, rec) => sum + rec.savings, 0);

  // Prepare projection chart data comparing all 3 clouds
  const chartData = [
    {
      name: 'AWS',
      'Current Cost': currentCloud === 'AWS' ? totalCurrentCost : clouds.AWS.cost,
      'Optimized Target': clouds.AWS.costOptimized
    },
    {
      name: 'Azure',
      'Current Cost': currentCloud === 'Azure' ? totalCurrentCost : clouds.Azure.cost,
      'Optimized Target': clouds.Azure.costOptimized
    },
    {
      name: 'GCP',
      'Current Cost': currentCloud === 'GCP' ? totalCurrentCost : clouds.GCP.cost,
      'Optimized Target': clouds.GCP.costOptimized
    }
  ];

  const getCloudBadgeColor = (cloud) => {
    switch (cloud) {
      case 'AWS': return 'text-orange-700 bg-orange-50 border-orange-200';
      case 'Azure': return 'text-blue-700 bg-blue-50 border-blue-200';
      case 'GCP': return 'text-rose-700 bg-rose-50 border-rose-200';
      default: return 'text-slate-700 bg-slate-100 border-slate-200';
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-8 select-none w-full">
      {/* Spend Optimization KPI Bar */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <MetricCard
          title="Current Daily Spend"
          value={`₹${totalCurrentCost.toLocaleString('en-IN')}`}
          secondary={`Active Primary Host: ${currentCloud} Cluster`}
          icon={PiggyBank}
          iconColor="text-purple-600"
        />

        <MetricCard
          title="Simulated Applied Savings"
          value={`+₹${activeSavings.toLocaleString('en-IN')} / d`}
          secondary="From active simulated policies"
          icon={TrendingDown}
          iconColor="text-emerald-600"
          trend={activeSavings > 0 ? 'Applied' : null}
          trendType="positive"
        />

        <MetricCard
          title="Unrealized Potential"
          value={`₹${potentialSavings.toLocaleString('en-IN')} / d`}
          secondary="Rightsizing & Idle Storage"
          icon={AlertCircle}
          iconColor="text-amber-600"
          trend="Actionable"
          trendType="warning"
        />
      </div>

      {/* Main Graph vs Recommendation split (12 Columns) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Cost Comparison Bar Chart */}
        <div className="bg-white border border-[#E4E0F5] rounded-xl p-5 lg:col-span-7 flex flex-col justify-between shadow-[0_1px_3px_rgba(0,0,0,0.05)] hover:shadow-[0_6px_16px_rgba(147,51,234,0.08)] transition-all duration-200">
          <div>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 tracking-wide">
                Cross-Cloud Spend vs. Optimization Projections
              </h3>
              <span className="text-[11px] font-mono text-purple-700 bg-purple-50 border border-purple-200 px-2.5 py-1 rounded shadow-xs">
                Grounded in 14-Day Audit
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Comparing daily operational costs across AWS (24 VMs), Azure (16 VMs), and GCP (10 VMs).
            </p>
          </div>

          <div className="h-72 w-full mt-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 15, left: -5, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="name" stroke="#94a3b8" style={{ fontSize: 11 }} tickLine={false} />
                <YAxis stroke="#94a3b8" style={{ fontSize: 11 }} tickLine={false} />
                <Tooltip 
                  contentStyle={{ 
                    backgroundColor: '#ffffff', 
                    borderColor: '#E4E0F5', 
                    borderRadius: '8px',
                    boxShadow: '0 4px 16px rgba(147, 51, 234, 0.1)'
                  }}
                  itemStyle={{ fontSize: 12 }}
                  formatter={(value) => [`₹${value.toLocaleString('en-IN')}`]}
                />
                <Legend wrapperStyle={{ fontSize: 12, color: '#64748b' }} />
                <Bar dataKey="Current Cost" fill="#9333ea" radius={[4, 4, 0, 0]} name="Current Spend (₹)" />
                <Bar dataKey="Optimized Target" fill="#10b981" radius={[4, 4, 0, 0]} name="Optimized Target (₹)" />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>Primary Host: {currentCloud}</span>
            <span className="font-mono text-slate-700 font-medium">Catalog Rate: ₹35/hr per general-purpose VM</span>
          </div>
        </div>

        {/* Recommendations list grounded in dataset */}
        <div className="bg-white border border-[#E4E0F5] rounded-xl p-5 lg:col-span-5 flex flex-col justify-between shadow-[0_1px_3px_rgba(0,0,0,0.05)] hover:shadow-[0_6px_16px_rgba(147,51,234,0.08)] transition-all duration-200">
          <div>
            <div className="flex items-center justify-between mb-3.5">
              <div>
                <h3 className="text-sm font-bold text-slate-900 tracking-wide">
                  FinOps Recommendations ({currentCloud})
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Audited against 1,008,000 reference telemetry samples.
                </p>
              </div>
              <span className="text-xs font-mono font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded shadow-xs">
                {recommendations.length} Verified
              </span>
            </div>
            
            <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
              {recommendations.map((rec) => (
                <div 
                  key={rec.id}
                  className={`p-3.5 rounded-lg border transition-all duration-200 flex flex-col justify-between space-y-2 shadow-xs ${
                    rec.applied 
                      ? 'bg-emerald-50/70 border-emerald-300' 
                      : 'bg-slate-50/70 border-[#E4E0F5] hover:border-purple-300 hover:bg-purple-50/20'
                  }`}
                >
                  <div className="flex justify-between items-start space-x-2">
                    <div className="flex items-center gap-1.5">
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded border uppercase ${getCloudBadgeColor(currentCloud)}`}>
                        {currentCloud}
                      </span>
                      <span className="text-[10px] text-slate-500 flex items-center gap-1 font-mono">
                        {rec.category === 'Compute' ? <Cpu size={10} /> : <HardDrive size={10} />}
                        <span>{rec.category}</span>
                      </span>
                    </div>
                    <span className="text-xs font-bold text-emerald-700 font-mono">
                      Save ₹<AnimatedNumber value={rec.savings} formatter={v => v.toLocaleString('en-IN')} />/d
                    </span>
                  </div>
                  
                  <p className="text-xs text-slate-800 font-medium leading-relaxed">
                    {rec.description}
                  </p>

                  {rec.evidence && (
                    <p className="text-[11px] text-slate-500 font-mono bg-white px-2 py-1 rounded border border-[#E4E0F5]">
                      Audit: {rec.evidence}
                    </p>
                  )}

                  <div className="flex justify-between items-center border-t border-slate-200/60 pt-2 text-xs">
                    <span className="text-slate-600 text-xs font-medium flex items-center gap-1">
                      {rec.applied && <CheckCircle2 size={13} className="text-emerald-600" />}
                      <span>{rec.applied ? 'Applied in Simulation' : 'Pending Simulation'}</span>
                    </span>
                    
                    <button
                      onClick={() => onApplyRecommendation(rec.id, !rec.applied)}
                      className={`text-xs font-semibold px-3 py-1.5 rounded-lg border transition-all duration-150 shadow-xs ${
                        rec.applied 
                          ? 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50' 
                          : 'bg-purple-600 text-white border-purple-600 hover:bg-purple-700 hover:shadow-[0_4px_12px_rgba(147,51,234,0.25)]'
                      }`}
                    >
                      {rec.applied ? 'Discard' : 'Simulate'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 mt-3">
            <span className="flex items-center gap-1">
              <Database size={12} className="text-purple-600" />
              <span>Attribution: DIRECT_DATA (10 underutilized VMs verified by cost_optimizer.py)</span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
