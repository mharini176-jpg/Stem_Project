import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Users, UserCheck, Radio, ShieldAlert, ArrowRight } from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Legend,
} from 'recharts';
import { apiFetch } from '../lib/api';

interface Props {
  liveEvents: any[];
  onNavigate: (tab: string) => void;
}

export function DashboardTab({ liveEvents, onNavigate }: Props) {
  const { data: overviewRes } = useQuery({
    queryKey: ['analytics-overview'],
    queryFn: () => apiFetch('/analytics/overview'),
  });
  const { data: recRes } = useQuery({
    queryKey: ['analytics-recognition'],
    queryFn: () => apiFetch('/analytics/recognition'),
  });
  const { data: deptRes } = useQuery({
    queryKey: ['analytics-attendance'],
    queryFn: () => apiFetch('/analytics/attendance'),
  });

  const o = overviewRes?.data;
  const comparison = recRes?.data?.comparisonSeries || [];
  const byDept = deptRes?.data?.byDepartment || [];

  const kpis = [
    { label: 'Enrolled Students', value: o ? `${o.enrolledStudents} / ${o.totalStudents}` : '—', sub: o ? `${o.enrollmentRate}% face enrolled` : '', icon: Users, color: 'text-indigo-600 bg-indigo-50' },
    { label: 'Attendance Rate', value: o ? `${o.overallAttendanceRate}%` : '—', sub: o ? `${o.totalAttendanceRecords} records logged` : '', icon: UserCheck, color: 'text-emerald-600 bg-emerald-50' },
    { label: 'Active Sessions', value: o ? String(o.activeSessions) : '—', sub: '5-frame LBPH validation', icon: Radio, color: 'text-sky-600 bg-sky-50' },
    { label: 'Pending Consents', value: o ? String(o.pendingConsents) : '—', sub: 'Biometric privacy governance', icon: ShieldAlert, color: 'text-amber-600 bg-amber-50' },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <div key={k.label} className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">{k.label}</p>
                  <p className="text-2xl font-bold text-slate-900 mt-1">{k.value}</p>
                  <p className="text-xs text-slate-500 mt-1">{k.sub}</p>
                </div>
                <div className={`p-2.5 rounded-lg ${k.color}`}>
                  <Icon className="w-5 h-5" />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="bg-gradient-to-r from-indigo-600 to-slate-900 text-white rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold bg-white/15 px-2.5 py-1 rounded-full mb-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            Live Multi-Frame Recognition Ready
          </div>
          <h3 className="text-lg font-semibold">Run 5-Consecutive-Frame LBPH Validation</h3>
          <p className="text-indigo-100 text-sm mt-0.5">
            Capture frames via webcam or send simulated test frames through the Python AI microservice.
          </p>
        </div>
        <button
          onClick={() => onNavigate('live')}
          className="inline-flex items-center gap-2 bg-white text-slate-900 hover:bg-indigo-50 font-semibold text-sm px-4 py-2.5 rounded-lg shrink-0 transition"
        >
          Open Live Scanner <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
          <h3 className="text-sm font-semibold text-slate-900">IEEE Paper Benchmark: Single vs. 5-Frame LBPH</h3>
          <p className="text-xs text-slate-500 mb-4">Published metrics (60 students, 15 trials)</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={comparison}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="metric" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} unit="%" />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="singleFrame" name="Single-Frame" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="fiveFrame" name="Five-Frame Validated" fill="#4f46e5" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
          <h3 className="text-sm font-semibold text-slate-900">Department Attendance Rate</h3>
          <p className="text-xs text-slate-500 mb-4">Aggregated across recorded sessions</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byDept}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="department" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} unit="%" domain={[0, 100]} />
                <Tooltip />
                <Bar dataKey="rate" name="Attendance %" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-slate-900">Real-Time Attendance Feed (Socket.IO)</h3>
          <span className="text-xs text-slate-500">{liveEvents.length} recent events</span>
        </div>
        {liveEvents.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">
            No live marks yet in this browser session. Mark attendance from the Live Attendance tab to see instant Socket.IO updates here.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {liveEvents.slice(0, 6).map((ev, i) => (
              <div key={i} className="py-2.5 flex items-center justify-between text-sm">
                <div>
                  <span className="font-medium text-slate-900">{ev.studentName}</span>{' '}
                  <span className="text-xs text-slate-500">({ev.rollNumber})</span>
                  <div className="text-xs text-slate-500">{ev.sessionTitle}</div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs bg-emerald-50 text-emerald-700 font-semibold px-2 py-0.5 rounded-full">
                    {ev.status}
                  </span>
                  <span className="text-xs text-slate-500">{ev.framesValidated} frames</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
