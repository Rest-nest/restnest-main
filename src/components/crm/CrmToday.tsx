// Today view: KPI tiles, "start with this" urgent card, search + filters,
// and a due-ordered client list. Clicking a client navigates to the Clients
// section with the detail open (via onOpenClient → App.openClient).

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
  Send, CheckCircle2, Handshake, Clock,
} from 'lucide-react';
import { useCrmClients } from '@/hooks/useCrmClients';
import { dueBucket, stageById } from '@/lib/crm/steps';
import { ClientCard, StageBadge, clientName } from './crm-shared';

interface CrmTodayProps {
  onOpenClient: (id: string) => void;
}

export function CrmToday({ onOpenClient }: CrmTodayProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [cityFilter, setCityFilter] = useState('all');
  const [stageFilter, setStageFilter] = useState('all');

  // Main list: active clients ordered by due date (overdue first).
  const { clients, loading, error } = useCrmClients({
    status: 'active',
    q: searchTerm || undefined,
    city: cityFilter === 'all' ? undefined : cityFilter,
    stage: stageFilter === 'all' ? undefined : stageFilter,
    order: 'due',
    limit: 100,
  });

  // Won count for the "signed" KPI tile.
  const { total: wonCount } = useCrmClients({ status: 'won', limit: 1 });

  // KPIs computed client-side from the active list.
  const needsAttention = clients.filter((c) => {
    const bucket = dueBucket(c.next_action_due);
    return bucket === 'overdue' || bucket === 'today';
  });
  const proposals = clients.filter((c) => c.stage === 'proposal');

  // "Start with this": the most urgent client (first overdue, then first today).
  const startWith = needsAttention.length > 0 ? needsAttention[0] : null;

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div>
        <h1 className="text-3xl font-bold text-gray-900">Today</h1>
        <p className="mt-2 text-gray-600">Your day at a glance — what needs attention first</p>
      </div>

      {/* KPI tiles */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">Needs attention</p>
                <p className="text-2xl font-bold text-red-600">{needsAttention.length}</p>
              </div>
              <AlertTriangle className="h-8 w-8 text-red-300" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">In proposal</p>
                <p className="text-2xl font-bold text-purple-600">{proposals.length}</p>
              </div>
              <Send className="h-8 w-8 text-purple-300" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">Signed (won)</p>
                <p className="text-2xl font-bold text-green-600">{wonCount}</p>
              </div>
              <CheckCircle2 className="h-8 w-8 text-green-300" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Start with this */}
      {startWith && (
        <Card className="border-l-4 border-l-restnest-gold">
          <CardContent className="p-5">
            <div className="flex items-start justify-between">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 mb-1">
                  <CalendarCheck2 className="h-4 w-4 text-restnest-gold" />
                  <span className="text-xs font-medium text-restnest-gold uppercase tracking-wider">Start with this</span>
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
                    Due: {startWith.next_action_due} ({dueBucket(startWith.next_action_due)})
                  </p>
                )}
              </div>
              <Button
                size="sm"
                onClick={() => onOpenClient(startWith.id)}
                className="bg-restnest-gold hover:bg-restnest-gold/90 text-white flex-shrink-0"
              >
                Open
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Filters */}
      <Card>
        <CardContent className="p-6">
          <div className="flex gap-4 flex-wrap">
            <div className="flex-1 min-w-64">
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
            <Select value={cityFilter} onValueChange={setCityFilter}>
              <SelectTrigger className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Cities</SelectItem>
                {['Vancouver', 'Whistler', 'Kelowna', 'Sunshine Coast', 'Other'].map((c) => (
                  <SelectItem key={c} value={c}>{c}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={stageFilter} onValueChange={setStageFilter}>
              <SelectTrigger className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Stages</SelectItem>
                {['new', 'contact', 'review', 'visit', 'proposal', 'signed'].map((s) => (
                  <SelectItem key={s} value={s}>{stageById(s)?.short ?? s}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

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
          {clients.length === 0 ? (
            <Card>
              <CardContent className="p-12 text-center">
                <Handshake className="h-16 w-16 mx-auto text-gray-300 mb-4" />
                <h3 className="text-lg font-medium text-gray-900 mb-2">No active clients</h3>
                <p className="text-gray-600">
                  {searchTerm || cityFilter !== 'all' || stageFilter !== 'all'
                    ? 'Try adjusting your filters.'
                    : 'Clients assigned to you will appear here.'}
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {clients.map((client) => (
                <ClientCard key={client.id} client={client} onOpen={onOpenClient} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}