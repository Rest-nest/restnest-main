import { useState } from 'react';
import { Card, CardContent } from '../ui/card';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { ArrowLeft, Mail, Phone, MapPin, Calendar, Edit, Trash2, Activity, Star, Users, Cake, Award, Tag, Clock } from 'lucide-react';
import { ActivityTimeline } from './ActivityTimeline';
import type { Guest } from '@/lib/supabase';

interface GuestDetailsProps {
  guest: Guest;
  onEdit: () => void;
  onDelete: () => void;
  onClose: () => void;
}

export function GuestDetails({ guest, onEdit, onDelete, onClose }: GuestDetailsProps) {
  const [showActivity, setShowActivity] = useState(false);
  const vipConfig = {
    bronze: { className: 'bg-orange-100 text-orange-800 border-orange-300', label: '🥉 Bronze' },
    silver: { className: 'bg-gray-100 text-gray-800 border-gray-300', label: '🥈 Silver' },
    gold: { className: 'bg-yellow-100 text-yellow-800 border-yellow-300', label: '🥇 Gold' },
    platinum: { className: 'bg-purple-100 text-purple-800 border-purple-300', label: '💎 Platinum' },
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={onClose}>
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div>
          <h2 className="text-2xl font-bold text-gray-900">{guest.first_name} {guest.last_name}</h2>
          <p className="text-gray-600">Guest Details</p>
        </div>
      </div>

      {/* Status Badges */}
      <div className="flex flex-wrap items-center gap-3">
        {guest.is_vip && vipConfig[guest.vip_level as keyof typeof vipConfig] && (
          <Badge className={vipConfig[guest.vip_level as keyof typeof vipConfig].className} variant="outline">
            {vipConfig[guest.vip_level as keyof typeof vipConfig].label}
          </Badge>
        )}
        {guest.repeat_guest && (
          <Badge className="bg-green-100 text-green-800" variant="outline">
            <Star className="h-3 w-3 mr-1" fill="currentColor" />
            Repeat Guest
          </Badge>
        )}
        {guest.booked && (
          <Badge className="bg-blue-100 text-blue-800" variant="outline">
            ✓ Has Booked
          </Badge>
        )}
        {guest.damage_history && (
          <Badge className="bg-red-100 text-red-800" variant="outline">
            ⚠️ Damage History
          </Badge>
        )}
      </div>

      {/* Contact Information */}
      <Card>
        <CardContent className="p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
            <Users className="h-5 w-5" />
            Contact Information
          </h3>
          <div className="space-y-3">
            {guest.email && (
              <div className="flex items-center gap-3">
                <Mail className="h-4 w-4 text-gray-400" />
                <a
                  href={`mailto:${guest.email}`}
                  className="text-blue-600 hover:underline"
                >
                  {guest.email}
                </a>
              </div>
            )}
            {guest.phone && (
              <div className="flex items-center gap-3">
                <Phone className="h-4 w-4 text-gray-400" />
                <a
                  href={`tel:${guest.phone}`}
                  className="text-blue-600 hover:underline"
                >
                  {guest.phone}
                </a>
              </div>
            )}
            {(guest.city || guest.province_state) && (
              <div className="flex items-start gap-3">
                <MapPin className="h-4 w-4 text-gray-400 mt-1" />
                <div>
                  <p>
                    {guest.city}{guest.province_state && `, ${guest.province_state}`}
                    {guest.postal_code && ` ${guest.postal_code}`}
                  </p>
                  {guest.country && <p className="text-gray-600">{guest.country}</p>}
                </div>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Preferences */}
      {(guest.travel_type || guest.budget_range || guest.preferred_location || (guest.desired_features && guest.desired_features.length > 0)) && (
        <Card>
          <CardContent className="p-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-4">Preferences</h3>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2 text-sm">
                {guest.travel_type && (
                  <div className="flex justify-between">
                    <span className="text-gray-600">Travel Type:</span>
                    <span className="font-medium capitalize">{guest.travel_type.replace('_', ' ')}</span>
                  </div>
                )}
                {guest.budget_range != null && (
                  <div className="flex justify-between">
                    <span className="text-gray-600">Budget Range:</span>
                    <span className="font-medium">${Number(guest.budget_range).toLocaleString()}</span>
                  </div>
                )}
                {guest.preferred_location && (
                  <div className="flex justify-between">
                    <span className="text-gray-600">Preferred Location:</span>
                    <span className="font-medium">{guest.preferred_location}</span>
                  </div>
                )}
              </div>
              {guest.desired_features && guest.desired_features.length > 0 && (
                <div>
                  <p className="text-sm text-gray-600 mb-2">Desired Amenities:</p>
                  <div className="flex flex-wrap gap-2">
                    {guest.desired_features.map((feature, idx) => (
                      <Badge key={idx} variant="secondary" className="capitalize">
                        {feature.replace('_', ' ')}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Booking History */}
      <Card>
        <CardContent className="p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
            <Calendar className="h-5 w-5" />
            Booking History & Ratings
          </h3>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-gray-600">Total Bookings:</span>
              <span className="font-medium">{guest.booked ? 'Yes' : 'No'}</span>
            </div>
            {guest.booking_channel && (
              <div className="flex justify-between">
                <span className="text-gray-600">Booking Channel:</span>
                <span className="font-medium capitalize">{guest.booking_channel.replace('_', ' ')}</span>
              </div>
            )}
            {guest.guest_rating && (
              <div className="flex justify-between items-center">
                <span className="text-gray-600">Guest Rating:</span>
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map(star => (
                    <Star
                      key={star}
                      className={`h-4 w-4 ${
                        star <= guest.guest_rating
                          ? 'fill-yellow-400 text-yellow-400'
                          : 'text-gray-300'
                      }`}
                    />
                  ))}
                  <span className="ml-1 font-medium">({guest.guest_rating}/5)</span>
                </div>
              </div>
            )}
            {guest.party_risk && (
              <div className="flex justify-between">
                <span className="text-gray-600">Party Risk:</span>
                <span className={`font-medium capitalize ${
                  guest.party_risk === 'high' ? 'text-red-600' :
                  guest.party_risk === 'medium' ? 'text-yellow-600' :
                  'text-green-600'
                }`}>
                  {guest.party_risk}
                </span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-gray-600">Damage History:</span>
              <span className={guest.damage_history ? 'text-red-600' : 'text-green-600'}>
                {guest.damage_history ? 'Yes' : 'No'}
              </span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Source */}
      {guest.source && (
        <Card>
          <CardContent className="p-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-3">Source</h3>
            <div className="space-y-1 text-sm">
              <p className="text-gray-600">
                <span className="font-medium text-gray-900">Source: </span>
                <span className="capitalize">{guest.source.replace('_', ' ')}</span>
              </p>
              {guest.source_details && (
                <p className="text-gray-600">
                  <span className="font-medium text-gray-900">Details: </span>
                  {guest.source_details}
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Tags */}
      {guest.tags && guest.tags.length > 0 && (
        <Card>
          <CardContent className="p-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-3 flex items-center gap-2">
              <Tag className="h-5 w-5" />
              Tags
            </h3>
            <div className="flex flex-wrap gap-2">
              {guest.tags.map((tag, idx) => (
                <Badge key={idx} variant="secondary">
                  {tag}
                </Badge>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Marketing Consent */}
      <Card>
        <CardContent className="p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-3">Marketing Consent</h3>
          <div className="space-y-2 text-sm">
            <div className="flex items-center gap-2">
              <div className={`w-4 h-4 rounded-full ${
                guest.email_marketing_consent ? 'bg-green-500' : 'bg-gray-300'
              }`} />
              <span className="text-gray-700">
                Email Marketing: {guest.email_marketing_consent ? 'Subscribed' : 'Not Subscribed'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <div className={`w-4 h-4 rounded-full ${
                guest.sms_marketing_consent ? 'bg-green-500' : 'bg-gray-300'
              }`} />
              <span className="text-gray-700">
                SMS Marketing: {guest.sms_marketing_consent ? 'Subscribed' : 'Not Subscribed'}
              </span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Notes */}
      {guest.notes && (
        <Card>
          <CardContent className="p-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-3">Notes</h3>
            <p className="text-gray-700 whitespace-pre-wrap">{guest.notes}</p>
          </CardContent>
        </Card>
      )}

      {/* Metadata */}
      <Card>
        <CardContent className="p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-3 flex items-center gap-2">
            <Clock className="h-5 w-5" />
            Metadata
          </h3>
          <div className="space-y-2 text-sm text-gray-600">
            <div>Created: {new Date(guest.created_at).toLocaleString()}</div>
            <div>Last Updated: {new Date(guest.updated_at).toLocaleString()}</div>
          </div>
        </CardContent>
      </Card>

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
          Edit Guest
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
          entityType="guest"
          entityId={guest.id}
          entityName={`${guest.first_name} ${guest.last_name}`}
        />
      )}
    </div>
  );
}

export default GuestDetails;
