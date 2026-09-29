import { useState } from 'react';
import { Card, CardContent } from '../ui/card';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { ArrowLeft, Mail, Phone, MapPin, Calendar, Edit, Trash2, Activity, Users, DollarSign, CheckCircle, XCircle, Clock, Building, User, CreditCard } from 'lucide-react';
import { ActivityTimeline } from './ActivityTimeline';
import type { Booking } from '@/lib/supabase';

interface BookingDetailsProps {
  booking: Booking;
  onEdit: () => void;
  onDelete: () => void;
  onClose: () => void;
}

export function BookingDetails({ booking, onEdit, onDelete, onClose }: BookingDetailsProps) {
  const [showActivity, setShowActivity] = useState(false);

  const statusConfig = {
    tentative: { className: 'bg-yellow-100 text-yellow-800', icon: Clock, label: 'Tentative' },
    confirmed: { className: 'bg-blue-100 text-blue-800', icon: CheckCircle, label: 'Confirmed' },
    checked_in: { className: 'bg-green-100 text-green-800', icon: CheckCircle, label: 'Checked In' },
    checked_out: { className: 'bg-gray-100 text-gray-800', icon: CheckCircle, label: 'Checked Out' },
    cancelled: { className: 'bg-red-100 text-red-800', icon: XCircle, label: 'Cancelled' },
    lost: { className: 'bg-orange-100 text-orange-800', icon: XCircle, label: 'Lost' },
  };

  const paymentConfig = {
    pending: { className: 'bg-yellow-100 text-yellow-800', label: 'Pending' },
    partial: { className: 'bg-blue-100 text-blue-800', label: 'Partial' },
    paid: { className: 'bg-green-100 text-green-800', label: 'Paid' },
    refunded: { className: 'bg-gray-100 text-gray-800', label: 'Refunded' },
  };

  const statusBadge = statusConfig[booking.status as keyof typeof statusConfig] || {
    className: 'bg-gray-100 text-gray-800',
    icon: Clock,
    label: booking.status
  };

  const paymentBadge = paymentConfig[booking.payment_status as keyof typeof paymentConfig] || {
    className: 'bg-gray-100 text-gray-800',
    label: booking.payment_status
  };

  const StatusIcon = statusBadge.icon;

  const calculateNights = () => {
    if (booking.check_in_date && booking.check_out_date) {
      const checkIn = new Date(booking.check_in_date);
      const checkOut = new Date(booking.check_out_date);
      const diffTime = Math.abs(checkOut.getTime() - checkIn.getTime());
      return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    }
    return 0;
  };

  const formatCurrency = (amount?: number) => {
    if (!amount) return '-';
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: booking.currency || 'CAD'
    }).format(amount);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={onClose}>
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Booking Details</h2>
          <p className="text-gray-600">
            {booking.confirmation_code || `Booking #${booking.id.slice(0, 8)}`}
          </p>
        </div>
      </div>

      {/* Status Badges */}
      <div className="flex flex-wrap items-center gap-3">
        <Badge className={statusBadge.className} variant="outline">
          <StatusIcon className="h-3 w-3 mr-1" />
          {statusBadge.label}
        </Badge>
        <Badge className={paymentBadge.className} variant="outline">
          <DollarSign className="h-3 w-3 mr-1" />
          {paymentBadge.label}
        </Badge>
        {booking.platform && (
          <Badge className="bg-purple-100 text-purple-800" variant="outline">
            {booking.platform.replace('_', ' ').toUpperCase()}
          </Badge>
        )}
        {booking.is_cancelled && (
          <Badge className="bg-red-100 text-red-800" variant="outline">
            Cancelled
          </Badge>
        )}
      </div>

      {/* Guest Information */}
      {booking.guest && (
        <Card>
          <CardContent className="p-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
              <User className="h-5 w-5" />
              Guest Information
            </h3>
            <div className="space-y-2">
              <p className="font-semibold text-gray-900">
                {booking.guest.first_name} {booking.guest.last_name}
              </p>
              {booking.guest.email && (
                <div className="flex items-center gap-2 text-gray-600">
                  <Mail className="h-4 w-4" />
                  <a href={`mailto:${booking.guest.email}`} className="text-blue-600 hover:underline">
                    {booking.guest.email}
                  </a>
                </div>
              )}
              {booking.guest.phone && (
                <div className="flex items-center gap-2 text-gray-600">
                  <Phone className="h-4 w-4" />
                  <a href={`tel:${booking.guest.phone}`} className="text-blue-600 hover:underline">
                    {booking.guest.phone}
                  </a>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Property & Dates */}
      <Card>
        <CardContent className="p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
            <Building className="h-5 w-5" />
            Property & Dates
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <p className="text-sm text-gray-600 mb-1">Property</p>
              <p className="font-medium">{booking.property?.title || 'Not specified'}</p>
              {booking.property?.location && (
                <p className="text-sm text-gray-600 flex items-center gap-1">
                  <MapPin className="h-3 w-3" />
                  {booking.property.location}
                </p>
              )}
            </div>
            <div>
              <p className="text-sm text-gray-600 mb-1">Duration</p>
              <p className="font-medium">{calculateNights()} nights</p>
            </div>
            <div>
              <p className="text-sm text-gray-600 mb-1">Check-in</p>
              <p className="font-medium">{new Date(booking.check_in_date).toLocaleDateString()}</p>
              {booking.actual_check_in && (
                <p className="text-sm text-green-600">
                  Actual: {new Date(booking.actual_check_in).toLocaleString()}
                </p>
              )}
            </div>
            <div>
              <p className="text-sm text-gray-600 mb-1">Check-out</p>
              <p className="font-medium">{new Date(booking.check_out_date).toLocaleDateString()}</p>
              {booking.actual_check_out && (
                <p className="text-sm text-green-600">
                  Actual: {new Date(booking.actual_check_out).toLocaleString()}
                </p>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Guests */}
      <Card>
        <CardContent className="p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
            <Users className="h-5 w-5" />
            Guests
          </h3>
          <div className="flex gap-6">
            <div>
              <p className="text-sm text-gray-600">Adults</p>
              <p className="font-medium text-lg">{booking.guests_adults}</p>
            </div>
            {booking.guests_children > 0 && (
              <div>
                <p className="text-sm text-gray-600">Children</p>
                <p className="font-medium text-lg">{booking.guests_children}</p>
              </div>
            )}
            {booking.guests_pets > 0 && (
              <div>
                <p className="text-sm text-gray-600">Pets</p>
                <p className="font-medium text-lg">{booking.guests_pets}</p>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Pricing */}
      <Card>
        <CardContent className="p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
            <DollarSign className="h-5 w-5" />
            Pricing Details
          </h3>
          <div className="space-y-2">
            <div className="flex justify-between">
              <span className="text-gray-600">Nightly Rate:</span>
              <span className="font-medium">{formatCurrency(booking.nightly_rate)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">Cleaning Fee:</span>
              <span className="font-medium">{formatCurrency(booking.cleaning_fee)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">Taxes:</span>
              <span className="font-medium">{formatCurrency(booking.taxes)}</span>
            </div>
            <div className="border-t pt-2 mt-2">
              <div className="flex justify-between">
                <span className="font-semibold">Total Price:</span>
                <span className="font-bold text-lg">{formatCurrency(booking.total_price)}</span>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Payment */}
      <Card>
        <CardContent className="p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
            <CreditCard className="h-5 w-5" />
            Payment Information
          </h3>
          <div className="space-y-2">
            <div className="flex justify-between">
              <span className="text-gray-600">Payment Method:</span>
              <span className="font-medium capitalize">{booking.payment_method || 'Not specified'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">Deposit Amount:</span>
              <span className="font-medium">{formatCurrency(booking.deposit_amount)}</span>
            </div>
            <div className="flex items-center gap-2">
              <div className={`w-4 h-4 rounded-full ${booking.deposit_paid ? 'bg-green-500' : 'bg-gray-300'}`} />
              <span className="text-gray-700">
                Deposit {booking.deposit_paid ? 'Paid' : 'Not Paid'}
              </span>
            </div>
            {booking.payment_date && (
              <div className="flex justify-between">
                <span className="text-gray-600">Payment Date:</span>
                <span className="font-medium">{new Date(booking.payment_date).toLocaleDateString()}</span>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Special Requests */}
      {booking.special_requests && (
        <Card>
          <CardContent className="p-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-3">Special Requests</h3>
            <p className="text-gray-700 whitespace-pre-wrap">{booking.special_requests}</p>
          </CardContent>
        </Card>
      )}

      {/* Cancellation Details */}
      {booking.is_cancelled && (
        <Card className="border-red-200">
          <CardContent className="p-6">
            <h3 className="text-lg font-semibold text-red-900 mb-3">Cancellation Details</h3>
            <div className="space-y-2 text-sm">
              {booking.cancellation_date && (
                <div className="flex justify-between">
                  <span className="text-gray-600">Cancellation Date:</span>
                  <span className="font-medium">{new Date(booking.cancellation_date).toLocaleDateString()}</span>
                </div>
              )}
              {booking.cancellation_reason && (
                <div>
                  <p className="text-gray-600 mb-1">Reason:</p>
                  <p className="text-gray-700">{booking.cancellation_reason}</p>
                </div>
              )}
              {booking.refund_amount && (
                <div className="flex justify-between">
                  <span className="text-gray-600">Refund Amount:</span>
                  <span className="font-medium">{formatCurrency(booking.refund_amount)}</span>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Lost Booking Details */}
      {booking.status === 'lost' && booking.reason_lost && (
        <Card className="border-orange-200">
          <CardContent className="p-6">
            <h3 className="text-lg font-semibold text-orange-900 mb-3">Reason Lost</h3>
            <p className="text-gray-700">{booking.reason_lost}</p>
          </CardContent>
        </Card>
      )}

      {/* Guest Review */}
      {booking.guest_rating && (
        <Card>
          <CardContent className="p-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-3">Guest Review</h3>
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                {[1, 2, 3, 4, 5].map(star => (
                  <span
                    key={star}
                    className={`text-xl ${
                      star <= booking.guest_rating!
                        ? 'text-yellow-400'
                        : 'text-gray-300'
                    }`}
                  >
                    ★
                  </span>
                ))}
                <span className="ml-2 font-medium">({booking.guest_rating}/5)</span>
              </div>
              {booking.guest_review && (
                <p className="text-gray-700 italic">"{booking.guest_review}"</p>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Actions */}
      <div className="flex justify-end gap-4 pt-4 border-t">
        <Button
          variant="outline"
          onClick={() => setShowActivity(!showActivity)}
        >
          <Activity className="h-4 w-4 mr-2" />
          {showActivity ? 'Hide Activity' : 'View Activity'}
        </Button>
        <Button onClick={onEdit}>
          <Edit className="h-4 w-4 mr-2" />
          Edit Booking
        </Button>
        <Button
          variant="destructive"
          onClick={onDelete}
        >
          <Trash2 className="h-4 w-4 mr-2" />
          Delete
        </Button>
      </div>

      {/* Activity Timeline */}
      {showActivity && (
        <ActivityTimeline
          entityType="booking"
          entityId={booking.id}
          entityName={`Booking ${booking.confirmation_code || booking.id.slice(0, 8)}`}
        />
      )}
    </div>
  );
}

export default BookingDetails;
