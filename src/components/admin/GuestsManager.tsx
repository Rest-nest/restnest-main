import { useMemo, useRef, useState } from 'react';
import { Card } from '../ui/card';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Badge } from '../ui/badge';
import { SortableTableHead } from '../ui/sortable-table-head';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../ui/table';
import { Search, Plus, Mail, Phone, MapPin, Calendar, Edit, Trash2, Activity, Star, Users, Target, Download, Upload } from 'lucide-react';
import { compareHumanName, sortCollection, type SortState } from '../../lib/sortUtils';
import { useGuests } from '../../hooks/useGuests';
import { toast } from 'sonner';
import { GuestForm } from './GuestForm';
import { GuestDetails } from './GuestDetails';
import { GuestGuidesManager } from './GuestGuidesManager';
import { GuestPortalOperations, type GuestOperationsSection } from './GuestPortalOperations';
import { GuestWorkspaceNavigation, type GuestWorkspaceSection } from './GuestWorkspaceNavigation';
import { GuestInterestForm } from './GuestInterestForm';
import type { Guest } from '../../lib/supabase';
import { convertToCSV, downloadCSV, parseCSV, generateTimestamp } from '../../lib/csvUtils';

export function GuestsManager() {
  type GuestSortKey = 'name' | 'contact' | 'location' | 'vipStatus' | 'preferences' | 'rating' | 'tags';
  const [searchTerm, setSearchTerm] = useState('');
  const [vipFilter, setVipFilter] = useState('all');
  const [bookedFilter, setBookedFilter] = useState('all');
  const [sortState, setSortState] = useState<SortState<GuestSortKey>>({ key: 'name', direction: 'asc' });
  const [showForm, setShowForm] = useState(false);
  const [showInterestForm, setShowInterestForm] = useState(false);
  const [selectedGuest, setSelectedGuest] = useState<Guest | null>(null);
  const [viewingGuest, setViewingGuest] = useState<Guest | null>(null);
  const [section, setSection] = useState<GuestWorkspaceSection>('Directory');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { guests, loading, error, refetch, createGuest, updateGuest, deleteGuest } = useGuests();

  // Computed filtered guests
  const filteredGuests = guests.filter((guest) => {
    const matchesSearch =
      !searchTerm ||
      guest.first_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      guest.last_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      guest.email?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      guest.phone?.includes(searchTerm);

    const matchesVIP =
      vipFilter === 'all' ||
      (vipFilter === 'vip' && guest.is_vip) ||
      (vipFilter === 'non-vip' && !guest.is_vip) ||
      guest.vip_level === vipFilter;

    const matchesBooked =
      bookedFilter === 'all' ||
      (bookedFilter === 'booked' && guest.booked) ||
      (bookedFilter === 'not-booked' && !guest.booked);

    return matchesSearch && matchesVIP && matchesBooked;
  });

  const bookedGuestsCount = guests.filter((guest) => guest.booked).length;
  const prospectCount = guests.length - bookedGuestsCount;

  const sortedGuests = useMemo(
    () =>
      sortCollection(filteredGuests, sortState, {
        name: {
          accessor: (guest) => `${guest.first_name} ${guest.last_name}`,
          compare: compareHumanName,
        },
        contact: (guest) => guest.email || guest.phone || '',
        location: (guest) => `${guest.city || ''} ${guest.province_state || ''}`.trim(),
        vipStatus: (guest) => guest.is_vip ? guest.vip_level || 'vip' : 'not-vip',
        preferences: (guest) => `${guest.travel_type || ''} ${guest.budget_range || ''} ${guest.preferred_location || ''}`.trim(),
        rating: (guest) => guest.guest_rating ?? null,
        tags: (guest) => guest.tags?.join(', ') || '',
      }),
    [filteredGuests, sortState]
  );

  const toggleSort = (key: GuestSortKey) => {
    setSortState((current) => ({
      key,
      direction: current.key === key && current.direction === 'asc' ? 'desc' : 'asc',
    }));
  };

  const handleDelete = async (guest: Guest) => {
    if (!window.confirm(`Are you sure you want to delete "${guest.first_name} ${guest.last_name}"? This action cannot be undone.`)) {
      return;
    }

    try {
      await deleteGuest(guest.id);
      toast.success(`Guest "${guest.first_name} ${guest.last_name}" deleted successfully.`);
    } catch (error: any) {
      toast.error(`Failed to delete guest: ${error.message}`);
    }
  };

  const handleExport = () => {
    try {
      const csv = convertToCSV(filteredGuests);
      const filename = generateTimestamp('guests');
      downloadCSV(csv, filename);
      toast.success(`Exported ${filteredGuests.length} guests to ${filename}`);
    } catch (error: any) {
      toast.error(`Failed to export guests: ${error.message}`);
    }
  };

  const handleImport = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const content = e.target?.result as string;
        const importedGuests = parseCSV<Guest>(content);

        // Validate required fields
        const validGuests = importedGuests.filter(guest =>
          guest.first_name && guest.last_name
        );

        if (validGuests.length === 0) {
          toast.error('No valid guests found. CSV must include first_name and last_name columns.');
          return;
        }

        // Import each guest
        let successCount = 0;
        let errorCount = 0;

        for (const guestData of validGuests) {
          try {
            await createGuest({
              first_name: guestData.first_name,
              last_name: guestData.last_name,
              email: guestData.email || undefined,
              phone: guestData.phone || undefined,
              address_line1: guestData.address_line1 || undefined,
              address_line2: guestData.address_line2 || undefined,
              city: guestData.city || undefined,
              province_state: guestData.province_state || undefined,
              postal_code: guestData.postal_code || undefined,
              country: guestData.country || 'CA',
              travel_type: guestData.travel_type || undefined,
              budget_range: guestData.budget_range || undefined,
              preferred_location: guestData.preferred_location || undefined,
              notes: guestData.notes || undefined,
              is_vip: guestData.is_vip || false,
              vip_level: guestData.vip_level || undefined,
              email_marketing_consent: guestData.email_marketing_consent || false,
              sms_marketing_consent: guestData.sms_marketing_consent || false,
              repeat_guest: guestData.repeat_guest || false,
              guest_rating: guestData.guest_rating || undefined,
              damage_history: guestData.damage_history || false,
              party_risk: guestData.party_risk || undefined,
              source: guestData.source || undefined,
              source_details: guestData.source_details || undefined,
              is_active: guestData.is_active !== undefined ? guestData.is_active : true,
              booked: guestData.booked || false,
              tags: guestData.tags || undefined,
            });
            successCount++;
          } catch (error: any) {
            errorCount++;
            console.error('Error importing guest:', error);
          }
        }

        toast.success(`Successfully imported ${successCount} guests${errorCount > 0 ? ` (${errorCount} failed)` : ''}`);

        // Reset file input
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
      } catch (error: any) {
        toast.error(`Failed to parse CSV file: ${error.message}`);
      }
    };

    reader.readAsText(file);
  };

  const handleImportButtonClick = () => {
    fileInputRef.current?.click();
  };

  const guidesEnabled = import.meta.env.VITE_ENABLE_GUEST_GUIDES === 'true';
  const navigation = <GuestWorkspaceNavigation active={section} onChange={setSection} guidesEnabled={guidesEnabled} />;

  if (section === 'Guides' && guidesEnabled) return <div className="space-y-6">{navigation}<GuestGuidesManager /></div>;
  if (section !== 'Directory' && section !== 'Guides') return <div className="space-y-6">
    {navigation}
    <GuestPortalOperations section={section as GuestOperationsSection} onSectionChange={setSection} onGuides={() => setSection('Guides')} />
  </div>;

  // Show interest form if active
  if (showInterestForm) {
    return (
      <GuestInterestForm
        guestId={selectedGuest?.id}
        onClose={() => {
          setShowInterestForm(false);
          setSelectedGuest(null);
        }}
      />
    );
  }

  // Show details if active
  if (viewingGuest) {
    return (
      <GuestDetails
        guest={viewingGuest}
        onClose={() => {
          setViewingGuest(null);
        }}
        onEdit={() => {
          setSelectedGuest(viewingGuest);
          setViewingGuest(null);
          setShowForm(true);
        }}
        onDelete={async () => {
          await handleDelete(viewingGuest);
          setViewingGuest(null);
        }}
      />
    );
  }

  // Show form if active
  if (showForm) {
    return (
      <GuestForm
        guest={selectedGuest}
        onClose={() => {
          setShowForm(false);
          setSelectedGuest(null);
        }}
      />
    );
  }

  // VIP badge helper
  const getVIPBadge = (guest: Guest) => {
    if (!guest.is_vip) return null;

    const vipConfig = {
      bronze: { className: 'bg-orange-100 text-orange-800 border-orange-300', label: '🥉 Bronze' },
      silver: { className: 'bg-gray-100 text-gray-800 border-gray-300', label: '🥈 Silver' },
      gold: { className: 'bg-yellow-100 text-yellow-800 border-yellow-300', label: '🥇 Gold' },
      platinum: { className: 'bg-purple-100 text-purple-800 border-purple-300', label: '💎 Platinum' },
    };

    const config = vipConfig[guest.vip_level as keyof typeof vipConfig];
    if (!config) return null;

    return (
      <Badge className={config.className} variant="outline">
        {config.label}
      </Badge>
    );
  };

  return (
    <div className="space-y-6">
      {navigation}
      {/* Header */}
      <Card className="restnest-card">
        <div className="p-8">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h1 className="text-3xl font-light text-gray-900 mb-2">Guests</h1>
              <p className="text-gray-600">
                Manage guest profiles, preferences, and booking history
              </p>
            </div>
            <div className="flex gap-3">
              <Button
                onClick={() => { setSelectedGuest(null); setShowForm(true); }}
                className="restnest-button"
              >
                <Plus className="h-4 w-4 mr-2" />
                Add Guest
              </Button>
              <Button
                onClick={() => { setSelectedGuest(null); setShowInterestForm(true); }}
                variant="outline"
              >
                <Target className="h-4 w-4 mr-2" />
                Add Interest
              </Button>
              <Button
                variant="outline"
                onClick={handleExport}
                disabled={filteredGuests.length === 0}
              >
                <Download className="h-4 w-4 mr-2" />
                Export CSV
              </Button>
              <Button
                variant="outline"
                onClick={handleImportButtonClick}
              >
                <Upload className="h-4 w-4 mr-2" />
                Import CSV
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv"
                className="hidden"
                onChange={handleImport}
              />
            </div>
          </div>

          <div className="mb-6 grid gap-3 sm:grid-cols-2">
            <button type="button" onClick={() => setBookedFilter('not-booked')} className={`rounded-lg border p-4 text-left transition-colors ${bookedFilter === 'not-booked' ? 'border-restnest-gold bg-amber-50' : 'border-gray-200 bg-white hover:border-gray-300'}`}>
              <span className="block text-sm text-gray-500">Prospects: never booked</span>
              <strong className="mt-1 block text-2xl font-normal text-gray-900">{prospectCount}</strong>
            </button>
            <button type="button" onClick={() => setBookedFilter('booked')} className={`rounded-lg border p-4 text-left transition-colors ${bookedFilter === 'booked' ? 'border-restnest-gold bg-amber-50' : 'border-gray-200 bg-white hover:border-gray-300'}`}>
              <span className="block text-sm text-gray-500">Guests: booking history</span>
              <strong className="mt-1 block text-2xl font-normal text-gray-900">{bookedGuestsCount}</strong>
            </button>
          </div>

          {/* Search and Filters */}
          <div className="flex flex-col md:flex-row gap-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-5 w-5 text-gray-400" />
              <Input
                placeholder="Search by name, email, or phone..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10 h-12"
              />
            </div>

            <Select value={vipFilter} onValueChange={setVipFilter}>
              <SelectTrigger className="w-full md:w-40">
                <SelectValue placeholder="VIP Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All VIP</SelectItem>
                <SelectItem value="vip">VIP Only</SelectItem>
                <SelectItem value="non-vip">Non-VIP</SelectItem>
                <SelectItem value="platinum">Platinum</SelectItem>
                <SelectItem value="gold">Gold</SelectItem>
                <SelectItem value="silver">Silver</SelectItem>
                <SelectItem value="bronze">Bronze</SelectItem>
              </SelectContent>
            </Select>

            <Select value={bookedFilter} onValueChange={setBookedFilter}>
              <SelectTrigger className="w-full md:w-40">
                <SelectValue placeholder="Booking Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All contacts</SelectItem>
                <SelectItem value="booked">Guests: booked</SelectItem>
                <SelectItem value="not-booked">Prospects: never booked</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </Card>

      {/* Loading State */}
      {loading && (
        <Card>
          <div className="p-12 text-center">
            <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-restnest-gold mr-2"></div>
            <span className="text-gray-600">Loading guests...</span>
          </div>
        </Card>
      )}

      {/* Error State */}
      {error && (
        <Card>
          <div className="p-6">
            <p className="text-red-600">Error: {error}</p>
          </div>
        </Card>
      )}

      {/* Guests List */}
      {!loading && !error && (
        <>
          {filteredGuests.length === 0 ? (
            <Card>
              <div className="p-12 text-center">
                <Users className="h-16 w-16 mx-auto text-gray-300 mb-4" />
                <h3 className="text-lg font-medium text-gray-900 mb-2">No guests found</h3>
                <p className="text-gray-600 mb-6">
                  {searchTerm || vipFilter !== 'all' || bookedFilter !== 'all'
                    ? 'Try adjusting your filters.'
                    : 'Get started by adding your first guest.'}
                </p>
                <Button onClick={() => { setSelectedGuest(null); setShowForm(true); }}>
                  <Plus className="h-4 w-4 mr-2" />
                  Add First Guest
                </Button>
              </div>
            </Card>
          ) : (
            <Card>
              <div className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <SortableTableHead active={sortState.key === 'name'} direction={sortState.direction} onClick={() => toggleSort('name')}>Name</SortableTableHead>
                      <SortableTableHead active={sortState.key === 'contact'} direction={sortState.direction} onClick={() => toggleSort('contact')}>Contact</SortableTableHead>
                      <SortableTableHead active={sortState.key === 'location'} direction={sortState.direction} onClick={() => toggleSort('location')}>Location</SortableTableHead>
                      <SortableTableHead active={sortState.key === 'vipStatus'} direction={sortState.direction} onClick={() => toggleSort('vipStatus')}>VIP Status</SortableTableHead>
                      <SortableTableHead active={sortState.key === 'preferences'} direction={sortState.direction} onClick={() => toggleSort('preferences')}>Preferences</SortableTableHead>
                      <SortableTableHead active={sortState.key === 'rating'} direction={sortState.direction} onClick={() => toggleSort('rating')}>Rating</SortableTableHead>
                      <SortableTableHead active={sortState.key === 'tags'} direction={sortState.direction} onClick={() => toggleSort('tags')}>Tags</SortableTableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {sortedGuests.map((guest) => (
                      <TableRow key={guest.id}>
                        <TableCell className="font-medium">
                          <div className="flex items-center gap-2">
                            {guest.first_name} {guest.last_name}
                            {guest.repeat_guest && (
                              <Badge className="bg-green-100 text-green-800 text-xs">Repeat</Badge>
                            )}
                          </div>
                          {guest.booked && (
                            <div className="flex items-center gap-1 text-xs text-gray-500 mt-1">
                              <Calendar className="h-3 w-3" />
                              Has Booked
                            </div>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="space-y-1 text-sm">
                            {guest.email && (
                              <div className="flex items-center gap-2">
                                <Mail className="h-3 w-3 text-gray-400" />
                                <a
                                  href={`mailto:${guest.email}`}
                                  className="hover:text-restnest-gold transition-colors"
                                >
                                  {guest.email}
                                </a>
                              </div>
                            )}
                            {guest.phone && (
                              <div className="flex items-center gap-2">
                                <Phone className="h-3 w-3 text-gray-400" />
                                <a
                                  href={`tel:${guest.phone}`}
                                  className="hover:text-restnest-gold transition-colors"
                                >
                                  {guest.phone}
                                </a>
                              </div>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          {guest.city ? (
                            <div className="flex items-center gap-2 text-sm">
                              <MapPin className="h-3 w-3 text-gray-400" />
                              <span>
                                {guest.city}
                                {guest.province_state && `, ${guest.province_state}`}
                              </span>
                            </div>
                          ) : (
                            <span className="text-gray-400 text-sm">—</span>
                          )}
                        </TableCell>
                        <TableCell>{getVIPBadge(guest)}</TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            {guest.travel_type && (
                              <Badge variant="secondary" className="text-xs capitalize">
                                {guest.travel_type.replace('_', ' ')}
                              </Badge>
                            )}
                            {guest.budget_range != null && (
                              <Badge variant="secondary" className="text-xs">
                                ${Number(guest.budget_range).toLocaleString()}
                              </Badge>
                            )}
                            {guest.preferred_location && (
                              <Badge variant="secondary" className="text-xs">
                                {guest.preferred_location}
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          {guest.guest_rating ? (
                            <div className="flex items-center gap-1 text-sm">
                              <Star className="h-3 w-3 fill-yellow-400 text-yellow-400" />
                              {guest.guest_rating}/5
                            </div>
                          ) : (
                            <span className="text-gray-400 text-sm">—</span>
                          )}
                        </TableCell>
                        <TableCell>
                          {guest.tags && guest.tags.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {guest.tags.slice(0, 2).map((tag, idx) => (
                                <span
                                  key={idx}
                                  className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-700"
                                >
                                  {tag}
                                </span>
                              ))}
                              {guest.tags.length > 2 && (
                                <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-700">
                                  +{guest.tags.length - 2}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-gray-400 text-sm">—</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex justify-end gap-2">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setViewingGuest(guest)}
                              title="View Details"
                            >
                              <Activity className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => { setSelectedGuest(guest); setShowForm(true); }}
                              title="Edit"
                            >
                              <Edit className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleDelete(guest)}
                              title="Delete"
                              className="text-red-600 hover:text-red-700 hover:bg-red-50"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

export default GuestsManager;
