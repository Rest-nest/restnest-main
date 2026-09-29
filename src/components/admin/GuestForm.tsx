import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ArrowLeft, Loader2, Save, Star } from 'lucide-react';
import { useGuests } from '@/hooks/useGuests';
import { toast } from 'sonner';
import type { Guest } from '@/lib/supabase';

interface GuestFormProps {
  guest?: Guest | null;
  onClose: () => void;
}

export function GuestForm({ guest, onClose }: GuestFormProps) {
  const { createGuest, updateGuest } = useGuests();
  const [saving, setSaving] = useState(false);

  const [formData, setFormData] = useState({
    // Personal Information
    first_name: guest?.first_name || '',
    last_name: guest?.last_name || '',
    email: guest?.email || '',
    phone: guest?.phone || '',

    // Preferences
    travel_type: guest?.travel_type || undefined,
    desired_features: guest?.desired_features || [],
    budget_range: guest?.budget_range?.toString() || '',
    preferred_location: guest?.preferred_location || '',

    // VIP Status
    is_vip: guest?.is_vip || false,
    vip_level: guest?.vip_level || undefined,

    // Marketing
    email_marketing_consent: guest?.email_marketing_consent || false,
    sms_marketing_consent: guest?.sms_marketing_consent || false,

    // Notes & Tags
    notes: guest?.notes || '',
    tags: guest?.tags?.join(', ') || '',

    // Booking History
    repeat_guest: guest?.repeat_guest || false,
    guest_rating: guest?.guest_rating?.toString() || '',
    damage_history: guest?.damage_history || false,
    party_risk: guest?.party_risk || undefined,
    booking_channel: guest?.booking_channel || '',

    // Source
    source: guest?.source || '',
    source_details: guest?.source_details || '',

    // Status
    is_active: guest?.is_active ?? true,
    booked: guest?.booked || false,
  });

  const [customTag, setCustomTag] = useState('');
  const [customFeature, setCustomFeature] = useState('');

  const amenityOptions = [
    'pool', 'hot_tub', 'ski_in_out', 'pet_friendly', 'beach_access',
    'wifi', 'parking', 'ac', 'fireplace', 'bbq', 'kitchen', 'washer', 'dryer'
  ];

  const handleChange = (field: string, value: any) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const handleAddTag = () => {
    if (customTag && !formData.tags.includes(customTag)) {
      const newTags = formData.tags ? `${formData.tags}, ${customTag}` : customTag;
      handleChange('tags', newTags);
      setCustomTag('');
    }
  };

  const handleRemoveTag = (tagToRemove: string) => {
    const tags = formData.tags.split(',').map(t => t.trim()).filter(t => t !== tagToRemove);
    handleChange('tags', tags.join(', '));
  };

  const handleToggleFeature = (feature: string) => {
    const features = formData.desired_features || [];
    if (features.includes(feature)) {
      handleChange('desired_features', features.filter(f => f !== feature));
    } else {
      handleChange('desired_features', [...features, feature]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Validation
    if (!formData.first_name || !formData.last_name) {
      toast.error('First name and last name are required.');
      return;
    }

    // Email validation
    if (formData.email) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(formData.email)) {
        toast.error('Please enter a valid email address.');
        return;
      }
    }

    setSaving(true);

    try {
      const tags = formData.tags.split(',').map(t => t.trim()).filter(t => t);

      const guestData = {
        first_name: formData.first_name,
        last_name: formData.last_name,
        email: formData.email || undefined,
        phone: formData.phone || undefined,

        travel_type: (formData.travel_type as any) || undefined,
        desired_features: formData.desired_features.length > 0 ? formData.desired_features : undefined,
        budget_range: formData.budget_range ? parseFloat(formData.budget_range) : undefined,
        preferred_location: formData.preferred_location || undefined,
        is_vip: formData.is_vip,
        vip_level: (formData.vip_level as any) || undefined,
        email_marketing_consent: formData.email_marketing_consent,
        sms_marketing_consent: formData.sms_marketing_consent,
        notes: formData.notes || undefined,
        tags: tags.length > 0 ? tags : undefined,
        repeat_guest: formData.repeat_guest,
        guest_rating: formData.guest_rating ? parseInt(formData.guest_rating) : undefined,
        damage_history: formData.damage_history,
        party_risk: (formData.party_risk as any) || undefined,
        booking_channel: formData.booking_channel || undefined,
        source: formData.source || undefined,
        source_details: formData.source_details || undefined,
        is_active: formData.is_active,
        booked: formData.booked,
      };

      if (guest?.id) {
        await updateGuest(guest.id, guestData);
        toast.success(`Guest "${formData.first_name} ${formData.last_name}" updated successfully.`);
      } else {
        await createGuest(guestData);
        toast.success(`Guest "${formData.first_name} ${formData.last_name}" created successfully.`);
      }

      onClose();
    } catch (error: any) {
      toast.error(`Failed to ${guest?.id ? 'update' : 'create'} guest: ${error.message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={onClose}>
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div>
          <h2 className="text-2xl font-bold text-gray-900">
            {guest?.id ? 'Edit Guest' : 'Add New Guest'}
          </h2>
          <p className="text-gray-600">
            {guest?.id ? 'Update guest information' : 'Create a new guest profile'}
          </p>
        </div>
      </div>

      {/* Form */}
      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Personal Information */}
        <Card>
          <CardHeader>
            <CardTitle>Personal Information</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="first_name">First Name *</Label>
                <Input
                  id="first_name"
                  value={formData.first_name}
                  onChange={(e) => handleChange('first_name', e.target.value)}
                  required
                />
              </div>
              <div>
                <Label htmlFor="last_name">Last Name *</Label>
                <Input
                  id="last_name"
                  value={formData.last_name}
                  onChange={(e) => handleChange('last_name', e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  value={formData.email}
                  onChange={(e) => handleChange('email', e.target.value)}
                  placeholder="guest@example.com"
                />
              </div>
              <div>
                <Label htmlFor="phone">Phone</Label>
                <Input
                  id="phone"
                  type="tel"
                  value={formData.phone}
                  onChange={(e) => handleChange('phone', e.target.value)}
                  placeholder="+1 (555) 123-4567"
                />
              </div>
            </div>
          </CardContent>
        </Card>


        {/* Preferences */}
        <Card>
          <CardHeader>
            <CardTitle>Preferences</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <Label htmlFor="travel_type">Travel Type</Label>
                <Select value={formData.travel_type || "none"} onValueChange={(value) => handleChange('travel_type', value === "none" ? "" : value)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select travel type" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">None</SelectItem>
                    <SelectItem value="family">Family</SelectItem>
                    <SelectItem value="couples">Couples</SelectItem>
                    <SelectItem value="business">Business</SelectItem>
                    <SelectItem value="solo">Solo</SelectItem>
                    <SelectItem value="group">Group</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="budget_range">Budget Range ($)</Label>
                <Input
                  id="budget_range"
                  type="number"
                  min="0"
                  step="any"
                  value={formData.budget_range}
                  onChange={(e) => handleChange('budget_range', e.target.value)}
                  placeholder="e.g., 500"
                />
              </div>
              <div>
                <Label htmlFor="preferred_location">Preferred Location</Label>
                <Input
                  id="preferred_location"
                  value={formData.preferred_location}
                  onChange={(e) => handleChange('preferred_location', e.target.value)}
                  placeholder="e.g., Kelowna, Whistler"
                />
              </div>
            </div>

            <div>
              <Label>Desired Amenities</Label>
              <div className="flex flex-wrap gap-2 mt-2">
                {amenityOptions.map(amenity => (
                  <button
                    key={amenity}
                    type="button"
                    onClick={() => handleToggleFeature(amenity)}
                    className={`px-3 py-1 rounded-full text-sm capitalize ${
                      formData.desired_features?.includes(amenity)
                        ? 'bg-restnest-gold text-white'
                        : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                    }`}
                  >
                    {amenity.replace('_', ' ')}
                  </button>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* VIP Status */}
        <Card>
          <CardHeader>
            <CardTitle>VIP Status</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center space-x-2">
              <input
                type="checkbox"
                id="is_vip"
                checked={formData.is_vip}
                onChange={(e) => handleChange('is_vip', e.target.checked)}
                className="rounded"
              />
              <Label htmlFor="is_vip">VIP Guest</Label>
            </div>

            {formData.is_vip && (
              <div>
                <Label htmlFor="vip_level">VIP Level</Label>
                <Select value={formData.vip_level} onValueChange={(value) => handleChange('vip_level', value)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select VIP level" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="bronze">🥉 Bronze</SelectItem>
                    <SelectItem value="silver">🥈 Silver</SelectItem>
                    <SelectItem value="gold">🥇 Gold</SelectItem>
                    <SelectItem value="platinum">💎 Platinum</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Marketing */}
        <Card>
          <CardHeader>
            <CardTitle>Marketing Consent</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center space-x-2">
              <input
                type="checkbox"
                id="email_marketing_consent"
                checked={formData.email_marketing_consent}
                onChange={(e) => handleChange('email_marketing_consent', e.target.checked)}
                className="rounded"
              />
              <Label htmlFor="email_marketing_consent">Email Marketing</Label>
            </div>
            <div className="flex items-center space-x-2">
              <input
                type="checkbox"
                id="sms_marketing_consent"
                checked={formData.sms_marketing_consent}
                onChange={(e) => handleChange('sms_marketing_consent', e.target.checked)}
                className="rounded"
              />
              <Label htmlFor="sms_marketing_consent">SMS Marketing</Label>
            </div>
          </CardContent>
        </Card>

        {/* Booking History */}
        <Card>
          <CardHeader>
            <CardTitle>Booking History</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center space-x-2">
              <input
                type="checkbox"
                id="repeat_guest"
                checked={formData.repeat_guest}
                onChange={(e) => handleChange('repeat_guest', e.target.checked)}
                className="rounded"
              />
              <Label htmlFor="repeat_guest">Repeat Guest</Label>
            </div>

            <div className="flex items-center space-x-2">
              <input
                type="checkbox"
                id="booked"
                checked={formData.booked}
                onChange={(e) => handleChange('booked', e.target.checked)}
                className="rounded"
              />
              <Label htmlFor="booked">Has Booked</Label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <Label htmlFor="guest_rating">Guest Rating (1-5)</Label>
                <div className="flex items-center gap-2">
                  <Input
                    id="guest_rating"
                    type="number"
                    min="1"
                    max="5"
                    value={formData.guest_rating}
                    onChange={(e) => handleChange('guest_rating', e.target.value)}
                    className="w-24"
                  />
                  <div className="flex">
                    {[1, 2, 3, 4, 5].map(star => (
                      <Star
                        key={star}
                        className={`h-5 w-5 ${
                          star <= parseInt(formData.guest_rating || '0')
                            ? 'fill-yellow-400 text-yellow-400'
                            : 'text-gray-300'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <Label htmlFor="party_risk">Party Risk</Label>
                <Select value={formData.party_risk || "none"} onValueChange={(value) => handleChange('party_risk', value === "none" ? "" : value)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select risk level" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">None</SelectItem>
                    <SelectItem value="low">Low</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="high">High</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label htmlFor="booking_channel">Booking Channel</Label>
                <Select value={formData.booking_channel || "none"} onValueChange={(value) => handleChange('booking_channel', value === "none" ? "" : value)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select channel" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">None</SelectItem>
                    <SelectItem value="direct">Direct</SelectItem>
                    <SelectItem value="airbnb">Airbnb</SelectItem>
                    <SelectItem value="vrbo">VRBO</SelectItem>
                    <SelectItem value="booking_com">Booking.com</SelectItem>
                    <SelectItem value="expedia">Expedia</SelectItem>
                    <SelectItem value="website">Website</SelectItem>
                    <SelectItem value="referral">Referral</SelectItem>
                    <SelectItem value="other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex items-center space-x-2">
              <input
                type="checkbox"
                id="damage_history"
                checked={formData.damage_history}
                onChange={(e) => handleChange('damage_history', e.target.checked)}
                className="rounded"
              />
              <Label htmlFor="damage_history">Damage History</Label>
            </div>
          </CardContent>
        </Card>

        {/* Source */}
        <Card>
          <CardHeader>
            <CardTitle>Source</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label htmlFor="source">How did they find us?</Label>
              <Select value={formData.source || "unknown"} onValueChange={(value) => handleChange('source', value === "unknown" ? "" : value)}>
                <SelectTrigger>
                  <SelectValue placeholder="Select source" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="unknown">Unknown</SelectItem>
                  <SelectItem value="direct">Direct</SelectItem>
                  <SelectItem value="referral">Referral</SelectItem>
                  <SelectItem value="airbnb">Airbnb</SelectItem>
                  <SelectItem value="vrbo">VRBO</SelectItem>
                  <SelectItem value="website">Website</SelectItem>
                  <SelectItem value="other">Other</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="source_details">Source Details</Label>
              <Input
                id="source_details"
                value={formData.source_details}
                onChange={(e) => handleChange('source_details', e.target.value)}
                placeholder="Additional details about the source"
              />
            </div>
          </CardContent>
        </Card>

        {/* Tags */}
        <Card>
          <CardHeader>
            <CardTitle>Tags</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex gap-2">
              <Input
                value={customTag}
                onChange={(e) => setCustomTag(e.target.value)}
                placeholder="Add a tag"
                onKeyPress={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddTag())}
              />
              <Button type="button" variant="outline" onClick={handleAddTag}>
                Add Tag
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              {formData.tags.split(',').map(tag => tag.trim()).filter(tag => tag).map(tag => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 px-3 py-1 bg-gray-100 rounded-full text-sm"
                >
                  {tag}
                  <button
                    type="button"
                    onClick={() => handleRemoveTag(tag)}
                    className="text-gray-500 hover:text-red-500"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Notes */}
        <Card>
          <CardHeader>
            <CardTitle>Notes</CardTitle>
          </CardHeader>
          <CardContent>
            <Label htmlFor="notes">Internal Notes</Label>
            <Textarea
              id="notes"
              value={formData.notes}
              onChange={(e) => handleChange('notes', e.target.value)}
              rows={5}
              placeholder="Add any additional notes about this guest..."
            />
          </CardContent>
        </Card>

        {/* Actions */}
        <div className="flex justify-end gap-4">
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" className="restnest-button" disabled={saving}>
            {saving ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Saving...
              </>
            ) : (
              <>
                <Save className="h-4 w-4 mr-2" />
                {guest?.id ? 'Update Guest' : 'Create Guest'}
              </>
            )}
          </Button>
        </div>
      </form>
    </div>
  );
}

export default GuestForm;
