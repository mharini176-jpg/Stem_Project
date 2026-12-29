import React, { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  RotateCcw,
  Sparkles,
  AlertCircle,
  Upload,
  Layers,
  Play,
  Pause,
  UserCheck,
  Plus,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { resizeImageToDataUrl } from '../lib/image';

export function LiveAttendanceTab() {
  const qc = useQueryClient();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const scanBusyRef = useRef(false);
  const lastAutoMarkedKeyRef = useRef('');

  const [camActive, setCamActive] = useState(false);
  const [autoScan, setAutoScan] = useState(true);
  const [autoMark, setAutoMark] = useState(true);
  const [liveSnapshot, setLiveSnapshot] = useState<string | null>(null);
  const [uploadedPreview, setUploadedPreview] = useState<string | null>(null);
  const [uploadedName, setUploadedName] = useState('');
  const [selectedSessionId, setSelectedSessionId] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [matchedRefPhoto, setMatchedRefPhoto] = useState<string | null>(null);
  const [result, setResult] = useState<any>(null);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err' | 'info'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const { data: sessionsRes } = useQuery({
    queryKey: ['sessions'],
    queryFn: () => apiFetch('/sessions'),
  });
  const { data: studentsRes } = useQuery({
    queryKey: ['students-all'],
    queryFn: () => apiFetch('/students?pageSize=50'),
  });
  const { data: aiHealth } = useQuery({
    queryKey: ['ai-health'],
    queryFn: () => apiFetch('/ai/health'),
    refetchInterval: 10000,
  });

  const sessions = sessionsRes?.data || [];
  const students = studentsRes?.data || [];

  // Default to first ACTIVE session, else SCHEDULED, else first session.
  useEffect(() => {
    if (!sessions.length) return;
    if (!selectedSessionId || !sessions.some((s: any) => s.id === selectedSessionId)) {
      const preferred =
        sessions.find((s: any) => s.status === 'ACTIVE') ||
        sessions.find((s: any) => s.status === 'SCHEDULED') ||
        sessions[0];
      setSelectedSessionId(preferred.id);
    }
  }, [sessions, selectedSessionId]);

  // Default student to first enrolled student that has an uploaded reference photo (if any).
  useEffect(() => {
    if (!students.length) return;
    if (!selectedStudentId) {
      const preferred =
        students.find((s: any) => s.hasReferencePhoto) ||
        students.find((s: any) => s.isEnrolled) ||
        students[0];
      if (preferred) setSelectedStudentId(preferred.id);
    }
  }, [students, selectedStudentId]);

  const activeSession = sessions.find((s: any) => s.id === selectedSessionId);
  const activeStudent = students.find((s: any) => s.id === selectedStudentId);

  // Load enrolled reference photo whenever the matched/selected student changes.
  useEffect(() => {
    if (!selectedStudentId) {
      setMatchedRefPhoto(null);
      return;
    }
    let cancelled = false;
    apiFetch(`/enrollment/photo/${selectedStudentId}`)
      .then((res) => {
        if (!cancelled) setMatchedRefPhoto(res.hasPhoto ? res.dataUrl : null);
      })
      .catch(() => {
        if (!cancelled) setMatchedRefPhoto(null);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedStudentId]);

  const selectMatchedStudent = (lbphLabel: number | null | undefined) => {
    if (!lbphLabel) return null;
    const match = students.find((s: any) => s.lbphLabel === lbphLabel);
    if (match) setSelectedStudentId(match.id);
    return match;
  };

  const commitAttendance = async (studentObj: any, recData: any) => {
    if (!studentObj || !selectedSessionId || !recData?.validated) return;
    const key = `${selectedSessionId}:${studentObj.id}`;
    if (lastAutoMarkedKeyRef.current === key) return;
    lastAutoMarkedKeyRef.current = key;
    try {
      const res = await apiFetch('/attendance/mark-live', {
        method: 'POST',
        body: JSON.stringify({
          studentId: studentObj.id,
          sessionId: selectedSessionId,
          confidence: recData.confidence,
          framesValidated: recData.consecutiveFrames,
        }),
      });
      qc.invalidateQueries({ queryKey: ['attendance'] });
      qc.invalidateQueries({ queryKey: ['sessions'] });
      qc.invalidateQueries({ queryKey: ['analytics-overview'] });
      qc.invalidateQueries({ queryKey: ['students'] });
      if (res.action === 'updated') {
        setStatusMsg({
          type: 'ok',
          text: `Verified & UPDATED Attendance: ${studentObj.fullName} (${studentObj.rollNumber}) upgraded from ${res.data.previousStatus} → PRESENT!`,
        });
      } else if (res.action === 'created') {
        setStatusMsg({
          type: 'ok',
          text: `Verified & Marked PRESENT: ${studentObj.fullName} (${studentObj.rollNumber}) across ${recData.consecutiveFrames}/5 frames!`,
        });
      } else {
        setStatusMsg({
          type: 'ok',
          text: `Identity Confirmed: ${studentObj.fullName} (${studentObj.rollNumber}) — Already marked ${res.data.status} in this session.`,
        });
      }
    } catch (err: any) {
      lastAutoMarkedKeyRef.current = '';
      setStatusMsg({ type: 'err', text: `Attendance update failed: ${err.message}` });
    }
  };

  const processLiveFrame = async (streamId: string, frame: string) => {
    setLiveSnapshot(frame);
    const data = await apiFetch('/ai/recognize', {
      method: 'POST',
      body: JSON.stringify({ streamId, frame }),
    });
    setResult(data);
    const match = selectMatchedStudent(data.lbphLabel);
    if (data.validated && match && autoMark) {
      await commitAttendance(match, data);
    } else if (data.validated && match) {
      setStatusMsg({
        type: 'ok',
        text: `Match Confirmed (5/5): ${match.fullName} (${match.rollNumber}) — ${data.similarityPct ?? ''}% similarity. Click "Update Attendance" to save.`,
      });
    } else if (data.matched && match) {
      setStatusMsg({
        type: 'info',
        text: `Matching ${match.fullName} (${data.consecutiveFrames}/${data.requiredFrames} frames · ${data.similarityPct ?? ''}% match)...`,
      });
    } else if (data.matched) {
      setStatusMsg({
        type: 'info',
        text: `${data.reason} (LBPH #${data.lbphLabel} not linked to a student record)`,
      });
    } else {
      setStatusMsg({
        type: 'err',
        text: `${data.reason}. Enroll student photos in "Students & Enroll" first so the face can be matched.`,
      });
    }
    return { data, match };
  };

  const captureFromVideo = async (): Promise<string | null> => {
    const video = videoRef.current;
    const c = canvasRef.current;
    if (!video || !c || video.readyState < 2 || video.videoWidth === 0) return null;
    const scale = Math.min(1, 480 / Math.max(video.videoWidth, video.videoHeight));
    c.width = Math.max(1, Math.round(video.videoWidth * scale));
    c.height = Math.max(1, Math.round(video.videoHeight * scale));
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.85);
  };

  // Automatic live webcam scanning loop (every 650ms while camActive && autoScan)
  useEffect(() => {
    if (!camActive || !autoScan) return;
    const timer = window.setInterval(async () => {
      if (scanBusyRef.current) return;
      const frame = await captureFromVideo();
      if (!frame) return;
      scanBusyRef.current = true;
      try {
        await processLiveFrame('web-cam', frame);
      } catch (err: any) {
        setStatusMsg({ type: 'err', text: err.message });
      } finally {
        scanBusyRef.current = false;
      }
    }, 650);
    return () => window.clearInterval(timer);
  }, [camActive, autoScan, autoMark, selectedSessionId, students]);

  const startCamera = async () => {
    setUploadedPreview(null);
    lastAutoMarkedKeyRef.current = '';
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setStatusMsg({
        type: 'err',
        text: 'Browser camera API is unavailable. Click "Upload Photo(s)" instead.',
      });
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCamActive(true);
      setAutoScan(true);
      setStatusMsg({
        type: 'info',
        text: 'Live camera active & Auto-Scan ON — hold your face steady to confirm across 5 frames and auto-update attendance.',
      });
    } catch (err: any) {
      setStatusMsg({
        type: 'err',
        text: `Camera access blocked (${err.message}). Fix via Windows Settings → Privacy & security → Camera, or use "Upload Photo(s)".`,
      });
    }
  };

  const stopCamera = () => {
    const stream = videoRef.current?.srcObject as MediaStream | null;
    stream?.getTracks().forEach((t) => t.stop());
    if (videoRef.current) videoRef.current.srcObject = null;
    setCamActive(false);
  };

  // Cleanup webcam on unmount
  useEffect(() => {
    return () => {
      const stream = videoRef.current?.srcObject as MediaStream | null;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const captureSingleFrame = async () => {
    const frame = await captureFromVideo();
    if (!frame) {
      setStatusMsg({ type: 'err', text: 'Camera frame not ready yet. Wait a second and try again.' });
      return;
    }
    setBusy(true);
    try {
      await processLiveFrame('web-cam', frame);
    } catch (err: any) {
      setStatusMsg({ type: 'err', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    stopCamera();
    lastAutoMarkedKeyRef.current = '';
    setBusy(true);
    try {
      for (const file of files) {
        const frame = await resizeImageToDataUrl(file, 480, 0.85);
        setUploadedPreview(frame);
        setUploadedName(file.name);
        await processLiveFrame('web-upload', frame);
      }
    } catch (err: any) {
      setStatusMsg({ type: 'err', text: err.message });
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const verifyUploadedFiveFrames = async () => {
    if (!uploadedPreview) return;
    lastAutoMarkedKeyRef.current = '';
    setBusy(true);
    try {
      for (let i = 0; i < 5; i++) {
        const { data } = await processLiveFrame('web-upload', uploadedPreview);
        if (!data.matched) break;
      }
    } catch (err: any) {
      setStatusMsg({ type: 'err', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const sendSimulatedFrame = async () => {
    if (!activeStudent) return;
    setBusy(true);
    try {
      const label = activeStudent.lbphLabel || 116;
      const data = await apiFetch('/ai/recognize', {
        method: 'POST',
        body: JSON.stringify({
          streamId: 'web-sim',
          simulatedLabel: label,
          simulatedConfidence: 28.5 + Math.random() * 10,
        }),
      });
      setResult(data);
      if (data.validated && autoMark) {
        await commitAttendance(activeStudent, data);
      } else {
        setStatusMsg({ type: data.validated ? 'ok' : 'info', text: data.reason });
      }
    } catch (err: any) {
      setStatusMsg({ type: 'err', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const resetValidator = async () => {
    lastAutoMarkedKeyRef.current = '';
    await Promise.all([
      apiFetch('/ai/reset-validation', { method: 'POST', body: JSON.stringify({ streamId: 'web-cam' }) }),
      apiFetch('/ai/reset-validation', { method: 'POST', body: JSON.stringify({ streamId: 'web-upload' }) }),
      apiFetch('/ai/reset-validation', { method: 'POST', body: JSON.stringify({ streamId: 'web-sim' }) }),
    ]).catch(() => {});
    setResult(null);
    setLiveSnapshot(null);
    setStatusMsg({ type: 'info', text: '5-frame validation window reset.' });
  };

  const createNewLiveSession = async () => {
    setBusy(true);
    try {
      const created = await apiFetch('/sessions', {
        method: 'POST',
        body: JSON.stringify({
          courseId: 'crs-cv',
          facultyId: 'fac-1',
          title: `Live Attendance — ${new Date().toLocaleTimeString()}`,
          room: 'LH-301',
        }),
      });
      await apiFetch(`/sessions/${created.data.id}/start`, { method: 'POST' });
      await qc.invalidateQueries({ queryKey: ['sessions'] });
      setSelectedSessionId(created.data.id);
      lastAutoMarkedKeyRef.current = '';
      setStatusMsg({ type: 'ok', text: `Started new ACTIVE session: ${created.data.title}` });
    } catch (err: any) {
      setStatusMsg({ type: 'err', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const consecutive = result?.consecutiveFrames || 0;
  const required = result?.requiredFrames || 5;
  const displayLivePhoto = uploadedPreview || liveSnapshot;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="lg:col-span-2 space-y-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
          <input
            ref={uploadInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            className="hidden"
            onChange={handlePhotoUpload}
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Live Camera & Photo Verification</h2>
              <p className="text-xs text-slate-500">
                AI Engine: <span className="font-mono font-semibold text-indigo-600">{aiHealth?.backend || 'checking...'}</span>
                {' · '}Enrolled in AI model: <span className="font-semibold text-slate-800">{aiHealth?.enrolledLabelsCount ?? 0}</span>
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {!camActive ? (
                <button
                  onClick={startCamera}
                  className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold px-3.5 py-2 rounded-lg"
                >
                  <Camera className="w-4 h-4" /> Start Live Camera
                </button>
              ) : (
                <>
                  <button
                    onClick={() => setAutoScan((v) => !v)}
                    className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-lg ${
                      autoScan ? 'bg-amber-500 hover:bg-amber-600 text-white' : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                    }`}
                  >
                    {autoScan ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    {autoScan ? 'Pause Auto-Scan' : 'Resume Auto-Scan'}
                  </button>
                  <button
                    onClick={stopCamera}
                    className="inline-flex items-center gap-1.5 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold px-3 py-2 rounded-lg"
                  >
                    <CameraOff className="w-4 h-4" /> Stop
                  </button>
                </>
              )}
              <button
                onClick={() => uploadInputRef.current?.click()}
                disabled={busy}
                className="inline-flex items-center gap-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold px-3 py-2 rounded-lg"
              >
                <Upload className="w-4 h-4" /> Upload Photo(s)
              </button>
              <button
                onClick={resetValidator}
                className="inline-flex items-center gap-1.5 border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold px-3 py-2 rounded-lg"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset
              </button>
            </div>
          </div>

          <div className="relative bg-slate-950 rounded-xl overflow-hidden aspect-video flex items-center justify-center">
            <video ref={videoRef} className={`w-full h-full object-cover ${camActive ? 'block' : 'hidden'}`} muted playsInline />
            <canvas ref={canvasRef} className="hidden" />
            {!camActive && uploadedPreview && (
              <img src={uploadedPreview} alt={uploadedName} className="w-full h-full object-contain bg-slate-950" />
            )}
            {!camActive && !uploadedPreview && (
              <div className="text-center text-slate-400 px-6">
                <Camera className="w-10 h-10 mx-auto mb-2 text-indigo-400" />
                <p className="text-sm font-semibold text-white">Start Live Camera or Upload a Photo</p>
                <p className="text-xs mt-1 max-w-md mx-auto">
                  The live photo is compared against enrolled student photos, confirmed across 5 consecutive frames, and attendance is updated automatically.
                </p>
              </div>
            )}
            {camActive && autoScan && (
              <div className="absolute top-3 left-3 bg-emerald-600/90 text-white text-[11px] font-semibold px-2.5 py-1 rounded-full flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                AUTO-SCANNING
              </div>
            )}
            {result && (
              <div className="absolute bottom-3 left-3 right-3 bg-slate-900/85 backdrop-blur text-white rounded-lg p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span>
                  {result.matched && activeStudent?.lbphLabel === result.lbphLabel ? (
                    <strong className="text-emerald-300">{activeStudent.fullName}</strong>
                  ) : (
                    <>Label: <strong>{result.lbphLabel ?? 'None'}</strong></>
                  )}
                  {' · '}Match: <strong>{result.similarityPct ?? '—'}%</strong>
                  {' · '}Dist: <strong>{result.confidence}</strong>
                  {' · '}<strong>{result.latencyMs}ms</strong>
                </span>
                <span className={result.validated ? 'text-emerald-400 font-semibold' : 'text-amber-300 font-semibold'}>
                  {consecutive}/{required} frames
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2 items-center">
            {camActive && (
              <button
                onClick={captureSingleFrame}
                disabled={busy}
                className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold px-4 py-2 rounded-lg disabled:opacity-60"
              >
                <Camera className="w-4 h-4" /> Capture Frame Now
              </button>
            )}
            {uploadedPreview && !camActive && (
              <button
                onClick={verifyUploadedFiveFrames}
                disabled={busy}
                className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold px-4 py-2 rounded-lg disabled:opacity-60"
              >
                <Layers className="w-4 h-4" /> Verify Photo &amp; Update Attendance (5/5)
              </button>
            )}
            <button
              onClick={() => commitAttendance(activeStudent, result)}
              disabled={busy || !result?.validated}
              className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold px-4 py-2 rounded-lg transition"
            >
              <CheckCircle2 className="w-4 h-4" /> Update Attendance
            </button>
            <button
              onClick={sendSimulatedFrame}
              disabled={busy}
              className="inline-flex items-center gap-1.5 border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold px-3 py-2 rounded-lg disabled:opacity-60"
            >
              <Sparkles className="w-3.5 h-3.5" /> Test Frame ({consecutive}/{required})
            </button>
          </div>

          {statusMsg && (
            <div
              className={`text-xs px-3.5 py-2.5 rounded-lg border flex items-center gap-2 ${
                statusMsg.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : statusMsg.type === 'err'
                  ? 'bg-red-50 border-red-200 text-red-800'
                  : 'bg-sky-50 border-sky-200 text-sky-800'
              }`}
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              {statusMsg.text}
            </div>
          )}
        </div>

        {/* Side-by-side Live vs Enrolled Reference Photo Confirmation */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-indigo-600" />
              Identity Confirmation (Live Photo vs. Uploaded Student Photo)
            </h3>
            {result?.validated && (
              <span className="text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                MATCH VERIFIED · {result.similarityPct ?? '—'}%
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50">
              <div className="px-3 py-1.5 text-[11px] font-semibold text-slate-600 bg-slate-100 border-b border-slate-200">
                Captured Live / Uploaded Photo
              </div>
              <div className="aspect-square flex items-center justify-center bg-slate-900">
                {displayLivePhoto ? (
                  <img src={displayLivePhoto} alt="Live capture" className="w-full h-full object-cover" />
                ) : (
                  <span className="text-xs text-slate-400 px-4 text-center">No frame captured yet</span>
                )}
              </div>
            </div>

            <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50">
              <div className="px-3 py-1.5 text-[11px] font-semibold text-slate-600 bg-slate-100 border-b border-slate-200 truncate">
                Enrolled Photo — {activeStudent ? `${activeStudent.fullName} (${activeStudent.rollNumber})` : 'Select student'}
              </div>
              <div className="aspect-square flex items-center justify-center bg-slate-100">
                {matchedRefPhoto ? (
                  <img src={matchedRefPhoto} alt={activeStudent?.fullName || 'Enrolled'} className="w-full h-full object-cover" />
                ) : (
                  <span className="text-xs text-slate-500 px-4 text-center">
                    No reference photo saved yet. Re-enroll in <strong>Students &amp; Enroll</strong> to save a preview.
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Validation Context</h3>
            <button
              onClick={createNewLiveSession}
              disabled={busy}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:underline"
            >
              <Plus className="w-3.5 h-3.5" /> New Live Session
            </button>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Classroom Session</label>
            <select
              value={selectedSessionId}
              onChange={(e) => {
                setSelectedSessionId(e.target.value);
                lastAutoMarkedKeyRef.current = '';
              }}
              className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2"
            >
              {sessions.map((s: any) => (
                <option key={s.id} value={s.id}>
                  [{s.status}] {s.title}
                </option>
              ))}
            </select>
            {activeSession?.status === 'ENDED' && (
              <p className="text-[11px] text-amber-700 mt-1.5">
                This session is ENDED. Matching will still upgrade ABSENT → PRESENT, or click <strong>New Live Session</strong> above.
              </p>
            )}
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Matched / Target Student</label>
            <select
              value={selectedStudentId}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2"
            >
              {students.map((s: any) => (
                <option key={s.id} value={s.id}>
                  {s.rollNumber} — {s.fullName} {s.hasReferencePhoto ? '★ Photo Enrolled' : s.lbphLabel ? `(LBPH #${s.lbphLabel})` : '(Unenrolled)'}
                </option>
              ))}
            </select>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={autoMark}
              onChange={(e) => setAutoMark(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600"
            />
            Auto-update attendance to <strong>PRESENT</strong> on 5/5 match
          </label>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">5-Consecutive-Frame Progress</h3>
          <div className="flex items-center justify-between gap-2 mb-3">
            {[1, 2, 3, 4, 5].map((n) => (
              <div
                key={n}
                className={`flex-1 h-10 rounded-lg flex items-center justify-center font-bold text-sm border transition ${
                  consecutive >= n
                    ? result?.validated
                      ? 'bg-emerald-600 border-emerald-600 text-white'
                      : 'bg-indigo-600 border-indigo-600 text-white'
                    : 'bg-slate-50 border-slate-200 text-slate-400'
                }`}
              >
                {n}
              </div>
            ))}
          </div>
          <p className="text-xs text-slate-500">
            Attendance updates automatically once the same enrolled student matches 5 consecutive frames under LBPH distance <code>65.0</code>.
          </p>
        </div>
      </div>
    </div>
  );
}
