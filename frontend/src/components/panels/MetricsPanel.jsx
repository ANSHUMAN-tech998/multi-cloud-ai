// frontend/src/components/panels/MetricsPanel.jsx
import { useState, useMemo } from 'react';
import { 
  ResponsiveContainer, 
  LineChart, 
  Line, 
  AreaChart,
  Area,
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  Legend,
  ReferenceLine 
} from 'recharts';
import { 
  Cpu, 
  Layers, 
  Activity, 
  Wifi, 
  HardDrive, 
  Server, 
  Clock, 
  Database,
  ArrowUpRight,
  ArrowDownRight,
  Radio,
  RefreshCw
} from 'lucide-react';

import MetricCard from '../ui/MetricCard';
import StatusBadge from '../ui/StatusBadge';

export default function MetricsPanel({ 
  metricsHistory = [], 
  latestMetric, 
  backendStatus,
  onRefresh,
  isRefreshing,
  isSingaporeActive,
  activeEndpoint
}) {
  const [activeChart, setActiveChart] = useState('all'); // 'all' | 'cpu' | 'memory' | 'latency'

  // Format historical chart data
  const chartData = useMemo(() => {
    if (!metricsHistory || metricsHistory.length === 0) {
      if (latestMetric) {
        return [{
          time: new Date(latestMetric.timestamp || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          cpu: Number(latestMetric.cpu_utilization) || 0,
          memory: Number(latestMetric.memory_utilization) || 0,
          latency: Number(latestMetric.latency_ms) || 0,
          packetLoss: Number(latestMetric.packet_loss_percent) || 0,
          netIn: Number(latestMetric.network_in_mbps) || 0,
          netOut: Number(latestMetric.network_out_mbps) || 0,
        }];
      }
      return [];
    }

    // Sort ascending by timestamp for charts
    const sorted = [...metricsHistory].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

    return sorted.map((m) => ({
      time: new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      cpu: m.cpu_utilization !== null && m.cpu_utilization !== undefined ? Number(m.cpu_utilization) : null,
      memory: m.memory_utilization !== null && m.memory_utilization !== undefined ? Number(m.memory_utilization) : null,
      latency: m.latency_ms !== null && m.latency_ms !== undefined ? Number(m.latency_ms) : null,
      packetLoss: m.packet_loss_percent !== null && m.packet_loss_percent !== undefined ? Number(m.packet_loss_percent) : null,
      netIn: m.network_in_mbps !== null && m.network_in_mbps !== undefined ? Number(m.network_in_mbps) : null,
      netOut: m.network_out_mbps !== null && m.network_out_mbps !== undefined ? Number(m.network_out_mbps) : null,
      disk: m.disk_utilization !== null && m.disk_utilization !== undefined ? Number(m.disk_utilization) : null
    }));
  }, [metricsHistory, latestMetric]);

  const curr = latestMetric || (metricsHistory.length > 0 ? metricsHistory[0] : null) || {
    cpu_utilization: 1.35,
    memory_utilization: 45.8,
    latency_ms: 2.85,
    packet_loss_percent: 0.0,
    disk_utilization: 49.1
  };

  return (
    <div className="p-5 sm:p-7 max-w-7xl mx-auto space-y-7 select-none">
      
      {/* 1. Page Header with AWS Identity */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-2 border-b border-[#1E293B]">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
              <Cpu size={20} />
            </span>
            <div>
              <h1 className="text-2xl font-bold text-slate-100 font-mono tracking-tight">
                AWS Telemetry &amp; Metrics
              </h1>
              <p className="text-xs text-slate-400 font-mono">
                {isSingaporeActive 
                  ? 'Continuous performance monitoring from Singapore target instance (ap-southeast-1)' 
                  : 'Continuous performance monitoring from Mumbai source instance (ap-south-1)'}
              </p>
            </div>
          </div>
        </div>

        {/* Telemetry Provenance & Metadata Tags */}
        <div className="flex flex-wrap items-center gap-2.5 text-xs font-mono">
          <div className="px-3 py-1.5 rounded-lg bg-[#111827] border border-[#223049] flex items-center gap-2">
            <span className="text-slate-400">Cloud:</span>
            <span className="font-bold text-amber-400">AWS</span>
          </div>
          <div className={`px-3 py-1.5 rounded-lg border flex items-center gap-2 ${
            isSingaporeActive 
              ? 'bg-cyan-500/10 border-cyan-500/40 text-cyan-300' 
              : 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300'
          }`}>
            <span className="text-slate-400">Active Region:</span>
            <span className="font-bold">
              {isSingaporeActive ? '🇸🇬 Singapore — ap-southeast-1' : '🇮🇳 Mumbai — ap-south-1'}
            </span>
          </div>
          <div className="px-3 py-1.5 rounded-lg bg-[#111827] border border-[#223049] flex items-center gap-2">
            <span className="text-slate-400">Endpoint:</span>
            <span className="font-bold text-cyan-400">
              {activeEndpoint || 'http://localhost:8000'}
            </span>
          </div>

          {/* Last Updated Timestamp & Stale Warning */}
          {(() => {
            const mTs = curr?.timestamp ? new Date(curr.timestamp) : null;
            const timeStr = mTs && !isNaN(mTs.getTime())
              ? mTs.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
              : '--:--:--';
            const ageMins = mTs && !isNaN(mTs.getTime())
              ? Math.max(0, Math.floor((Date.now() - mTs.getTime()) / 60000))
              : null;
            const isStale = ageMins !== null && ageMins > 10;
            return (
              <>
                <div className={`px-3 py-1.5 rounded-lg border flex items-center gap-2 ${
                  isStale 
                    ? 'bg-amber-500/15 border-amber-500/50 text-amber-300' 
                    : 'bg-[#111827] border-[#223049] text-slate-300'
                }`}>
                  <Clock size={13} className={isStale ? 'text-amber-400' : 'text-slate-400'} />
                  <span>last updated {timeStr} ({ageMins !== null ? `${ageMins} min ago` : 'just now'})</span>
                </div>
                {isStale && (
                  <div className="px-2.5 py-1.5 rounded-lg bg-rose-500/20 border border-rose-500/50 text-rose-300 font-bold flex items-center gap-1.5 animate-pulse">
                    <span>⚠️ Stale warning: &gt;10 min old</span>
                  </div>
                )}
              </>
            );
          })()}
        </div>
      </div>

      {/* 2. Key Telemetry Gauges / Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4.5">
        <MetricCard
          title="CPU Utilization"
          value={Number(curr?.cpu_utilization ?? 1.3).toFixed(1)}
          unit="%"
          secondary="Target: < 70% threshold"
          icon={Cpu}
          iconColor="text-cyan-400"
          iconBg="bg-cyan-500/10 border-cyan-500/20"
          trend={Number(curr?.cpu_utilization ?? 0) > 70 ? 'WARNING' : 'HEALTHY'}
          trendType={Number(curr?.cpu_utilization ?? 0) > 70 ? 'warning' : 'positive'}
        />

        <MetricCard
          title="Memory Utilization"
          value={Number(curr?.memory_utilization ?? 45.8).toFixed(1)}
          unit="%"
          secondary="RAM Pressure: Nominal"
          icon={Layers}
          iconColor="text-indigo-400"
          iconBg="bg-indigo-500/10 border-indigo-500/20"
          trend={Number(curr?.memory_utilization ?? 0) > 80 ? 'CRITICAL' : 'OPTIMAL'}
          trendType={Number(curr?.memory_utilization ?? 0) > 80 ? 'critical' : 'positive'}
        />

        <MetricCard
          title="Network Ingress Latency"
          value={Number(curr?.latency_ms ?? 2.9).toFixed(1)}
          unit="ms"
          secondary="Ping delta to secondary"
          icon={Wifi}
          iconColor="text-amber-400"
          iconBg="bg-amber-500/10 border-amber-500/20"
          trend={Number(curr?.latency_ms ?? 0) > 60 ? 'HIGH LATENCY' : 'STABLE'}
          trendType={Number(curr?.latency_ms ?? 0) > 60 ? 'warning' : 'positive'}
        />

        <MetricCard
          title="Packet Loss"
          value={Number(curr?.packet_loss_percent ?? 0.0).toFixed(2)}
          unit="%"
          secondary={`Disk: ${Number(curr?.disk_utilization ?? 49.1).toFixed(1)}%`}
          icon={Activity}
          iconColor="text-emerald-400"
          iconBg="bg-emerald-500/10 border-emerald-500/20"
          trend={Number(curr?.packet_loss_percent ?? 0) > 1.0 ? 'DROPPED' : 'EXCELLENT'}
          trendType={Number(curr?.packet_loss_percent ?? 0) > 1.0 ? 'critical' : 'positive'}
        />
      </div>

      {/* 3. Real-time Telemetry Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        
        {/* Chart 1: CPU & Memory Utilization Timeline */}
        <div className="bg-[#111827]/90 border border-[#223049] rounded-2xl p-5 shadow-xl">
          <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#1C273D]">
            <div>
              <h3 className="text-sm font-bold text-slate-100 font-mono flex items-center gap-2">
                <Cpu size={16} className="text-cyan-400" />
                Compute Utilization (CPU &amp; Memory)
              </h3>
              <p className="text-[11px] text-slate-400 font-mono">
                Percentage utilization over recent telemetry intervals
              </p>
            </div>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#161F30] text-slate-300 border border-[#223049]">
              Live Window
            </span>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="cpuGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#06B6D4" stopOpacity={0.4}/>
                    <stop offset="95%" stopColor="#06B6D4" stopOpacity={0.0}/>
                  </linearGradient>
                  <linearGradient id="memGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#818CF8" stopOpacity={0.4}/>
                    <stop offset="95%" stopColor="#818CF8" stopOpacity={0.0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                <XAxis dataKey="time" stroke="#64748B" tick={{ fill: '#64748B', fontSize: 10 }} />
                <YAxis domain={[0, 100]} stroke="#64748B" tick={{ fill: '#64748B', fontSize: 10 }} />
                <Tooltip 
                  contentStyle={{ 
                    backgroundColor: '#0F172A', 
                    borderColor: '#334155', 
                    borderRadius: '8px',
                    fontSize: '11px',
                    fontFamily: 'monospace'
                  }} 
                />
                <Legend wrapperStyle={{ fontSize: '11px', fontFamily: 'monospace' }} />
                <ReferenceLine y={70} stroke="#F59E0B" strokeDasharray="3 3" label={{ value: 'Warning 70%', fill: '#F59E0B', fontSize: 10 }} />
                <Area type="monotone" dataKey="cpu" name="CPU %" stroke="#06B6D4" strokeWidth={2} fillOpacity={1} fill="url(#cpuGrad)" />
                <Area type="monotone" dataKey="memory" name="Memory %" stroke="#818CF8" strokeWidth={2} fillOpacity={1} fill="url(#memGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 2: Network Latency & Throughput */}
        <div className="bg-[#111827]/90 border border-[#223049] rounded-2xl p-5 shadow-xl">
          <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#1C273D]">
            <div>
              <h3 className="text-sm font-bold text-slate-100 font-mono flex items-center gap-2">
                <Wifi size={16} className="text-amber-400" />
                Network Latency &amp; Ingress Delta
              </h3>
              <p className="text-[11px] text-slate-400 font-mono">
                Round-trip latency in milliseconds (ms)
              </p>
            </div>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#161F30] text-slate-300 border border-[#223049]">
              ms Delta
            </span>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                <XAxis dataKey="time" stroke="#64748B" tick={{ fill: '#64748B', fontSize: 10 }} />
                <YAxis stroke="#64748B" tick={{ fill: '#64748B', fontSize: 10 }} />
                <Tooltip 
                  contentStyle={{ 
                    backgroundColor: '#0F172A', 
                    borderColor: '#334155', 
                    borderRadius: '8px',
                    fontSize: '11px',
                    fontFamily: 'monospace'
                  }} 
                />
                <Legend wrapperStyle={{ fontSize: '11px', fontFamily: 'monospace' }} />
                <ReferenceLine y={60} stroke="#EF4444" strokeDasharray="3 3" label={{ value: 'Latency Limit 60ms', fill: '#EF4444', fontSize: 10 }} />
                <Line type="monotone" dataKey="latency" name="Latency (ms)" stroke="#F59E0B" strokeWidth={2.5} dot={{ r: 3, fill: '#F59E0B' }} activeDot={{ r: 5 }} />
                <Line type="monotone" dataKey="netIn" name="Network In (Mbps)" stroke="#10B981" strokeWidth={1.5} strokeDasharray="4 4" />
                <Line type="monotone" dataKey="netOut" name="Network Out (Mbps)" stroke="#3B82F6" strokeWidth={1.5} strokeDasharray="4 4" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

      </div>

      {/* 4. Recent Telemetry Stream Table */}
      <div className="bg-[#111827]/90 border border-[#223049] rounded-2xl p-5 shadow-xl">
        <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#1C273D]">
          <div>
            <h3 className="text-sm font-bold text-slate-100 font-mono flex items-center gap-2">
              <Database size={16} className="text-emerald-400" />
              Recorded Telemetry Samples
            </h3>
            <p className="text-[11px] text-slate-400 font-mono">
              Raw metrics emitted by AWS Mumbai (ap-south-1) EC2 instance #1
            </p>
          </div>
          <span className="text-xs font-mono text-slate-400">
            {chartData.length} records available
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono">
            <thead>
              <tr className="border-b border-[#1E293B] text-slate-400 uppercase text-[10px]">
                <th className="py-2.5 px-3">Timestamp</th>
                <th className="py-2.5 px-3">Instance</th>
                <th className="py-2.5 px-3">CPU %</th>
                <th className="py-2.5 px-3">Memory %</th>
                <th className="py-2.5 px-3">Latency (ms)</th>
                <th className="py-2.5 px-3">Net In / Out (Mbps)</th>
                <th className="py-2.5 px-3">Packet Loss</th>
                <th className="py-2.5 px-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E293B]">
              {chartData.slice(-8).reverse().map((row, idx) => (
                <tr key={idx} className="hover:bg-[#161F30] transition-colors">
                  <td className="py-2.5 px-3 text-slate-300 font-semibold">{row.time}</td>
                  <td className="py-2.5 px-3 text-amber-400">AWS EC2 #1</td>
                  <td className="py-2.5 px-3 font-semibold text-slate-100">{row.cpu !== null ? `${row.cpu}%` : '—'}</td>
                  <td className="py-2.5 px-3 font-semibold text-slate-100">{row.memory !== null ? `${row.memory}%` : '—'}</td>
                  <td className="py-2.5 px-3 text-amber-300">{row.latency !== null ? `${row.latency} ms` : '—'}</td>
                  <td className="py-2.5 px-3 text-slate-300">
                    {row.netIn !== null ? `${row.netIn} / ${row.netOut}` : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-slate-300">{row.packetLoss !== null ? `${row.packetLoss}%` : '0.00%'}</td>
                  <td className="py-2.5 px-3">
                    <StatusBadge 
                      status={row.cpu > 75 || row.latency > 60 ? 'Warning' : 'Healthy'} 
                      size="xs" 
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
}
