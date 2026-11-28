import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ArrowLeft, Loader2, Save, FileText, Trash2, Paperclip } from 'lucide-react';
import { useOwners } from '@/hooks/useOwners';
import { toast } from 'sonner';
import { supabase, type Owner, type OwnerDocument } from '@/lib/supabase';

interface OwnerFormProps {
  owner?: Owner | null;
  onClose: () => void;
}

export function OwnerForm({ owner, onClose }: OwnerFormProps) {
  const { createOwner, updateOwner } = useOwners();
  const [saving, setSaving] = useState(false);
  const [uploadingDocument, setUploadingDocument] = useState(false);

  const [formData, setFormData] = useState({
    // Contact Information
    first_name: owner?.first_name || '',
    last_name: owner?.last_name || '',
    email: owner?.email || '',
    phone: owner?.phone || '',

    // Address
    mailing_address: owner?.mailing_address || '',
    city: owner?.city || '',
    province_state: owner?.province_state || '',
    country: owner?.country || '',
    postal_code: owner?.postal_code || '',
    pid: owner?.pid || '', // Property ID
    property_type: owner?.property_type || '',

    // Status
    status: owner?.status || 'prospect',
    listed_with_restnest: owner?.listed_with_restnest || false,
    date_added: owner?.date_added || new Date().toISOString().split('T')[0],
    last_contact_date: owner?.last_contact_date || '',
    next_follow_up: owner?.next_follow_up || '',

    // Notes
    notes: owner?.notes || '',

    // Documents
    documents: owner?.documents || [],
  });

  const handleChange = (field: string, value: any) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const handleDocumentUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      setUploadingDocument(true);
      const fileExt = file.name.split('.').pop();
      const fileName = `${Date.now()}_${Math.random().toString(36).substring(7)}.${fileExt}`;
      const filePath = `owner-documents/${fileName}`;

      const { error: uploadError } = await supabase.storage
        .from('stoarge')
        .upload(filePath, file);

      if (uploadError) throw uploadError;

      const { data: urlData } = supabase.storage
        .from('stoarge')
        .getPublicUrl(filePath);

      const newDocument: OwnerDocument = {
        name: file.name,
        url: urlData.publicUrl,
        uploaded_at: new Date().toISOString()
      };

      setFormData(prev => ({
        ...prev,
        documents: [...prev.documents, newDocument]
      }));

      toast.success('Document uploaded successfully');
    } catch (error: any) {
      toast.error(`Failed to upload document: ${error.message}`);
    } finally {
      setUploadingDocument(false);
      event.target.value = '';
    }
  };

  const handleDocumentRemove = (index: number) => {
    setFormData(prev => ({
      ...prev,
      documents: prev.documents.filter((_, i) => i !== index)
    }));
    toast.success('Document removed');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Validation
    if (!formData.first_name || !formData.last_name || !formData.email) {
      toast.error('First name, last name, and email are required.');
      return;
    }

    // Email validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(formData.email)) {
      toast.error('Please enter a valid email address.');
      return;
    }

    setSaving(true);

    try {
      const ownerData = {
        first_name: formData.first_name,
        last_name: formData.last_name,
        email: formData.email,
        phone: formData.phone || undefined,
        mailing_address: formData.mailing_address || undefined,
        city: formData.city || undefined,
        province_state: formData.province_state || undefined,
        country: formData.country || undefined,
        postal_code: formData.postal_code || undefined,
        pid: formData.pid || undefined,
        property_type: (formData.property_type as any) || null,
        status: formData.status,
        listed_with_restnest: formData.listed_with_restnest,
        date_added: formData.date_added,
        last_contact_date: formData.last_contact_date || undefined,
        next_follow_up: formData.next_follow_up || undefined,
        notes: formData.notes || undefined,
        documents: formData.documents || undefined,
      };

      if (owner?.id) {
        await updateOwner(owner.id, ownerData);
        toast.success(`Owner "${formData.first_name} ${formData.last_name}" updated successfully.`);
      } else {
        await createOwner(ownerData);
        toast.success(`Owner "${formData.first_name} ${formData.last_name}" created successfully.`);
      }

      onClose();
    } catch (error: any) {
      toast.error(`Failed to ${owner?.id ? 'update' : 'create'} owner: ${error.message}`);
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
            {owner?.id ? 'Edit Owner' : 'Add New Owner'}
          </h2>
          <p className="text-gray-600">
            {owner?.id ? 'Update owner information' : 'Create a new property owner profile'}
          </p>
        </div>
      </div>

      {/* Form */}
      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Contact Information */}
        <Card>
          <CardHeader>
            <CardTitle>Contact Information</CardTitle>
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

            <div>
              <Label htmlFor="email">Email *</Label>
              <Input
                id="email"
                type="email"
                value={formData.email}
                onChange={(e) => handleChange('email', e.target.value)}
                required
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
          </CardContent>
        </Card>

        {/* Address */}
        <Card>
          <CardHeader>
            <CardTitle>Address</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label htmlFor="mailing_address">Street Address</Label>
              <Input
                id="mailing_address"
                value={formData.mailing_address}
                onChange={(e) => handleChange('mailing_address', e.target.value)}
                placeholder="123 Main Street"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <Label htmlFor="city">City</Label>
                <Input
                  id="city"
                  value={formData.city}
                  onChange={(e) => handleChange('city', e.target.value)}
                  placeholder="Kelowna"
                />
              </div>
              <div>
                <Label htmlFor="province_state">Province/State</Label>
                <Input
                  id="province_state"
                  value={formData.province_state}
                  onChange={(e) => handleChange('province_state', e.target.value)}
                  placeholder="BC"
                />
              </div>
              <div>
                <Label htmlFor="postal_code">Postal Code</Label>
                <Input
                  id="postal_code"
                  value={formData.postal_code}
                  onChange={(e) => handleChange('postal_code', e.target.value)}
                  placeholder="V1Y 1X1"
                />
              </div>
            </div>

            <div>
              <Label htmlFor="country">Country</Label>
              <Input
                id="country"
                value={formData.country}
                onChange={(e) => handleChange('country', e.target.value)}
                placeholder="Canada"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="pid">Property ID (PID)</Label>
                <Input
                  id="pid"
                  value={formData.pid}
                  onChange={(e) => handleChange('pid', e.target.value)}
                  placeholder="12345"
                />
                <p className="text-xs text-gray-500 mt-1">
                  For multiple properties, separate with commas.
                </p>
              </div>
              <div>
                <Label htmlFor="property_type">Property Type</Label>
                <Select value={formData.property_type || 'none'} onValueChange={(value) => handleChange('property_type', value === 'none' ? '' : value)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select property type" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">None</SelectItem>
                    <SelectItem value="waterfront">Waterfront</SelectItem>
                    <SelectItem value="with_pool">With Pool</SelectItem>
                    <SelectItem value="apartment">Apartment</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Documents */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5" />
              Documents
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label htmlFor="document_upload">Upload Document</Label>
              <div className="flex items-center gap-2">
                <Input
                  id="document_upload"
                  type="file"
                  onChange={handleDocumentUpload}
                  disabled={uploadingDocument}
                  accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                  className="flex-1"
                />
                {uploadingDocument && (
                  <Loader2 className="h-5 w-5 animate-spin text-gray-400" />
                )}
              </div>
              <p className="text-xs text-gray-500 mt-1">
                Upload contracts, agreements, or other owner documents (PDF, DOC, images)
              </p>
            </div>

            {formData.documents.length > 0 && (
              <div className="space-y-2">
                <Label>Uploaded Documents</Label>
                <div className="space-y-2">
                  {formData.documents.map((doc, index) => (
                    <div
                      key={index}
                      className="flex items-center justify-between p-3 bg-gray-50 rounded-lg border border-gray-200"
                    >
                      <div className="flex items-center gap-3 flex-1 min-w-0">
                        <Paperclip className="h-4 w-4 text-gray-400 flex-shrink-0" />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-gray-900 truncate">{doc.name}</p>
                          <p className="text-xs text-gray-500">
                            {new Date(doc.uploaded_at).toLocaleDateString()}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => window.open(doc.url, '_blank')}
                          className="text-blue-600 hover:text-blue-700"
                        >
                          View
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDocumentRemove(index)}
                          className="text-red-600 hover:text-red-700"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Status */}
        <Card>
          <CardHeader>
            <CardTitle>Status & Follow-up</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="status">Status</Label>
                <Select value={formData.status} onValueChange={(value) => handleChange('status', value)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="prospect">Prospect</SelectItem>
                    <SelectItem value="in_discussion">In Discussion</SelectItem>
                    <SelectItem value="signed">Signed</SelectItem>
                    <SelectItem value="live">Live</SelectItem>
                    <SelectItem value="paused">Paused</SelectItem>
                    <SelectItem value="terminated">Terminated</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label htmlFor="date_added">Date Added</Label>
                <Input
                  id="date_added"
                  type="date"
                  value={formData.date_added}
                  onChange={(e) => handleChange('date_added', e.target.value)}
                />
              </div>
            </div>

            <div className="flex items-center space-x-2">
              <input
                type="checkbox"
                id="listed_with_restnest"
                checked={formData.listed_with_restnest}
                onChange={(e) => handleChange('listed_with_restnest', e.target.checked)}
                className="rounded"
              />
              <Label htmlFor="listed_with_restnest">Listed with RestNest</Label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="last_contact_date">Last Contact Date</Label>
                <Input
                  id="last_contact_date"
                  type="date"
                  value={formData.last_contact_date}
                  onChange={(e) => handleChange('last_contact_date', e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="next_follow_up">Next Follow-up Date</Label>
                <Input
                  id="next_follow_up"
                  type="date"
                  value={formData.next_follow_up}
                  onChange={(e) => handleChange('next_follow_up', e.target.value)}
                />
              </div>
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
              placeholder="Add any additional notes about this owner..."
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
                {owner?.id ? 'Update Owner' : 'Create Owner'}
              </>
            )}
          </Button>
        </div>
      </form>
    </div>
  );
}

export default OwnerForm;
