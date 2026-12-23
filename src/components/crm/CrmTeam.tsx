// Team view — who works which city, who takes the first call, and which
// photographers an agent may book.
//
// Three sections, in the order the reference walkthrough uses them:
//   1. the roster, with city access edited in place (PATCH /admin/crm/agents/:id);
//   2. incoming owner enquiries — one first-call dropdown per city (PUT
//      /admin/crm/routing/:city), which is what decides where a new enquiry lands;
//   3. the photographer directory (migration 0013), the list an agent chooses from
//      in the Photography step.
//
// Two Worker rules this UI has to respect, because breaking them silently loses
// data rather than failing loudly:
//   * a PATCH with `cities` deletes and re-inserts that agent's rows, and
//     `is_first_call` comes from the payload — so the editor carries each existing
//     flag through. Sending plain city names would clear the agent's first-call
//     cities the moment somebody ticked a box;
//   * a first call must be an active agent who already covers the city
//     (agent_not_found / agent_city_mismatch), so the dropdown lists only those.
//
// Deleting an agent is deliberately absent. It drops their login and unassigns
// every client they held; deactivating does the session half, revokes their sign-in,
// and leaves the history — which is what an owner almost always means. The
// directory rows are the opposite case: a photographer carries no links at all
// (the client's Photography step stores free text), so removing one is safe.

import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Camera,
  ExternalLink,
  KeyRound,
  Loader as Loader2,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  Star,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useCrmAgents } from '@/hooks/useCrmAgents';
import { useCrmOverview } from '@/hooks/useCrmOverview';
import { useCrmRouting } from '@/hooks/useCrmRouting';
import { useCrmPhotographers } from '@/hooks/useCrmPhotographers';
import { CITY_OPTIONS } from '@/lib/crm/steps';
import {
  createCrmAgent,
  createCrmPhotographer,
  crmErrorText,
  deleteCrmPhotographer,
  updateCrmAgent,
  updateCrmPhotographer,
} from '@/lib/crm/api';
import { adminResetPassword, restnestAdminEnabled } from '@/lib/restnest-admin';
import type { CrmAgent, CrmOverviewAgent, CrmPhotographer } from '@/lib/crm/types';

export const CRM_TEAM_LABEL = 'Team';

/** The Worker answers with a code, not a sentence; owners read these. */
const ERROR_TEXT: Record<string, string> = {
  missing_name: 'Give the photographer a name.',
  name_too_long: 'That name is too long.',
  invalid_email: 'That email address does not look right.',
  email_too_long: 'That email address is too long.',
  phone_too_long: 'That phone number is too long.',
  notes_too_long: 'Those notes are too long.',
  invalid_city: 'Pick from the cities the CRM knows.',
  duplicate_city: 'That city is listed twice.',
  too_many_cities: 'That is more cities than the CRM has.',
  cities_required: 'Pick at least one city.',
  missing_display_name: 'Give the agent a name.',
  display_name_too_long: 'That name is too long.',
  password_too_short: 'A password needs 8 characters — or leave it blank and send a sign-in link.',
  email_taken: 'A user with that email already exists.',
  first_call_taken: 'Another agent is already the first call for that city. Change it from the enquiries card.',
  agent_city_mismatch: 'That agent does not cover this city yet — grant access above first.',
  agent_not_found: 'That agent is no longer active.',
  not_found: 'That row has already gone. Refresh to see the current list.',
};

function teamErrorText(error: unknown): string {
  const raw = crmErrorText(error);
  return ERROR_TEXT[raw] ?? raw;
}

/** Same env the revalidate helper reads; without it the SPA's own origin is the
 *  best available guess for where the public /owners page lives. */
