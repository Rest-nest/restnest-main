import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { ArrowLeft, Loader2, Save, MapPin, Bed, Users, DollarSign, Calendar, Sparkles } from 'lucide-react';
import { useGuestInterests } from '@/hooks/useGuestInterests';
import { useGuests } from '@/hooks/useGuests';
import { toast } from 'sonner';
import type { GuestInterest } from '@/lib/supabase';

interface GuestInterestFormProps {
  guestId?: string;
  interest?: GuestInterest | null;
  onClose: () => void;
}

const amenityOptions = [
  { value: 'pool', label: 'Pool' },
  { value: 'hot_tub', label: 'Hot Tub' },
  { value: 'wifi', label: 'WiFi' },
  { value: 'parking', label: 'Parking' },
  { value: 'air_conditioning', label: 'Air Conditioning' },
  { value: 'heating', label: 'Heating' },
  { value: 'kitchen', label: 'Kitchen' },
  { value: 'laundry', label: 'Laundry' },
  { value: 'gym', label: 'Gym' },
  { value: 'bbq', label: 'BBQ' },
  { value: 'fireplace', label: 'Fireplace' },
  { value: 'pet_friendly', label: 'Pet Friendly' },
  { value: 'ski_in_out', label: 'Ski In/Out' },
  { value: 'lake_view', label: 'Lake View' },
  { value: 'mountain_view', label: 'Mountain View' },
];

