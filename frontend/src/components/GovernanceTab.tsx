import React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldCheck, Bell } from 'lucide-react';
import { apiFetch } from '../lib/api';

export function GovernanceTab({ role }: { role: string }) {
  const qc = useQueryClient();
  const canPrivacy = role === 'ADMIN' || role === 'FACULTY';
  const isAdmin = role === 'ADMIN';

  const { data: notifs } = useQuery({ queryKey: ['notifications'], queryFn: () => apiFetch('/notifications') });
  const { data: consents } = useQuery({
    queryKey: ['consents'],
    queryFn: () => apiFetch('/privacy/consents'),
    enabled: canPrivacy,
  });
  const { data: logs } = useQuery({
    queryKey: ['audit-logs'],
    queryFn: () => apiFetch('/audit-logs'),
    enabled: isAdmin,
  });

  const toggleConsent = async (studentId: string, current: boolean) => {
    await apiFetch('/privacy/consents', {
      method: 'PUT',
      body: JSON.stringify({ studentId, consentGiven: !current }),
    });
    qc.invalidateQueries({ queryKey: ['consents'] });
    qc.invalidateQueries({ queryKey: ['audit-logs'] });
  };

  const markAllRead = async () => {
    await apiFetch('/notifications/read-all', { method: 'POST' });
    qc.invalidateQueries({ queryKey: ['notifications'] });
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Bell className="w-4 h-4 text-indigo-600" /> System Notifications
          </h3>
          <button onClick={markAllRead} className="text-xs font-semibold text-indigo-600 hover:underline">
            Mark all read
          </button>
        </div>
        <div className="divide-y divide-slate-100">
          {(notifs?.data || []).map((n: any) => (
            <div key={n.id} className="py-2.5 flex items-start justify-between gap-4">
              <div>
                <div className={`text-sm font-medium ${n.isRead ? 'text-slate-500' : 'text-slate-900'}`}>{n.title}</div>
                <div className="text-xs text-slate-500">{n.message}</div>
              </div>
              <span className="text-[10px] uppercase font-semibold bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">
                {n.severity}
              </span>
            </div>
          ))}
        </div>
      </div>

      {canPrivacy && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2 mb-3">
            <ShieldCheck className="w-4 h-4 text-emerald-600" /> Biometric Consent Governance
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 uppercase border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2">Roll No</th>
                  <th className="px-3 py-2">Student</th>
                  <th className="px-3 py-2">Retention</th>
                  <th className="px-3 py-2">Consent</th>
                  <th className="px-3 py-2 text-right">Toggle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(consents?.data || []).map((c: any) => (
                  <tr key={c.id}>
                    <td className="px-3 py-2 font-mono">{c.rollNumber}</td>
                    <td className="px-3 py-2 font-medium text-slate-900">{c.studentName}</td>
                    <td className="px-3 py-2">{c.retentionDays} days</td>
                    <td className="px-3 py-2">
                      <span className={`font-semibold px-2 py-0.5 rounded-full ${c.consentGiven ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                        {c.consentGiven ? 'Granted' : 'Pending'}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right">
                      <button
                        onClick={() => toggleConsent(c.studentId, c.consentGiven)}
                        className="text-indigo-600 font-semibold hover:underline"
                      >
                        {c.consentGiven ? 'Revoke' : 'Grant'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {isAdmin && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">Immutable Audit Trail (Admin Only)</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 uppercase border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2">Timestamp</th>
                  <th className="px-3 py-2">Actor</th>
                  <th className="px-3 py-2">Action</th>
                  <th className="px-3 py-2">Resource</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(logs?.data || []).slice(0, 20).map((l: any) => (
                  <tr key={l.id}>
                    <td className="px-3 py-2 text-slate-500">{new Date(l.createdAt).toLocaleString()}</td>
                    <td className="px-3 py-2">{l.actorEmail || 'system'}</td>
                    <td className="px-3 py-2 font-mono font-semibold text-indigo-700">{l.action}</td>
                    <td className="px-3 py-2 text-slate-600">{l.resource}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
