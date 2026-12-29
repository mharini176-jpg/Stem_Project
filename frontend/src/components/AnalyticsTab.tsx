import React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  Legend,
} from 'recharts';
import { Info } from 'lucide-react';
import { apiFetch } from '../lib/api';

export function AnalyticsTab() {
  const { data: rec } = useQuery({ queryKey: ['analytics-recognition'], queryFn: () => apiFetch('/analytics/recognition') });
  const { data: perf } = useQuery({ queryKey: ['analytics-performance'], queryFn: () => apiFetch('/analytics/performance') });

  const comparison = rec?.data?.comparisonSeries || [];
  const throughput = perf?.data?.throughputSeries || [];

  return (
    <div className="space-y-6">
      <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-4 flex gap-3 text-xs text-indigo-900">
        <Info className="w-4 h-4 shrink-0 mt-0.5 text-indigo-600" />
        <div>
          <strong>Research Scope Note:</strong> {rec?.data?.scopeNote || 'Photo/video replay spoofing (liveness detection) was not evaluated in the IEEE paper and is documented as a future enhancement.'}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
          <h3 className="text-sm font-semibold text-slate-900">Accuracy, FAR & EER Comparison</h3>
          <p className="text-xs text-slate-500 mb-4">Single-frame vs. 5-consecutive-frame LBPH validation</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={comparison}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="metric" tick={{ fontSize: 12 }} />
                <YAxis unit="%" tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="singleFrame" name="Single Frame" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="fiveFrame" name="Five Frame" fill="#4f46e5" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
          <h3 className="text-sm font-semibold text-slate-900">Processing Throughput (FPS vs. Occupancy)</h3>
          <p className="text-xs text-slate-500 mb-4">10.6–18.2 FPS across 10–60 enrolled classroom occupancy</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={throughput}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="occupancy" tick={{ fontSize: 12 }} label={{ value: 'Students', position: 'insideBottomRight', offset: -4, fontSize: 11 }} />
                <YAxis tick={{ fontSize: 12 }} unit=" FPS" />
                <Tooltip />
                <Line type="monotone" dataKey="fps" name="Throughput (FPS)" stroke="#10b981" strokeWidth={2.5} dot={{ r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
        <h3 className="text-sm font-semibold text-slate-900 mb-3">Published IEEE Benchmark Table</h3>
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs font-semibold text-slate-600 uppercase border-b border-slate-200">
            <tr>
              <th className="px-4 py-2.5">Metric</th>
              <th className="px-4 py-2.5">Single-Frame</th>
              <th className="px-4 py-2.5">Five-Frame</th>
              <th className="px-4 py-2.5">Notes</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(rec?.data?.benchmarks || []).map((b: any) => (
              <tr key={b.id}>
                <td className="px-4 py-2.5 font-medium text-slate-900">{b.metricLabel}</td>
                <td className="px-4 py-2.5 text-slate-600">{b.singleFrame} {b.unit}</td>
                <td className="px-4 py-2.5 font-semibold text-indigo-700">{b.fiveFrame} {b.unit}</td>
                <td className="px-4 py-2.5 text-xs text-slate-500">{b.notes}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
