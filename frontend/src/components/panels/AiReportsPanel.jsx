import { useState } from 'react';
import { 
  Calendar, 
  ChevronDown, 
  ChevronUp, 
  Sparkles, 
  Link, 
  Cpu, 
  FileText, 
  Database 
} from 'lucide-react';

export default function AiReportsPanel({ data }) {
  const { reports = [] } = data;
  const [expandedReportId, setExpandedReportId] = useState(reports[0]?.id || null);

  const toggleReport = (id) => {
    setExpandedReportId(expandedReportId === id ? null : id);
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-8 select-none w-full">
      {/* AI Reports Summary Banner */}
      <div className="bg-white border border-[#E4E0F5] rounded-xl p-5 flex items-center space-x-4 shadow-[0_1px_3px_rgba(0,0,0,0.05)] hover:shadow-[0_6px_16px_rgba(147,51,234,0.08)] transition-all duration-200">
        <div className="bg-purple-50 text-purple-600 p-3 rounded-xl border border-purple-100 shadow-xs">
          <Sparkles size={22} />
        </div>
        <div>
          <h3 className="text-base font-bold text-slate-900">AI-Ops Post-Mortems & Incident Log</h3>
          <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
            Automatically compiled root-cause analyses synthesized directly from live simulation telemetry and executed failovers.
          </p>
        </div>
      </div>

      {/* Reports Accordion List */}
      <div className="space-y-4 max-w-5xl">
        {reports.map((report) => {
          const isExpanded = expandedReportId === report.id;
          return (
            <div 
              key={report.id}
              className={`bg-white border rounded-xl overflow-hidden transition-all duration-200 shadow-[0_1px_3px_rgba(0,0,0,0.05)] hover:shadow-[0_6px_16px_rgba(147,51,234,0.08)] ${
                isExpanded 
                  ? 'border-purple-300 ring-1 ring-purple-100' 
                  : 'border-[#E4E0F5]'
              }`}
            >
              {/* Header block */}
              <div 
                onClick={() => toggleReport(report.id)}
                className="p-5 flex justify-between items-start space-x-4 cursor-pointer select-none bg-white hover:bg-purple-50/20 transition-colors duration-150"
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center space-x-3 mb-2 flex-wrap gap-1">
                    <span className="text-xs font-semibold text-purple-700 bg-purple-50 border border-purple-200 px-2 py-0.5 rounded flex items-center shadow-2xs">
                      <FileText size={12} className="mr-1.5" />
                      Post-Mortem Analysis
                    </span>
                    <div className="flex items-center space-x-1.5 text-slate-500 text-xs font-mono">
                      <Calendar size={12} />
                      <span>{report.timestamp}</span>
                    </div>
                  </div>

                  <h4 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight hover:text-purple-700 transition-colors">
                    {report.title}
                  </h4>

                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    {report.summary}
                  </p>
                </div>

                <button className="text-slate-400 hover:text-slate-700 p-2 bg-slate-50 border border-[#E4E0F5] rounded-lg shrink-0 mt-1 transition-colors">
                  {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                </button>
              </div>

              {/* Collapsed Full Text details */}
              {isExpanded && (
                <div className="border-t border-slate-100 bg-[#F8F6FD]/60 p-6 space-y-4">
                  <div className="space-y-2">
                    <h5 className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-2">
                      <Sparkles size={13} className="text-purple-600" />
                      <span>Diagnostic Root-Cause & Telemetry Evidence</span>
                    </h5>
                    <div className="text-xs text-slate-800 leading-relaxed font-mono whitespace-pre-line bg-white border border-[#E4E0F5] p-4 rounded-xl shadow-xs">
                      {report.fullText}
                    </div>
                  </div>

                  {/* Metadata labels */}
                  <div className="flex items-center space-x-4 text-xs border-t border-slate-200/60 pt-3 flex-wrap gap-2">
                    <div className="flex items-center space-x-1.5 text-slate-500">
                      <Link size={12} />
                      <span className="font-semibold">Associated Failover:</span>
                    </div>
                    <span className={`px-2 py-0.5 rounded border text-xs font-mono font-semibold ${
                      report.relatedMigration !== 'N/A' 
                        ? 'bg-blue-50 text-blue-700 border-blue-200' 
                        : 'bg-slate-100 text-slate-600 border-slate-200'
                    }`}>
                      {report.relatedMigration}
                    </span>

                    <div className="flex items-center space-x-1.5 text-slate-500 sm:ml-auto">
                      <Database size={12} className="text-purple-600" />
                      <span className="font-semibold">Provenance:</span>
                      <span className="text-slate-700 font-mono">{report.provenance || 'DERIVED'}</span>
                    </div>

                    <div className="flex items-center space-x-1.5 text-slate-500">
                      <Cpu size={12} />
                      <span className="font-semibold">Engine:</span>
                      <span className="text-slate-700 font-mono">MultiCloud-AI-Ops-v2.0</span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
