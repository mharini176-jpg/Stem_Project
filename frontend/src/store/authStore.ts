import { create } from 'zustand';

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  role: 'ADMIN' | 'FACULTY' | 'STUDENT';
}

interface AuthState {
  token: string | null;
  user: UserProfile | null;
  setAuth: (token: string, user: UserProfile) => void;
  clearAuth: () => void;
}

const storedToken = localStorage.getItem('faceattend_token');
const storedUser = localStorage.getItem('faceattend_user');

export const useAuthStore = create<AuthState>((set) => ({
  token: storedToken,
  user: storedUser ? (JSON.parse(storedUser) as UserProfile) : null,
  setAuth: (token, user) => {
    localStorage.setItem('faceattend_token', token);
    localStorage.setItem('faceattend_user', JSON.stringify(user));
    set({ token, user });
  },
  clearAuth: () => {
    localStorage.removeItem('faceattend_token');
    localStorage.removeItem('faceattend_user');
    set({ token: null, user: null });
  },
}));
