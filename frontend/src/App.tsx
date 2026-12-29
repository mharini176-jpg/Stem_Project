import React, { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  LayoutDashboard,
  ScanFace,
  CalendarClock,
  Users,
  ClipboardCheck,
  BarChart3,
  FileSpreadsheet,
  ShieldCheck,
  LogOut,
  Cpu,
} from 'lucide-react';
import { useAuthStore } from './store/authStore';
import { apiFetch, SOCKET_URL, INSTITUTE_NAME } from './lib/api';
import { LoginView } from './components/LoginView';
import { DashboardTab } from './components/DashboardTab';
import { LiveAttendanceTab } from './components/LiveAttendanceTab';
import { SessionsTab } from './components/SessionsTab';
import { StudentsTab } from './components/StudentsTab';
import { AttendanceTab } from './components/AttendanceTab';
import { AnalyticsTab } from './components/AnalyticsTab';
import { ReportsTab } from './components/ReportsTab';
import { GovernanceTab } from './components/GovernanceTab';

const NAV = [
  { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
  { id: 'live', label: 'Live Attendance', icon: ScanFace },
  { id: 'sessions', label: 'Sessions', icon: CalendarClock },
  { id: 'students', label: 'Students & Enroll', icon: Users },
  { id: 'attendance', label: 'Attendance Logs', icon: ClipboardCheck },
  { id: 'analytics', label: 'IEEE Analytics', icon: BarChart3 },
  { id: 'reports', label: 'Reports & Export', icon: FileSpreadsheet },
  { id: 'governance', label: 'Governance', icon: ShieldCheck },
];

export default function App() {
  const { token, user, clearAuth } = useAuthStore();
  const qc = useQueryClient();
  const [tab, setTab] = useState('dashboard');
  const [liveEvents, setLiveEvents] = useState<any[]>([]);

  const { data: health } = useQuery({
    queryKey: ['backend-health'],
    queryFn: () => apiFetch('/health'),
    enabled: Boolean(token),
    refetchInterval: 15000,
  });

  useEffect(() => {
    if (!token) return;
    const socket = io(SOCKET_URL, { transports: ['websocket', 'polling'] });
    socket.on('attendance:marked', (payload) => {
      setLiveEvents((prev) => [payload, ...prev].slice(0, 15));
      qc.invalidateQueries({ queryKey: ['attendance'] });
      qc.invalidateQueries({ queryKey: ['analytics-overview'] });
    });
    socket.on('session:updated', () => {
      qc.invalidateQueries({ queryKey: ['sessions'] });
    });
    return () => {
      socket.disconnect();
    };
  }, [token, qc]);

  if (!token || !user) {
    return <LoginView />;
  }

  const logout = async () => {
    await apiFetch('/auth/logout', { method: 'POST' }).catch(() => {});
    clearAuth();
  };

  const activeNav = NAV.find((n) => n.id === tab)!;

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      <aside className="w-64 bg-slate-900 text-slate-200 flex flex-col shrink-0">
        <div className="px-5 py-5 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-indigo-600 flex items-center justify-center">
              <ScanFace className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="font-bold text-white text-sm leading-tight">FaceAttend AI</div>
              <div className="text-[11px] text-slate-400">LBPH 5-Frame Engine</div>
            </div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          {NAV.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition ${
                  active
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 space-y-3">
          <div className="text-[11px] bg-slate-800/80 rounded-lg px-3 py-2 space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-slate-400 flex items-center gap-1"><Cpu className="w-3 h-3" /> AI Service</span>
              <span className={health?.aiService?.status === 'ok' ? 'text-emerald-400 font-semibold' : 'text-amber-400 font-semibold'}>
                {health?.aiService?.status === 'ok' ? 'Online' : 'Offline'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Database</span>
              <span className="text-sky-400 font-semibold uppercase">{health?.dbDriver || 'sqlite'}</span>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white truncate">{user.fullName}</div>
              <div className="text-[11px] text-slate-400">{user.role}</div>
            </div>
            <button onClick={logout} title="Sign out" className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white">
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      <main className="flex-1 min-w-0 flex flex-col">
        <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-lg font-bold text-slate-900">{activeNav.label}</h1>
            <p className="text-xs text-slate-500">{INSTITUTE_NAME}</p>
          </div>
          <div className="hidden sm:flex items-center gap-2 text-xs">
            <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold px-2.5 py-1 rounded-full">
              5-Frame Validation Enforced
            </span>
          </div>
        </header>

        <div className="p-6 flex-1 max-w-7xl w-full mx-auto">
          {tab === 'dashboard' && <DashboardTab liveEvents={liveEvents} onNavigate={setTab} />}
          {tab === 'live' && <LiveAttendanceTab />}
          {tab === 'sessions' && <SessionsTab role={user.role} />}
          {tab === 'students' && <StudentsTab role={user.role} />}
          {tab === 'attendance' && <AttendanceTab role={user.role} />}
          {tab === 'analytics' && <AnalyticsTab />}
          {tab === 'reports' && <ReportsTab />}
          {tab === 'governance' && <GovernanceTab role={user.role} />}
        </div>
      </main>
    </div>
  );
}
