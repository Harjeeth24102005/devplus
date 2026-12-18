import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import api from '../services/api';

const AuthContext = createContext(null);

const applyTheme = (theme = 'editorial') => {
  document.documentElement.setAttribute('data-theme', theme || 'editorial');
};

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('devpulse_user') || 'null');
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(() => Boolean(localStorage.getItem('devpulse_token')));

  useEffect(() => {
    applyTheme(user?.preferences?.theme || 'editorial');
  }, [user?.preferences?.theme]);

  useEffect(() => {
    const token = localStorage.getItem('devpulse_token');
    if (!token) {
      setLoading(false);
      return;
    }
    api.get('/auth/me')
      .then(({ data }) => {
        setUser(data.data);
        localStorage.setItem('devpulse_user', JSON.stringify(data.data));
      })
      .catch(() => {
        localStorage.removeItem('devpulse_token');
        localStorage.removeItem('devpulse_user');
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (credentials) => {
    const { data } = await api.post('/auth/login', credentials);
    localStorage.setItem('devpulse_token', data.data.token);
    localStorage.setItem('devpulse_user', JSON.stringify(data.data.user));
    setUser(data.data.user);
    return data.data.user;
  }, []);

  const register = useCallback(async (details) => {
    const { data } = await api.post('/auth/register', details);
    localStorage.setItem('devpulse_token', data.data.token);
    localStorage.setItem('devpulse_user', JSON.stringify(data.data.user));
    setUser(data.data.user);
    return data.data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Clear local session regardless of network outcome
    }
    localStorage.removeItem('devpulse_token');
    localStorage.removeItem('devpulse_user');
    setUser(null);
    applyTheme('editorial');
  }, []);

  const updateLocalUser = useCallback((updatedUser) => {
    localStorage.setItem('devpulse_user', JSON.stringify(updatedUser));
    setUser(updatedUser);
  }, []);

  const value = useMemo(
    () => ({ user, loading, login, register, logout, updateLocalUser }),
    [user, loading, login, register, logout, updateLocalUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
