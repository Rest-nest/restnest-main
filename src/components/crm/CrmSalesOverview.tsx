// Sales overview — the admin view of the whole team, not of one agent's day.
//
// Every number here is computed Worker-side by buildOverview() in
// worker/src/crm.mjs and asserted in worker/scripts/crm.test.mjs. This file renders
// them; it deliberately does no arithmetic of its own, so a card and a client list
// cannot disagree about what "working toward a sale" means.
//
// Labels follow the reference walkthrough's wording ("Working toward a sale", "Who is
// working on what", "Where owners are now"), because those are the phrases owners
// used when describing the screen they wanted.

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Activity,
  AlertTriangle,
  Building2,
  Camera,
  CheckCircle2,
  FileText,
  Globe,
  Loader as Loader2,
  Send,
  User,
} from 'lucide-react';
import { useCrmOverview } from '@/hooks/useCrmOverview';
import { CITY_OPTIONS, stageById } from '@/lib/crm/steps';
import { DueBadge, StageBadge, formatDate } from './crm-shared';
import type { CrmOverview } from '@/lib/crm/types';

interface CrmSalesOverviewProps {
  onOpenClient: (id: string) => void;
}

/** The demo's names for the four post-signing stages, kept out of pipeline.json
 *  because those titles belong to the agent's step, not to the manager's roll-up. */
const LAUNCH_LABELS: Record<string, string> = {
  photography: 'Photography',
  website: 'Website listing',
  hostaway: 'Hostaway & OTAs',
  live: 'Live',
};

const LAUNCH_ICONS: Record<string, typeof Camera> = {
  photography: Camera,
  website: Globe,
  hostaway: Building2,
  live: CheckCircle2,
};

function SectionHeading({ eyebrow, title, hint }: { eyebrow: string; title: string; hint?: string }) {
  return (
    <div className="mb-3">
      <p className="text-xs font-semibold uppercase tracking-wider text-gold">{eyebrow}</p>
      <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
      {hint && <p className="text-sm text-gray-500">{hint}</p>}
    </div>
  );
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

function MetricCard({
  label,
  hint,
  value,
  icon: Icon,
  tone,
  faint,
}: {
  label: string;
  hint: string;
  value: number;
  icon: typeof Send;
  /** Both class strings are literals: Tailwind only emits what it can see in source, so a
   *  tone assembled at runtime (text-red-600 → text-red-600/40) renders as the default. */
  tone: 'text-blue-600' | 'text-purple-600' | 'text-green-600' | 'text-red-600';
  faint: 'text-blue-300' | 'text-purple-300' | 'text-green-300' | 'text-red-300';
}) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-sm font-medium text-gray-600">{label}</p>
            <p className={`text-3xl font-bold ${tone}`}>{value}</p>
            <p className="mt-1 text-xs text-gray-500">{hint}</p>
          </div>
          <Icon className={`h-7 w-7 flex-shrink-0 ${faint}`} />
        </div>
      </CardContent>
    </Card>
  );
}

function PipelineSection({ overview }: { overview: CrmOverview }) {
  const { pipeline } = overview;
  const closeRate =
    pipeline.close_rate === null
      ? 'No decisions recorded yet'
      : `${pipeline.close_rate}% close rate across ${pipeline.decisions} decision${pipeline.decisions === 1 ? '' : 's'}`;
  return (
    <Card>
      <CardContent className="p-6">
        <SectionHeading eyebrow="Sales pipeline" title="Where owners are now" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {pipeline.stages.map((entry) => (
            <div key={entry.id} className="rounded-lg border border-gray-200 p-3">
              <p className="truncate text-xs font-medium uppercase tracking-wide text-gray-500">
                {stageById(entry.id)?.short ?? entry.id}
              </p>
              <p className="text-2xl font-bold text-gray-900">{entry.count}</p>
            </div>
          ))}
        </div>
        <p className="mt-4 text-sm text-gray-600">
          {pipeline.with_preparer} with the preparer · {pipeline.ready_to_send} ready to send · {closeRate}
        </p>
      </CardContent>
    </Card>
  );
}

