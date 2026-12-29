import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Play, Pause, Square, Plus } from 'lucide-react';
import { apiFetch } from '../lib/api';

const STATUS_STYLE: Record<string, string> = {
  ACTIVE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  PAUSED: 'bg-amber-50 text-amber-700 border-amber-200',
  SCHEDULED: 'bg-sky-50 text-sky-700 border-sky-200',
  ENDED: 'bg-slate-100 text-slate-600 border-slate-200',
};

export function SessionsTab({ role }: { role: string }) {
  const qc = useQueryClient();
  const [title, setTitle] = useState('');
  const [room, setRoom] = useState('LH-302');
  const [courseId, setCourseId] = useState('crs-cv');
  const [facultyId, setFacultyId] = useState('fac-1');
  const [msg, setMsg] = useState('');

  const { data: sesRes } = useQuery({ queryKey: ['sessions'], queryFn: () => apiFetch('/sessions') });
  const { data: crsRes } = useQuery({ queryKey: ['courses'], queryFn: () => apiFetch('/courses') });
  const { data: facRes } = useQuery({ queryKey: ['faculty'], queryFn: () => apiFetch('/faculty') });

  const canManage = role === 'ADMIN' || role === 'FACULTY';

  const action = async (id: string, verb: 'start' | 'pause' | 'end') => {
    const res = await apiFetch(`/sessions/${id}/${verb}`, { method: 'POST' });
    setMsg(
      verb === 'end'
        ? `Session ended. ${res.autoMarkedAbsent ?? 0} unmarked student(s) marked ABSENT automatically.`
        : `Session ${verb}ed successfully.`
    );
    qc.invalidateQueries({ queryKey: ['sessions'] });
    qc.invalidateQueries({ queryKey: ['attendance'] });
  };

  const createSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await apiFetch('/sessions', {
      method: 'POST',
      body: JSON.stringify({ title, room, courseId, facultyId }),
    });
    setTitle('');
    setMsg('New classroom session scheduled.');
    qc.invalidateQueries({ queryKey: ['sessions'] });
  };

  return (
    <div className="space-y-6">
      {canManage && (
        <form onSubmit={createSession} className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-600 mb-1">Session Title</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. CS304 — Landmark Alignment Lab"
              className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Course</label>
            <select value={courseId} onChange={(e) => setCourseId(e.target.value)} className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2">
              {(crsRes?.data || []).map((c: any) => (
                <option key={c.id} value={c.id}>{c.code}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Room / Faculty</label>
            <div className="flex gap-2">
              <input value={room} onChange={(e) => setRoom(e.target.value)} className="w-20 text-sm border border-slate-300 rounded-lg px-2 py-2" />
              <select value={facultyId} onChange={(e) => setFacultyId(e.target.value)} className="flex-1 text-sm border border-slate-300 rounded-lg px-2 py-2">
                {(facRes?.data || []).map((f: any) => (
                  <option key={f.id} value={f.id}>{f.employeeCode}</option>
                ))}
              </select>
            </div>
          </div>
          <button type="submit" className="inline-flex items-center justify-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold py-2 px-4 rounded-lg">
            <Plus className="w-4 h-4" /> Create
          </button>
        </form>
      )}

      {msg && (
        <div className="text-xs bg-indigo-50 border border-indigo-200 text-indigo-800 px-3.5 py-2.5 rounded-lg">
          {msg}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {(sesRes?.data || []).map((s: any) => (
          <div key={s.id} className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-xs font-semibold text-indigo-600">{s.courseCode} · {s.room}</span>
                  <h3 className="text-base font-semibold text-slate-900 mt-0.5">{s.title}</h3>
                  <p className="text-xs text-slate-500 mt-0.5">{s.facultyName}</p>
                </div>
                <span className={`text-xs font-semibold border px-2.5 py-0.5 rounded-full ${STATUS_STYLE[s.status] || ''}`}>
                  {s.status}
                </span>
              </div>
              <div className="mt-4 flex gap-4 text-xs text-slate-600">
                <span>Present/Late: <strong className="text-emerald-700">{s.presentCount}</strong></span>
                <span>Absent: <strong className="text-red-600">{s.absentCount}</strong></span>
                <span>Roster: <strong>{s.rosterSize}</strong></span>
              </div>
            </div>
            {canManage && s.status !== 'ENDED' && (
              <div className="flex gap-2 pt-3 border-t border-slate-100">
                {s.status !== 'ACTIVE' && (
                  <button onClick={() => action(s.id, 'start')} className="inline-flex items-center gap-1 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-3 py-1.5 rounded-lg">
                    <Play className="w-3.5 h-3.5" /> Start
                  </button>
                )}
                {s.status === 'ACTIVE' && (
                  <button onClick={() => action(s.id, 'pause')} className="inline-flex items-center gap-1 bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold px-3 py-1.5 rounded-lg">
                    <Pause className="w-3.5 h-3.5" /> Pause
                  </button>
                )}
                <button onClick={() => action(s.id, 'end')} className="inline-flex items-center gap-1 bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold px-3 py-1.5 rounded-lg">
                  <Square className="w-3.5 h-3.5" /> End & Auto-Mark Absent
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
