import { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { me, logout as apiLogout } from '../api.js';

const AuthContext = createContext(null);

// Canal entre pestañas: cuando un tab hace login o logout, los demás tabs
// re-piden /auth/me para actualizar su estado.
function useBroadcast(onMessage) {
  useEffect(() => {
    const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('idc-auth') : null;
    if (bc) {
      bc.onmessage = (ev) => onMessage(ev.data);
      return () => bc.close();
    }
    // Fallback via storage event
    const handler = (e) => {
      if (e.key === 'idc-auth-signal') onMessage(JSON.parse(e.newValue || '{}'));
    };
    window.addEventListener('storage', handler);
    return () => window.removeEventListener('storage', handler);
  }, [onMessage]);
}

function broadcast(data) {
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel('idc-auth');
      bc.postMessage(data);
      bc.close();
      return;
    }
  } catch (_) { /* fallback abajo */ }
  try {
    localStorage.setItem('idc-auth-signal', JSON.stringify({ ...data, at: Date.now() }));
    localStorage.removeItem('idc-auth-signal');
  } catch (_) { /* no-op */ }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const lastRefreshAt = useRef(0);

  const refresh = useCallback(async ({ force = false } = {}) => {
    // Throttle: no más de una llamada por segundo salvo force.
    const now = Date.now();
    if (!force && now - lastRefreshAt.current < 1000) return user;
    lastRefreshAt.current = now;
    try {
      const u = await me();
      setUser(u);
      return u;
    } catch (_) {
      setUser(null);
      return null;
    }
  }, [user]);

  useEffect(() => { refresh({ force: true }).finally(() => setLoading(false)); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const logout = useCallback(async () => {
    try { await apiLogout(); } catch (_) { /* ignoramos: igual limpiamos localmente */ }
    setUser(null);
    broadcast({ type: 'logout' });
  }, []);

  // 1) Evento disparado por el axios interceptor al detectar 401 en rutas protegidas
  useEffect(() => {
    const handler = () => {
      setUser(null);
      broadcast({ type: 'logout' });
    };
    window.addEventListener('idc:auth-expired', handler);
    return () => window.removeEventListener('idc:auth-expired', handler);
  }, []);

  // 2) Re-sync cuando la pestaña vuelve al foco
  useEffect(() => {
    const onVis = () => { if (!document.hidden) refresh({ force: true }); };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('focus', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('focus', onVis);
    };
  }, [refresh]);

  // 3) Sync entre pestañas
  useBroadcast(useCallback((msg) => {
    if (msg?.type === 'logout') setUser(null);
    if (msg?.type === 'login') refresh({ force: true });
  }, [refresh]));

  const loginSync = useCallback((u) => {
    setUser(u);
    broadcast({ type: 'login' });
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, refresh, setUser: loginSync, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth fuera de <AuthProvider>');
  return ctx;
}

// Al navegar entre rutas protegidas, revalidamos ligera el estado.
function useRouteRefresh() {
  const loc = useLocation();
  const { refresh } = useAuth();
  useEffect(() => { refresh(); }, [loc.pathname]); // eslint-disable-line react-hooks/exhaustive-deps
}

export function RequireAuth({ children }) {
  const { user, loading } = useAuth();
  const loc = useLocation();
  useRouteRefresh();
  if (loading) return <div className="loading"><div className="spinner" /></div>;
  if (!user) {
    const next = encodeURIComponent(loc.pathname + loc.search);
    return <Navigate to={`/login?next=${next}`} replace />;
  }
  return children;
}

export function RequireAdmin({ children }) {
  const { user, loading } = useAuth();
  const loc = useLocation();
  useRouteRefresh();
  if (loading) return <div className="loading"><div className="spinner" /></div>;
  if (!user) {
    const next = encodeURIComponent(loc.pathname + loc.search);
    return <Navigate to={`/login?next=${next}`} replace />;
  }
  if (user.role !== 'admin') return <Navigate to="/mis-insignias" replace />;
  return children;
}