function LaunchSection({ overview, onOpenClient }: CrmSalesOverviewProps & { overview: CrmOverview }) {
  return (
    <Card>
      <CardContent className="p-6">
        <SectionHeading eyebrow="After signing" title="Getting properties live" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {overview.launch.map((entry) => {
            const Icon = LAUNCH_ICONS[entry.id] ?? FileText;
            return (
              <div key={entry.id} className="rounded-lg border border-gray-200 p-3">
                <div className="flex items-center gap-2 text-gray-500">
                  <Icon className="h-4 w-4" />
                  <p className="truncate text-xs font-medium uppercase tracking-wide">{LAUNCH_LABELS[entry.id] ?? entry.id}</p>
                </div>
                <p className="mt-1 text-2xl font-bold text-gray-900">{entry.count}</p>
              </div>
            );
          })}
        </div>
        <p className="mt-4 text-sm text-gray-500">
          {overview.metrics.signed_launching} still getting ready to launch, {overview.metrics.signed_live} live.
          Open a client below to review where it stands.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {overview.needs_attention.slice(0, 4).map((client) => (
            <Button
              key={client.id}
              size="sm"
              variant="outline"
              onClick={() => onOpenClient(client.id)}
              className="text-xs"
            >
              {client.name}
            </Button>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function AttentionSection({ overview, onOpenClient }: CrmSalesOverviewProps & { overview: CrmOverview }) {
  return (
    <Card>
      <CardContent className="p-6">
        <SectionHeading
          eyebrow="Needs attention"
          title="Due today or overdue"
          hint={
            overview.attention_total > overview.needs_attention.length
              ? `Showing ${overview.needs_attention.length} of ${overview.attention_total}`
              : undefined
          }
        />
        {overview.needs_attention.length === 0 ? (
          <div className="flex items-center gap-3 rounded-lg bg-gray-50 p-4 text-sm text-gray-600">
            <CheckCircle2 className="h-5 w-5 text-green-600" />
            Nothing is overdue or due today.
          </div>
        ) : (
          <ul className="divide-y divide-gray-100">
            {overview.needs_attention.map((client) => (
              <li key={client.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1 basis-48">
                  <p className="truncate font-medium text-gray-900">{client.name}</p>
                  <p className="truncate text-sm text-gray-500">
                    {client.city}
                    {client.agent_name ? ` · ${client.agent_name}` : ''}
                    {client.next_action ? ` · ${client.next_action}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StageBadge stage={client.stage} />
                  <DueBadge due={client.due} />
                  <Button size="sm" variant="outline" onClick={() => onOpenClient(client.id)}>
                    Review client
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function AgentSection({ overview, onOpenClient }: CrmSalesOverviewProps & { overview: CrmOverview }) {
  return (
    <Card>
      <CardContent className="p-6">
        <SectionHeading eyebrow="Who is working on what" title="The team right now" />
        {overview.agents.length === 0 ? (
          <div className="flex items-center gap-3 rounded-lg bg-gray-50 p-4 text-sm text-gray-600">
            <User className="h-5 w-5 text-gray-400" />
            No active agents yet. Add them from the Team view.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {overview.agents.map((agent) => {
              const next = agent.next_client[0];
              return (
                <div key={agent.id} className="rounded-lg border border-gray-200 p-4">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-gray-900 text-sm font-semibold text-white">
                      {initials(agent.display_name) || 'AG'}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-gray-900">{agent.display_name}</p>
                      <p className="truncate text-xs text-gray-500">
                        {agent.cities.length ? agent.cities.join(' · ') : 'No cities assigned'}
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-4 gap-2 text-center">
                    {[
                      { label: 'In progress', value: agent.in_progress, tone: 'text-gray-900' },
                      { label: 'Signed', value: agent.signed, tone: 'text-green-600' },
                      { label: 'Overdue', value: agent.overdue, tone: agent.overdue ? 'text-red-600' : 'text-gray-900' },
                      { label: 'This week', value: agent.upcoming, tone: 'text-gray-900' },
                    ].map((cell) => (
                      <div key={cell.label} className="rounded-md bg-gray-50 py-2">
                        <p className={`text-lg font-bold ${cell.tone}`}>{cell.value}</p>
                        <p className="text-[11px] uppercase tracking-wide text-gray-500">{cell.label}</p>
                      </div>
                    ))}
                  </div>
                  {agent.latest && (
                    <p className="mt-3 truncate text-sm text-gray-600">
                      Latest: {agent.latest.subject || agent.latest.type}
                      {agent.latest.client_name ? ` · ${agent.latest.client_name}` : ''}
                      {agent.latest.created_at ? ` · ${formatDate(agent.latest.created_at)}` : ''}
                    </p>
                  )}
                  {next && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="mt-3"
                      onClick={() => onOpenClient(next.id)}
                    >
                      Open next client
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function ActivitySection({ overview, onOpenClient }: CrmSalesOverviewProps & { overview: CrmOverview }) {
  return (
    <Card>
      <CardContent className="p-6">
        <SectionHeading eyebrow="Team activity" title="What has been done" />
        {overview.activity.length === 0 ? (
          <p className="text-sm text-gray-500">No recorded activity yet.</p>
        ) : (
          <ul className="space-y-3">
            {overview.activity.map((entry) => (
              <li key={entry.id} className="flex items-start gap-3">
                <Activity className="mt-0.5 h-4 w-4 flex-shrink-0 text-gray-400" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-gray-900">
                    {entry.subject || entry.type}
                    {entry.client_name ? ` — ${entry.client_name}` : ''}
                  </p>
                  <p className="truncate text-xs text-gray-500">
                    {entry.agent_name ?? 'System'}
                    {entry.city ? ` · ${entry.city}` : ''}
                    {entry.created_at ? ` · ${formatDate(entry.created_at)}` : ''}
                  </p>
                </div>
                {entry.client_id && (
                  <Button size="sm" variant="ghost" onClick={() => onOpenClient(entry.client_id!)}>
                    Read update
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function SourcesSection({ overview }: { overview: CrmOverview }) {
  const top = overview.sources[0]?.count ?? 0;
  return (
    <details className="group rounded-lg border border-gray-200 bg-white">
      <summary className="cursor-pointer list-none p-4 text-sm font-medium text-gray-900">
        Where clients come from
      </summary>
      <div className="border-t border-gray-100 p-4">
        {overview.sources.length === 0 ? (
          <p className="text-sm text-gray-500">Nothing to break down yet.</p>
        ) : (
          <ul className="space-y-2">
            {overview.sources.map((entry) => (
              <li key={entry.source} className="flex items-center gap-3 text-sm">
                <span className="w-28 flex-shrink-0 truncate capitalize text-gray-600">{entry.source.replace(/_/g, ' ')}</span>
                <span className="h-2 flex-1 overflow-hidden rounded-full bg-gray-100">
                  <span
                    className="block h-full rounded-full bg-gold"
                    style={{ width: top ? `${Math.round((entry.count / top) * 100)}%` : '0%' }}
                  />
                </span>
                <span className="w-8 flex-shrink-0 text-right font-medium text-gray-900">{entry.count}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}

function CityNumbersSection({ overview }: { overview: CrmOverview }) {
  return (
    <details className="group rounded-lg border border-gray-200 bg-white">
      <summary className="cursor-pointer list-none p-4 text-sm font-medium text-gray-900">
        Detailed team numbers
      </summary>
      <div className="overflow-x-auto border-t border-gray-100 p-4">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>City</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="text-right">Working</TableHead>
              <TableHead className="text-right">Proposals</TableHead>
              <TableHead className="text-right">Signed</TableHead>
              <TableHead className="text-right">Overdue</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {CITY_OPTIONS.map((city) => {
              const row = overview.by_city[city];
              if (!row) return null;
              return (
                <TableRow key={city}>
                  <TableCell className="font-medium">{city}</TableCell>
                  <TableCell className="text-right">{row.total}</TableCell>
                  <TableCell className="text-right">{row.working_toward_sale}</TableCell>
                  <TableCell className="text-right">{row.proposals_with_owners}</TableCell>
                  <TableCell className="text-right">{row.signed_clients}</TableCell>
                  <TableCell className={`text-right ${row.overdue_follow_ups ? 'text-red-600' : ''}`}>
                    {row.overdue_follow_ups}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </details>
  );
}

export function CrmSalesOverview({ onOpenClient }: CrmSalesOverviewProps) {
  const [city, setCity] = useState('all');
  const { overview, loading, error, refetch } = useCrmOverview(city === 'all' ? null : city);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-gold">Admin view</p>
          <h1 className="text-3xl font-bold text-gray-900">Your team, at a glance.</h1>
          <p className="mt-1 text-sm text-gray-500">
            {overview ? `${overview.total_clients} client${overview.total_clients === 1 ? '' : 's'} counted` : 'Counting the pipeline…'}
            {overview?.capped ? ' (the busiest slice of it — see the cap note below)' : ''}
          </p>
        </div>
        <Select value={city} onValueChange={setCity}>
          <SelectTrigger className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All cities</SelectItem>
            {CITY_OPTIONS.map((option) => (
              <SelectItem key={option} value={option}>
                {option}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {loading && !overview && (
        <div className="flex items-center justify-center py-12 text-gray-500">
          <Loader2 className="mr-2 h-6 w-6 animate-spin" />
          Loading the overview…
        </div>
      )}

      {error && (
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-6">
            <div className="flex items-center gap-3">
              <AlertTriangle className="h-5 w-5 text-red-600" />
              <div>
                <p className="font-medium text-gray-900">The overview could not load</p>
                <p className="text-sm text-gray-600">{error}</p>
              </div>
            </div>
            <Button size="sm" variant="outline" onClick={refetch}>
              Try again
            </Button>
          </CardContent>
        </Card>
      )}

      {overview && (
        <>
          {overview.capped && (
            <Card>
              <CardContent className="p-4 text-sm text-amber-800">
                This overview counted the first {overview.total_clients} clients by soonest follow-up. Narrow it
                with the city selector to count the rest.
              </CardContent>
            </Card>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard
              label="Working toward a sale"
              hint="Active and follow-up-later owners"
              value={overview.metrics.working_toward_sale}
              icon={Send}
              tone="text-blue-600"
              faint="text-blue-300"
            />
            <MetricCard
              label="Proposals with owners"
              hint="Ready for a decision"
              value={overview.metrics.proposals_with_owners}
              icon={FileText}
              tone="text-purple-600"
              faint="text-purple-300"
            />
            <MetricCard
              label="Signed clients"
              hint={`${overview.metrics.signed_launching} launching · ${overview.metrics.signed_live} live`}
              value={overview.metrics.signed_clients}
              icon={CheckCircle2}
              tone="text-green-600"
              faint="text-green-300"
            />
            <MetricCard
              label="Overdue follow-ups"
              hint="Active clients only — the Clients filter lists every status"
              value={overview.metrics.overdue_follow_ups}
              icon={AlertTriangle}
              tone="text-red-600"
              faint="text-red-300"
            />
          </div>

          <AttentionSection overview={overview} onOpenClient={onOpenClient} />
          <AgentSection overview={overview} onOpenClient={onOpenClient} />
          <PipelineSection overview={overview} />
          <LaunchSection overview={overview} onOpenClient={onOpenClient} />
          <ActivitySection overview={overview} onOpenClient={onOpenClient} />
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <SourcesSection overview={overview} />
            <CityNumbersSection overview={overview} />
          </div>
        </>
      )}
    </div>
  );
}

/**
 * One string for the tab, the sidebar item and the document title, so the three cannot
 * drift into "Sales" / "Sales overview" / "Team numbers" on one screen.
 */
export const SALES_OVERVIEW_LABEL = 'Sales overview';

export type { CrmSalesOverviewProps };
