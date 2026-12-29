// CrmPanel — the Owner CRM surface behind a single host entry point.
//
// Why this file exists: the production admin (/root/restnest-prod, a separate
// lineage — D-016) has no router. Its App.tsx keeps an `activeSection` string and a
// switch renders the screen, and its Sidebar lists section ids. Porting the CRM as
// sidebar items plus switch cases means patching several regions of two files the
// owner has already modified by hand. This component owns the CRM's own navigation —
// Today / Clients / the selected client's detail / Sales overview / Team — so a host
// needs exactly one lazy import, one switch case per view, and one sidebar item.
//
// Two shapes, same component:
//   <CrmPanel />                      uncontrolled: renders its own view tabs and owns
//                                     both view and selection. This is the production
//                                     shape.
//   <CrmPanel view=… onViewChange=…>  controlled: the host's own sidebar items drive
//                                     the view and the panel keeps only the selection.
//                                     This is what this repo uses, so its sidebar
//                                     entries and the agent section gate stay exactly
//                                     as the staging gate proved them.
//
// Sales overview and Team are admin views: /crm/overview and /admin/crm/* answer 403
// for an agent, so the tabs are hidden from them (isAdmin) and an admin host that
// still routes an agent here gets Today instead of a permission error.
//
// Nothing here talks to the Worker. Data access stays in the hooks the child screens
// already use, so the API surface, the CSRF posture and the agent scoping are
// unchanged from what scripts/qa-crm-check.sh covered at 136/136 on staging.

import { useEffect, useState } from 'react';
import { CalendarCheck2, Handshake, LayoutDashboard, Users } from 'lucide-react';
import { CrmToday } from './CrmToday';
import { CrmClients } from './CrmClients';
import { CrmSalesOverview } from './CrmSalesOverview';
import { CrmTeam } from './CrmTeam';

export type CrmView = 'today' | 'clients' | 'overview' | 'team';

/** Views an Owner CRM agent may not open (their calls would be refused anyway). */
const ADMIN_VIEWS: CrmView[] = ['overview', 'team'];

const TABS: { id: CrmView; label: string; icon: typeof CalendarCheck2 }[] = [
  { id: 'today', label: 'Today', icon: CalendarCheck2 },
  { id: 'clients', label: 'Clients', icon: Handshake },
  { id: 'overview', label: 'Sales overview', icon: LayoutDashboard },
  { id: 'team', label: 'Team', icon: Users },
];

interface CrmPanelProps {
  /** Set by a host that drives the view itself; leave unset and the panel owns it. */
  view?: CrmView;
  /** Called instead of internal state when `view` is set. */
  onViewChange?: (view: CrmView) => void;
  /** Only read when uncontrolled. */
  initialView?: CrmView;
  /**
   * Whether the signed-in person sees the admin views. Defaults to true so an
   * existing host keeps working unchanged; pass the session role check to gate them.
   */
  isAdmin?: boolean;
}

export function CrmPanel({ view, onViewChange, initialView = 'today', isAdmin = true }: CrmPanelProps) {
  const [innerView, setInnerView] = useState<CrmView>(initialView);
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  // Set by the Team view's "View clients": CrmClients seeds its agent filter from it
  // and is remounted (keyed) when it changes.
  const [agentScope, setAgentScope] = useState<string | null>(null);

  // A controlled host's own navigation is invisible to goView, so leaving the Clients
  // view clears the scope here — returning to Clients later means the whole list.
  const requestedView = view ?? innerView;
  const activeView = !isAdmin && ADMIN_VIEWS.includes(requestedView) ? 'today' : requestedView;

  useEffect(() => {
    if (activeView !== 'clients') setAgentScope(null);
  }, [activeView]);

  const goView = (next: CrmView) => {
    if (view === undefined) setInnerView(next);
    onViewChange?.(next);
  };

  // A client opened from Today moves the panel to Clients with the detail showing;
  // under a controlled host that also moves the host's section, as App.openClient used
  // to do directly.
  const openClient = (id: string) => {
    setSelectedClientId(id);
    goView('clients');
  };

  const viewClients = (agentId: string) => {
    setAgentScope(agentId);
    setSelectedClientId(null);
    goView('clients');
  };

  return (
    <div className="space-y-6">
      {view === undefined && (
        <nav className="flex flex-wrap items-center gap-2" aria-label="Owner CRM views">
          {TABS.filter((tab) => isAdmin || !ADMIN_VIEWS.includes(tab.id)).map((tab) => {
            const Icon = tab.icon;
            const selected = tab.id === activeView;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => goView(tab.id)}
                aria-current={selected ? 'page' : undefined}
                className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-colors ${
                  selected
                    ? 'border-gray-900 bg-gray-900 text-white'
                    : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                }`}
              >
                <Icon className="h-4 w-4" />
                {tab.label}
              </button>
            );
          })}
        </nav>
      )}

      {activeView === 'today' && <CrmToday isAdmin={isAdmin} onOpenClient={openClient} />}
      {activeView === 'clients' && (
        <CrmClients
          isAdmin={isAdmin}
          key={agentScope ?? 'all'}
          initialAgentId={agentScope}
          selectedClientId={selectedClientId}
          onSelectClient={setSelectedClientId}
        />
      )}
      {activeView === 'overview' && <CrmSalesOverview onOpenClient={openClient} />}
      {activeView === 'team' && <CrmTeam onViewClients={viewClients} />}
    </div>
  );
}
