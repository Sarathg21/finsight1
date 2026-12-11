import { useEffect, useState } from 'react';
import { Outlet, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Sidebar from './Sidebar';
import Topbar from './Topbar';

export default function Layout() {
  const auth = useAuth();
  const location = useLocation();
  const { user, loading } = auth || { user: null, loading: true };
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 768px)').matches : false
  );
  // Desktop sidebar is expanded by default; mobile drawer stays closed until toggled.
  const [desktopCollapsed, setDesktopCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const mq = window.matchMedia('(max-width: 768px)');
    const handleChange = (e) => {
      setIsMobile(e.matches);
      if (!e.matches) {
        setMobileOpen(false);
      }
    };
    setIsMobile(mq.matches);
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  if (loading) {
    return (
      <div style={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--clr-bg)' }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{
            width: '36px', height: '36px',
            border: '3px solid var(--clr-primary-dim)',
            borderTopColor: 'var(--clr-primary)',
            borderRadius: '50%',
            animation: 'spin 0.8s linear infinite',
            margin: '0 auto 14px',
          }} />
          <div style={{ fontSize: '0.82rem', color: 'var(--clr-text-muted)', fontWeight: 600, letterSpacing: '0.06em' }}>
            LOADING FINSIGHT...
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  const collapsed = isMobile ? false : desktopCollapsed;
  const isMobileDrawerOpen = isMobile && mobileOpen;
  const toggle = () => {
    if (isMobile) {
      setMobileOpen(o => !o);
    } else {
      setDesktopCollapsed(c => !c);
    }
  };

  const isAdminRoute = location.pathname.startsWith('/admin');
  const layoutStyle = !isMobile && desktopCollapsed
    ? { '--sidebar-w': 'var(--sidebar-collapsed)' }
    : undefined;

  return (
    <div className="flex h-screen w-full overflow-hidden bg-slate-50" style={layoutStyle}>
      {/* Mobile backdrop - mounted only when mobile drawer is open */}
      {isMobileDrawerOpen && (
        <div
          className="sidebar-backdrop visible"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <Sidebar
        collapsed={collapsed}
        onToggle={toggle}
        mobileOpen={isMobileDrawerOpen}
        onNavigate={() => setMobileOpen(false)}
      />

      <div className="flex flex-col flex-1 min-w-0 h-screen overflow-hidden transition-all duration-300 ease-in-out relative">
        <Topbar />

        <main className={`${isAdminRoute ? 'min-w-0 p-5 bg-gray-50 overflow-y-auto overflow-x-hidden' : 'page-content overflow-y-auto overflow-x-hidden'} flex-1 relative`}>
          {isAdminRoute ? (
            <div className="flex min-h-full w-full flex-col">
              <Outlet />
            </div>
          ) : (
            <Outlet />
          )}
        </main>
      </div>
    </div>
  );
}
