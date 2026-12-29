// Clients directory: filters, client cards, and in-place detail view.
//
// When selectedClientId is set, renders CrmClientDetail (BookingsManager
// pattern — no URL routing). The "Add client" dialog opens CrmAddClientDialog
// and navigates to the new client's detail on success.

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
import { Loader as Loader2, Search, Plus, Handshake } from 'lucide-react';
import { useCrmClients } from '@/hooks/useCrmClients';
import { useCrmAgents } from '@/hooks/useCrmAgents';
import { VISIBLE_STAGES, CITY_OPTIONS } from '@/lib/crm/steps';
import type { CrmClientFilters } from '@/lib/crm/types';
import { CrmClientDetail } from './CrmClientDetail';
import { CrmAddClientDialog } from './CrmAddClientDialog';
import { ClientCard, statusLabel } from './crm-shared';

interface CrmClientsProps {
  isAdmin: boolean;
  selectedClientId: string | null;
  onSelectClient: (id: string | null) => void;
  /**
   * Seeds the agent filter when somebody arrives from the Team view's "View clients".
   * CrmPanel remounts this component when it changes (it keys the view), which is why
   * it is an initial value rather than a controlled prop.
   */
  initialAgentId?: string | null;
}

export function CrmClients({ isAdmin, selectedClientId, onSelectClient, initialAgentId }: CrmClientsProps) {
  // Detail view takes over the whole section when a client is selected.
  // No hooks here — the directory is a separate component so its hooks
  // are not called conditionally (rules-of-hooks).
  if (selectedClientId) {
    return <CrmClientDetail id={selectedClientId} onBack={() => onSelectClient(null)} />;
  }
  return <CrmClientsDirectory isAdmin={isAdmin} initialAgentId={initialAgentId} onSelectClient={onSelectClient} />;
}

function CrmClientsDirectory({
  isAdmin,
  initialAgentId,
  onSelectClient,
}: {
  isAdmin: boolean;
  initialAgentId?: string | null;
  onSelectClient: (id: string | null) => void;
}) {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [stageFilter, setStageFilter] = useState('all');
  const [cityFilter, setCityFilter] = useState('all');
  const [agentFilter, setAgentFilter] = useState(initialAgentId ?? 'all');
  const [dueFilter, setDueFilter] = useState('all');
  const [orderFilter, setOrderFilter] = useState('updated');
  const [addOpen, setAddOpen] = useState(false);

  const { agents } = useCrmAgents(isAdmin);

  const filters: CrmClientFilters = {
    q: searchTerm || undefined,
    status: statusFilter === 'all' ? undefined : statusFilter,
    stage: stageFilter === 'all' ? undefined : stageFilter,
    city: cityFilter === 'all' ? undefined : cityFilter,
    agent_id: agentFilter === 'all' ? undefined : agentFilter,
    due: dueFilter === 'all' ? undefined : (dueFilter as CrmClientFilters['due']),
    order: orderFilter as CrmClientFilters['order'],
    limit: 100,
  };

  const { clients, loading, error } = useCrmClients(filters);

  // Set when the owner arrives here from a Team card; the filter select already
  // shows the name, this line is the "why is the list short?" answer.
  const scopedAgent = agentFilter === 'all' ? undefined : agents.find((a) => a.id === agentFilter);

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Clients</h1>
          <p className="mt-2 text-gray-600">Owner prospects in the sales pipeline</p>
          {scopedAgent && (
            <p className="mt-1 text-sm text-gray-500">
              Filtered to {scopedAgent.display_name} ·{' '}
              <button type="button" className="text-gold hover:underline" onClick={() => setAgentFilter('all')}>
                show everyone
              </button>
            </p>
          )}
        </div>
        <Button
          onClick={() => setAddOpen(true)}
          className="bg-gold hover:bg-gold/90 text-white"
        >
          <Plus className="h-4 w-4 mr-2" />
          Add client
        </Button>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="p-6">
          <div className="flex gap-4 flex-wrap">
            <div className="min-w-0 flex-1 basis-full sm:basis-64">
              <div className="relative">
                <Search className="absolute left-3 top-3 h-4 w-4 text-gray-400" />
                <Input
                  placeholder="Search name, email, phone, address…"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10"
                />
              </div>
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Status</SelectItem>
                {['active', 'later', 'won', 'closed'].map((s) => (
                  <SelectItem key={s} value={s}>{statusLabel(s)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={stageFilter} onValueChange={setStageFilter}>
              <SelectTrigger className="w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Stages</SelectItem>
                {VISIBLE_STAGES.map((s) => (
                  <SelectItem key={s.id} value={s.id}>{s.short}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={cityFilter} onValueChange={setCityFilter}>
              <SelectTrigger className="w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Cities</SelectItem>
                {CITY_OPTIONS.map((c) => (
                  <SelectItem key={c} value={c}>{c}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={agentFilter} onValueChange={setAgentFilter}>
              <SelectTrigger className="w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Agents</SelectItem>
                {agents.filter((a) => a.is_active).map((a) => (
                  <SelectItem key={a.id} value={a.id}>{a.display_name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={dueFilter} onValueChange={setDueFilter}>
              <SelectTrigger className="w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Any Due</SelectItem>
                <SelectItem value="overdue">Overdue</SelectItem>
                <SelectItem value="today">Due Today</SelectItem>
                <SelectItem value="week">This Week</SelectItem>
                <SelectItem value="none">No Due Date</SelectItem>
              </SelectContent>
            </Select>
            <Select value={orderFilter} onValueChange={setOrderFilter}>
              <SelectTrigger className="w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="updated">Last Updated</SelectItem>
                <SelectItem value="due">Due Date</SelectItem>
                <SelectItem value="created">Newest</SelectItem>
                <SelectItem value="name">Name</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Loading */}
      {loading && (
        <div className="flex items-center justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin mr-2" />
          <span>Loading clients…</span>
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
          {clients.length === 0 ? (
            <Card>
              <CardContent className="p-12 text-center">
                <Handshake className="h-16 w-16 mx-auto text-gray-300 mb-4" />
                <h3 className="text-lg font-medium text-gray-900 mb-2">No clients found</h3>
                <p className="text-gray-600 mb-4">
                  {searchTerm || statusFilter !== 'all' || stageFilter !== 'all' || cityFilter !== 'all'
                    ? 'Try adjusting your filters.'
                    : 'Add your first client to get started.'}
                </p>
                {!searchTerm && statusFilter === 'all' && stageFilter === 'all' && cityFilter === 'all' && (
                  <Button
                    onClick={() => setAddOpen(true)}
                    className="bg-gold hover:bg-gold/90 text-white"
                  >
                    <Plus className="h-4 w-4 mr-2" />
                    Add client
                  </Button>
                )}
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {clients.map((client) => (
                <ClientCard key={client.id} client={client} onOpen={onSelectClient} />
              ))}
            </div>
          )}
        </>
      )}

      {/* Add client dialog */}
      <CrmAddClientDialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onCreated={(client) => onSelectClient(client.id)}
      />
    </div>
  );
}