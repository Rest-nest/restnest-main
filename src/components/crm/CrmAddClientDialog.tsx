// Manual "Add client" dialog. Fields mirror the public /owners form plus
// admin-only extras (agent assignment). On submit, calls createCrmClient and
// hands the new client back to the parent so it can open the detail view.

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import {
  CITY_OPTIONS,
  PROPERTY_TYPE_OPTIONS,
  SITUATION_OPTIONS,
  GOAL_OPTIONS,
  TIMING_OPTIONS,
} from '@/lib/crm/steps';
import { createCrmClient, crmErrorText } from '@/lib/crm/api';
import type { CrmClient, CrmClientInput } from '@/lib/crm/types';
import { Loader as Loader2 } from 'lucide-react';

interface CrmAddClientDialogProps {
  open: boolean;
  onClose: () => void;
  onCreated: (client: CrmClient) => void;
}

export function CrmAddClientDialog({ open, onClose, onCreated }: CrmAddClientDialogProps) {
  const { toast } = useToast();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState<CrmClientInput>({
    first_name: '',
    last_name: '',
    email: '',
    phone: '',
    address: '',
    city: 'Other',
    property_type: '',
    bedrooms: null,
    bathrooms: null,
    current_situation: '',
    main_goal: '',
    timing: '',
    personal_use: '',
    licensing_notes: '',
    comments: '',
  });

  const set = <K extends keyof CrmClientInput>(key: K, value: CrmClientInput[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmit = async () => {
    setError(null);
    if (!form.first_name.trim()) {
      setError('First name is required.');
      return;
    }
    setSubmitting(true);
    try {
      const client = await createCrmClient({
        ...form,
        first_name: form.first_name.trim(),
        last_name: form.last_name?.trim() || null,
        email: form.email?.trim() || null,
        phone: form.phone?.trim() || null,
        address: form.address?.trim() || null,
        property_type: form.property_type || null,
        current_situation: form.current_situation || null,
        main_goal: form.main_goal || null,
        timing: form.timing || null,
        personal_use: form.personal_use?.trim() || null,
        licensing_notes: form.licensing_notes?.trim() || null,
        comments: form.comments?.trim() || null,
      });
      toast({ title: 'Client created', description: `${client.first_name} ${client.last_name ?? ''}`.trim() });
      onCreated(client);
      onClose();
    } catch (err) {
      setError(crmErrorText(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add client</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Contact */}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="add-first-name">First name *</Label>
              <Input
                id="add-first-name"
                value={form.first_name}
                onChange={(e) => set('first_name', e.target.value)}
                placeholder="Jane"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="add-last-name">Last name</Label>
              <Input
                id="add-last-name"
                value={form.last_name ?? ''}
                onChange={(e) => set('last_name', e.target.value)}
                placeholder="Doe"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="add-email">Email</Label>
              <Input
                id="add-email"
                type="email"
                value={form.email ?? ''}
                onChange={(e) => set('email', e.target.value)}
                placeholder="jane@example.com"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="add-phone">Phone</Label>
              <Input
                id="add-phone"
                value={form.phone ?? ''}
                onChange={(e) => set('phone', e.target.value)}
                placeholder="+1 604 555 0100"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="add-address">Property address</Label>
            <Input
              id="add-address"
              value={form.address ?? ''}
              onChange={(e) => set('address', e.target.value)}
              placeholder="123 Ocean Ave, Whistler, BC"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>City *</Label>
              <Select value={form.city} onValueChange={(v) => set('city', v)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CITY_OPTIONS.map((city) => (
                    <SelectItem key={city} value={city}>{city}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Property type</Label>
              <Select
                value={form.property_type || '__none__'}
                onValueChange={(v) => set('property_type', v === '__none__' ? '' : v)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select…" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">—</SelectItem>
                  {PROPERTY_TYPE_OPTIONS.map((t) => (
                    <SelectItem key={t} value={t}>{t}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="add-bedrooms">Bedrooms</Label>
              <Input
                id="add-bedrooms"
                type="number"
                min={0}
                max={100}
                value={form.bedrooms ?? ''}
                onChange={(e) => set('bedrooms', e.target.value === '' ? null : Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="add-bathrooms">Bathrooms</Label>
              <Input
                id="add-bathrooms"
                type="number"
                min={0}
                max={100}
                step={0.5}
                value={form.bathrooms ?? ''}
                onChange={(e) => set('bathrooms', e.target.value === '' ? null : Number(e.target.value))}
              />
            </div>
          </div>

          {/* Enquiry answers */}
          <div className="space-y-1.5">
            <Label>Current situation</Label>
            <Select
              value={form.current_situation || '__none__'}
              onValueChange={(v) => set('current_situation', v === '__none__' ? '' : v)}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select…" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">—</SelectItem>
                {SITUATION_OPTIONS.map((s) => (
                  <SelectItem key={s} value={s}>{s}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label>Main goal</Label>
            <Select
              value={form.main_goal || '__none__'}
              onValueChange={(v) => set('main_goal', v === '__none__' ? '' : v)}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select…" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">—</SelectItem>
                {GOAL_OPTIONS.map((g) => (
                  <SelectItem key={g} value={g}>{g}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label>Timing</Label>
            <Select
              value={form.timing || '__none__'}
              onValueChange={(v) => set('timing', v === '__none__' ? '' : v)}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select…" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">—</SelectItem>
                {TIMING_OPTIONS.map((t) => (
                  <SelectItem key={t} value={t}>{t}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="add-personal-use">Personal use</Label>
            <Input
              id="add-personal-use"
              value={form.personal_use ?? ''}
              onChange={(e) => set('personal_use', e.target.value)}
              placeholder="Dates the owner wants to keep"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="add-licensing">Licensing notes</Label>
            <Input
              id="add-licensing"
              value={form.licensing_notes ?? ''}
              onChange={(e) => set('licensing_notes', e.target.value)}
              placeholder="Business licence, strata restrictions…"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="add-comments">Comments</Label>
            <Textarea
              id="add-comments"
              value={form.comments ?? ''}
              onChange={(e) => set('comments', e.target.value)}
              rows={3}
              placeholder="Anything else the agent should know…"
            />
          </div>

          {error && (
            <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-700">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={onClose} disabled={submitting}>
              Cancel
            </Button>
            <Button
              onClick={handleSubmit}
              disabled={submitting}
              className="bg-restnest-gold hover:bg-restnest-gold/90 text-white"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Creating…
                </>
              ) : (
                'Create client'
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}