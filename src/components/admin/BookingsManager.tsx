import { useMemo, useRef, useState } from 'react';
import { Card } from '../ui/card';
import { CardContent } from '../ui/card';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Badge } from '../ui/badge';
import { SortableTableHead } from '../ui/sortable-table-head';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../ui/table';
import { Search, Plus, Calendar, Edit, Trash2, Eye, DollarSign, CheckCircle, XCircle, Clock, Download, Upload } from 'lucide-react';
import { compareHumanName, sortCollection, type SortState } from '../../lib/sortUtils';
import { useBookings } from '../../hooks/useBookings';
import { useProperties } from '../../hooks/useProperties';
import { toast } from 'sonner';
import { BookingForm } from './BookingForm';
import { BookingDetails } from './BookingDetails';
import type { Booking } from '../../lib/supabase';
import { convertToCSV, downloadCSV, parseCSV, generateTimestamp } from '../../lib/csvUtils';

export function BookingsManager() {
  type BookingSortKey = 'guest' | 'property' | 'dates' | 'status' | 'payment' | 'total' | 'platform';
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [paymentFilter, setPaymentFilter] = useState('all');
  const [sortState, setSortState] = useState<SortState<BookingSortKey>>({ key: 'dates', direction: 'desc' });
  const [showForm, setShowForm] = useState(false);
  const [selectedBooking, setSelectedBooking] = useState<any>(null);
  const [viewingBooking, setViewingBooking] = useState<any>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { bookings, loading, error, refetch, createBooking, updateBooking, deleteBooking } = useBookings();
  const { properties } = useProperties();

  // Status badge helper
  const getStatusBadge = (status: string) => {
    const statusConfig = {
      tentative: { className: 'bg-yellow-100 text-yellow-800 border-yellow-300', icon: Clock, label: 'Tentative' },
      confirmed: { className: 'bg-blue-100 text-blue-800 border-blue-300', icon: CheckCircle, label: 'Confirmed' },
      checked_in: { className: 'bg-green-100 text-green-800 border-green-300', icon: CheckCircle, label: 'Checked In' },
      checked_out: { className: 'bg-gray-100 text-gray-800 border-gray-300', icon: CheckCircle, label: 'Checked Out' },
      cancelled: { className: 'bg-red-100 text-red-800 border-red-300', icon: XCircle, label: 'Cancelled' },
      lost: { className: 'bg-orange-100 text-orange-800 border-orange-300', icon: XCircle, label: 'Lost' },
    };

    const config = statusConfig[status as keyof typeof statusConfig] || {
      className: 'bg-gray-100 text-gray-800',
      icon: Clock,
      label: status
    };

    const Icon = config.icon;

    return (
      <Badge className={config.className} variant="outline">
        <Icon className="h-3 w-3 mr-1" />
        {config.label}
      </Badge>
    );
  };

  // Payment status badge
  const getPaymentBadge = (status: string) => {
    const config = {
      pending: { className: 'bg-yellow-100 text-yellow-800', label: 'Pending' },
      partial: { className: 'bg-blue-100 text-blue-800', label: 'Partial' },
      paid: { className: 'bg-green-100 text-green-800', label: 'Paid' },
      refunded: { className: 'bg-gray-100 text-gray-800', label: 'Refunded' },
    };

    const badgeConfig = config[status as keyof typeof config] || {
      className: 'bg-gray-100 text-gray-800',
      label: status
    };

    return (
      <Badge className={badgeConfig.className} variant="outline">
        {badgeConfig.label}
      </Badge>
    );
  };

  // Computed filtered bookings
  const filteredBookings = bookings.filter((booking) => {
    const matchesSearch =
      !searchTerm ||
      booking.guest?.first_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      booking.guest?.last_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      booking.property?.title?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      booking.confirmation_code?.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesStatus = statusFilter === 'all' || booking.status === statusFilter;
    const matchesPayment = paymentFilter === 'all' || booking.payment_status === paymentFilter;

    return matchesSearch && matchesStatus && matchesPayment;
  });

  const sortedBookings = useMemo(
    () =>
      sortCollection(filteredBookings, sortState, {
        guest: {
          accessor: (booking) => `${booking.guest?.first_name || ''} ${booking.guest?.last_name || ''}`.trim(),
          compare: compareHumanName,
        },
        property: (booking) => booking.property?.title || '',
        dates: (booking) => new Date(booking.check_in_date).getTime(),
        status: (booking) => booking.status,
        payment: (booking) => booking.payment_status,
        total: (booking) => booking.total_price ?? null,
        platform: (booking) => booking.platform || '',
      }),
    [filteredBookings, sortState]
  );

  const toggleSort = (key: BookingSortKey) => {
    setSortState((current) => ({
      key,
      direction: current.key === key && current.direction === 'asc' ? 'desc' : 'asc',
    }));
  };

  const handleExport = () => {
    try {
      const csv = convertToCSV(filteredBookings);
      const filename = generateTimestamp('bookings');
      downloadCSV(csv, filename);
      toast.success(`Exported ${filteredBookings.length} bookings to ${filename}`);
    } catch (error: any) {
      toast.error(`Failed to export bookings: ${error.message}`);
    }
  };

  const handleImport = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const content = e.target?.result as string;
        const importedBookings = parseCSV<Booking>(content);

        // Validate required fields
        const validBookings = importedBookings.filter(booking =>
          booking.check_in_date && booking.check_out_date && booking.property_id
        );

        if (validBookings.length === 0) {
          toast.error('No valid bookings found. CSV must include check_in_date, check_out_date, and property_id columns.');
          return;
        }

        // Import each booking
        let successCount = 0;
        let errorCount = 0;

        for (const bookingData of validBookings) {
          try {
            await createBooking({
              guest_id: bookingData.guest_id || undefined,
              property_id: bookingData.property_id,
              inquiry_id: bookingData.inquiry_id || undefined,
              check_in_date: bookingData.check_in_date,
              check_out_date: bookingData.check_out_date,
              guests_adults: bookingData.guests_adults || 2,
              guests_children: bookingData.guests_children || 0,
              guests_pets: bookingData.guests_pets || 0,
              base_price: bookingData.base_price || undefined,
              nightly_rate: bookingData.nightly_rate || undefined,
              cleaning_fee: bookingData.cleaning_fee || undefined,
              taxes: bookingData.taxes || undefined,
              total_price: bookingData.total_price || undefined,
              currency: bookingData.currency || 'CAD',
              payment_status: bookingData.payment_status || 'pending',
              payment_method: bookingData.payment_method || undefined,
              payment_date: bookingData.payment_date || undefined,
              deposit_amount: bookingData.deposit_amount || undefined,
              deposit_paid: bookingData.deposit_paid || false,
              payout_amount: bookingData.payout_amount || undefined,
              status: bookingData.status || 'tentative',
              confirmation_code: bookingData.confirmation_code || undefined,
              platform: bookingData.platform || undefined,
              is_cancelled: bookingData.is_cancelled || false,
              cancellation_date: bookingData.cancellation_date || undefined,
              cancellation_reason: bookingData.cancellation_reason || undefined,
              refund_amount: bookingData.refund_amount || undefined,
              special_requests: bookingData.special_requests || undefined,
              reason_lost: bookingData.reason_lost || undefined,
              actual_check_in: bookingData.actual_check_in || undefined,
              actual_check_out: bookingData.actual_check_out || undefined,
              guest_rating: bookingData.guest_rating || undefined,
              guest_review: bookingData.guest_review || undefined,
            });
            successCount++;
          } catch (error: any) {
            errorCount++;
            console.error('Error importing booking:', error);
          }
        }

        toast.success(`Successfully imported ${successCount} bookings${errorCount > 0 ? ` (${errorCount} failed)` : ''}`);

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

  const handleDelete = async (booking: any) => {
    if (booking.managed_by_hostaway) {
      toast.info('This booking is managed in Hostaway. Update or cancel it there; RestNest will synchronize the change.');
      return;
    }
    if (!window.confirm(`Are you sure you want to delete this booking? This action cannot be undone.`)) {
      return;
    }

    try {
      await deleteBooking(booking.id);
      toast.success('Booking deleted successfully.');
    } catch (error: any) {
      toast.error(`Failed to delete booking: ${error.message}`);
    }
  };

  // Show details if active
  if (viewingBooking) {
    return (
      <BookingDetails
        booking={viewingBooking}
        onClose={() => setViewingBooking(null)}
        onEdit={() => {
          if (viewingBooking.managed_by_hostaway) {
            toast.info('This booking is managed in Hostaway. Edit it there and RestNest will synchronize the change.');
            return;
          }
          setSelectedBooking(viewingBooking);
          setViewingBooking(null);
          setShowForm(true);
        }}
        onDelete={async () => {
          await handleDelete(viewingBooking);
          setViewingBooking(null);
        }}
      />
    );
  }

  // Show form if active
  if (showForm) {
    return (
      <BookingForm
        booking={selectedBooking}
        onClose={() => {
          setShowForm(false);
          setSelectedBooking(null);
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <Card className="restnest-card">
        <div className="p-8">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h1 className="text-3xl font-light text-gray-900 mb-2">Bookings</h1>
              <p className="text-gray-600">
                Manage reservations, payments, and check-ins
              </p>
            </div>
            <div className="flex gap-3">
              <Button
                onClick={() => { setSelectedBooking(null); setShowForm(true); }}
                className="restnest-button"
              >
                <Plus className="h-4 w-4 mr-2" />
                Add Booking
              </Button>
              <Button
                variant="outline"
                onClick={handleExport}
                disabled={filteredBookings.length === 0}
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
                placeholder="Search by guest name, property, or confirmation code..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10 h-12"
              />
            </div>

            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-full md:w-40">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Status</SelectItem>
                <SelectItem value="tentative">Tentative</SelectItem>
                <SelectItem value="confirmed">Confirmed</SelectItem>
                <SelectItem value="checked_in">Checked In</SelectItem>
                <SelectItem value="checked_out">Checked Out</SelectItem>
                <SelectItem value="cancelled">Cancelled</SelectItem>
                <SelectItem value="lost">Lost</SelectItem>
              </SelectContent>
            </Select>

            <Select value={paymentFilter} onValueChange={setPaymentFilter}>
              <SelectTrigger className="w-full md:w-40">
                <SelectValue placeholder="Payment" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Payments</SelectItem>
                <SelectItem value="pending">Pending</SelectItem>
                <SelectItem value="partial">Partial</SelectItem>
                <SelectItem value="paid">Paid</SelectItem>
                <SelectItem value="refunded">Refunded</SelectItem>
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
            <span className="text-gray-600">Loading bookings...</span>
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

      {/* Bookings List */}
      {!loading && !error && (
        <>
          {filteredBookings.length === 0 ? (
            <Card>
              <div className="p-12 text-center">
                <Calendar className="h-16 w-16 mx-auto text-gray-300 mb-4" />
                <h3 className="text-lg font-medium text-gray-900 mb-2">No bookings found</h3>
                <p className="text-gray-600 mb-6">
                  {searchTerm || statusFilter !== 'all' || paymentFilter !== 'all'
                    ? 'Try adjusting your filters.'
                    : 'Get started by adding your first booking.'}
                </p>
                <Button onClick={() => { setSelectedBooking(null); setShowForm(true); }}>
                  <Plus className="h-4 w-4 mr-2" />
                  Add First Booking
                </Button>
              </div>
            </Card>
          ) : (
            <Card>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <SortableTableHead active={sortState.key === 'guest'} direction={sortState.direction} onClick={() => toggleSort('guest')}>Guest</SortableTableHead>
                      <SortableTableHead active={sortState.key === 'property'} direction={sortState.direction} onClick={() => toggleSort('property')}>Property</SortableTableHead>
                      <SortableTableHead active={sortState.key === 'dates'} direction={sortState.direction} onClick={() => toggleSort('dates')}>Dates</SortableTableHead>
                      <SortableTableHead active={sortState.key === 'status'} direction={sortState.direction} onClick={() => toggleSort('status')}>Status</SortableTableHead>
                      <SortableTableHead active={sortState.key === 'payment'} direction={sortState.direction} onClick={() => toggleSort('payment')}>Payment</SortableTableHead>
                      <SortableTableHead active={sortState.key === 'total'} direction={sortState.direction} onClick={() => toggleSort('total')}>Total</SortableTableHead>
                      <SortableTableHead active={sortState.key === 'platform'} direction={sortState.direction} onClick={() => toggleSort('platform')}>Platform</SortableTableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {sortedBookings.map((booking) => (
                      <TableRow key={booking.id}>
                        <TableCell>
                          {booking.guest ? (
                            <div>
                              <div className="font-medium">{booking.guest.first_name} {booking.guest.last_name}</div>
                              <div className="text-sm text-gray-500">{booking.guest.email}</div>
                            </div>
                          ) : (
                            <span className="text-gray-400">No guest</span>
                          )}
                        </TableCell>
                        <TableCell>
                          {booking.property ? (
                            <div className="font-medium">{booking.property.title}</div>
                          ) : (
                            <span className="text-gray-400">No property</span>
                          )}
                          <div className="text-sm text-gray-500">
                            {booking.guests_adults + (booking.guests_children || 0)} guests • {booking.nights} nights
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="text-sm">
                            <div className="flex items-center gap-1">
                              <Calendar className="h-3 w-3 text-gray-400" />
                              {new Date(booking.check_in_date).toLocaleDateString()}
                            </div>
                            <div className="flex items-center gap-1 text-gray-500">
                              <Calendar className="h-3 w-3 text-gray-400" />
                              {new Date(booking.check_out_date).toLocaleDateString()}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>{getStatusBadge(booking.status)}</TableCell>
                        <TableCell>{getPaymentBadge(booking.payment_status)}</TableCell>
                        <TableCell>
                          {booking.total_price ? (
                            <div className="flex items-center gap-1 text-sm font-medium">
                              <DollarSign className="h-3 w-3 text-gray-400" />
                              {booking.total_price.toFixed(2)} {booking.currency}
                            </div>
                          ) : (
                            <span className="text-gray-400 text-sm">—</span>
                          )}
                        </TableCell>
                        <TableCell>
                          {booking.platform ? (
                            <Badge variant="secondary" className="capitalize text-xs">
                              {booking.platform.replace('_', ' ')}
                            </Badge>
                          ) : (
                            <span className="text-gray-400 text-sm">—</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex justify-end gap-2">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setViewingBooking(booking)}
                              title="View Details"
                            >
                              <Eye className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                if (booking.managed_by_hostaway) { toast.info('This booking is managed in Hostaway.'); return; }
                                setSelectedBooking(booking); setShowForm(true);
                              }}
                              title={booking.managed_by_hostaway ? 'Managed in Hostaway' : 'Edit'}
                              disabled={booking.managed_by_hostaway}
                            >
                              <Edit className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleDelete(booking)}
                              title={booking.managed_by_hostaway ? 'Managed in Hostaway' : 'Delete'}
                              disabled={booking.managed_by_hostaway}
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

export default BookingsManager;
