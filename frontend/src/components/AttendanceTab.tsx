import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, Edit3 } from 'lucide-react';
import { apiFetch } from '../lib/api';

const BADGE: Record<string, string> = {
  PRESENT: 'bg-emerald-50 text-emerald-700',
  LATE: 'bg-amber-50 text-amber-700',
  ABSENT: 'bg-red-50 text-red-700',
  EXCUSED: 'bg-sky-50 text-sky-700',
};

export function AttendanceTab({ role }: { role: string }) {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [editing, setEditing] = useState<any>(null);
  const [newStatus, setNewStatus] = useState('LATE');
  const [reason, setReason] = useState('');
  const [msg, setMsg] = useState('');

  const { data } = useQuery({
    queryKey: ['attendance', search, status],
    queryFn: () =>
      apiFetch(`/attendance?search=${encodeURIComponent(search)}&status=${encodeURIComponent(status)}&pageSize=30`),
  });

  const canEdit = role === 'ADMIN' || role === 'FACULTY';

  const submitOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch(`/attendance/${editing.id}`, {
        method: 'PUT',
        body: JSON.stringify({ attendanceStatus: newStatus, reason }),
      });
      setEditing(null);
      setReason('');
      setMsg('Attendance updated with audit log entry.');
      qc.invalidateQueries({ queryKey: ['attendance'] });
    } catch (err: any) {
      setMsg(err.message);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search student, roll no, or session..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          />
        </div>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="text-sm border border-slate-300 rounded-lg px-3 py-2 bg-white">
          <option value="">All Statuses</option>
          <option value="PRESENT">PRESENT</option>
          <option value="LATE">LATE</option>
          <option value="ABSENT">ABSENT</option>
          <option value="EXCUSED">EXCUSED</option>
        </select>
      </div>

      {msg && <div className="text-xs bg-indigo-50 border border-indigo-200 text-indigo-800 px-3.5 py-2 rounded-lg">{msg}</div>}

      {editing && (
        <form onSubmit={submitOverride} className="bg-white border border-indigo-200 rounded-xl p-4 flex flex-wrap gap-3 items-end shadow-sm">
          <div className="text-xs">
            <div className="font-semibold text-slate-900">Override: {editing.studentName}</div>
            <div className="text-slate-500">{editing.sessionTitle}</div>
          </div>
          <select value={newStatus} onChange={(e) => setNewStatus(e.target.value)} className="text-sm border border-slate-300 rounded-lg px-3 py-2">
            <option value="PRESENT">PRESENT</option>
            <option value="LATE">LATE</option>
            <option value="ABSENT">ABSENT</option>
            <option value="EXCUSED">EXCUSED</option>
          </select>
          <input
            required
            minLength={5}
            placeholder="Mandatory audit reason (min 5 chars)..."
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="flex-1 min-w-[200px] text-sm border border-slate-300 rounded-lg px-3 py-2"
          />
          <button type="submit" className="bg-indigo-600 text-white text-xs font-semibold px-4 py-2 rounded-lg">Save Override</button>
          <button type="button" onClick={() => setEditing(null)} className="text-xs text-slate-600 px-2 py-2">Cancel</button>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase">
              <tr>
                <th className="px-4 py-3">Student</th>
                <th className="px-4 py-3">Session</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Frames / Dist</th>
                <th className="px-4 py-3">Marked At</th>
                {canEdit && <th className="px-4 py-3 text-right">Edit</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.data || []).map((r: any) => (
                <tr key={r.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{r.studentName}</div>
                    <div className="text-xs text-slate-500 font-mono">{r.rollNumber}</div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-700">{r.sessionTitle}</td>
                  <td className="px-4 py-3">
                    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${BADGE[r.status] || ''}`}>
                      {r.status}
                    </span>
                    {r.isManualOverride && (
                      <span className="ml-1.5 text-[10px] font-semibold text-indigo-600">Override</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {r.framesValidated}/5 · {r.confidence != null ? Number(r.confidence).toFixed(1) : '—'}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">{new Date(r.markedAt).toLocaleString()}</td>
                  {canEdit && (
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => {
                          setEditing(r);
                          setNewStatus(r.status);
                        }}
                        className="inline-flex items-center gap-1 text-xs text-indigo-600 hover:underline font-medium"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Override
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
