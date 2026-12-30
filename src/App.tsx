import { CrmAccessGate } from '@/components/crm/CrmAccessGate';
import { contentEnabled, hybridMode } from '@/lib/content-service';
import React, { Suspense, lazy, useEffect, useState } from 'react';
import { Sidebar } from '@/components/admin/Sidebar';
import { Dashboard } from '@/components/admin/Dashboard';
import { AmenitiesManager } from '@/components/admin/AmenitiesManager';
import { Header } from '@/components/admin/Header';
import { Footer } from '@/components/admin/Footer';
import { Toaster } from '@/components/ui/toaster';
import { LoginPage } from '@/components/auth/LoginPage';
import { ResetPasswordPage } from '@/components/auth/ResetPasswordPage';
import { signOutAdmin, getAdminUser, onAdminAuthChange, getAdminRole, type AdminSessionRole, type AdminSessionUser } from '@/lib/admin-auth';
import { restnestAdminEnabled } from '@/lib/restnest-admin';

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
// Type-only: erased at build time, so it does not pull CrmPanel out of the lazy
// chunk below (the CRM screens stay off the initial bundle).
import type { CrmView } from '@/components/crm/CrmPanel';

const CrmPanel = lazy(() => import('@/components/crm/CrmPanel').then((module) => ({ default: module.CrmPanel })));

export type AdminRole = 'super_admin' | 'admin';

// Sections only visible to super admins; everything else is open to all logins.
// 'content' is here because D-022 settles it: "the Content Automation section on the production
// admin SPA is visible to super_admin only". Until now the rule lived only in that decision row —
// the constant carried accounting/users, so a plain `admin` login could open /admin/content by
// setting localStorage.activeSection, and the sidebar showed the entry to them as well. Both
// halves are gated here: this constant refuses the route, Sidebar.tsx's adminOnly hides the entry.
const SUPER_ADMIN_ONLY_SECTIONS = ['accounting', 'users', 'content'];

// Sections Owner CRM agents can access; anything else bounces them to 'today'.
const AGENT_SECTIONS = ['today', 'clients'];

function App() {
  const [user, setUser] = useState<AdminSessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [access, setAccess] = useState<{ id: string; role: AdminSessionRole | 'denied' } | null>(null);
  const role = access && access.id === user?.id ? access.role : null;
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
      setAccess(null);
      return;
    }
    let cancelled = false;
    getAdminRole(user)
      .then((resolvedRole) => {
        if (!cancelled) setAccess({ id: user.id, role: resolvedRole });
      })
      .catch(() => {
        if (!cancelled) setAccess({ id: user.id, role: hybridMode ? 'denied' : 'super_admin' });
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

  // Worker-mode role 'admin' = authenticated but neither admin nor agent —
  // the "no access" defensive state (the login gate normally rejects these,
  // but a revoked crm_agents row after login would land here).
  if (role === 'denied' || (role === 'admin' && restnestAdminEnabled())) {
    return (
      <div className="flex min-h-screen items-center justify-center p-4">
        <div className="max-w-md text-center space-y-4">
          <h1 className="text-2xl font-bold text-gray-900">No access</h1>
          <p className="text-gray-600">
            Your account does not have admin or Owner CRM agent access. Contact an administrator.
          </p>
          <button
            onClick={() => { void signOutAdmin(); }}
            className="text-restnest-gold hover:underline"
          >
            Sign out
          </button>
        </div>
      </div>
    );
  }

  // Agents are bounced to 'today' for any section outside their scope;
  // non-super-admins are bounced to 'dashboard' for super-admin-only sections.
  const effectiveSection = (() => {
    if (role === 'agent') {
      return AGENT_SECTIONS.includes(activeSection) ? activeSection : 'today';
    }
    if (role !== 'super_admin' && SUPER_ADMIN_ONLY_SECTIONS.includes(activeSection)) {
      return 'dashboard';
    }
    if (activeSection === 'owner-crm') return 'today';
    if (role !== 'super_admin' && ['team', 'overview'].includes(activeSection)) return 'today';
    return activeSection;
  })();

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
        return <ContentAutomationManager key={user.id} />;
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
      // Controlled view, one component instance: the sidebar's CRM items drive which tab
      // shows, CrmPanel keeps the selected client across the switch, so tabbing back to
      // Clients still shows the open detail. Sales overview and Team are admin views —
      // effectiveSection already bounces an agent out of them, and isAdmin is what hides
      // the sidebar entries in the first place.
      case 'today':
      case 'clients':
      case 'overview':
      case 'team': {
        const panel = (
          <CrmPanel
            view={effectiveSection as CrmView}
            onViewChange={(next) => setActiveSection(next)}
            isAdmin={role === 'super_admin'}
          />
        );
        return contentEnabled() ? <CrmAccessGate key={user.id}>{panel}</CrmAccessGate> : panel;
      }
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
