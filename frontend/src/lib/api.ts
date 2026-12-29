export const API_URL = (import.meta.env.VITE_API_URL || 'http://127.0.0.1:5000/api').replace(/\/$/, '');
export const SOCKET_URL = (import.meta.env.VITE_SOCKET_URL || 'http://127.0.0.1:5000').replace(/\/$/, '');
export const INSTITUTE_NAME = import.meta.env.VITE_INSTITUTE_NAME || 'FaceAttend AI Institute of Technology';

export async function apiFetch<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const token = localStorage.getItem('faceattend_token');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_URL}${path.startsWith('/') ? path : `/${path}`}`, {
    ...options,
    headers,
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new Error(err.error || `Request failed (${res.status})`);
  }
  return res.json();
}

export async function downloadReport(format: 'csv' | 'xlsx' | 'pdf', reportType: 'daily' | 'weekly' | 'monthly'): Promise<void> {
  const token = localStorage.getItem('faceattend_token');
  const res = await fetch(`${API_URL}/reports/export?format=${format}&reportType=${reportType}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error('Export failed');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `faceattend_${reportType}_report.${format}`;
  a.click();
  URL.revokeObjectURL(url);
}
