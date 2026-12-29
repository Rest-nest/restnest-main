// Today view: the day's three counts, the "start with this" card, search + filters,
// and one grouped client list (Needs attention / Upcoming / Proposals / In progress).
// Clicking a client navigates to the Clients section with the detail open (via
// onOpenClient → App.openClient).
//
// Wording follows the reference walkthrough ("Keep the team moving.", "Need attention",
// "Proposals to follow up", "Signed clients / N getting ready to launch") because those
// are the phrases the owner recognised. The counts themselves come from this repo's own
// rules — dueBucket() for attention, stage for proposals, status 'won' for signed — and
// every one of them describes the rows currently in view. When a filter is on, the tile
// hints say so rather than implying a team-wide number.
//
// One fetch drives the whole page: the active list is asked for in due order and the
// groups are cut from it client-side, so a tile and the cards under it cannot disagree.
// Signed numbers come from a second small query, because a signed client is by
// definition not in the active set.

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Loader as Loader2, Search, CalendarCheck2, AlertTriangle,
  Send, CheckCircle2, Handshake, Clock, Filter,
} from 'lucide-react';
import { useCrmClients } from '@/hooks/useCrmClients';
import { useCrmAgents } from '@/hooks/useCrmAgents';
import { CITY_OPTIONS, STAGES, dueBucket } from '@/lib/crm/steps';
import { ClientCard, StageBadge, statusLabel, clientName, formatDate } from './crm-shared';

const GROUPS = [
  { id: 'attention', label: 'Needs attention' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'proposals', label: 'Proposals' },
  { id: 'in_progress', label: 'In progress' },
] as const;

type GroupId = (typeof GROUPS)[number]['id'];

const STATUS_OPTIONS = ['active', 'later', 'won', 'closed'];

/** dueBucket() returns a code; this is the sentence a person reads. */
const BUCKET_TEXT: Record<string, string> = {
  overdue: 'overdue',
  today: 'due today',
  week: 'this week',
  none: 'no date set',
};

interface CrmTodayProps {
  isAdmin: boolean;
  onOpenClient: (id: string) => void;
}

