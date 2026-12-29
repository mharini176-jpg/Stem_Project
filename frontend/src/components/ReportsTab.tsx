import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { apiFetch, downloadReport } from '../lib/api';

export function ReportsTab() {
  const [reportType, setReportType] = useState<'daily' | 'weekly' | 'monthly'>('weekly');
  const [err, setErr] = useState('');

  const { data } = useQuery({
    queryKey: ['reports', reportType],
    queryFn: () => apiFetch(`/reports/${reportType}`),
  });

  const handleExport = async (fmt: 'csv' | 'xlsx' | 'pdf') => {
    setErr('');
    try {
      await downloadReport(fmt, reportType);
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const summary = data?.summary;
  const rows = data?.data || [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-slate-300 bg-white overflow-hidden">
          {(['daily', 'weekly', 'monthly'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setReportType(t)}
              className={`px-4 py-2 text-xs font-semibold capitalize transition ${
                reportType === t ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          {(['csv', 'xlsx', 'pdf'] as const).map((fmt) => (
            <button
              key={fmt}
              onClick={() => handleExport(fmt)}
              className="inline-flex items-center gap-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold px-3 py-2 rounded-lg uppercase"
            >
              <Download className="w-3.5 h-3.5" /> {fmt}
            </button>
          ))}
        </div>
      </div>

      {err && <div className="text-xs bg-red-50 border border-red-200 text-red-700 px-3 py-2 rounded-lg">{err}</div>}

      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-white border border-slate-200 rounded-xl p-4"><div className="text-xs text-slate-500">Total Records</div><div className="text-xl font-bold mt-1">{summary.totalRecords}</div></div>
          <div className="bg-white border border-slate-200 rounded-xl p-4"><div className="text-xs text-slate-500">Present / Late</div><div className="text-xl font-bold text-emerald-700 mt-1">{summary.presentCount}</div></div>
          <div className="bg-white border border-slate-200 rounded-xl p-4"><div className="text-xs text-slate-500">Absent</div><div className="text-xl font-bold text-red-600 mt-1">{summary.absentCount}</div></div>
          <div className="bg-white border border-slate-200 rounded-xl p-4"><div className="text-xs text-slate-500">Attendance Rate</div><div className="text-xl font-bold text-indigo-700 mt-1">{summary.attendanceRate}%</div></div>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600 uppercase">
              <tr>
                <th className="px-4 py-3">Roll No</th>
                <th className="px-4 py-3">Student</th>
                <th className="px-4 py-3">Dept</th>
                <th className="px-4 py-3">Session</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Frames</th>
                <th className="px-4 py-3">Distance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.slice(0, 30).map((r: any, i: number) => (
                <tr key={i} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-mono">{r.rollNumber}</td>
                  <td className="px-4 py-2.5 font-medium text-slate-900">{r.studentName}</td>
                  <td className="px-4 py-2.5">{r.department}</td>
                  <td className="px-4 py-2.5">{r.sessionTitle}</td>
                  <td className="px-4 py-2.5 font-semibold">{r.status}</td>
                  <td className="px-4 py-2.5">{r.framesValidated}</td>
                  <td className="px-4 py-2.5">{r.confidence}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
