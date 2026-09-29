import { useMemo, useRef, useState } from 'react';
import { Card } from '../ui/card';
import { CardContent } from '../ui/card';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Badge } from '../ui/badge';
import { SortableTableHead } from '../ui/sortable-table-head';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../ui/table';
import { Search, Plus, Mail, Phone, MapPin, Edit, Trash2, Download, Upload, Users } from 'lucide-react';
import { compareHumanName, sortCollection, type SortState } from '../../lib/sortUtils';
import { useOwners } from '../../hooks/useOwners';
import { toast } from 'sonner';
import { OwnerForm } from './OwnerForm';
import { OwnerDetails } from './OwnerDetails';
import type { Owner } from '../../lib/supabase';
import { convertToCSV, downloadCSV, parseCSV, generateTimestamp } from '../../lib/csvUtils';

export function OwnersManager() {
  type OwnerSortKey = 'name' | 'contact' | 'location' | 'status' | 'lastContact' | 'added';
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortState, setSortState] = useState<SortState<OwnerSortKey>>({ key: 'name', direction: 'asc' });
  const [showForm, setShowForm] = useState(false);
  const [selectedOwner, setSelectedOwner] = useState<any>(null);
  const [viewingOwner, setViewingOwner] = useState<any>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { owners, loading, error, refetch, createOwner, updateOwner, deleteOwner } = useOwners();

  // Computed filtered owners
  const filteredOwners = owners.filter((owner) => {
    const matchesSearch =
      !searchTerm ||
      owner.first_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      owner.last_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      owner.email?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      owner.phone?.includes(searchTerm);

    const matchesStatus =
      statusFilter === 'all' || owner.status === statusFilter;

    return matchesSearch && matchesStatus;
  });

  const sortedOwners = useMemo(
    () =>
      sortCollection(filteredOwners, sortState, {
        name: {
          accessor: (owner) => `${owner.first_name} ${owner.last_name}`,
          compare: compareHumanName,
        },
        contact: (owner) => owner.email || owner.phone || '',
        location: (owner) => `${owner.city || ''} ${owner.province_state || ''}`.trim(),
        status: (owner) => owner.status,
        lastContact: (owner) => owner.last_contact_date ? new Date(owner.last_contact_date).getTime() : null,
        added: (owner) => owner.date_added ? new Date(owner.date_added).getTime() : null,
      }),
    [filteredOwners, sortState]
  );

  const toggleSort = (key: OwnerSortKey) => {
    setSortState((current) => ({
      key,
      direction: current.key === key && current.direction === 'asc' ? 'desc' : 'asc',
    }));
  };

  const handleDelete = async (owner: any) => {
    if (!window.confirm(`Are you sure you want to delete "${owner.first_name} ${owner.last_name}"? This action cannot be undone.`)) {
      return;
    }

    try {
      await deleteOwner(owner.id);
      toast.success(`Owner "${owner.first_name} ${owner.last_name}" deleted successfully.`);
    } catch (error: any) {
      toast.error(`Failed to delete owner: ${error.message}`);
    }
  };

  const handleExport = () => {
    try {
      const csv = convertToCSV(filteredOwners);
      const filename = generateTimestamp('owners');
      downloadCSV(csv, filename);
      toast.success(`Exported ${filteredOwners.length} owners to ${filename}`);
    } catch (error: any) {
      toast.error(`Failed to export owners: ${error.message}`);
    }
  };

  const handleImport = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const content = e.target?.result as string;
        const importedOwners = parseCSV<Owner>(content);

        // Validate required fields
        const validOwners = importedOwners.filter(owner =>
          owner.first_name && owner.last_name && owner.email
        );

        if (validOwners.length === 0) {
          toast.error('No valid owners found. CSV must include first_name, last_name, and email columns.');
          return;
        }

        // Import each owner
        let successCount = 0;
        let errorCount = 0;

        for (const ownerData of validOwners) {
          try {
            await createOwner({
              first_name: ownerData.first_name,
              last_name: ownerData.last_name,
              email: ownerData.email,
              phone: ownerData.phone || undefined,
              mailing_address: ownerData.mailing_address || undefined,
              city: ownerData.city || undefined,
              province_state: ownerData.province_state || undefined,
              country: ownerData.country || 'CA',
              postal_code: ownerData.postal_code || undefined,
              company_name: ownerData.company_name || undefined,
              tax_id: ownerData.tax_id || undefined,
              status: ownerData.status || 'prospect',
              listed_with_restnest: false,
              date_added: new Date().toISOString().split('T')[0],
              notes: ownerData.notes || undefined,
            });
            successCount++;
          } catch (error: any) {
            errorCount++;
            console.error('Error importing owner:', error);
          }
        }

        toast.success(`Successfully imported ${successCount} owners${errorCount > 0 ? ` (${errorCount} failed)` : ''}`);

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

  // Show form if active
  if (showForm) {
    return (
      <OwnerForm
        owner={selectedOwner}
        onClose={() => {
          setShowForm(false);
          setSelectedOwner(null);
        }}
      />
    );
  }

  // Show details if active
  if (viewingOwner) {
    return (
      <OwnerDetails
        owner={viewingOwner}
        onClose={() => {
          setViewingOwner(null);
        }}
        onEdit={() => {
          setSelectedOwner(viewingOwner);
          setViewingOwner(null);
          setShowForm(true);
        }}
        onDelete={async () => {
          await handleDelete(viewingOwner);
          setViewingOwner(null);
        }}
      />
    );
  }

  // Status badge helper
  const getStatusBadge = (status: string) => {
    const statusConfig = {
      prospect: { className: 'bg-blue-100 text-blue-800', label: 'Prospect' },
      in_discussion: { className: 'bg-yellow-100 text-yellow-800', label: 'In Discussion' },
      signed: { className: 'bg-purple-100 text-purple-800', label: 'Signed' },
      live: { className: 'bg-green-100 text-green-800', label: 'Live' },
      paused: { className: 'bg-orange-100 text-orange-800', label: 'Paused' },
      terminated: { className: 'bg-red-100 text-red-800', label: 'Terminated' },
    };

    const config = statusConfig[status as keyof typeof statusConfig] || {
      className: 'bg-gray-100 text-gray-800',
      label: status
    };

    return (
      <Badge className={config.className} variant="outline">
        {config.label}
      </Badge>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <Card className="restnest-card">
        <div className="p-8">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h1 className="text-3xl font-light text-gray-900 mb-2">Property Owners</h1>
              <p className="text-gray-600">
                Manage property owners, their listings, and relationships
              </p>
            </div>
            <div className="flex gap-3">
              <Button
                onClick={() => { setSelectedOwner(null); setShowForm(true); }}
                className="restnest-button"
              >
                <Plus className="h-4 w-4 mr-2" />
                Add Owner
              </Button>
              <Button
                variant="outline"
                onClick={handleExport}
                disabled={filteredOwners.length === 0}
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

              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-full md:w-48">
                  <SelectValue placeholder="Filter by status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Status</SelectItem>
                  <SelectItem value="prospect">Prospect</SelectItem>
                  <SelectItem value="in_discussion">In Discussion</SelectItem>
                  <SelectItem value="signed">Signed</SelectItem>
                  <SelectItem value="live">Live</SelectItem>
                  <SelectItem value="paused">Paused</SelectItem>
                  <SelectItem value="terminated">Terminated</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </Card>

        {/* Loading State */}
        {loading && (
          <Card>
            <CardContent className="p-12 text-center">
              <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-restnest-gold mr-2"></div>
              <span className="text-gray-600">Loading owners...</span>
            </CardContent>
          </Card>
        )}

        {/* Error State */}
        {error && (
          <Card>
            <CardContent className="p-6">
              <p className="text-red-600">Error: {error}</p>
            </CardContent>
          </Card>
        )}

        {/* Owners List */}
        {!loading && !error && (
          <>
            {filteredOwners.length === 0 ? (
              <Card>
                <CardContent className="p-12 text-center">
                  <Users className="h-16 w-16 mx-auto text-gray-300 mb-4" />
                  <h3 className="text-lg font-medium text-gray-900 mb-2">No owners found</h3>
                  <p className="text-gray-600 mb-6">
                    {searchTerm || statusFilter !== 'all'
                      ? 'Try adjusting your filters.'
                      : 'Get started by adding your first property owner.'}
                  </p>
                  <Button onClick={() => { setSelectedOwner(null); setShowForm(true); }}>
                    <Plus className="h-4 w-4 mr-2" />
                    Add First Owner
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <Card>
                <CardContent className="p-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <SortableTableHead active={sortState.key === 'name'} direction={sortState.direction} onClick={() => toggleSort('name')}>Name</SortableTableHead>
                        <SortableTableHead active={sortState.key === 'contact'} direction={sortState.direction} onClick={() => toggleSort('contact')}>Contact</SortableTableHead>
                        <SortableTableHead active={sortState.key === 'location'} direction={sortState.direction} onClick={() => toggleSort('location')}>Location</SortableTableHead>
                        <SortableTableHead active={sortState.key === 'status'} direction={sortState.direction} onClick={() => toggleSort('status')}>Status</SortableTableHead>
                        <SortableTableHead active={sortState.key === 'lastContact'} direction={sortState.direction} onClick={() => toggleSort('lastContact')}>Last Contact</SortableTableHead>
                        <SortableTableHead active={sortState.key === 'added'} direction={sortState.direction} onClick={() => toggleSort('added')}>Added</SortableTableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {sortedOwners.map((owner) => (
                        <TableRow
                          key={owner.id}
                          className="cursor-pointer hover:bg-gray-50"
                          onClick={() => setViewingOwner(owner)}
                        >
                          <TableCell className="font-medium">
                            {owner.first_name} {owner.last_name}
                          </TableCell>
                          <TableCell>
                            <div className="space-y-1">
                              {owner.email && (
                                <div className="flex items-center gap-2 text-sm">
                                  <Mail className="h-3 w-3 text-gray-400" />
                                  <a
                                    href={`mailto:${owner.email}`}
                                    className="hover:text-restnest-gold transition-colors"
                                  >
                                    {owner.email}
                                  </a>
                                </div>
                              )}
                              {owner.phone && (
                                <div className="flex items-center gap-2 text-sm">
                                  <Phone className="h-3 w-3 text-gray-400" />
                                  <a
                                    href={`tel:${owner.phone}`}
                                    className="hover:text-restnest-gold transition-colors"
                                  >
                                    {owner.phone}
                                  </a>
                                </div>
                              )}
                            </div>
                          </TableCell>
                          <TableCell>
                            {(owner.mailing_address || owner.city) ? (
                              <div className="flex items-start gap-2 text-sm">
                                <MapPin className="h-3 w-3 text-gray-400 mt-0.5 flex-shrink-0" />
                                <div>
                                  {owner.mailing_address && (
                                    <div>{owner.mailing_address}</div>
                                  )}
                                  {owner.city && (
                                    <div className="text-gray-500">
                                      {owner.city}{owner.province_state && `, ${owner.province_state}`}
                                    </div>
                                  )}
                                </div>
                              </div>
                            ) : (
                              <span className="text-gray-400 text-sm">—</span>
                            )}
                          </TableCell>
                          <TableCell>{getStatusBadge(owner.status)}</TableCell>
                          <TableCell>
                            {owner.last_contact_date ? (
                              <span className="text-sm">
                                {new Date(owner.last_contact_date).toLocaleDateString()}
                              </span>
                            ) : (
                              <span className="text-gray-400 text-sm">—</span>
                            )}
                          </TableCell>
                          <TableCell>
                            {owner.date_added ? (
                              <span className="text-sm">
                                {new Date(owner.date_added).toLocaleDateString()}
                              </span>
                            ) : (
                              <span className="text-gray-400 text-sm">—</span>
                            )}
                          </TableCell>
                          <TableCell onClick={(e) => e.stopPropagation()}>
                            <div className="flex justify-end gap-2">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => { setSelectedOwner(owner); setShowForm(true); }}
                                title="Edit"
                              >
                                <Edit className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => handleDelete(owner)}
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
                </CardContent>
              </Card>
            )}
          </>
        )}
      </div>
    );
  }

export default OwnersManager;