export function GuestInterestForm({ guestId, interest, onClose }: GuestInterestFormProps) {
  const { createInterest, updateInterest } = useGuestInterests();
  const { guests } = useGuests();
  const [saving, setSaving] = useState(false);

  const [formData, setFormData] = useState({
    guest_id: guestId || interest?.guest_id || '',
    desired_city: interest?.desired_city || '',
    min_bedrooms: interest?.min_bedrooms?.toString() || '1',
    desired_amenities: interest?.desired_amenities || [] as string[],
    budget_range: interest?.budget_range?.toString() || '',
    date_range_start: interest?.date_range_start?.split('T')[0] || '',
    date_range_end: interest?.date_range_end?.split('T')[0] || '',
    flexible_dates: interest?.flexible_dates || false,
    num_guests: interest?.num_guests?.toString() || '2',
    num_children: interest?.num_children?.toString() || '0',
    num_pets: interest?.num_pets?.toString() || '0',
    special_requirements: interest?.special_requirements || '',
  });

  const handleAmenityToggle = (amenity: string) => {
    setFormData(prev => ({
      ...prev,
      desired_amenities: prev.desired_amenities.includes(amenity)
        ? prev.desired_amenities.filter(a => a !== amenity)
        : [...prev.desired_amenities, amenity]
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Validation
    if (!formData.guest_id) {
      toast.error('Please select a guest.');
      return;
    }

    if (!formData.desired_city) {
      toast.error('Desired city is required.');
      return;
    }

    setSaving(true);

    try {
      const interestData = {
        guest_id: formData.guest_id,
        desired_city: formData.desired_city,
        min_bedrooms: parseInt(formData.min_bedrooms),
        desired_amenities: formData.desired_amenities,
        budget_range: formData.budget_range ? parseFloat(formData.budget_range) : undefined,
        date_range_start: formData.date_range_start || undefined,
        date_range_end: formData.date_range_end || undefined,
        flexible_dates: formData.flexible_dates,
        num_guests: parseInt(formData.num_guests),
        num_children: parseInt(formData.num_children),
        num_pets: parseInt(formData.num_pets),
        special_requirements: formData.special_requirements || undefined,
        status: 'active' as const,
      };

      if (interest?.id) {
        await updateInterest(interest.id, interestData);
        toast.success('Guest interest updated successfully.');
      } else {
        await createInterest(interestData);
        toast.success('Guest interest created successfully.');
      }

      onClose();
    } catch (error: any) {
      toast.error(`Failed to ${interest?.id ? 'update' : 'create'} guest interest: ${error.message}`);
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
            {interest?.id ? 'Edit Guest Interest' : 'Add Guest Interest'}
          </h2>
          <p className="text-gray-600">
            {interest?.id ? 'Update guest interest requirements' : 'Create a guest interest for re-engagement matching'}
          </p>
        </div>
      </div>

      {/* Form */}
      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Guest Selection */}
        <Card>
          <CardHeader>
            <CardTitle>Guest Information</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {!guestId && (
              <div>
                <Label htmlFor="guest_id">Select Guest *</Label>
                <Select value={formData.guest_id} onValueChange={(value) => setFormData(prev => ({ ...prev, guest_id: value }))}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select a guest" />
                  </SelectTrigger>
                  <SelectContent>
                    {guests?.map((guest) => (
                      <SelectItem key={guest.id} value={guest.id}>
                        {guest.first_name} {guest.last_name} {guest.email && `(${guest.email})`}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            {guestId && (
              <div className="text-sm text-gray-600">
                Creating interest for selected guest
              </div>
            )}
          </CardContent>
        </Card>

        {/* Location Requirements */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <MapPin className="h-5 w-5" />
              Location Requirements
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label htmlFor="desired_city">Desired City *</Label>
              <Input
                id="desired_city"
                value={formData.desired_city}
                onChange={(e) => setFormData(prev => ({ ...prev, desired_city: e.target.value }))}
                placeholder="e.g., Kelowna, Whistler, Vancouver"
                required
              />
            </div>
          </CardContent>
        </Card>

        {/* Property Requirements */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Bed className="h-5 w-5" />
              Property Requirements
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label htmlFor="min_bedrooms">Minimum Bedrooms</Label>
              <Select value={formData.min_bedrooms} onValueChange={(value) => setFormData(prev => ({ ...prev, min_bedrooms: value }))}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">1+ Bedroom</SelectItem>
                  <SelectItem value="2">2+ Bedrooms</SelectItem>
                  <SelectItem value="3">3+ Bedrooms</SelectItem>
                  <SelectItem value="4">4+ Bedrooms</SelectItem>
                  <SelectItem value="5">5+ Bedrooms</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label>Desired Amenities</Label>
              <p className="text-sm text-gray-600 mb-3">Select all amenities the guest is interested in:</p>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {amenityOptions.map((amenity) => (
                  <div key={amenity.value} className="flex items-center space-x-2">
                    <Checkbox
                      id={amenity.value}
                      checked={formData.desired_amenities.includes(amenity.value)}
                      onCheckedChange={() => handleAmenityToggle(amenity.value)}
                    />
                    <Label htmlFor={amenity.value} className="text-sm cursor-pointer">
                      {amenity.label}
                    </Label>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <Label htmlFor="budget_range">Budget Range ($)</Label>
              <Input
                id="budget_range"
                type="number"
                min="0"
                step="any"
                value={formData.budget_range}
                onChange={(e) => setFormData(prev => ({ ...prev, budget_range: e.target.value }))}
                placeholder="e.g., 500"
              />
            </div>
          </CardContent>
        </Card>

        {/* Dates & Guests */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Calendar className="h-5 w-5" />
              Dates & Guests
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center space-x-2">
              <Checkbox
                id="flexible_dates"
                checked={formData.flexible_dates}
                onCheckedChange={(checked) => setFormData(prev => ({ ...prev, flexible_dates: checked === true }))}
              />
              <Label htmlFor="flexible_dates" className="cursor-pointer">Flexible Dates</Label>
            </div>

            {!formData.flexible_dates && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="date_range_start">Start Date</Label>
                  <Input
                    id="date_range_start"
                    type="date"
                    value={formData.date_range_start}
                    onChange={(e) => setFormData(prev => ({ ...prev, date_range_start: e.target.value }))}
                  />
                </div>
                <div>
                  <Label htmlFor="date_range_end">End Date</Label>
                  <Input
                    id="date_range_end"
                    type="date"
                    value={formData.date_range_end}
                    onChange={(e) => setFormData(prev => ({ ...prev, date_range_end: e.target.value }))}
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <Label htmlFor="num_guests">Number of Guests</Label>
                <Input
                  id="num_guests"
                  type="number"
                  min="1"
                  value={formData.num_guests}
                  onChange={(e) => setFormData(prev => ({ ...prev, num_guests: e.target.value }))}
                />
              </div>
              <div>
                <Label htmlFor="num_children">Children</Label>
                <Input
                  id="num_children"
                  type="number"
                  min="0"
                  value={formData.num_children}
                  onChange={(e) => setFormData(prev => ({ ...prev, num_children: e.target.value }))}
                />
              </div>
              <div>
                <Label htmlFor="num_pets">Pets</Label>
                <Input
                  id="num_pets"
                  type="number"
                  min="0"
                  value={formData.num_pets}
                  onChange={(e) => setFormData(prev => ({ ...prev, num_pets: e.target.value }))}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Special Requirements */}
        <Card>
          <CardHeader>
            <CardTitle>Special Requirements</CardTitle>
          </CardHeader>
          <CardContent>
            <Textarea
              value={formData.special_requirements}
              onChange={(e) => setFormData(prev => ({ ...prev, special_requirements: e.target.value }))}
              rows={4}
              placeholder="Any special requirements or notes..."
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
                {interest?.id ? 'Update Interest' : 'Create Interest'}
              </>
            )}
          </Button>
        </div>
      </form>
    </div>
  );
}

export default GuestInterestForm;
