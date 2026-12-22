import React, { useState } from 'react';
import { X, LayoutDashboard, Building, PenSquare, MapPin, Settings, ChartBar as BarChart3, MessageCircle, ChevronLeft, ChevronRight, Sparkles, TrendingUp, Users, Calendar, Target, Briefcase, Calculator, Shield, FileText, CalendarCheck2, Handshake, UsersRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SmartImage } from '@/components/ui/SmartImage';
import { cn } from '@/lib/utils';
import type { AdminSessionRole } from '@/lib/admin-auth';
import { useAdminCounts } from '@/hooks/useAdminCounts';

interface SidebarProps {
  activeSection: string;
  setActiveSection: (section: string) => void;
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  role?: AdminSessionRole;
}

const navigation = [
  { name: 'Dashboard', id: 'dashboard', icon: LayoutDashboard },
  { name: 'Analytics', id: 'analytics', icon: TrendingUp },
  { name: 'Properties', id: 'properties', icon: Building },
  { name: 'Amenities', id: 'amenities', icon: Sparkles },
  { name: 'Blog', id: 'blog', icon: PenSquare },
  { name: 'Content Automation', id: 'content', icon: FileText, adminOnly: true },
  { name: 'Experiences', id: 'experiences', icon: MapPin },
  { name: 'Inquiries', id: 'inquiries', icon: MessageCircle },
  { name: 'SEO Manager', id: 'seo', icon: Settings },
  { name: 'Accounting', id: 'accounting', icon: Calculator, adminOnly: true },
  { name: 'Users & Permissions', id: 'users', icon: Shield, adminOnly: true },
];

const crmItems = [
  { name: 'Owners', id: 'owners', icon: Users },
  { name: 'Guests', id: 'guests', icon: Users },
  { name: 'Bookings', id: 'bookings', icon: Calendar },
  { name: 'Re-Engagement', id: 'reengagement', icon: Target },
];

const ownerCrmItems: { name: string; id: string; icon: typeof Users; adminOnly?: boolean }[] = [
  { name: 'Today', id: 'today', icon: CalendarCheck2 },
  { name: 'Clients', id: 'clients', icon: Handshake },
  // Admin-only because the Worker refuses these two for an agent (requireAdminUser),
  // not just because the numbers are not theirs to see.
  { name: 'Sales overview', id: 'overview', icon: LayoutDashboard, adminOnly: true },
  { name: 'Team', id: 'team', icon: UsersRound, adminOnly: true },
];

// How many main-navigation entries stay above the Owner CRM group. The owner's call on
// 2026-12-22 — "move the owner item below analytics" — puts it after Dashboard and
// Analytics, superseding the lead position D-026 gave the section. The 390x844 measurement
// that justified first place (Today at y=708, Team at 852, i.e. below the fold) is
// re-measured by the walk rather than trusted: with the disclosure closed by default the
// group costs one row, and when open it costs five, so the position that mattered for the
// phone was the one this line now controls.
const OWNER_CRM_AFTER = 2;

