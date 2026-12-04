import React, { Suspense, lazy, useEffect, useState } from 'react';
import { Sidebar } from '@/components/admin/Sidebar';
import { Dashboard } from '@/components/admin/Dashboard';
import { AmenitiesManager } from '@/components/admin/AmenitiesManager';
import { Header } from '@/components/admin/Header';
import { Footer } from '@/components/admin/Footer';
import { Toaster } from '@/components/ui/toaster';
import { LoginPage } from '@/components/auth/LoginPage';
import { ResetPasswordPage } from '@/components/auth/ResetPasswordPage';
import { getAdminUser, onAdminAuthChange, getAdminRole } from '@/lib/admin-auth';

const AnalyticsManager = lazy(() => import('@/components/admin/AnalyticsManager').then((module) => ({ default: module.AnalyticsManager })));
const PropertiesManager = lazy(() => import('@/components/admin/PropertiesManager').then((module) => ({ default: module.PropertiesManager })));
const BlogManager = lazy(() => import('@/components/admin/BlogManager').then((module) => ({ default: module.BlogManager })));
// Lazy like the other tabs: the panel owns its own hooks, and in Worker mode those
// hooks are the only caller of /admin/content/*. Routing it is what makes the
// queue visible -- the component existed, compiled and was mounted by nothing.
const ContentAutomationManager = lazy(() => import('@/components/admin/ContentAutomationManager').then((module) => ({ default: module.ContentAutomationManager })));
const ExperiencesManager = lazy(() => import('@/components/admin/ExperiencesManager').then((module) => ({ default: module.ExperiencesManager })));
const InquiriesManager = lazy(() => import('@/components/admin/InquiriesManager').then((module) => ({ default: module.InquiriesManager })));
const OwnersManager = lazy(() => import('@/components/admin/OwnersManager').then((module) => ({ default: module.OwnersManager })));
const GuestsManager = lazy(() => import('@/components/admin/GuestsManager').then((module) => ({ default: module.GuestsManager })));
const BookingsManager = lazy(() => import('@/components/admin/BookingsManager').then((module) => ({ default: module.BookingsManager })));
const ReEngagementDashboard = lazy(() => import('@/components/admin/ReEngagementDashboard').then((module) => ({ default: module.ReEngagementDashboard })));
const SEOManager = lazy(() => import('@/components/admin/SEOManager').then((module) => ({ default: module.SEOManager })));
const AccountingSystem = lazy(() => import('@/components/admin/accounting/AccountingSystem').then((module) => ({ default: module.AccountingSystem })));
const UsersManager = lazy(() => import('@/components/admin/UsersManager').then((module) => ({ default: module.UsersManager })));

export type AdminRole = 'super_admin' | 'admin';

// Sections only visible to super admins; everything else is open to all logins.
const SUPER_ADMIN_ONLY_SECTIONS = ['accounting', 'users'];

function App() {
  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [role, setRole] = useState<AdminRole | null>(null);
  const [activeSection, setActiveSection] = useState(() => localStorage.getItem('activeSection') || 'dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getAdminUser()
      .then((adminUser) => {
        if (cancelled) return;
        setUser(adminUser);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setUser(null);
        setLoading(false);
      });

    const unsubscribe = onAdminAuthChange((adminUser) => {
      if (!cancelled) setUser(adminUser);
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!user) {
      setRole(null);
      return;
    }
    let cancelled = false;
    getAdminRole(user)
      .then((resolvedRole) => {
        if (!cancelled) setRole(resolvedRole);
      })
      .catch(() => {
        if (!cancelled) setRole('super_admin');
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  useEffect(() => {
    localStorage.setItem('activeSection', activeSection);
  }, [activeSection]);

  // Public password-reset route (deep link /reset-password?token=...).
  const isResetRoute =
    typeof window !== 'undefined' && window.location.pathname.replace(/\/+$/, '') === '/reset-password';
  if (isResetRoute) {
    return <ResetPasswordPage />;
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="text-lg">Loading...</div>
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  if (!role) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="text-lg">Loading...</div>
      </div>
    );
  }

  // Admins get the whole dashboard except the super-admin-only sections.
  const effectiveSection =
    role !== 'super_admin' && SUPER_ADMIN_ONLY_SECTIONS.includes(activeSection) ? 'dashboard' : activeSection;

  const renderContent = () => {
    switch (effectiveSection) {
      case 'dashboard':
        return <Dashboard setActiveSection={setActiveSection} />;
      case 'analytics':
        return <AnalyticsManager />;
      case 'properties':
        return <PropertiesManager />;
      case 'amenities':
        return <AmenitiesManager />;
      case 'blog':
        return <BlogManager />;
      case 'content':
        return <ContentAutomationManager />;
      case 'experiences':
        return <ExperiencesManager />;
      case 'inquiries':
        return <InquiriesManager />;
      case 'owners':
        return <OwnersManager />;
      case 'guests':
        return <GuestsManager />;
      case 'bookings':
        return <BookingsManager />;
      case 'reengagement':
        return <ReEngagementDashboard />;
      case 'seo':
        return <SEOManager />;
      case 'accounting':
        return <AccountingSystem />;
      case 'users':
        return <UsersManager currentUserId={user.id} />;
      default:
        return <Dashboard setActiveSection={setActiveSection} />;
    }
  };

  return (
    <div className="dashboard-container">
      <Sidebar
        activeSection={effectiveSection}
        setActiveSection={setActiveSection}
        isOpen={sidebarOpen}
        setIsOpen={setSidebarOpen}
        role={role}
      />

      <div className="dashboard-main flex min-h-screen flex-col">
        <Header setSidebarOpen={setSidebarOpen} setActiveSection={setActiveSection} />

        <main className="dashboard-content">
          <div className="dashboard-shell">
            <Suspense
              fallback={
                <div className="flex min-h-[240px] items-center justify-center rounded-2xl border border-gray-200 bg-white text-sm text-gray-500 shadow-sm">
                  Loading section...
                </div>
              }
            >
              {renderContent()}
            </Suspense>
          </div>
        </main>

        <Footer />
      </div>
      <Toaster />
    </div>
  );
}

export default App;
