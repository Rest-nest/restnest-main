// CrmPanel — the Owner CRM surface behind a single host entry point.
//
// Why this file exists: the production admin (/root/restnest-prod, a separate
// lineage — D-016) has no router. Its App.tsx keeps an `activeSection` string and a
// switch renders the screen, and its Sidebar lists section ids. Porting the CRM as
// two sidebar items plus two switch cases means patching three regions of two files
// the owner has already modified by hand. This component owns the CRM's own
// navigation — Today / Clients / the selected client's detail — so a host needs
// exactly one lazy import, one switch case, and one sidebar item.
//
// Two shapes, same component:
//   <CrmPanel />                      uncontrolled: renders its own Today/Clients
//                                     tabs and owns both view and selection. This is
//                                     the production shape.
//   <CrmPanel view=… onViewChange=…>  controlled: the host's own sidebar items drive
//                                     the view and the panel keeps only the selected
//                                     client. This is what this repo uses, so its two
//                                     sidebar entries and the agent section gate stay
//                                     exactly as the staging gate proved them.
//
// Nothing here talks to the Worker. Data access stays in the hooks the child screens
// already use, so the API surface, the CSRF posture and the agent scoping are
// unchanged from what scripts/qa-crm-check.sh covered at 136/136 on staging.

import { useState } from 'react';
import { CalendarCheck2, Handshake } from 'lucide-react';
import { CrmToday } from './CrmToday';
import { CrmClients } from './CrmClients';

export type CrmView = 'today' | 'clients';

const TABS: { id: CrmView; label: string; icon: typeof CalendarCheck2 }[] = [
  { id: 'today', label: 'Today', icon: CalendarCheck2 },
  { id: 'clients', label: 'Clients', icon: Handshake },
];

interface CrmPanelProps {
  /** Set by a host that drives the view itself; leave unset and the panel owns it. */
  view?: CrmView;
  /** Called instead of internal state when `view` is set. */
  onViewChange?: (view: CrmView) => void;
  /** Only read when uncontrolled. */
  initialView?: CrmView;
}

export function CrmPanel({ view, onViewChange, initialView = 'today' }: CrmPanelProps) {
  const [innerView, setInnerView] = useState<CrmView>(initialView);
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const activeView = view ?? innerView;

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

  return (
    <div className="space-y-6">
      {view === undefined && (
        <nav className="flex flex-wrap items-center gap-2" aria-label="Owner CRM views">
          {TABS.map((tab) => {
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

      {activeView === 'today' ? (
        <CrmToday onOpenClient={openClient} />
      ) : (
        <CrmClients
          selectedClientId={selectedClientId}
          onSelectClient={setSelectedClientId}
        />
      )}
    </div>
  );
}
