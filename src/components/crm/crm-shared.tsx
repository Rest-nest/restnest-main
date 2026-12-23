// Shared Owner CRM UI helpers — badge colors, date formatting, reusable client card.
// Used by CrmToday and CrmClients so stage/status/due rendering stays consistent.
//
// Colour token: this surface uses `gold` (`bg-gold`, `text-gold`), not `restnest-gold`.
// tailwind.config.js defines the brand colour as a top-level `gold: '#ac9576'`, so
// `*-restnest-gold` matches nothing and silently renders as the default — which is how
// the "Open" button on the Today card came to be white text on white. 46 uses of the
// dead name remain elsewhere in this app and in the production tree; they are a separate
// decision (one theme block would light them all up at once), and the CRM screens are not
// the place to make it. Do not "align" these classes back to restnest-gold.

import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { MapPin, User, CalendarCheck2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { dueBucket, stageById } from '@/lib/crm/steps';
import type { CrmClient } from '@/lib/crm/types';

const STAGE_COLORS: Record<string, string> = {
  new: 'bg-blue-100 text-blue-800',
  contact: 'bg-indigo-100 text-indigo-800',
  review: 'bg-amber-100 text-amber-800',
  visit: 'bg-orange-100 text-orange-800',
  proposal: 'bg-purple-100 text-purple-800',
  signed: 'bg-green-100 text-green-800',
  // The four launch stages (pipeline v2). Same pale-plus-ink pattern as above, in
  // the order the work happens: teal → cyan → sky → emerald, so a client moving
  // forward reads as a colour walk rather than three identical greens.
  photography: 'bg-teal-100 text-teal-800',
  website: 'bg-cyan-100 text-cyan-800',
  hostaway: 'bg-sky-100 text-sky-800',
  live: 'bg-emerald-100 text-emerald-800',
};

const STATUS_COLORS: Record<string, string> = {
  active: 'bg-blue-100 text-blue-800',
  later: 'bg-gray-100 text-gray-800',
  won: 'bg-green-100 text-green-800',
  closed: 'bg-red-100 text-red-800',
};

/**
 * Owner-facing names for the four stored statuses. The columns keep the codes
 * (`active`/`later`/`won`/`closed`) because the Worker filters on them; these are
 * what a person reads. "Signed" rather than "Won" matches the language used in the
 * stage titles and the reference walkthrough.
 */
const STATUS_LABELS: Record<string, string> = {
  active: 'In progress',
  later: 'Follow up later',
  won: 'Signed',
  closed: 'Not proceeding',
};

export function statusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status;
}


const DUE_COLORS: Record<string, string> = {
  overdue: 'bg-red-100 text-red-800',
  today: 'bg-amber-100 text-amber-800',
  week: 'bg-blue-100 text-blue-800',
  none: 'bg-gray-100 text-gray-600',
};

const DUE_LABELS: Record<string, string> = {
  overdue: 'Overdue',
  today: 'Due today',
  week: 'This week',
  none: 'No due date',
};

export function StageBadge({ stage }: { stage: string }) {
  const stageInfo = stageById(stage);
  return (
    <Badge className={cn('text-xs', STAGE_COLORS[stage] ?? 'bg-gray-100 text-gray-800')}>
      {stageInfo?.short ?? stage}
    </Badge>
  );
}

export function StatusBadge({ status }: { status: string }) {
  return (
    <Badge className={cn('text-xs', STATUS_COLORS[status] ?? 'bg-gray-100 text-gray-800')}>
      {statusLabel(status)}
    </Badge>
  );
}

export function DueBadge({ due }: { due: string | null }) {
  const bucket = dueBucket(due);
  // An overdue item names its date ("Overdue · Dec 19") because the whole point of
  // the badge is how long it has been sitting; "Due today" would only repeat today's
  // date back at the reader.
  const overdueStamp = bucket === 'overdue' && due ? formatDate(due) : null;
  // A date more than a week out falls into no bucket, and "No due date" would be a lie:
  // both backends filter due=none on a NULL column, so the Clients view could show a row
  // its own "No Due Date" filter never returns. Print the date instead.
  const scheduled = bucket === 'none' && due ? formatDate(due) : null;
  return (
    <Badge className={cn('text-xs', DUE_COLORS[bucket])}>
      {overdueStamp
        ? `${DUE_LABELS[bucket]} · ${overdueStamp}`
        : scheduled
          ? `Due ${scheduled}`
          : DUE_LABELS[bucket]}
    </Badge>
  );
}

export function formatDate(dateString: string | null | undefined): string {
  if (!dateString) return '—';
  // DATE columns (YYYY-MM-DD) — parse as local date to avoid timezone shifts.
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateString)) {
    const [y, m, d] = dateString.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  }
  return new Date(dateString).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatDateTime(dateString: string | null | undefined): string {
  if (!dateString) return '—';
  return new Date(dateString).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function clientName(client: CrmClient): string {
  return [client.first_name, client.last_name].filter(Boolean).join(' ') || 'Unnamed';
}

interface ClientCardProps {
  client: CrmClient;
  onOpen: (id: string) => void;
  className?: string;
}

export function ClientCard({ client, onOpen, className }: ClientCardProps) {
  return (
    <Card
      className={cn('hover:shadow-md transition-shadow cursor-pointer', className)}
      onClick={() => onOpen(client.id)}
    >
      <CardContent className="p-5">
        <div className="flex items-start justify-between mb-3">
          <div className="min-w-0 flex-1">
            <h3 className="font-semibold text-gray-900 truncate">{clientName(client)}</h3>
            <div className="flex items-center gap-2 mt-1 text-sm text-gray-500">
              <MapPin className="h-3.5 w-3.5 flex-shrink-0" />
              <span>{client.city}</span>
              {client.agent_name && (
                <>
                  <span className="text-gray-300">·</span>
                  <User className="h-3.5 w-3.5 flex-shrink-0" />
                  <span className="truncate">{client.agent_name}</span>
                </>
              )}
            </div>
          </div>
          <div className="flex flex-col items-end gap-1.5">
            <StageBadge stage={client.stage} />
            <StatusBadge status={client.status} />
          </div>
        </div>

        {client.next_action && (
          <div className="flex items-center gap-2 text-sm">
            <CalendarCheck2 className="h-3.5 w-3.5 text-gray-400 flex-shrink-0" />
            <span className="text-gray-600 truncate flex-1">{client.next_action}</span>
            <DueBadge due={client.next_action_due} />
          </div>
        )}

        {!client.next_action && (
          <div className="text-sm text-gray-400 italic">No next action set</div>
        )}
      </CardContent>
    </Card>
  );
}