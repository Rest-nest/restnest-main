import React, { useState } from 'react';
import { X, LayoutDashboard, Building, PenSquare, MapPin, Settings, ChartBar as BarChart3, MessageCircle, ChevronLeft, ChevronRight, Sparkles, TrendingUp, Users, Calendar, Target, Briefcase, Calculator, Shield, FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SmartImage } from '@/components/ui/SmartImage';
import { cn } from '@/lib/utils';
import { useAdminCounts } from '@/hooks/useAdminCounts';
import { Handshake } from 'lucide-react';

interface SidebarProps {
  activeSection: string;
  setActiveSection: (section: string) => void;
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  role?: 'super_admin' | 'admin';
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

export function Sidebar({ activeSection, setActiveSection, isOpen, setIsOpen, role = 'super_admin' }: SidebarProps) {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [crmExpanded, setCrmExpanded] = useState(false);
  const navItems = navigation.filter((item) => !item.adminOnly || role === 'super_admin');
  const { counts } = useAdminCounts(!isCollapsed);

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
        isOpen && "open", // #157: index.css un-hides the <=1024px drawer only via .open
        isOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0",
        isCollapsed ? "lg:w-20" : "lg:w-64"
      )}>
        <div className="flex h-full flex-col">
          {/* Header */}
          <div className="flex h-16 items-center justify-between px-6 border-b border-gray-200 bg-dark">
            <div className={cn("flex items-center space-x-3", isCollapsed && "lg:justify-center lg:w-full")}>
              <SmartImage
                src="https://supabase.restnest.ca/storage/v1/object/public/stoarge/branding/logo.svg"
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
            {/* OWNER-CRM-SECTION — owner request 2026-12-20: its own section, outside the CRM group, at the top
                  of the sidebar, in its own colour. The CRM group below stays gold; this one is
                  emerald so the owner-facing pipeline is never mistaken for it. The id stays
                  'owner-crm', so App.tsx and any saved activeSection keep working. */}
              <button
                onClick={() => {
                  setActiveSection('owner-crm');
                  if (window.innerWidth < 1024) setIsOpen(false);
                }}
                className={cn(
                  "w-full flex items-center rounded-lg border px-4 py-3 transition-colors duration-200",
                  isCollapsed && "lg:justify-center lg:px-2",
                  activeSection === 'owner-crm'
                    ? "bg-emerald-600 border-emerald-600 text-white shadow-sm"
                    : "bg-white border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                )}
                title="Owner CRM"
              >
                <Handshake className={cn("h-5 w-5 flex-shrink-0", !isCollapsed && "mr-3")} />
                {!isCollapsed && <span className="text-sm font-semibold">Owner CRM</span>}
              </button>
  
            <nav className="space-y-2">
              {navItems.map((item) => {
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
              })}
            </nav>

            {/* CRM Section */}
            {!isCollapsed && (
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

            {/* Collapsed CRM Icon */}
            {isCollapsed && (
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

          {/* Quick Stats */}
          {!isCollapsed && (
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