export function Sidebar({ activeSection, setActiveSection, isOpen, setIsOpen, role = 'super_admin' }: SidebarProps) {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [crmExpanded, setCrmExpanded] = useState(false);
  // null = the owner has not touched this toggle yet, so the group opens only when the
  // view you are already on lives inside it. That is what keeps the default collapsed
  // without hiding a route you are standing in: a deep link to Clients, or an agent whose
  // effectiveSection is always one of these ids (App.tsx:148–150 bounces them to 'today'),
  // still shows its entries; a super_admin landing on Dashboard sees the header only.
  // Once clicked, that choice wins — including collapse while inside the group.
  const [ownerCrmExpanded, setOwnerCrmExpanded] = useState<boolean | null>(null);
  const isAgent = role === 'agent';
  const navItems = navigation.filter((item) => !item.adminOnly || role === 'super_admin');
  // Same rule as the admin sections above: the Worker answers 403 for anybody without
  // an admin_user_roles row, so an agent (and a plain non-admin login) gets no link.
  const crmNavItems = ownerCrmItems.filter((item) => !item.adminOnly || role === 'super_admin');
  const ownerCrmActive = crmNavItems.some((item) => item.id === activeSection);
  const showOwnerCrmItems = ownerCrmExpanded ?? ownerCrmActive;

  // One button shape for the main navigation, mapped twice so the Owner CRM group can be
  // placed between the two halves instead of above or below all of them.
  const navButton = (item: { name: string; id: string; icon: typeof Users }) => {
    const Icon = item.icon;
    return (
      <button
        key={item.name}
        onClick={() => {
          setActiveSection(item.id);
          if (window.innerWidth < 1024) setIsOpen(false);
        }}
        className={cn(
          "sidebar-item w-full",
          activeSection === item.id && "active",
          isCollapsed && "lg:justify-center lg:px-2"
        )}
        title={isCollapsed ? item.name : undefined}
      >
        <Icon className={cn("h-5 w-5 flex-shrink-0", !isCollapsed && "mr-3")} />
        {!isCollapsed && <span>{item.name}</span>}
      </button>
    );
  };

  // The Owner CRM group, in whichever shape the column is in. Built once so its placement is
  // a single decision — keeping a labelled copy and a rail copy side by side in the tree is
  // how a position change ends up applied to one of them.
  const ownerCrmGroup = isCollapsed ? (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => setOwnerCrmExpanded(!showOwnerCrmItems)}
        aria-expanded={showOwnerCrmItems}
        aria-controls="owner-crm-nav-rail"
        className={cn(
          "sidebar-item w-full lg:justify-center lg:px-2",
          ownerCrmActive && "active"
        )}
        title="Owner CRM"
      >
        {/* text-gold goes on the icon, not the button: `.sidebar-item` is an unlayered rule
            in index.css:114, so it outranks a Tailwind utility on the same element — its
            `text-gray-600` would have won. The icon is a child, so its own colour beats the
            inherited one. */}
        <CalendarCheck2 className="h-5 w-5 text-gold" />
      </button>
      {showOwnerCrmItems && (
        <div id="owner-crm-nav-rail" className="space-y-2">
          {crmNavItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setActiveSection(item.id);
                  if (window.innerWidth < 1024) setIsOpen(false);
                }}
                className={cn(
                  "sidebar-item w-full",
                  activeSection === item.id && "active",
                  "lg:justify-center lg:px-2"
                )}
                title={item.name}
              >
                <Icon className="h-5 w-5" />
              </button>
            );
          })}
        </div>
      )}
    </div>
  ) : (
    <div>
      <button
        type="button"
        onClick={() => setOwnerCrmExpanded(!showOwnerCrmItems)}
        aria-expanded={showOwnerCrmItems}
        aria-controls="owner-crm-nav"
        className="flex items-center w-full px-3 py-2 text-sm font-semibold text-gold rounded-md hover:bg-gold/10 transition-colors"
      >
        <CalendarCheck2 className="h-5 w-5 mr-2" />
        <span>Owner CRM</span>
        <ChevronRight className={cn(
          "ml-auto h-4 w-4 transition-transform",
          showOwnerCrmItems && "rotate-90"
        )} />
      </button>
      {showOwnerCrmItems && (
        <div id="owner-crm-nav" className="mt-2 ml-4 space-y-1">
          {crmNavItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setActiveSection(item.id);
                  if (window.innerWidth < 1024) setIsOpen(false);
                }}
                className={cn(
                  "sidebar-item w-full",
                  activeSection === item.id && "active"
                )}
              >
                <Icon className="h-5 w-5 flex-shrink-0 mr-3" />
                <span>{item.name}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  const { counts } = useAdminCounts(!isAgent && !isCollapsed);

  const quickStats = [
    { label: 'Properties', value: counts.properties.toString() },
    { label: 'Owners', value: counts.owners.toString() },
    { label: 'Guests', value: counts.guests.toString() },
    { label: 'Bookings', value: counts.bookings.toString() }
  ];

  return (
    <>
      {/* Mobile overlay */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden bg-black/50 backdrop-blur-sm"
          onClick={() => setIsOpen(false)}
        />
      )}

      {/* Sidebar */}
      <div className={cn(
        "dashboard-sidebar transition-all duration-300 ease-in-out lg:translate-x-0",
        // #157, in this tree too: below 1024px the unlayered `.dashboard-sidebar` media
        // rule sets --tw-translate-x to -100%, and an unlayered rule beats every utility
        // layer — so `translate-x-0` alone never moved the drawer into view and the CRM
        // was unreachable on a phone. `.dashboard-sidebar.open` (index.css, later in the
        // sheet and one class more specific) is the rule that actually applies, and this
        // is the same one-token hunk the production tree carries.
        isOpen ? "open translate-x-0" : "-translate-x-full lg:translate-x-0",
        isCollapsed ? "lg:w-20" : "lg:w-64"
      )}>
        <div className="flex h-full flex-col">
          {/* Header */}
          <div className="flex h-16 items-center justify-between px-6 border-b border-gray-200 bg-dark">
            <div className={cn("flex items-center space-x-3", isCollapsed && "lg:justify-center lg:w-full")}>
              <SmartImage
                src="/assets/branding-logo.svg"
                alt="RestNest Logo"
                className="h-8 w-auto"
                width={128}
                height={32}
                eager
              />
              {!isCollapsed && (
                <div>
                  <div className="text-lg font-semibold text-white font-serif">RestNest</div>
                  <div className="text-xs text-gold">Admin Panel</div>
                </div>
              )}
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden text-white hover:text-gold"
              onClick={() => setIsOpen(false)}
            >
              <X className="h-5 w-5" />
            </Button>
          </div>

          {/* Collapse Toggle - Desktop Only */}
          <div className="hidden lg:flex justify-end px-2 py-2 border-b border-gray-200">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setIsCollapsed(!isCollapsed)}
              className="h-8 w-8 text-gray-600 hover:text-gold"
            >
              {isCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
            </Button>
          </div>

          {/* Navigation */}
          <div className="flex-1 px-4 py-6 space-y-4 overflow-y-auto light-scrollbar">
            {/* Owner CRM sits below Dashboard + Analytics (owner, 2026-12-22: "move the owner
                item below analytics"), which supersedes the lead position D-026 gave it. An
                agent gets the group on its own — their main navigation is withheld, so
                nothing is above it and the position is moot. The disclosure and the brand
                gold are unchanged from the previous commit: the header was `text-gray-700`
                with a `text-restnest-gold` icon, and that class matches nothing in
                tailwind.config.js (the key is `gold: #ac9576`), which is why the row read
                as colourless. crm-shared.tsx:4-10 records the same rule for the CRM screens. */}
            {isAgent ? (
              ownerCrmGroup
            ) : (
              <nav className="space-y-2">
                {navItems.slice(0, OWNER_CRM_AFTER).map(navButton)}
                {ownerCrmGroup}
                {navItems.slice(OWNER_CRM_AFTER).map(navButton)}
              </nav>
            )}

            {/* CRM Section — hidden for agents */}
            {!isAgent && !isCollapsed && (
              <div>
                <button
                  onClick={() => setCrmExpanded(!crmExpanded)}
                  className="flex items-center w-full px-3 py-2 text-sm font-medium text-gray-700 hover:text-gray-900 rounded-md hover:bg-gray-100 transition-colors"
                >
                  <Briefcase className="h-5 w-5 mr-2 text-restnest-gold" />
                  <span>CRM</span>
                  <ChevronRight className={cn(
                    "ml-auto h-4 w-4 transition-transform",
                    crmExpanded && "rotate-90"
                  )} />
                </button>
                {crmExpanded && (
                  <div className="mt-2 ml-4 space-y-1">
                    {crmItems.map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.id}
                          onClick={() => {
                            setActiveSection(item.id);
                            if (window.innerWidth < 1024) setIsOpen(false);
                          }}
                          className={cn(
                            "w-full flex items-center px-3 py-2 text-sm rounded-md transition-colors",
                            activeSection === item.id
                              ? "bg-restnest-gold/10 text-restnest-gold font-medium"
                              : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                          )}
                        >
                          <Icon className="h-4 w-4 mr-2" />
                          <span>{item.name}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Collapsed CRM Icon — hidden for agents */}
            {!isAgent && isCollapsed && (
              <nav className="space-y-2">
                <div className="sidebar-item lg:justify-center lg:px-2" title="CRM">
                  <Briefcase className="h-5 w-5 text-restnest-gold" />
                </div>
                {crmExpanded && (
                  <div className="ml-2 space-y-1">
                    {crmItems.map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.id}
                          onClick={() => {
                            setActiveSection(item.id);
                            if (window.innerWidth < 1024) setIsOpen(false);
                          }}
                          className={cn(
                            "sidebar-item w-full",
                            activeSection === item.id && "active",
                            "lg:justify-center lg:px-2"
                          )}
                          title={item.name}
                        >
                          <Icon className="h-5 w-5" />
                        </button>
                      );
                    })}
                  </div>
                )}
              </nav>
            )}
          </div>

          {/* Quick Stats — hidden for agents */}
          {!isAgent && !isCollapsed && (
            <div className="border-t border-gray-200 p-4">
              <div className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-4">
                Quick Stats
              </div>
              <div className="space-y-3">
                {quickStats.map((stat) => (
                  <div key={stat.label} className="flex items-center justify-between text-sm">
                    <span className="text-gray-600">{stat.label}</span>
                    <span className="font-semibold text-gold">{stat.value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
