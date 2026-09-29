import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ArrowLeft, Loader2, Save, Calendar as CalendarIcon } from 'lucide-react';
import { useBookings } from '@/hooks/useBookings';
import { useProperties } from '@/hooks/useProperties';
import { useGuests } from '@/hooks/useGuests';
import { toast } from 'sonner';
import type { Booking } from '@/lib/supabase';

interface BookingFormProps {
  booking?: Booking | null;
  onClose: () => void;
}

export function BookingForm({ booking, onClose }: BookingFormProps) {
  const { createBooking, updateBooking } = useBookings();
  const { properties } = useProperties();
  const { guests } = useGuests();
  const [saving, setSaving] = useState(false);

  const today = new Date().toISOString().split('T')[0];

  const [formData, setFormData] = useState({
    // Guest & Property Links
    guest_id: booking?.guest_id || '',
    property_id: booking?.property_id || '',

    // Booking Details
    check_in_date: booking?.check_in_date || '',
    check_out_date: booking?.check_out_date || '',
    guests_adults: booking?.guests_adults || 2,
    guests_children: booking?.guests_children || 0,
    guests_pets: booking?.guests_pets || 0,

    // Pricing
    base_price: booking?.base_price?.toString() || '',
    nightly_rate: booking?.nightly_rate?.toString() || '',
    cleaning_fee: booking?.cleaning_fee?.toString() || '',
    taxes: booking?.taxes?.toString() || '',
    total_price: booking?.total_price?.toString() || '',
    currency: booking?.currency || 'CAD',

    // Payment
    payment_status: booking?.payment_status || 'pending',
    payment_method: booking?.payment_method || '',
    deposit_amount: booking?.deposit_amount?.toString() || '',
    deposit_paid: booking?.deposit_paid || false,

    // Status
    status: booking?.status || 'tentative',
    confirmation_code: booking?.confirmation_code || '',
    platform: booking?.platform || 'direct',

    // Cancellation
    is_cancelled: booking?.is_cancelled || false,
    cancellation_reason: booking?.cancellation_reason || '',
    refund_amount: booking?.refund_amount?.toString() || '',

    // Special Requests
    special_requests: booking?.special_requests || '',
    reason_lost: booking?.reason_lost || '',

    // Review
    guest_rating: booking?.guest_rating?.toString() || '',
    guest_review: booking?.guest_review || '',
  });

  const handleChange = (field: string, value: any) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const calculateNights = () => {
    if (formData.check_in_date && formData.check_out_date) {
      const checkIn = new Date(formData.check_in_date);
      const checkOut = new Date(formData.check_out_date);
      const diffTime = Math.abs(checkOut.getTime() - checkIn.getTime());
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      return diffDays > 0 ? diffDays : 0;
    }
    return 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Validation
    if (!formData.property_id || !formData.check_in_date || !formData.check_out_date) {
      toast.error('Property, check-in date, and check-out date are required.');
      return;
    }

    // Date validation
    const checkIn = new Date(formData.check_in_date);
    const checkOut = new Date(formData.check_out_date);
    if (checkOut <= checkIn) {
      toast.error('Check-out date must be after check-in date.');
      return;
    }

    setSaving(true);

    try {
      const bookingData = {
        guest_id: formData.guest_id || undefined,
        property_id: formData.property_id,
        check_in_date: formData.check_in_date,
        check_out_date: formData.check_out_date,
        guests_adults: formData.guests_adults,
        guests_children: formData.guests_children,
        guests_pets: formData.guests_pets,
        base_price: formData.base_price ? parseFloat(formData.base_price) : undefined,
        nightly_rate: formData.nightly_rate ? parseFloat(formData.nightly_rate) : undefined,
        cleaning_fee: formData.cleaning_fee ? parseFloat(formData.cleaning_fee) : undefined,
        taxes: formData.taxes ? parseFloat(formData.taxes) : undefined,
        total_price: formData.total_price ? parseFloat(formData.total_price) : undefined,
        currency: formData.currency,
        payment_status: formData.payment_status,
        payment_method: formData.payment_method || undefined,
        deposit_amount: formData.deposit_amount ? parseFloat(formData.deposit_amount) : undefined,
        deposit_paid: formData.deposit_paid,
        status: formData.status,
        confirmation_code: formData.confirmation_code || undefined,
        platform: formData.platform,
        is_cancelled: formData.is_cancelled,
        cancellation_reason: formData.cancellation_reason || undefined,
        refund_amount: formData.refund_amount ? parseFloat(formData.refund_amount) : undefined,
        special_requests: formData.special_requests || undefined,
        reason_lost: formData.reason_lost || undefined,
        guest_rating: formData.guest_rating ? parseInt(formData.guest_rating) : undefined,
        guest_review: formData.guest_review || undefined,
      };

      if (booking?.id) {
        await updateBooking(booking.id, bookingData);
        toast.success('Booking updated successfully.');
      } else {
        await createBooking(bookingData);
        toast.success('Booking created successfully.');
      }

      onClose();
    } catch (error: any) {
      toast.error(`Failed to ${booking?.id ? 'update' : 'create'} booking: ${error.message}`);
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
            {booking?.id ? 'Edit Booking' : 'Add New Booking'}
          </h2>
          <p className="text-gray-600">
            {booking?.id ? 'Update booking information' : 'Create a new reservation'}
          </p>
        </div>
      </div>

      {/* Form */}
      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Guest & Property */}
        <Card>
          <CardHeader>
            <CardTitle>Guest & Property</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="guest_id">Guest</Label>
                <Select value={formData.guest_id || "none"} onValueChange={(value) => handleChange('guest_id', value === "none" ? "" : value)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select guest (optional)" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No guest selected</SelectItem>
                    {guests?.map((guest) => (
                      <SelectItem key={guest.id} value={guest.id}>
                        {guest.first_name} {guest.last_name} {guest.email && `(${guest.email})`}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="property_id">Property *</Label>
                <Select value={formData.property_id} onValueChange={(value) => handleChange('property_id', value)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select property" />
                  </SelectTrigger>
                  <SelectContent>
                    {properties?.map((property) => (
                      <SelectItem key={property.id} value={property.id}>
                        {property.title} - {property.location}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Dates & Guests */}
        <Card>
          <CardHeader>
            <CardTitle>Dates & Guests</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <Label htmlFor="check_in_date">Check-in Date *</Label>
                <Input
                  id="check_in_date"
                  type="date"
                  value={formData.check_in_date}
                  onChange={(e) => handleChange('check_in_date', e.target.value)}
                  min={today}
                  required
                />
              </div>
              <div>
                <Label htmlFor="check_out_date">Check-out Date *</Label>
                <Input
                  id="check_out_date"
                  type="date"
                  value={formData.check_out_date}
                  onChange={(e) => handleChange('check_out_date', e.target.value)}
                  min={formData.check_in_date || today}
                  required
                />
              </div>
              <div>
                <Label htmlFor="nights">Nights</Label>
                <Input
                  id="nights"
                  type="text"
                  value={calculateNights()}
                  disabled
                  className="bg-gray-50"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <Label htmlFor="guests_adults">Adults</Label>
                <Input
                  id="guests_adults"
                  type="number"
                  min="1"
                  value={formData.guests_adults}
                  onChange={(e) => handleChange('guests_adults', parseInt(e.target.value) || 1)}
                />
              </div>
              <div>
                <Label htmlFor="guests_children">Children</Label>
                <Input
                  id="guests_children"
                  type="number"
                  min="0"
                  value={formData.guests_children}
                  onChange={(e) => handleChange('guests_children', parseInt(e.target.value) || 0)}
                />
              </div>
              <div>
                <Label htmlFor="guests_pets">Pets</Label>
                <Input
                  id="guests_pets"
                  type="number"
                  min="0"
                  value={formData.guests_pets}
                  onChange={(e) => handleChange('guests_pets', parseInt(e.target.value) || 0)}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Pricing */}
        <Card>
          <CardHeader>
            <CardTitle>Pricing</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <Label htmlFor="nightly_rate">Nightly Rate</Label>
                <Input
                  id="nightly_rate"
                  type="number"
                  step="0.01"
                  value={formData.nightly_rate}
                  onChange={(e) => handleChange('nightly_rate', e.target.value)}
                  placeholder="0.00"
                />
              </div>
              <div>
                <Label htmlFor="cleaning_fee">Cleaning Fee</Label>
                <Input
                  id="cleaning_fee"
                  type="number"
                  step="0.01"
                  value={formData.cleaning_fee}
                  onChange={(e) => handleChange('cleaning_fee', e.target.value)}
                  placeholder="0.00"
                />
              </div>
              <div>
                <Label htmlFor="taxes">Taxes</Label>
                <Input
                  id="taxes"
                  type="number"
                  step="0.01"
                  value={formData.taxes}
                  onChange={(e) => handleChange('taxes', e.target.value)}
                  placeholder="0.00"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="total_price">Total Price</Label>
                <Input
                  id="total_price"
                  type="number"
                  step="0.01"
                  value={formData.total_price}
                  onChange={(e) => handleChange('total_price', e.target.value)}
                  placeholder="0.00"
                />
              </div>
              <div>
                <Label htmlFor="currency">Currency</Label>
                <Select value={formData.currency} onValueChange={(value) => handleChange('currency', value)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="CAD">CAD - Canadian Dollar</SelectItem>
                    <SelectItem value="USD">USD - US Dollar</SelectItem>
                    <SelectItem value="EUR">EUR - Euro</SelectItem>
                    <SelectItem value="GBP">GBP - British Pound</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Payment */}
        <Card>
          <CardHeader>
            <CardTitle>Payment</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="payment_status">Payment Status</Label>
                <Select value={formData.payment_status} onValueChange={(value) => handleChange('payment_status', value)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pending">Pending</SelectItem>
                    <SelectItem value="partial">Partial</SelectItem>
                    <SelectItem value="paid">Paid</SelectItem>
                    <SelectItem value="refunded">Refunded</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="payment_method">Payment Method</Label>
                <Select value={formData.payment_method || "none"} onValueChange={(value) => handleChange('payment_method', value === "none" ? "" : value)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select method" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">None</SelectItem>
                    <SelectItem value="credit_card">Credit Card</SelectItem>
                    <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                    <SelectItem value="check">Check</SelectItem>
                    <SelectItem value="cash">Cash</SelectItem>
                    <SelectItem value="email_transfer">Email Transfer</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="deposit_amount">Deposit Amount</Label>
                <Input
                  id="deposit_amount"
                  type="number"
                  step="0.01"
                  value={formData.deposit_amount}
                  onChange={(e) => handleChange('deposit_amount', e.target.value)}
                  placeholder="0.00"
                />
              </div>
              <div className="flex items-center gap-2 pt-6">
                <input
                  type="checkbox"
                  id="deposit_paid"
                  checked={formData.deposit_paid}
                  onChange={(e) => handleChange('deposit_paid', e.target.checked)}
                  className="rounded"
                />
                <Label htmlFor="deposit_paid">Deposit Paid</Label>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Status */}
        <Card>
          <CardHeader>
            <CardTitle>Status</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <Label htmlFor="status">Booking Status</Label>
                <Select value={formData.status} onValueChange={(value) => handleChange('status', value)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="tentative">Tentative</SelectItem>
                    <SelectItem value="confirmed">Confirmed</SelectItem>
                    <SelectItem value="checked_in">Checked In</SelectItem>
                    <SelectItem value="checked_out">Checked Out</SelectItem>
                    <SelectItem value="cancelled">Cancelled</SelectItem>
                    <SelectItem value="lost">Lost</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="platform">Platform</Label>
                <Select value={formData.platform} onValueChange={(value) => handleChange('platform', value)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="direct">Direct</SelectItem>
                    <SelectItem value="airbnb">Airbnb</SelectItem>
                    <SelectItem value="vrbo">VRBO</SelectItem>
                    <SelectItem value="booking_dot_com">Booking.com</SelectItem>
                    <SelectItem value="hostaway">Hostaway</SelectItem>
                    <SelectItem value="other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="confirmation_code">Confirmation Code</Label>
                <Input
                  id="confirmation_code"
                  value={formData.confirmation_code}
                  onChange={(e) => handleChange('confirmation_code', e.target.value)}
                  placeholder="e.g., CONF-12345"
                />
              </div>
            </div>

            {formData.status === 'lost' && (
              <div>
                <Label htmlFor="reason_lost">Reason Lost</Label>
                <Textarea
                  id="reason_lost"
                  value={formData.reason_lost}
                  onChange={(e) => handleChange('reason_lost', e.target.value)}
                  rows={3}
                  placeholder="Why was this booking lost?"
                />
              </div>
            )}
          </CardContent>
        </Card>

        {/* Special Requests */}
        <Card>
          <CardHeader>
            <CardTitle>Special Requests & Notes</CardTitle>
          </CardHeader>
          <CardContent>
            <Label htmlFor="special_requests">Special Requests</Label>
            <Textarea
              id="special_requests"
              value={formData.special_requests}
              onChange={(e) => handleChange('special_requests', e.target.value)}
              rows={4}
              placeholder="Any special requests from the guest..."
            />
          </CardContent>
        </Card>

        {/* Review */}
        {booking?.id && (
          <Card>
            <CardHeader>
              <CardTitle>Guest Review</CardTitle>
            </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label htmlFor="guest_rating">Guest Rating (1-5)</Label>
              <Select value={formData.guest_rating || "none"} onValueChange={(value) => handleChange('guest_rating', value === "none" ? "" : value)}>
                <SelectTrigger>
                  <SelectValue placeholder="Select rating" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No rating</SelectItem>
                  <SelectItem value="5">5 - Excellent</SelectItem>
                  <SelectItem value="4">4 - Good</SelectItem>
                  <SelectItem value="3">3 - Average</SelectItem>
                  <SelectItem value="2">2 - Below Average</SelectItem>
                  <SelectItem value="1">1 - Poor</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="guest_review">Review Comments</Label>
              <Textarea
                id="guest_review"
                value={formData.guest_review}
                onChange={(e) => handleChange('guest_review', e.target.value)}
                rows={4}
                placeholder="Comments about the guest..."
              />
            </div>
          </CardContent>
        </Card>
        )}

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
                {booking?.id ? 'Update Booking' : 'Create Booking'}
              </>
            )}
          </Button>
        </div>
      </form>
    </div>
  );
}

export default BookingForm;
