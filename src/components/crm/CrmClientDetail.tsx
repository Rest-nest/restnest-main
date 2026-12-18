// Client detail view: header, status actions, stage checklist + script,
// follow-up editor, proposal status, note composer, and activity history.
//
// Uses useCrmClient for data; setClient for optimistic swaps after saves.
// CrmChecklist is keyed by stage so a stage change remounts it with fresh
// workflow state (picking up the server-stamped completed_at).

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { useCrmClient } from '@/hooks/useCrmClient';
import { stageById, CITY_OPTIONS, PROPERTY_TYPE_OPTIONS, SITUATION_OPTIONS, GOAL_OPTIONS, TIMING_OPTIONS } from '@/lib/crm/steps';
import {
  updateCrmClient,
  changeCrmStatus,
  addCrmNote,
  crmErrorText,
  CrmRevisionConflictError,
} from '@/lib/crm/api';
import type { CrmClient, CrmNoteType } from '@/lib/crm/types';
import { CrmChecklist } from './CrmChecklist';
import { CrmScriptPanel } from './CrmScriptPanel';
import { StageBadge, StatusBadge, formatDate, formatDateTime, clientName } from './crm-shared';
import {
  ArrowLeft, Phone, Mail, MapPin, User, Pencil, CheckCircle2,
  Clock, Loader as Loader2, MessageSquare, FileText,
  CalendarCheck2, Send, XCircle,
} from 'lucide-react';

interface CrmClientDetailProps {
  id: string;
  onBack: () => void;
}

const PROPOSAL_STATUSES = ['not_requested', 'sent', 'waiting', 'ready'];
const NOTE_TYPES: CrmNoteType[] = ['note', 'call', 'email', 'meeting'];