function ownerEnquiryUrl(): string {
  const site = (import.meta.env.VITE_PUBLIC_SITE_URL as string | undefined)?.replace(/\/+$/, '');
  const origin = site ?? (typeof window !== 'undefined' ? window.location.origin : '');
  return `${origin}/owners`;
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

function SectionHeading({
  eyebrow,
  title,
  hint,
  action,
}: {
  eyebrow: string;
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-gold">{eyebrow}</p>
        <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
        {hint && <p className="text-sm text-gray-500">{hint}</p>}
      </div>
      {action}
    </div>
  );
}

/** Shared by the agent editor, the register dialog and the photographer dialog. */
function CityPicker({
  selected,
  onChange,
  idPrefix,
}: {
  selected: string[];
  onChange: (next: string[]) => void;
  idPrefix: string;
}) {
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-2">
      {CITY_OPTIONS.map((city) => {
        const id = `${idPrefix}-${city.replace(/\s+/g, '-')}`;
        return (
          <div key={city} className="flex items-center gap-2">
            <Checkbox
              id={id}
              checked={selected.includes(city)}
              onCheckedChange={(value) =>
                onChange(value === true ? [...selected, city] : selected.filter((c) => c !== city))
              }
            />
            <Label htmlFor={id} className="text-sm cursor-pointer">
              {city}
            </Label>
          </div>
        );
      })}
    </div>
  );
}

interface CrmTeamProps {
  /** Opens the Clients directory scoped to this agent (wired in CrmPanel). */
  onViewClients: (agentId: string) => void;
}

export function CrmTeam({ onViewClients }: CrmTeamProps) {
  const { agents, loading, error, refetch } = useCrmAgents();
  // Counts come from the same aggregation the Sales overview uses, so a Team card
  // and an overview card cannot disagree. Supabase mode has no overview: the
  // cards then simply render without counts.
  const { overview } = useCrmOverview(null);
  const [registerOpen, setRegisterOpen] = useState(false);

  const statsFor = (agentId: string): CrmOverviewAgent | undefined =>
    overview?.agents.find((a) => a.id === agentId);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Team</h1>
          <p className="mt-2 text-gray-600">
            Assign city access and choose who handles new owner enquiries.
          </p>
        </div>
        <Button onClick={() => setRegisterOpen(true)} className="bg-gold hover:bg-gold/90 text-white">
          <UserPlus className="h-4 w-4 mr-2" />
          Register agent
        </Button>
      </div>

      {loading && (
        <div className="flex items-center justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin mr-2" />
          <span>Loading team…</span>
        </div>
      )}

      {!loading && error && (
        <Card>
          <CardContent className="p-6">
            <p className="text-red-600">Error: {error}</p>
            <Button variant="outline" size="sm" className="mt-3" onClick={refetch}>
              Try again
            </Button>
          </CardContent>
        </Card>
      )}

      {!loading && !error && agents.length === 0 && (
        <Card>
          <CardContent className="p-12 text-center">
            <Users className="h-16 w-16 mx-auto text-gray-300 mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">No agents yet</h3>
            <p className="text-gray-600 mb-4">
              Register an agent to give them a sign-in and a city to work.
            </p>
            <Button onClick={() => setRegisterOpen(true)} className="bg-gold hover:bg-gold/90 text-white">
              <UserPlus className="h-4 w-4 mr-2" />
              Register agent
            </Button>
          </CardContent>
        </Card>
      )}

      {!loading && agents.length > 0 && (
        <section>
          <SectionHeading
            eyebrow="Roster"
            title="Agents"
            hint="City access decides which clients they can see and work."
          />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {agents.map((agent) => (
              <AgentCard
                key={agent.id}
                agent={agent}
                stats={statsFor(agent.id)}
                onViewClients={onViewClients}
                onChanged={() => {
                  refetch();
                }}
              />
            ))}
          </div>
        </section>
      )}

      <RoutingSection agents={agents} />
      <PhotographerSection />

      <RegisterAgentDialog
        open={registerOpen}
        onClose={() => setRegisterOpen(false)}
        onCreated={() => {
          setRegisterOpen(false);
          refetch();
        }}
      />
    </div>
  );
}

// ============================================
// Roster
// ============================================

function CountPill({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="rounded-lg bg-gray-50 px-3 py-2">
      <p className={`text-lg font-semibold leading-none ${tone}`}>{value}</p>
      <p className="text-xs text-gray-500 mt-1">{label}</p>
    </div>
  );
}

