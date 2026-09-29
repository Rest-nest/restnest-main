import { useState, useEffect } from 'react';
import { Card, CardContent } from '../ui/card';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { ArrowLeft, Mail, Phone, MapPin, Building, Calendar, Edit, Trash2, Activity, Star, Users, Clock, FileText, Paperclip, Download, Loader2 } from 'lucide-react';
import { ActivityTimeline } from './ActivityTimeline';
import { supabase } from '@/lib/supabase';
import type { Owner, OwnerDocument } from '@/lib/supabase';

interface OwnerDetailsProps {
  owner: Owner;
  onEdit: () => void;
  onDelete: () => void;
  onClose: () => void;
}

export function OwnerDetails({ owner, onEdit, onDelete, onClose }: OwnerDetailsProps) {
  const [showActivity, setShowActivity] = useState(false);
  const [linkedProperties, setLinkedProperties] = useState<any[]>([]);
  const [loadingProperties, setLoadingProperties] = useState(false);

  const statusConfig = {
    prospect: { className: 'bg-blue-100 text-blue-800', label: 'Prospect' },
    in_discussion: { className: 'bg-yellow-100 text-yellow-800', label: 'In Discussion' },
    signed: { className: 'bg-purple-100 text-purple-800', label: 'Signed' },
    live: { className: 'bg-green-100 text-green-800', label: 'Live' },
    paused: { className: 'bg-orange-100 text-orange-800', label: 'Paused' },
    terminated: { className: 'bg-red-100 text-red-800', label: 'Terminated' },
  };

  const statusBadge = statusConfig[owner.status as keyof typeof statusConfig] || {
    className: 'bg-gray-100 text-gray-800',
    label: owner.status
  };

  // Fetch linked properties when owner.pid changes
  useEffect(() => {
    const fetchLinkedProperties = async () => {
      if (!owner.pid) {
        setLinkedProperties([]);
        return;
      }

      try {
        setLoadingProperties(true);
        const propertyIds = owner.pid.split(',').filter(Boolean);

        if (propertyIds.length === 0) {
          setLinkedProperties([]);
          return;
        }

        const { data, error } = await supabase
          .from('properties')
          .select('id, title, slug')
          .in('id', propertyIds);

        if (error) throw error;
        setLinkedProperties(data || []);
      } catch (error) {
        console.error('Error fetching linked properties:', error);
      } finally {
        setLoadingProperties(false);
      }
    };

    fetchLinkedProperties();
  }, [owner.pid]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={onClose}>
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div>
          <h2 className="text-2xl font-bold text-gray-900">{owner.first_name} {owner.last_name}</h2>
          <p className="text-gray-600">Owner Details</p>
        </div>
      </div>

      {/* Status Badge */}
      <div className="flex items-center gap-3">
        <Badge className={statusBadge.className} variant="outline">
          {statusBadge.label}
        </Badge>
        {owner.listed_with_restnest && (
          <Badge className="bg-green-100 text-green-800" variant="outline">
            ✓ Listed with RestNest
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
            <div className="flex items-center gap-3">
              <Mail className="h-4 w-4 text-gray-400" />
              <a
                href={`mailto:${owner.email}`}
                className="text-blue-600 hover:underline"
              >
                {owner.email}
              </a>
            </div>
            {owner.phone && (
              <div className="flex items-center gap-3">
                <Phone className="h-4 w-4 text-gray-400" />
                <a
                  href={`tel:${owner.phone}`}
                  className="text-blue-600 hover:underline"
                >
                  {owner.phone}
                </a>
              </div>
            )}
            {owner.mailing_address && (
              <div className="flex items-start gap-3">
                <MapPin className="h-4 w-4 text-gray-400 mt-1" />
                <div>
                  <p>{owner.mailing_address}</p>
                  {(owner.city || owner.province_state) && (
                    <p className="text-gray-600">
                      {owner.city}{owner.province_state && `, ${owner.province_state}`}
                      {owner.postal_code && ` ${owner.postal_code}`}
                    </p>
                  )}
                  {owner.country && (
                    <p className="text-gray-600">{owner.country}</p>
                  )}
                </div>
              </div>
            )}
            {linkedProperties.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <Building className="h-4 w-4 text-gray-400" />
                  <div>
                    <span className="text-gray-600">Linked Properties: </span>
                    <span className="font-medium">{linkedProperties.length}</span>
                  </div>
                </div>
                <div className="ml-7 space-y-2">
                  {loadingProperties ? (
                    <div className="flex items-center gap-2 text-sm text-gray-500">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      Loading properties...
                    </div>
                  ) : (
                    linkedProperties.map((property) => (
                      <div
                        key={property.id}
                        className="flex items-center gap-2 p-2 bg-gray-50 rounded-md text-sm"
                      >
                        <Building className="h-3 w-3 text-gray-400" />
                        <a
                          href={`/admin/properties/edit/${property.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-blue-600 hover:underline"
                        >
                          {property.title}
                        </a>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Documents */}
      {owner.documents && owner.documents.length > 0 && (
        <Card>
          <CardContent className="p-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
              <FileText className="h-5 w-5" />
              Documents ({owner.documents.length})
            </h3>
            <div className="space-y-2">
              {owner.documents.map((doc: OwnerDocument, index: number) => (
                <div
                  key={index}
                  className="flex items-center justify-between p-3 bg-gray-50 rounded-lg border border-gray-200"
                >
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <Paperclip className="h-4 w-4 text-gray-400 flex-shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-gray-900 truncate">{doc.name}</p>
                      <p className="text-xs text-gray-500">
                        Uploaded {new Date(doc.uploaded_at).toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => window.open(doc.url, '_blank')}
                      className="text-blue-600 hover:text-blue-700"
                    >
                      <Download className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Important Dates */}
      <Card>
        <CardContent className="p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
            <Calendar className="h-5 w-5" />
            Important Dates
          </h3>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-gray-600">Date Added:</span>
              <span className="font-medium">
                {new Date(owner.date_added).toLocaleDateString()}
              </span>
            </div>
            {owner.last_contact_date && (
              <div className="flex justify-between">
                <span className="text-gray-600">Last Contact:</span>
                <span className="font-medium">
                  {new Date(owner.last_contact_date).toLocaleDateString()}
                </span>
              </div>
            )}
            {owner.next_follow_up && (
              <div className="flex justify-between">
                <span className="text-gray-600">Next Follow-up:</span>
                <span className="font-medium text-restnest-gold">
                  {new Date(owner.next_follow_up).toLocaleDateString()}
                </span>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Properties */}
      {owner.properties && owner.properties.length > 0 && (
        <Card>
          <CardContent className="p-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
              <Building className="h-5 w-5" />
              Linked Properties ({owner.properties.length})
            </h3>
            <div className="space-y-2">
              {owner.properties.map((prop, idx) => (
                <div key={idx} className="p-3 bg-gray-50 rounded-lg">
                  <p className="font-medium">{prop.title}</p>
                  <p className="text-sm text-gray-600">{prop.location}</p>
                  <Badge variant="secondary" className="mt-1 capitalize">
                    {prop.ownership_type.replace('_', ' ')}
                  </Badge>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Notes */}
      {owner.notes && (
        <Card>
          <CardContent className="p-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-4">Notes</h3>
            <p className="text-gray-700 whitespace-pre-wrap">{owner.notes}</p>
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
          Edit Owner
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
          entityType="owner"
          entityId={owner.id}
          entityName={`${owner.first_name} ${owner.last_name}`}
        />
      )}
    </div>
  );
}

export default OwnerDetails;
