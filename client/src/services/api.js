import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:5000/api' : '/api'),
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('devpulse_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('devpulse_token');
      localStorage.removeItem('devpulse_user');
      const path = window.location.pathname;
      const publicPaths = ['/login', '/register', '/forgot-password'];
      if (!publicPaths.includes(path) && !path.startsWith('/status/')) {
        window.location.assign('/login');
      }
    }
    return Promise.reject(error);
  },
);

export default api;