interface AgentCardProps {
  agent: CrmAgent;
  stats?: CrmOverviewAgent;
  onViewClients: (agentId: string) => void;
  onChanged: () => void;
}

function AgentCard({ agent, stats, onViewClients, onChanged }: AgentCardProps) {
  const { toast } = useToast();
  const [draft, setDraft] = useState<string[]>(() => agent.cities.map((c) => c.city));
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState<'active' | 'link' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const firstCallCities = agent.cities.filter((c) => c.is_first_call).map((c) => c.city);
  const lostFirstCall = firstCallCities.filter((city) => !draft.includes(city));
  const unchanged =
    draft.length === agent.cities.length && draft.every((city) => agent.cities.some((c) => c.city === city));

  // Cities the agent already covers keep their first-call flag: the Worker reads it
  // out of this payload and rebuilds crm_agent_cities from it.
  const patchCities = draft.map((city) => ({
    city,
    is_first_call: agent.cities.find((c) => c.city === city)?.is_first_call ?? false,
  }));

  const saveCities = async () => {
    setError(null);
    if (draft.length === 0) {
      setError('Pick at least one city — an agent with none cannot be saved.');
      return;
    }
    try {
      setSaving(true);
      await updateCrmAgent(agent.id, { cities: patchCities });
      toast({ title: 'City access saved', description: agent.display_name });
      onChanged();
    } catch (err) {
      setError(teamErrorText(err));
    } finally {
      setSaving(false);
    }
  };

  const setActive = async (is_active: boolean) => {
    setError(null);
    if (
      !is_active &&
      !window.confirm(
        `Deactivate ${agent.display_name}? Their sign-in is revoked and they leave the daily views. Clients stay assigned to them.`,
      )
    ) {
      return;
    }
    try {
      setBusy('active');
      await updateCrmAgent(agent.id, { is_active });
      toast({
        title: is_active ? 'Agent reactivated' : 'Agent deactivated',
        description: agent.display_name,
      });
      onChanged();
    } catch (err) {
      setError(teamErrorText(err));
    } finally {
      setBusy(null);
    }
  };

  // The reset endpoint works whether or not a credential exists, which is what
  // makes registering an agent without a password usable. The token itself stays
  // in the Worker's response: it is never printed here.
  const sendLink = async () => {
    setError(null);
    try {
      setBusy('link');
      const result = await adminResetPassword(agent.user_id);
      toast({
        title: result.emailed ? 'Sign-in link emailed' : 'Could not send the email',
        description: result.emailed
          ? agent.email
          : `${agent.email} — they can use “Forgot password” on the sign-in page instead.`,
      });
    } catch (err) {
      setError(teamErrorText(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card className={agent.is_active ? undefined : 'bg-gray-50'}>
      <CardContent className="p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div
            className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white ${
              agent.is_active ? 'bg-gray-900' : 'bg-gray-400'
            }`}
            aria-hidden="true"
          >
            {initials(agent.display_name) || '?'}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h3 className="font-semibold text-gray-900 truncate">{agent.display_name}</h3>
              {!agent.is_active && (
                <span className="rounded bg-gray-200 px-1.5 py-0.5 text-xs text-gray-700">Deactivated</span>
              )}
            </div>
            <p className="text-sm text-gray-500 truncate">{agent.email}</p>
          </div>
        </div>

        {stats && (
          <div className="grid grid-cols-4 gap-2">
            <CountPill label="In progress" value={stats.in_progress} tone="text-gray-900" />
            <CountPill label="Signed" value={stats.signed} tone="text-green-600" />
            <CountPill label="Overdue" value={stats.overdue} tone="text-red-600" />
            <CountPill label="This week" value={stats.upcoming} tone="text-blue-600" />
          </div>
        )}

        <div className="text-sm">
          <span className="text-gray-500">First call for </span>
          {firstCallCities.length > 0 ? (
            <span className="inline-flex flex-wrap items-center gap-1 text-gray-900">
              {firstCallCities.map((city) => (
                <span key={city} className="inline-flex items-center gap-1 rounded bg-gold/10 px-1.5 py-0.5 text-xs">
                  <Star className="h-3 w-3 text-gold" />
                  {city}
                </span>
              ))}
            </span>
          ) : (
            <span className="text-gray-400">no city yet</span>
          )}
        </div>

        <div className="space-y-2 rounded-lg border border-gray-200 p-3">
          <p className="text-xs font-medium uppercase tracking-wider text-gray-500">City access</p>
          <CityPicker selected={draft} onChange={setDraft} idPrefix={`agent-${agent.id}`} />
          {lostFirstCall.length > 0 && (
            <p className="text-xs text-amber-700">
              Saving drops their first-call role in {lostFirstCall.join(', ')}, so new enquiries there wait in
              the queue.
            </p>
          )}
          <div className="flex gap-2">
            <Button
              size="sm"
              onClick={saveCities}
              disabled={saving || unchanged}
              className="bg-gold hover:bg-gold/90 text-white"
            >
              {saving ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : null}
              Save cities
            </Button>
            {!unchanged && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setDraft(agent.cities.map((c) => c.city));
                  setError(null);
                }}
              >
                Reset
              </Button>
            )}
          </div>
        </div>

        {error && <p className="text-sm text-red-600">{error}</p>}

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => onViewClients(agent.id)}>
            View clients
          </Button>
          {restnestAdminEnabled() && agent.is_active && (
            <Button variant="outline" size="sm" onClick={sendLink} disabled={busy === 'link'}>
              {busy === 'link' ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <KeyRound className="h-4 w-4 mr-1" />}
              Send sign-in link
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setActive(!agent.is_active)}
            disabled={busy === 'active'}
          >
            {busy === 'active' ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : null}
            {agent.is_active ? 'Deactivate' : 'Reactivate'}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

// ============================================
// Incoming owner enquiries
// ============================================

const NO_ONE = '__none__';

function RoutingSection({ agents }: { agents: CrmAgent[] }) {
  const { routing, loading, error, assign, savingCity } = useCrmRouting();
  const [notice, setNotice] = useState<string | null>(null);

  const queueCount = routing?.needs_assignment.length ?? 0;
  const waitingTotal = Object.values(routing?.cities ?? {}).reduce((sum, city) => sum + city.needs_assignment, 0);

  return (
    <section>
      <SectionHeading
        eyebrow="Incoming owner enquiries"
        title="Who takes the first call?"
        hint="A new enquiry from the owners form is assigned to this agent automatically."
      />
      {loading && (
        <div className="flex items-center py-6">
          <Loader2 className="h-5 w-5 animate-spin mr-2" />
          <span className="text-sm text-gray-500">Loading routing…</span>
        </div>
      )}
      {!loading && error && <p className="text-sm text-red-600">Error: {error}</p>}
      {notice && <p className="mb-2 text-sm text-green-700">{notice}</p>}

      <Card>
        <CardContent className="p-2">
          {!loading &&
            CITY_OPTIONS.map((city) => {
              const current = routing?.cities[city];
              const eligible = agents.filter(
                (agent) => agent.is_active && agent.cities.some((c) => c.city === city),
              );
              // Keep the stored choice visible even when it is no longer eligible
              // (deactivated agent), otherwise the control would read as blank.
              const stored = current?.first_call_agent_id;
              const options = [...eligible];
              if (stored && !options.some((a) => a.id === stored)) {
                const held = agents.find((a) => a.id === stored);
                if (held) options.push(held);
              }
              const waiting = current?.needs_assignment ?? 0;
              return (
                <div
                  key={city}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg px-3 py-2.5 hover:bg-gray-50"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <MapPin className="h-3.5 w-3.5 text-gray-400" />
                      <span className="font-medium text-gray-900">{city}</span>
                      {waiting > 0 && (
                        <span className="rounded bg-red-100 px-1.5 py-0.5 text-xs text-red-800">
                          {waiting} waiting
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-gray-500">
                      {current?.first_call_agent_name ? (
                        <>
                          {current.first_call_agent_name}
                          {current.first_call_agent_email ? ` · ${current.first_call_agent_email}` : ''}
                        </>
                      ) : (
                        <span className="text-gray-400">Nobody set — enquiries queue</span>
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {savingCity === city && <Loader2 className="h-4 w-4 animate-spin text-gray-400" />}
                    <Select
                      // Controlled straight from the server's answer: a failed write
                      // leaves `routing` untouched, so the row snaps back on its own.
                      value={current?.first_call_agent_id ?? NO_ONE}
                      disabled={savingCity !== null}
                      onValueChange={async (value) => {
                        const next = value === NO_ONE ? null : value;
                        if (next === (current?.first_call_agent_id ?? null)) return;
                        setNotice(null);
                        const ok = await assign(city, next);
                        if (ok) {
                          const who = next ? agents.find((a) => a.id === next)?.display_name : null;
                          setNotice(who ? `${city}: ${who} now takes the first call.` : `${city}: no first call set.`);
                        }
                      }}
                    >
                      <SelectTrigger className="w-48">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NO_ONE}>Nobody</SelectItem>
                        {options.map((agent) => (
                          <SelectItem key={agent.id} value={agent.id}>
                            {agent.display_name}
                            {agent.is_active ? '' : ' (deactivated)'}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              );
            })}
        </CardContent>
      </Card>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-gray-500">
        <p>
          {queueCount > 0
            ? `${waitingTotal} owner ${waitingTotal === 1 ? 'enquiry is' : 'enquiries are'} waiting because their city has no first call.`
            : 'Every city with an enquiry has someone to send it to.'}
        </p>
        <a
          href={ownerEnquiryUrl()}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-gold hover:underline"
        >
          Owner enquiry form
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>
    </section>
  );
}

// ============================================
// Photographers
// ============================================

function PhotographerSection() {
  const { photographers, loading, error, refetch } = useCrmPhotographers();
  const { toast } = useToast();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<CrmPhotographer | null>(null);

  const openNew = () => {
    setEditing(null);
    setDialogOpen(true);
  };
  const openEdit = (photographer: CrmPhotographer) => {
    setEditing(photographer);
    setDialogOpen(true);
  };

  const setActive = async (photographer: CrmPhotographer, is_active: boolean) => {
    try {
      await updateCrmPhotographer(photographer.id, { is_active });
      toast({ title: is_active ? 'Photographer restored' : 'Photographer retired', description: photographer.name });
      refetch();
    } catch (err) {
      toast({ title: 'Could not update', description: teamErrorText(err), variant: 'destructive' });
    }
  };

  const remove = async (photographer: CrmPhotographer) => {
    if (
      !window.confirm(
        `Remove ${photographer.name} from the directory? Clients keep the photographer name and folder link they already saved.`,
      )
    ) {
      return;
    }
    try {
      await deleteCrmPhotographer(photographer.id);
      toast({ title: 'Photographer removed', description: photographer.name });
      refetch();
    } catch (err) {
      toast({ title: 'Could not remove', description: teamErrorText(err), variant: 'destructive' });
    }
  };

  const activeCount = photographers.filter((p) => p.is_active).length;

  return (
    <section>
      <SectionHeading
        eyebrow="Directory"
        title="Photographers"
        hint="The agents choose from this list when arranging a photo shoot."
        action={
          <Button variant="outline" size="sm" onClick={openNew}>
            <Plus className="h-4 w-4 mr-1" />
            Add photographer
          </Button>
        }
      />

      {loading && (
        <div className="flex items-center py-6">
          <Loader2 className="h-5 w-5 animate-spin mr-2" />
          <span className="text-sm text-gray-500">Loading directory…</span>
        </div>
      )}

      {!loading && error && (
        <Card>
          <CardContent className="p-4 text-sm text-gray-600">{error}</CardContent>
        </Card>
      )}

      {!loading && !error && photographers.length === 0 && (
        <Card>
          <CardContent className="p-10 text-center">
            <Camera className="h-12 w-12 mx-auto text-gray-300 mb-3" />
            <h3 className="font-medium text-gray-900 mb-1">No photographers yet</h3>
            <p className="text-sm text-gray-600 mb-4">
              Add the shooters you work with so agents can book a shoot without leaving the client.
            </p>
            <Button size="sm" onClick={openNew} className="bg-gold hover:bg-gold/90 text-white">
              <Plus className="h-4 w-4 mr-1" />
              Add photographer
            </Button>
          </CardContent>
        </Card>
      )}

      {!loading && photographers.length > 0 && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {photographers.map((photographer) => (
              <Card key={photographer.id} className={photographer.is_active ? undefined : 'bg-gray-50'}>
                <CardContent className="p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="font-semibold text-gray-900 truncate">{photographer.name}</h3>
                        {!photographer.is_active && (
                          <span className="rounded bg-gray-200 px-1.5 py-0.5 text-xs text-gray-700">Retired</span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {photographer.cities.length > 0 ? (
                          photographer.cities.map((city) => (
                            <span key={city} className="rounded bg-gray-100 px-1.5 py-0.5 text-xs text-gray-700">
                              {city}
                            </span>
                          ))
                        ) : (
                          <span className="text-xs text-gray-400">Any city</span>
                        )}
                      </div>
                    </div>
                    <Camera className="h-5 w-5 flex-shrink-0 text-gray-300" />
                  </div>

                  {(photographer.email || photographer.phone) && (
                    <div className="space-y-1 text-sm text-gray-600">
                      {photographer.email && (
                        <a
                          href={`mailto:${photographer.email}`}
                          className="flex items-center gap-2 hover:text-gold hover:underline"
                        >
                          <Mail className="h-3.5 w-3.5 flex-shrink-0 text-gray-400" />
                          <span className="truncate">{photographer.email}</span>
                        </a>
                      )}
                      {photographer.phone && (
                        <a
                          href={`tel:${photographer.phone.replace(/[^+\d]/g, '')}`}
                          className="flex items-center gap-2 hover:text-gold hover:underline"
                        >
                          <Phone className="h-3.5 w-3.5 flex-shrink-0 text-gray-400" />
                          <span className="truncate">{photographer.phone}</span>
                        </a>
                      )}
                    </div>
                  )}

                  {photographer.notes && (
                    <p className="text-sm text-gray-500 line-clamp-3">{photographer.notes}</p>
                  )}

                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <Button variant="outline" size="sm" onClick={() => openEdit(photographer)}>
                      <Pencil className="h-3.5 w-3.5 mr-1" />
                      Edit
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setActive(photographer, !photographer.is_active)}>
                      {photographer.is_active ? 'Retire' : 'Restore'}
                    </Button>
                    <Button variant="ghost" size="sm" className="text-red-600" onClick={() => remove(photographer)}>
                      <Trash2 className="h-3.5 w-3.5 mr-1" />
                      Remove
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
          <p className="mt-2 text-sm text-gray-500">
            {activeCount} of {photographers.length} shown to agents when booking a shoot.
          </p>
        </>
      )}

      <PhotographerDialog
        // Keyed by target and by open/closed: the form is reused for edit and add,
        // so a remount is what stops it reopening with the previous row's values.
        key={`${editing?.id ?? 'new'}-${dialogOpen}`}
        open={dialogOpen}
        photographer={editing}
        onClose={() => setDialogOpen(false)}
        onSaved={() => {
          setDialogOpen(false);
          refetch();
        }}
      />
    </section>
  );
}

function PhotographerDialog({
  open,
  photographer,
  onClose,
  onSaved,
}: {
  open: boolean;
  photographer: CrmPhotographer | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const [name, setName] = useState(photographer?.name ?? '');
  const [email, setEmail] = useState(photographer?.email ?? '');
  const [phone, setPhone] = useState(photographer?.phone ?? '');
  const [cities, setCities] = useState<string[]>(photographer?.cities ?? []);
  const [notes, setNotes] = useState(photographer?.notes ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The fields are seeded from `photographer` on mount; PhotographerSection remounts
  // this dialog per target, which is what makes add and edit share one form.
  const isEdit = Boolean(photographer);

  const submit = async () => {
    setError(null);
    if (!name.trim()) {
      setError('Give the photographer a name.');
      return;
    }
    const payload = {
      name: name.trim(),
      email: email.trim() || null,
      phone: phone.trim() || null,
      cities,
      notes: notes.trim() || null,
    };
    try {
      setSubmitting(true);
      if (photographer) {
        await updateCrmPhotographer(photographer.id, payload);
        toast({ title: 'Photographer updated', description: payload.name });
      } else {
        await createCrmPhotographer(payload);
        toast({ title: 'Photographer added', description: payload.name });
      }
      onSaved();
    } catch (err) {
      setError(teamErrorText(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEdit ? 'Edit photographer' : 'Add photographer'}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label htmlFor="photographer-name">Name *</Label>
            <Input
              id="photographer-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Northlight Photo"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="photographer-email">Email</Label>
              <Input
                id="photographer-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="hello@studio.ca"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="photographer-phone">Phone</Label>
              <Input
                id="photographer-phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+1 604 555 0100"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Cities they work</Label>
            <CityPicker selected={cities} onChange={setCities} idPrefix="photographer" />
            <p className="text-xs text-gray-500">Leave all unchecked to show them in every city.</p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="photographer-notes">Notes</Label>
            <Textarea
              id="photographer-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              placeholder="Turnaround, what they include, how to book…"
            />
          </div>

          {error && (
            <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-700">{error}</div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={onClose} disabled={submitting}>
              Cancel
            </Button>
            <Button onClick={submit} disabled={submitting} className="bg-gold hover:bg-gold/90 text-white">
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Saving…
                </>
              ) : (
                isEdit
                  ? 'Save changes'
                  : 'Add photographer'
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ============================================
// Register agent
// ============================================

function RegisterAgentDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const { toast } = useToast();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [cities, setCities] = useState<string[]>([]);
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    if (!displayName.trim()) {
      setError('Give the agent a name.');
      return;
    }
    if (!email.trim()) {
      setError('Their email is the sign-in.');
      return;
    }
    if (cities.length === 0) {
      setError('Pick at least one city — that is what scopes their clients.');
      return;
    }
    if (password && password.length < 8) {
      setError('A password needs 8 characters — or leave it blank and send a sign-in link.');
      return;
    }
    try {
      setSubmitting(true);
      // Cities start as plain coverage; the first call for a city is set from the
      // enquiries card, which is where the one-agent-per-city rule is visible.
      const agent = await createCrmAgent({
        email: email.trim(),
        display_name: displayName.trim(),
        cities: cities.map((city) => ({ city, is_first_call: false })),
        password: password || null,
        is_active: true,
      });
      toast({ title: 'Agent registered', description: agent.display_name });
      setDisplayName('');
      setEmail('');
      setCities([]);
      setPassword('');
      onCreated();
    } catch (err) {
      setError(teamErrorText(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Register agent</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label htmlFor="agent-name">Name *</Label>
            <Input
              id="agent-name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Alex Morgan"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="agent-email">Email *</Label>
            <Input
              id="agent-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="alex@restnest.ca"
            />
            <p className="text-xs text-gray-500">This is the address they sign in with.</p>
          </div>

          <div className="space-y-1.5">
            <Label>Cities *</Label>
            <CityPicker selected={cities} onChange={setCities} idPrefix="register-agent" />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="agent-password">Password</Label>
            <Input
              id="agent-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Optional — at least 8 characters"
            />
            <p className="text-xs text-gray-500">
              Leave it blank and send them a sign-in link from their card once they exist.
            </p>
          </div>

          {error && (
            <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-700">{error}</div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={onClose} disabled={submitting}>
              Cancel
            </Button>
            <Button onClick={submit} disabled={submitting} className="bg-gold hover:bg-gold/90 text-white">
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Registering…
                </>
              ) : (
                'Register agent'
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
