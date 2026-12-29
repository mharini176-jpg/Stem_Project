import React, { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, UserPlus, CheckCircle2, Clock, Upload, X, Sparkles, Loader2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { resizeImageToDataUrl } from '../lib/image';

export function StudentsTab({ role }: { role: string }) {
  const qc = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ rollNumber: '', fullName: '', email: '', departmentId: 'dept-cse', year: 3, section: 'A' });
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Enrollment modal state
  const [enrollStudent, setEnrollStudent] = useState<any>(null);
  const [enrollFrames, setEnrollFrames] = useState<string[]>([]);
  const [enrolling, setEnrolling] = useState(false);
  const [modalError, setModalError] = useState('');

  const { data: studentsRes } = useQuery({
    queryKey: ['students', search, deptFilter],
    queryFn: () =>
      apiFetch(`/students?search=${encodeURIComponent(search)}&departmentId=${encodeURIComponent(deptFilter)}&pageSize=30`),
  });
  const { data: deptsRes } = useQuery({
    queryKey: ['departments'],
    queryFn: () => apiFetch('/departments'),
  });

  const canEdit = role === 'ADMIN' || role === 'FACULTY';

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/students', { method: 'POST', body: JSON.stringify(form) });
      setShowAdd(false);
      setForm({ rollNumber: '', fullName: '', email: '', departmentId: 'dept-cse', year: 3, section: 'A' });
      setMsg({ type: 'ok', text: 'Student added with initial consent record.' });
      qc.invalidateQueries({ queryKey: ['students'] });
      qc.invalidateQueries({ queryKey: ['students-all'] });
    } catch (err: any) {
      setMsg({ type: 'err', text: err.message });
    }
  };

  const openEnrollModal = (student: any) => {
    setEnrollStudent(student);
    setEnrollFrames([]);
    setModalError('');
  };

  const closeEnrollModal = () => {
    if (enrolling) return;
    setEnrollStudent(null);
    setEnrollFrames([]);
    setModalError('');
  };

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    setModalError('');
    try {
      const converted = await Promise.all(files.map((f) => resizeImageToDataUrl(f, 480, 0.85)));
      setEnrollFrames((prev) => [...prev, ...converted].slice(0, 10));
    } catch (err: any) {
      setModalError(err.message || 'Could not load selected image(s)');
    } finally {
      e.target.value = '';
    }
  };

  const addDemoSamples = () => {
    const samples: string[] = [];
    for (let i = 0; i < 3; i++) {
      const c = document.createElement('canvas');
      c.width = 160;
      c.height = 160;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = `rgb(${115 + i * 10}, ${105 + i * 6}, 100)`;
      ctx.fillRect(0, 0, 160, 160);
      ctx.fillStyle = '#e8c4a8';
      ctx.beginPath();
      ctx.ellipse(80, 78, 42, 52, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2c221e';
      ctx.fillRect(58, 64, 10, 6);
      ctx.fillRect(92, 64, 10, 6);
      ctx.fillRect(68, 98, 24, 5);
      samples.push(c.toDataURL('image/jpeg', 0.85));
    }
    setEnrollFrames((prev) => [...prev, ...samples].slice(0, 10));
    setModalError('');
  };

  const submitEnrollment = async () => {
    if (!enrollStudent || enrollFrames.length === 0) {
      setModalError('Please upload at least 1 photo (3–5 clear face photos recommended).');
      return;
    }
    setEnrolling(true);
    setModalError('');
    try {
      const res = await apiFetch('/enrollment/complete', {
        method: 'POST',
        body: JSON.stringify({ studentId: enrollStudent.id, frames: enrollFrames }),
      });
      setMsg({
        type: 'ok',
        text: `${enrollStudent.fullName} enrolled! LBPH Label #${res.lbphLabel} · Quality: ${res.qualityScore}/100 · ${res.framesProcessed} photo(s) processed.`,
      });
      setEnrollStudent(null);
      setEnrollFrames([]);
      qc.invalidateQueries({ queryKey: ['students'] });
      qc.invalidateQueries({ queryKey: ['students-all'] });
      qc.invalidateQueries({ queryKey: ['analytics-overview'] });
    } catch (err: any) {
      setModalError(err.message || 'Enrollment failed');
    } finally {
      setEnrolling(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, roll no, or email..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            />
          </div>
          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="text-sm border border-slate-300 rounded-lg px-3 py-2 bg-white"
          >
            <option value="">All Departments</option>
            {(deptsRes?.data || []).map((d: any) => (
              <option key={d.id} value={d.id}>{d.code} — {d.name}</option>
            ))}
          </select>
        </div>
        {canEdit && (
          <button
            onClick={() => setShowAdd((v) => !v)}
            className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold px-3.5 py-2 rounded-lg"
          >
            <UserPlus className="w-4 h-4" /> Add Student
          </button>
        )}
      </div>

      <div className="bg-indigo-50 border border-indigo-200 text-indigo-900 rounded-lg px-3.5 py-2.5 text-xs flex items-center gap-2">
        <Upload className="w-4 h-4 shrink-0 text-indigo-600" />
        <span>
          <strong>Where to upload student face photos:</strong> Click <strong>Enroll Face</strong> or <strong>Re-Enroll</strong> on any student row below to upload JPG/PNG/WebP photos directly from your computer (no camera needed).
        </span>
      </div>

      {showAdd && (
        <form onSubmit={handleAdd} className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 md:grid-cols-6 gap-2.5">
          <input required placeholder="Roll Number" value={form.rollNumber} onChange={(e) => setForm({ ...form, rollNumber: e.target.value })} className="text-sm border border-slate-300 rounded-lg px-3 py-2" />
          <input required placeholder="Full Name" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="text-sm border border-slate-300 rounded-lg px-3 py-2" />
          <input required type="email" placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="text-sm border border-slate-300 rounded-lg px-3 py-2" />
          <select value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })} className="text-sm border border-slate-300 rounded-lg px-3 py-2">
            {(deptsRes?.data || []).map((d: any) => <option key={d.id} value={d.id}>{d.code}</option>)}
          </select>
          <div className="flex gap-2">
            <input type="number" min={1} max={5} value={form.year} onChange={(e) => setForm({ ...form, year: Number(e.target.value) })} className="w-16 text-sm border border-slate-300 rounded-lg px-2 py-2" />
            <input value={form.section} onChange={(e) => setForm({ ...form, section: e.target.value })} className="flex-1 text-sm border border-slate-300 rounded-lg px-2 py-2" />
          </div>
          <button type="submit" className="bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg px-3 py-2">Save</button>
        </form>
      )}

      {msg && (
        <div
          className={`text-xs border px-3.5 py-2 rounded-lg ${
            msg.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {msg.text}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase">
              <tr>
                <th className="px-4 py-3">Roll No</th>
                <th className="px-4 py-3">Student</th>
                <th className="px-4 py-3">Dept / Year</th>
                <th className="px-4 py-3">LBPH Status</th>
                <th className="px-4 py-3">Attendance</th>
                {canEdit && <th className="px-4 py-3 text-right">Face Photos</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(studentsRes?.data || []).map((s: any) => (
                <tr key={s.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-700">{s.rollNumber}</td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{s.fullName}</div>
                    <div className="text-xs text-slate-500">{s.email}</div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {s.departmentCode} · Y{s.year}-{s.section}
                  </td>
                  <td className="px-4 py-3">
                    {s.isEnrolled ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-full">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Enrolled #{s.lbphLabel}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold bg-amber-50 text-amber-700 px-2 py-0.5 rounded-full">
                        <Clock className="w-3.5 h-3.5" /> Pending
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs font-semibold text-slate-700">{s.attendancePercentage}%</td>
                  {canEdit && (
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => openEnrollModal(s)}
                        className="inline-flex items-center gap-1 text-xs font-semibold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 px-2.5 py-1.5 rounded-lg transition"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        {s.isEnrolled ? 'Re-Enroll Photos' : 'Enroll Face Photos'}
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Upload Face Photos Enrollment Modal */}
      {enrollStudent && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Upload Face Photos for Enrollment</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {enrollStudent.fullName} ({enrollStudent.rollNumber})
                </p>
              </div>
              <button onClick={closeEnrollModal} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                className="hidden"
                onChange={handleFilesSelected}
              />

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full border-2 border-dashed border-indigo-300 hover:border-indigo-500 bg-indigo-50/50 hover:bg-indigo-50 rounded-xl p-6 text-center transition"
              >
                <Upload className="w-8 h-8 text-indigo-600 mx-auto mb-2" />
                <div className="text-sm font-semibold text-slate-900">Click to select face photo(s) from your laptop</div>
                <div className="text-xs text-slate-500 mt-1">Supports JPG, PNG, WebP · Upload 1–10 photos (3–5 angles recommended)</div>
              </button>

              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-600 font-medium">{enrollFrames.length} / 10 photo(s) selected</span>
                <button
                  type="button"
                  onClick={addDemoSamples}
                  className="inline-flex items-center gap-1 text-indigo-600 hover:underline font-semibold"
                >
                  <Sparkles className="w-3.5 h-3.5" /> Add 3 synthetic demo photos
                </button>
              </div>

              {enrollFrames.length > 0 && (
                <div className="grid grid-cols-5 gap-2 max-h-40 overflow-y-auto">
                  {enrollFrames.map((src, i) => (
                    <div key={i} className="relative group rounded-lg overflow-hidden border border-slate-200 aspect-square bg-slate-100">
                      <img src={src} alt={`Sample ${i + 1}`} className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setEnrollFrames((prev) => prev.filter((_, idx) => idx !== i))}
                        className="absolute top-1 right-1 bg-slate-900/75 text-white rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {modalError && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {modalError}
                </div>
              )}

              <p className="text-[11px] text-slate-500">
                Photos are converted to LBPH histograms inside the local Python AI service (`ai-service/models/lbph_descriptors.json`) and raw images are never returned by the API.
              </p>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={closeEnrollModal}
                className="text-xs font-semibold text-slate-600 hover:text-slate-900 px-3 py-2 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={enrolling || enrollFrames.length === 0}
                onClick={submitEnrollment}
                className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold px-4 py-2 rounded-lg transition"
              >
                {enrolling && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Complete LBPH Enrollment
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
