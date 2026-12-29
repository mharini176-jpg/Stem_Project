import React, { useState } from 'react';
import { ShieldCheck, ScanFace, Loader2 } from 'lucide-react';
import { apiFetch, INSTITUTE_NAME } from '../lib/api';
import { useAuthStore } from '../store/authStore';

export function LoginView() {
  const setAuth = useAuthStore((s) => s.setAuth);
  const [email, setEmail] = useState('admin@faceattend.ai');
  const [password, setPassword] = useState('Admin@123');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await apiFetch('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setAuth(data.token, data.user);
    } catch (err: any) {
      setError(err.message || 'Sign in failed');
    } finally {
      setLoading(false);
    }
  };

  const quickFill = (roleEmail: string, rolePass: string) => {
    setEmail(roleEmail);
    setPassword(rolePass);
    setError('');
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 flex items-center justify-center p-6">
      <div className="w-full max-w-4xl grid md:grid-cols-2 rounded-2xl overflow-hidden shadow-2xl border border-slate-800 bg-white">
        <div className="bg-slate-900 text-white p-10 flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-2.5 bg-indigo-500/20 text-indigo-300 px-3 py-1.5 rounded-full text-xs font-semibold mb-6">
              <ScanFace className="w-4 h-4" />
              Multi-Frame LBPH Validation
            </div>
            <h1 className="text-3xl font-bold tracking-tight leading-tight">
              FaceAttend AI
            </h1>
            <p className="text-slate-300 mt-3 text-sm leading-relaxed">
              Enterprise facial recognition attendance management built on the IEEE 5-consecutive-frame LBPH validation pipeline.
            </p>
            <div className="mt-8 grid grid-cols-2 gap-3 text-xs">
              <div className="bg-slate-800/80 border border-slate-700 rounded-xl p-3">
                <div className="text-slate-400">5-Frame Accuracy</div>
                <div className="text-xl font-bold text-emerald-400 mt-0.5">98.0%</div>
                <div className="text-slate-500 mt-0.5">vs 87.4% single-frame</div>
              </div>
              <div className="bg-slate-800/80 border border-slate-700 rounded-xl p-3">
                <div className="text-slate-400">Impostor FAR</div>
                <div className="text-xl font-bold text-indigo-400 mt-0.5">3.1%</div>
                <div className="text-slate-500 mt-0.5">vs 18.7% single-frame</div>
              </div>
            </div>
          </div>
          <div className="mt-8 pt-6 border-t border-slate-800 text-xs text-slate-400 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            {INSTITUTE_NAME}
          </div>
        </div>

        <div className="p-10 flex flex-col justify-center">
          <h2 className="text-2xl font-bold text-slate-900">Sign in</h2>
          <p className="text-sm text-slate-500 mt-1">Access the attendance console and live AI stream.</p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1.5">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1.5">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            {error && (
              <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-semibold py-2.5 rounded-lg text-sm transition flex items-center justify-center gap-2"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              Sign in to Dashboard
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-slate-200">
            <div className="text-xs font-medium text-slate-500 mb-2.5">Demo accounts (click to fill)</div>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => quickFill('admin@faceattend.ai', 'Admin@123')}
                className="text-xs font-medium border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50 rounded-lg py-1.5 px-2 transition"
              >
                Admin
              </button>
              <button
                type="button"
                onClick={() => quickFill('faculty@faceattend.ai', 'Faculty@123')}
                className="text-xs font-medium border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50 rounded-lg py-1.5 px-2 transition"
              >
                Faculty
              </button>
              <button
                type="button"
                onClick={() => quickFill('student@faceattend.ai', 'Student@123')}
                className="text-xs font-medium border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50 rounded-lg py-1.5 px-2 transition"
              >
                Student
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