export function CrmToday({ isAdmin, onOpenClient }: CrmTodayProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [cityFilter, setCityFilter] = useState('all');
  const [stageFilter, setStageFilter] = useState('all');
  const [agentFilter, setAgentFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [group, setGroup] = useState<GroupId>('attention');

  // Admins get the agent filter; an agent's list is already scoped to themselves
  // server-side, and their /admin/crm/agents call returns nothing usable.
  const { agents } = useCrmAgents(isAdmin);
  const showAgentFilter = agents.some((a) => a.is_active);

  // Main list: clients in due order (overdue first). The group tabs cut this list
  // apart client-side; only search/city/stage/agent go to the Worker.
  const { clients, loading, error } = useCrmClients({
    status: statusFilter === 'all' ? 'active' : statusFilter,
    q: searchTerm || undefined,
    city: cityFilter === 'all' ? undefined : cityFilter,
    stage: stageFilter === 'all' ? undefined : stageFilter,
    agent_id: agentFilter === 'all' ? undefined : agentFilter,
    order: 'due',
    limit: 100,
  });

  // Signed tile: total signed, and how many are still on their way to Live.
  const { clients: signedClients, total: signedCount } = useCrmClients({
    status: 'won',
    order: 'updated',
    limit: 100,
  });
  const launching = signedClients.filter((c) => c.stage !== 'live').length;

  const isUrgent = (due: string | null) => {
    const bucket = dueBucket(due);
    return bucket === 'overdue' || bucket === 'today';
  };
  const needsAttention = clients.filter((c) => isUrgent(c.next_action_due));
  const upcoming = clients.filter((c) => dueBucket(c.next_action_due) === 'week');
  const proposals = clients.filter((c) => c.stage === 'proposal');
  const inProgress = clients.filter(
    (c) => !isUrgent(c.next_action_due) && dueBucket(c.next_action_due) !== 'week' && c.stage !== 'proposal',
  );

  const groupMembers: Record<GroupId, typeof clients> = {
    attention: needsAttention,
    upcoming,
    proposals,
    in_progress: inProgress,
  };

  const filtersActive =
    searchTerm !== '' || cityFilter !== 'all' || stageFilter !== 'all' || agentFilter !== 'all' || statusFilter !== 'all';

  // "Start with this": the most urgent client (first overdue, then first today).
  const startWith = needsAttention.length > 0 ? needsAttention[0] : null;

  const clearFilters = () => {
    setSearchTerm('');
    setCityFilter('all');
    setStageFilter('all');
    setAgentFilter('all');
    setStatusFilter('all');
  };

  const visible = groupMembers[group];

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-gold">Your workspace</p>
        <h1 className="mt-1 text-3xl font-bold text-gray-900">Keep the team moving.</h1>
        <p className="mt-2 text-gray-600">See what needs attention, then open a client to follow the work.</p>
      </div>

      {/* Count tiles */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">Need attention</p>
                <p className="text-2xl font-bold text-red-600">{needsAttention.length}</p>
                <p className="text-xs text-gray-400 mt-1">
                  {filtersActive ? 'Due today or overdue, in this view' : 'Due today or overdue'}
                </p>
              </div>
              <AlertTriangle className="h-8 w-8 text-red-300" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">Proposals to follow up</p>
                <p className="text-2xl font-bold text-purple-600">{proposals.length}</p>
                <p className="text-xs text-gray-400 mt-1">
                  {proposals.filter((c) => !c.proposal_sent).length} being prepared ·{' '}
                  {proposals.filter((c) => c.proposal_sent).length} with owners
                </p>
              </div>
              <Send className="h-8 w-8 text-purple-300" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">Signed clients</p>
                <p className="text-2xl font-bold text-green-600">{signedCount}</p>
                <p className="text-xs text-gray-400 mt-1">
                  {launching} getting ready to launch
                </p>
              </div>
              <CheckCircle2 className="h-8 w-8 text-green-300" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Start with this */}
      {startWith && (
        <Card className="border-l-4 border-l-gold">
          <CardContent className="p-5">
            <div className="flex items-start justify-between">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 mb-1">
                  <CalendarCheck2 className="h-4 w-4 text-gold" />
                  <span className="text-xs font-medium text-gold uppercase tracking-wider">Start with this</span>
                </div>
                <h3 className="font-semibold text-gray-900">{clientName(startWith)}</h3>
                <div className="flex flex-wrap items-center gap-2 mt-1 text-sm text-gray-500">
                  <span>{startWith.city}</span>
                  <span className="text-gray-300">·</span>
                  <StageBadge stage={startWith.stage} />
                  {startWith.next_action && (
                    <>
                      <span className="text-gray-300">·</span>
                      <span className="flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" />
                        {startWith.next_action}
                      </span>
                    </>
                  )}
                </div>
                {startWith.next_action_due && (
                  <p className="text-xs text-red-600 mt-1 font-medium">
                    {/* formatDate, not the raw column: a DATE and a stray ISO timestamp
                        both read as "Dec 18" here instead of leaking the time part. */}
                    Due {formatDate(startWith.next_action_due)} · {BUCKET_TEXT[dueBucket(startWith.next_action_due)]}
                  </p>
                )}
              </div>
              <Button
                size="sm"
                onClick={() => onOpenClient(startWith.id)}
                className="bg-gold hover:bg-gold/90 text-white flex-shrink-0"
              >
                Open {startWith.first_name}&rsquo;s record
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Filters */}
      <Card>
        <CardContent className="p-6">
          <div className="flex gap-4 flex-wrap">
            <div className="min-w-0 flex-1 basis-full sm:basis-64">
              <div className="relative">
                <Search className="absolute left-3 top-3 h-4 w-4 text-gray-400" />
                <Input
                  placeholder="Search clients…"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10"
                />
              </div>
            </div>
            {showAgentFilter && (
              <Select value={agentFilter} onValueChange={setAgentFilter}>
                <SelectTrigger className="w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All agents</SelectItem>
                  {agents.filter((a) => a.is_active).map((a) => (
                    <SelectItem key={a.id} value={a.id}>{a.display_name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <Select value={cityFilter} onValueChange={setCityFilter}>
              <SelectTrigger className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All cities</SelectItem>
                {CITY_OPTIONS.map((c) => (
                  <SelectItem key={c} value={c}>{c}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                {STATUS_OPTIONS.map((s) => (
                  <SelectItem key={s} value={s}>{statusLabel(s)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={stageFilter} onValueChange={setStageFilter}>
              <SelectTrigger className="w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All steps</SelectItem>
                {STAGES.map((s) => (
                  <SelectItem key={s.id} value={s.id}>{s.title}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {filtersActive && (
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                <Filter className="h-3.5 w-3.5 mr-1" />
                Clear filters
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Group tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {GROUPS.map((tab) => {
          const selected = tab.id === group;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setGroup(tab.id)}
              aria-pressed={selected}
              className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors ${
                selected
                  ? 'border-gray-900 bg-gray-900 text-white'
                  : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
              }`}
            >
              {tab.label}
              <span className={`text-xs ${selected ? 'text-white/70' : 'text-gray-400'}`}>
                {groupMembers[tab.id].length}
              </span>
            </button>
          );
        })}
      </div>

      {/* Loading */}
      {loading && (
        <div className="flex items-center justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin mr-2" />
          <span>Loading…</span>
        </div>
      )}

      {/* Error */}
      {error && (
        <Card>
          <CardContent className="p-6">
            <p className="text-red-600">Error: {error}</p>
          </CardContent>
        </Card>
      )}

      {/* Client list */}
      {!loading && !error && (
        <>
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-lg font-semibold text-gray-900">
              {group === 'attention'
                ? 'Who needs your attention'
                : GROUPS.find((g) => g.id === group)?.label}
            </h2>
            <span className="text-sm text-gray-500">{visible.length} of {clients.length} in view</span>
          </div>

          {visible.length === 0 ? (
            <Card>
              <CardContent className="p-12 text-center">
                <Handshake className="h-16 w-16 mx-auto text-gray-300 mb-4" />
                <h3 className="text-lg font-medium text-gray-900 mb-2">
                  {group === 'attention'
                    ? 'Nothing overdue or due today'
                    : `No ${GROUPS.find((g) => g.id === group)?.label.toLowerCase()} in view`}
                </h3>
                <p className="text-gray-600">
                  {filtersActive
                    ? 'Try clearing the filters, or check another group above.'
                    : group === 'attention'
                      ? 'The team is on schedule. Upcoming and In progress still have work moving.'
                      : 'Clients appear here as they move through the pipeline.'}
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {visible.map((client) => (
                <ClientCard key={client.id} client={client} onOpen={onOpenClient} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