export function CrmClientDetail({ id, onBack }: CrmClientDetailProps) {
  const { client, activities, loading, error, refetch, setClient } = useCrmClient(id);
  const { toast } = useToast();

  // Edit contact dialog
  const [editOpen, setEditOpen] = useState(false);
  // Close reason dialog
  const [closeOpen, setCloseOpen] = useState(false);
  const [closeReason, setCloseReason] = useState('');
  // Note composer
  const [noteType, setNoteType] = useState<CrmNoteType>('note');
  const [noteSubject, setNoteSubject] = useState('');
  const [noteNotes, setNoteNotes] = useState('');
  const [noteFollowUp, setNoteFollowUp] = useState(false);
  const [noteFollowUpDate, setNoteFollowUpDate] = useState('');
  const [noteSaving, setNoteSaving] = useState(false);
  // Follow-up editor
  const [nextAction, setNextAction] = useState('');
  const [nextActionDue, setNextActionDue] = useState('');
  const [followUpSaving, setFollowUpSaving] = useState(false);
  // Proposal
  const [proposalSaving, setProposalSaving] = useState(false);
  // Status action loading
  const [statusLoading, setStatusLoading] = useState<string | null>(null);

  // Sync follow-up fields from client when it loads or changes externally.
  // Depend on the specific fields (not the whole client) so a checklist
  // autosave doesn't reset an in-progress follow-up edit.
  const clientNextAction = client?.next_action ?? '';
  const clientNextDue = client?.next_action_due ?? '';
  useEffect(() => {
    setNextAction(clientNextAction);
    setNextActionDue(clientNextDue);
  }, [clientNextAction, clientNextDue]);

  const handleClientChange = useCallback(
    (updated: CrmClient) => setClient(updated),
    [setClient],
  );

  // ---- Status actions ----
  const handleStatus = async (status: string, reason?: string) => {
    if (!client) return;
    setStatusLoading(status);
    try {
      const updated = await changeCrmStatus(client.id, status, reason ?? null);
      setClient(updated);
      toast({
        title: 'Status updated',
        description: `Client marked as ${status}.`,
      });
      if (status === 'closed') setCloseOpen(false);
      if (status === 'won') setCloseOpen(false);
    } catch (err) {
      if (err instanceof CrmRevisionConflictError) {
        toast({ title: 'Conflict', description: 'This client changed elsewhere. Reload.', variant: 'destructive' });
      } else {
        toast({ title: 'Error', description: crmErrorText(err), variant: 'destructive' });
      }
    } finally {
      setStatusLoading(null);
    }
  };

  // ---- Follow-up save ----
  const handleFollowUpSave = async () => {
    if (!client) return;
    setFollowUpSaving(true);
    try {
      const updated = await updateCrmClient(client.id, {
        revision: client.revision,
        next_action: nextAction.trim() || null,
        next_action_due: nextActionDue || null,
      });
      setClient(updated);
      toast({ title: 'Follow-up saved' });
    } catch (err) {
      if (err instanceof CrmRevisionConflictError) {
        toast({ title: 'Conflict', description: 'Reload and try again.', variant: 'destructive' });
      } else {
        toast({ title: 'Error', description: crmErrorText(err), variant: 'destructive' });
      }
    } finally {
      setFollowUpSaving(false);
    }
  };

  // ---- Proposal save ----
  const handleProposalToggle = async (sent: boolean) => {
    if (!client) return;
    setProposalSaving(true);
    try {
      const updated = await updateCrmClient(client.id, {
        revision: client.revision,
        proposal_sent: sent,
        proposal_status: sent ? 'sent' : 'not_requested',
      });
      setClient(updated);
    } catch (err) {
      if (err instanceof CrmRevisionConflictError) {
        toast({ title: 'Conflict', description: 'Reload and try again.', variant: 'destructive' });
      } else {
        toast({ title: 'Error', description: crmErrorText(err), variant: 'destructive' });
      }
    } finally {
      setProposalSaving(false);
    }
  };

  const handleProposalStatus = async (status: string) => {
    if (!client) return;
    setProposalSaving(true);
    try {
      const updated = await updateCrmClient(client.id, {
        revision: client.revision,
        proposal_status: status,
      });
      setClient(updated);
    } catch (err) {
      if (err instanceof CrmRevisionConflictError) {
        toast({ title: 'Conflict', description: 'Reload and try again.', variant: 'destructive' });
      } else {
        toast({ title: 'Error', description: crmErrorText(err), variant: 'destructive' });
      }
    } finally {
      setProposalSaving(false);
    }
  };

  // ---- Note composer ----
  const handleAddNote = async () => {
    if (!client) return;
    if (!noteSubject.trim() && !noteNotes.trim()) {
      toast({ title: 'Empty note', description: 'Add a subject or note text.', variant: 'destructive' });
      return;
    }
    setNoteSaving(true);
    try {
      await addCrmNote(client.id, {
        type: noteType,
        subject: noteSubject.trim() || undefined,
        notes: noteNotes.trim() || undefined,
        follow_up_required: noteFollowUp,
        follow_up_date: noteFollowUp && noteFollowUpDate ? noteFollowUpDate : null,
      });
      setNoteSubject('');
      setNoteNotes('');
      setNoteFollowUp(false);
      setNoteFollowUpDate('');
      toast({ title: 'Note added' });
      await refetch();
    } catch (err) {
      toast({ title: 'Error', description: crmErrorText(err), variant: 'destructive' });
    } finally {
      setNoteSaving(false);
    }
  };

  // ---- Loading / error states ----
  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin mr-2" />
        <span>Loading client…</span>
      </div>
    );
  }

  if (error) {
    return (
      <Card>
        <CardContent className="p-6">
          <p className="text-red-600">Error: {error}</p>
          <Button variant="outline" className="mt-4" onClick={onBack}>Back</Button>
        </CardContent>
      </Card>
    );
  }

  if (!client) {
    return (
      <Card>
        <CardContent className="p-6">
          <p className="text-gray-600">Client not found.</p>
          <Button variant="outline" className="mt-4" onClick={onBack}>Back</Button>
        </CardContent>
      </Card>
    );
  }

  const stage = stageById(client.stage);
  if (!stage) {
    return (
      <Card>
        <CardContent className="p-6">
          <p className="text-red-600">Unknown stage: {client.stage}</p>
          <Button variant="outline" className="mt-4" onClick={onBack}>Back</Button>
        </CardContent>
      </Card>
    );
  }

  const isClosed = client.status === 'closed';
  const isWon = client.status === 'won';

  return (
    <div className="space-y-6">
      {/* Back + header */}
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" onClick={onBack}>
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <Card className="flex-1">
          <CardContent className="p-6">
            <div className="flex items-start justify-between">
              <div className="min-w-0">
                <h1 className="text-2xl font-bold text-gray-900">{clientName(client)}</h1>
                <div className="flex flex-wrap items-center gap-3 mt-2 text-sm text-gray-500">
                  <span className="flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" />{client.city}
                  </span>
                  {client.agent_name && (
                    <span className="flex items-center gap-1">
                      <User className="h-3.5 w-3.5" />{client.agent_name}
                    </span>
                  )}
                  {client.email && (
                    <a href={`mailto:${client.email}`} className="flex items-center gap-1 hover:text-restnest-gold">
                      <Mail className="h-3.5 w-3.5" />{client.email}
                    </a>
                  )}
                  {client.phone && (
                    <a href={`tel:${client.phone}`} className="flex items-center gap-1 hover:text-restnest-gold">
                      <Phone className="h-3.5 w-3.5" />{client.phone}
                    </a>
                  )}
                </div>
                <div className="flex items-center gap-2 mt-3">
                  <StageBadge stage={client.stage} />
                  <StatusBadge status={client.status} />
                  {client.routing_status === 'needs_assignment' && (
                    <Badge className="bg-amber-100 text-amber-800 text-xs">Needs assignment</Badge>
                  )}
                </div>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
                  <Pencil className="h-4 w-4 mr-1" />Edit
                </Button>
              </div>
            </div>

            {/* Status actions */}
            <div className="flex flex-wrap gap-2 mt-4 pt-4 border-t">
              {!isWon && (
                <Button
                  size="sm"
                  onClick={() => handleStatus('won')}
                  disabled={statusLoading !== null}
                  className="bg-green-600 hover:bg-green-700 text-white"
                >
                  {statusLoading === 'won' ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <CheckCircle2 className="h-4 w-4 mr-1" />}
                  Mark won
                </Button>
              )}
              {client.status !== 'later' && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleStatus('later')}
                  disabled={statusLoading !== null}
                >
                  {statusLoading === 'later' ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Clock className="h-4 w-4 mr-1" />}
                  Mark later
                </Button>
              )}
              {client.status !== 'active' && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleStatus('active')}
                  disabled={statusLoading !== null}
                >
                  Reactivate
                </Button>
              )}
              {!isClosed && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setCloseOpen(true)}
                  disabled={statusLoading !== null}
                  className="text-red-600 hover:text-red-700"
                >
                  <XCircle className="h-4 w-4 mr-1" />Close
                </Button>
              )}
            </div>

            {isClosed && client.closed_reason && (
              <div className="mt-3 rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-700">
                <strong>Closed:</strong> {client.closed_reason}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Checklist + Script */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <CrmChecklist
          key={client.stage}
          client={client}
          stage={stage}
          onClientChange={handleClientChange}
        />
        <CrmScriptPanel stage={stage} />
      </div>

      {/* Follow-up + Proposal */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <CalendarCheck2 className="h-5 w-5 text-restnest-gold" />
              Next follow-up
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="next-action">Next action</Label>
              <Input
                id="next-action"
                value={nextAction}
                onChange={(e) => setNextAction(e.target.value)}
                placeholder="Call the owner, send the proposal…"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="next-due">Due date</Label>
              <Input
                id="next-due"
                type="date"
                value={nextActionDue}
                onChange={(e) => setNextActionDue(e.target.value)}
              />
            </div>
            <Button
              onClick={handleFollowUpSave}
              disabled={followUpSaving}
              size="sm"
              className="bg-restnest-gold hover:bg-restnest-gold/90 text-white"
            >
              {followUpSaving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
              Save follow-up
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Send className="h-5 w-5 text-restnest-gold" />
              Proposal
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <Label htmlFor="proposal-sent" className="text-sm">Proposal sent</Label>
              <Switch
                id="proposal-sent"
                checked={client.proposal_sent}
                onCheckedChange={handleProposalToggle}
                disabled={proposalSaving}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Proposal status</Label>
              <Select
                value={client.proposal_status ?? 'not_requested'}
                onValueChange={handleProposalStatus}
                disabled={proposalSaving}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PROPOSAL_STATUSES.map((s) => (
                    <SelectItem key={s} value={s} className="capitalize">{s.replace('_', ' ')}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Note composer */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <MessageSquare className="h-5 w-5 text-restnest-gold" />
            Add note
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Type</Label>
              <Select value={noteType} onValueChange={(v) => setNoteType(v as CrmNoteType)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {NOTE_TYPES.map((t) => (
                    <SelectItem key={t} value={t} className="capitalize">{t}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="note-subject">Subject</Label>
              <Input
                id="note-subject"
                value={noteSubject}
                onChange={(e) => setNoteSubject(e.target.value)}
                placeholder="Quick summary…"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="note-notes">Notes</Label>
            <Textarea
              id="note-notes"
              value={noteNotes}
              onChange={(e) => setNoteNotes(e.target.value)}
              rows={3}
              placeholder="What happened, what was decided…"
            />
          </div>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <Switch
                id="note-followup"
                checked={noteFollowUp}
                onCheckedChange={setNoteFollowUp}
              />
              <Label htmlFor="note-followup" className="text-sm">Follow-up needed</Label>
            </div>
            {noteFollowUp && (
              <Input
                type="date"
                value={noteFollowUpDate}
                onChange={(e) => setNoteFollowUpDate(e.target.value)}
                className="w-auto"
              />
            )}
          </div>
          <Button
            onClick={handleAddNote}
            disabled={noteSaving}
            size="sm"
            className="bg-restnest-gold hover:bg-restnest-gold/90 text-white"
          >
            {noteSaving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <MessageSquare className="h-4 w-4 mr-2" />}
            Add note
          </Button>
        </CardContent>
      </Card>

      {/* Activity history */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <FileText className="h-5 w-5 text-restnest-gold" />
            Activity history
          </CardTitle>
        </CardHeader>
        <CardContent>
          {activities.length === 0 ? (
            <p className="text-sm text-gray-400 italic py-4">No activity yet.</p>
          ) : (
            <div className="space-y-3">
              {activities.map((activity) => (
                <div key={activity.id} className="flex items-start gap-3 border-b pb-3 last:border-b-0 last:pb-0">
                  <Badge variant="outline" className="text-xs flex-shrink-0 mt-0.5">
                    {activity.activity_type.replace('crm_', '')}
                  </Badge>
                  <div className="min-w-0 flex-1">
                    {activity.subject && (
                      <p className="text-sm font-medium text-gray-900">{activity.subject}</p>
                    )}
                    {activity.notes && (
                      <p className="text-sm text-gray-600 mt-0.5 whitespace-pre-line">{activity.notes}</p>
                    )}
                    <div className="flex items-center gap-2 mt-1 text-xs text-gray-400">
                      <span>{formatDateTime(activity.activity_date ?? activity.created_at)}</span>
                      {activity.direction && <span>· {activity.direction}</span>}
                      {activity.duration_minutes && <span>· {activity.duration_minutes} min</span>}
                      {Boolean(activity.is_follow_up_required) && (
                        <span className="text-amber-600">· Follow-up{activity.follow_up_date ? ` ${formatDate(activity.follow_up_date)}` : ''}</span>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Edit contact dialog */}
      <EditContactDialog
        open={editOpen}
        client={client}
        onClose={() => setEditOpen(false)}
        onSaved={(updated) => {
          setClient(updated);
          setEditOpen(false);
          toast({ title: 'Contact updated' });
        }}
      />

      {/* Close reason dialog */}
      <Dialog open={closeOpen} onOpenChange={(isOpen) => !isOpen && setCloseOpen(false)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Close client</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="close-reason">Reason *</Label>
              <Textarea
                id="close-reason"
                value={closeReason}
                onChange={(e) => setCloseReason(e.target.value)}
                rows={3}
                placeholder="Why is this client being closed?"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setCloseOpen(false)}>Cancel</Button>
              <Button
                onClick={() => {
                  if (!closeReason.trim()) {
                    toast({ title: 'Reason required', description: 'Please provide a reason for closing.', variant: 'destructive' });
                    return;
                  }
                  handleStatus('closed', closeReason.trim());
                }}
                disabled={statusLoading === 'closed'}
                className="bg-red-600 hover:bg-red-700 text-white"
              >
                {statusLoading === 'closed' ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
                Close client
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ---- Edit contact dialog (local component) ----

interface EditContactDialogProps {
  open: boolean;
  client: CrmClient;
  onClose: () => void;
  onSaved: (updated: CrmClient) => void;
}

function EditContactDialog({ open, client, onClose, onSaved }: EditContactDialogProps) {
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    first_name: client.first_name,
    last_name: client.last_name ?? '',
    email: client.email ?? '',
    phone: client.phone ?? '',
    address: client.address ?? '',
    city: client.city,
    property_type: client.property_type ?? '',
    bedrooms: client.bedrooms ?? '',
    bathrooms: client.bathrooms ?? '',
    current_situation: client.current_situation ?? '',
    main_goal: client.main_goal ?? '',
    timing: client.timing ?? '',
    personal_use: client.personal_use ?? '',
    licensing_notes: client.licensing_notes ?? '',
    comments: client.comments ?? '',
  });

  // Reset form when dialog opens or client changes.
  useEffect(() => {
    if (open) {
      setForm({
        first_name: client.first_name,
        last_name: client.last_name ?? '',
        email: client.email ?? '',
        phone: client.phone ?? '',
        address: client.address ?? '',
        city: client.city,
        property_type: client.property_type ?? '',
        bedrooms: client.bedrooms ?? '',
        bathrooms: client.bathrooms ?? '',
        current_situation: client.current_situation ?? '',
        main_goal: client.main_goal ?? '',
        timing: client.timing ?? '',
        personal_use: client.personal_use ?? '',
        licensing_notes: client.licensing_notes ?? '',
        comments: client.comments ?? '',
      });
    }
  }, [open, client]);

  const set = (key: string, value: unknown) => setForm((prev) => ({ ...prev, [key]: value }));

  const handleSave = async () => {
    setSaving(true);
    try {
      const updated = await updateCrmClient(client.id, {
        revision: client.revision,
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim() || null,
        email: form.email.trim() || null,
        phone: form.phone.trim() || null,
        address: form.address.trim() || null,
        city: form.city,
        property_type: form.property_type || null,
        bedrooms: form.bedrooms === '' ? null : Number(form.bedrooms),
        bathrooms: form.bathrooms === '' ? null : Number(form.bathrooms),
        current_situation: form.current_situation || null,
        main_goal: form.main_goal || null,
        timing: form.timing || null,
        personal_use: form.personal_use.trim() || null,
        licensing_notes: form.licensing_notes.trim() || null,
        comments: form.comments.trim() || null,
      });
      onSaved(updated);
    } catch (err) {
      if (err instanceof CrmRevisionConflictError) {
        toast({ title: 'Conflict', description: 'This client changed elsewhere. Reload.', variant: 'destructive' });
      } else {
        toast({ title: 'Error', description: crmErrorText(err), variant: 'destructive' });
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit contact</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>First name *</Label>
              <Input value={form.first_name} onChange={(e) => set('first_name', e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Last name</Label>
              <Input value={form.last_name} onChange={(e) => set('last_name', e.target.value)} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Email</Label>
              <Input type="email" value={form.email} onChange={(e) => set('email', e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Phone</Label>
              <Input value={form.phone} onChange={(e) => set('phone', e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Property address</Label>
            <Input value={form.address} onChange={(e) => set('address', e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>City</Label>
              <Select value={form.city} onValueChange={(v) => set('city', v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CITY_OPTIONS.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Property type</Label>
              <Select value={form.property_type || '__none__'} onValueChange={(v) => set('property_type', v === '__none__' ? '' : v)}>
                <SelectTrigger><SelectValue placeholder="Select…" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">—</SelectItem>
                  {PROPERTY_TYPE_OPTIONS.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Bedrooms</Label>
              <Input type="number" value={form.bedrooms} onChange={(e) => set('bedrooms', e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Bathrooms</Label>
              <Input type="number" step={0.5} value={form.bathrooms} onChange={(e) => set('bathrooms', e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Current situation</Label>
            <Select value={form.current_situation || '__none__'} onValueChange={(v) => set('current_situation', v === '__none__' ? '' : v)}>
              <SelectTrigger><SelectValue placeholder="Select…" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">—</SelectItem>
                {SITUATION_OPTIONS.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Main goal</Label>
            <Select value={form.main_goal || '__none__'} onValueChange={(v) => set('main_goal', v === '__none__' ? '' : v)}>
              <SelectTrigger><SelectValue placeholder="Select…" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">—</SelectItem>
                {GOAL_OPTIONS.map((g) => <SelectItem key={g} value={g}>{g}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Timing</Label>
            <Select value={form.timing || '__none__'} onValueChange={(v) => set('timing', v === '__none__' ? '' : v)}>
              <SelectTrigger><SelectValue placeholder="Select…" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">—</SelectItem>
                {TIMING_OPTIONS.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Personal use</Label>
            <Input value={form.personal_use} onChange={(e) => set('personal_use', e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Licensing notes</Label>
            <Input value={form.licensing_notes} onChange={(e) => set('licensing_notes', e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Comments</Label>
            <Textarea value={form.comments} onChange={(e) => set('comments', e.target.value)} rows={3} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
            <Button
              onClick={handleSave}
              disabled={saving || !form.first_name.trim()}
              className="bg-restnest-gold hover:bg-restnest-gold/90 text-white"
            >
              {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
              Save changes
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}