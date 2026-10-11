import { CalendarDays, ClipboardList, ContactRound, Gift, House, MessageSquare, Settings2, Sparkles, Users } from 'lucide-react';
import type { GuestOperationsSection } from './GuestPortalOperations';
import styles from './GuestPortalOperations.module.css';

export type GuestWorkspaceSection = 'Directory' | GuestOperationsSection | 'Guides';

const sections = [
  { label: 'Directory', title: 'CRM directory', icon: ContactRound },
  { label: 'Today', icon: CalendarDays },
  { label: 'Bookings', icon: ClipboardList },
  { label: 'Homes', icon: House },
  { label: 'Guests', title: 'Stay guests', icon: Users },
  { label: 'Rewards', icon: Gift },
  { label: 'Services', icon: Sparkles },
  { label: 'Support', icon: MessageSquare },
  { label: 'Settings', icon: Settings2 },
] as const;

export function GuestWorkspaceNavigation({ active, onChange, guidesEnabled }: {
  active: GuestWorkspaceSection;
  onChange: (section: GuestWorkspaceSection) => void;
  guidesEnabled: boolean;
}) {
  return <nav className={styles.navigation} aria-label="Guest management sections">
    {sections.map(({ label, icon: Icon, ...item }) => <button
      type="button"
      key={label}
      onClick={() => onChange(label)}
      aria-current={active === label ? 'page' : undefined}
    ><Icon size={17} strokeWidth={1.6} aria-hidden="true" />{'title' in item ? item.title : label}</button>)}
    {guidesEnabled ? <button type="button" onClick={() => onChange('Guides')} aria-current={active === 'Guides' ? 'page' : undefined}><House size={17} strokeWidth={1.6} aria-hidden="true" />Shared guides</button> : null}
  </nav>;
}
