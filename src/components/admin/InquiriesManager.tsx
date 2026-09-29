import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Search, Calendar, Mail, Phone, Users, MapPin, MessageSquare, Eye, Clock, CircleCheck as CheckCircle2, Loader as Loader2, Trash2, X } from 'lucide-react';
import { useInquiries } from '@/hooks/useInquiries';
import { supabase, Inquiry } from '@/lib/supabase';
import { useToast } from '@/hooks/use-toast';

export function InquiriesManager() {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [activeTab, setActiveTab] = useState('bookings');
  const [selectedInquiry, setSelectedInquiry] = useState<Inquiry | null>(null);
  const [showViewDialog, setShowViewDialog] = useState(false);
  const { inquiries, loading, error, refetch } = useInquiries();

  // Reset filters when switching tabs
  const handleTabChange = (value: string) => {
    setActiveTab(value);
    setSearchTerm('');
    setStatusFilter('all');
  };

  const filteredInquiries = inquiries.filter(inquiry => {
    const matchesSearch = inquiry.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         inquiry.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         (inquiry.type === 'booking' && inquiry.properties?.title.toLowerCase().includes(searchTerm.toLowerCase())) ||
                         (inquiry.type === 'contact' && inquiry.subject?.toLowerCase().includes(searchTerm.toLowerCase()));

    const matchesStatus = statusFilter === 'all' || inquiry.status === statusFilter;
    const matchesType = activeTab === 'bookings' ? inquiry.type === 'booking' : inquiry.type === 'contact';

    return matchesSearch && matchesStatus && matchesType;
  });

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'new':
        return <Badge className="bg-blue-100 text-blue-800">New</Badge>;
      case 'responded':
        return <Badge className="bg-yellow-100 text-yellow-800">Responded</Badge>;
      case 'confirmed':
        return <Badge className="bg-green-100 text-green-800">Confirmed</Badge>;
      case 'closed':
        return <Badge className="bg-gray-100 text-gray-800">Closed</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  const getTypeBadge = (type: string) => {
    return type === 'booking' ? (
      <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-200">
        Booking
      </Badge>
    ) : (
      <Badge variant="outline" className="bg-gray-50 text-gray-700 border-gray-200">
        Contact
      </Badge>
    );
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const calculateStay = (checkIn: string, checkOut: string) => {
    const start = new Date(checkIn);
    const end = new Date(checkOut);
    const nights = Math.max(1, Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)));
    return `${nights} night${nights !== 1 ? 's' : ''}`;
  };

  const { toast } = useToast();

  const handleMarkClosed = async (inquiry: Inquiry) => {
    try {
      const { error } = await supabase
        .from('inquiries')
        .update({ status: 'closed' })
        .eq('id', inquiry.id);

      if (error) throw error;

      toast({
        title: 'Success',
        description: 'Inquiry marked as closed.',
      });
      refetch();
    } catch (error: any) {
      toast({
        title: 'Error',
        description: `Error updating inquiry: ${error.message}`,
        variant: 'destructive',
      });
      console.error('Update error:', error);
    }
  };

  const handleDelete = async (inquiry: Inquiry) => {
    if (!window.confirm(`Are you sure you want to delete this inquiry from ${inquiry.name}? This action cannot be undone.`)) {
      return;
    }

    try {
      const { error } = await supabase
        .from('inquiries')
        .delete()
        .eq('id', inquiry.id);

      if (error) throw error;

      toast({
        title: 'Success',
        description: `Inquiry from ${inquiry.name} has been deleted.`,
      });
      refetch();
    } catch (error: any) {
      toast({
        title: 'Error',
        description: `Error deleting inquiry: ${error.message}`,
        variant: 'destructive',
      });
      console.error('Delete error:', error);
    }
  };

  const handleViewInquiry = (inquiry: Inquiry) => {
    setSelectedInquiry(inquiry);
    setShowViewDialog(true);
  };

  const bookingInquiries = inquiries.filter(i => i.type === 'booking');
  const contactInquiries = inquiries.filter(i => i.type === 'contact');

  // Group bookings by property
  const bookingsByProperty = bookingInquiries.reduce((acc, inquiry) => {
    const propertyTitle = inquiry.properties?.title || 'Unknown Property';
    if (!acc[propertyTitle]) {
      acc[propertyTitle] = [];
    }
    acc[propertyTitle].push(inquiry);
    return acc;
  }, {} as Record<string, typeof bookingInquiries>);

  const bookingStats = [
    { label: 'Total Bookings', value: bookingInquiries.length, color: 'text-gray-600' },
    { label: 'New', value: bookingInquiries.filter(i => i.status === 'new').length, color: 'text-blue-600' },
    { label: 'Responded', value: bookingInquiries.filter(i => i.status === 'responded').length, color: 'text-yellow-600' },
    { label: 'Confirmed', value: bookingInquiries.filter(i => i.status === 'confirmed').length, color: 'text-green-600' },
  ];

  const contactStats = [
    { label: 'Total Contacts', value: contactInquiries.length, color: 'text-gray-600' },
    { label: 'New', value: contactInquiries.filter(i => i.status === 'new').length, color: 'text-blue-600' },
    { label: 'Responded', value: contactInquiries.filter(i => i.status === 'responded').length, color: 'text-yellow-600' },
    { label: 'Closed', value: contactInquiries.filter(i => i.status === 'closed').length, color: 'text-gray-600' },
  ];

  const currentStats = activeTab === 'bookings' ? bookingStats : contactStats;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-gray-900">Inquiries</h1>
        <p className="mt-2 text-gray-600">Manage booking inquiries and contact form submissions</p>
      </div>

      {loading && (
        <div className="flex items-center justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin mr-2" />
          <span>Loading inquiries...</span>
        </div>
      )}

      {error && (
        <Card>
          <CardContent className="p-6">
            <p className="text-red-600">Error: {error}</p>
          </CardContent>
        </Card>
      )}

      {/* Tabs */}
      {!loading && !error && (
        <Tabs value={activeTab} onValueChange={handleTabChange} className="space-y-6">
          <Card>
            <CardContent className="p-6">
              <TabsList className="grid w-full grid-cols-2 h-auto bg-gray-100 p-1">
                <TabsTrigger
                  value="bookings"
                  className="relative data-[state=active]:bg-white data-[state=active]:shadow-sm py-3 px-6 transition-all"
                >
                  <div className="flex items-center gap-2">
                    <Calendar className="h-4 w-4" />
                    <span className="font-medium">Bookings</span>
                    {bookingInquiries.filter(i => i.status === 'new').length > 0 && (
                      <Badge className="ml-1 bg-amber-500 text-white text-xs h-5 w-5 p-0 flex items-center justify-center rounded-full">
                        {bookingInquiries.filter(i => i.status === 'new').length}
                      </Badge>
                    )}
                  </div>
                </TabsTrigger>
                <TabsTrigger
                  value="contact"
                  className="relative data-[state=active]:bg-white data-[state=active]:shadow-sm py-3 px-6 transition-all"
                >
                  <div className="flex items-center gap-2">
                    <MessageSquare className="h-4 w-4" />
                    <span className="font-medium">Contact</span>
                    {contactInquiries.filter(i => i.status === 'new').length > 0 && (
                      <Badge className="ml-1 bg-blue-500 text-white text-xs h-5 w-5 p-0 flex items-center justify-center rounded-full">
                        {contactInquiries.filter(i => i.status === 'new').length}
                      </Badge>
                    )}
                  </div>
                </TabsTrigger>
              </TabsList>
            </CardContent>
          </Card>

          <TabsContent value={activeTab} className="space-y-6">
            {/* Stats */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              {currentStats.map((stat) => (
                <Card key={stat.label}>
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-medium text-gray-600">{stat.label}</p>
                        <p className={`text-2xl font-bold ${stat.color}`}>{stat.value}</p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>

            {/* Bookings by Property - Only show in bookings tab */}
            {activeTab === 'bookings' && Object.keys(bookingsByProperty).length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <MapPin className="h-5 w-5 text-amber-600" />
                    Bookings by Property
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {Object.entries(bookingsByProperty).map(([propertyTitle, bookings]) => (
                      <Card key={propertyTitle} className="border-l-4 border-l-amber-500">
                        <CardContent className="p-4">
                          <h4 className="font-semibold text-gray-900 mb-3">{propertyTitle}</h4>
                          <div className="space-y-2">
                            <div className="flex justify-between text-sm">
                              <span className="text-gray-600">Total:</span>
                              <span className="font-semibold">{bookings.length}</span>
                            </div>
                            <div className="flex justify-between text-sm">
                              <span className="text-gray-600">New:</span>
                              <span className="font-semibold text-blue-600">
                                {bookings.filter(b => b.status === 'new').length}
                              </span>
                            </div>
                            <div className="flex justify-between text-sm">
                              <span className="text-gray-600">Responded:</span>
                              <span className="font-semibold text-yellow-600">
                                {bookings.filter(b => b.status === 'responded').length}
                              </span>
                            </div>
                            <div className="flex justify-between text-sm">
                              <span className="text-gray-600">Confirmed:</span>
                              <span className="font-semibold text-green-600">
                                {bookings.filter(b => b.status === 'confirmed').length}
                              </span>
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Filters */}
            <Card>
              <CardContent className="p-6">
                <div className="flex gap-4 flex-wrap">
                  <div className="flex-1 min-w-64">
                    <div className="relative">
                      <Search className="absolute left-3 top-3 h-4 w-4 text-gray-400" />
                      <Input
                        placeholder={`Search ${activeTab}...`}
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="pl-10"
                      />
                    </div>
                  </div>
                  <Select value={statusFilter} onValueChange={setStatusFilter}>
                    <SelectTrigger className="w-40">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Status</SelectItem>
                      <SelectItem value="new">New</SelectItem>
                      <SelectItem value="responded">Responded</SelectItem>
                      {activeTab === 'bookings' && <SelectItem value="confirmed">Confirmed</SelectItem>}
                      <SelectItem value="closed">Closed</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </CardContent>
            </Card>

            {/* Inquiries List */}
            <div className="space-y-4">
              {filteredInquiries.map((inquiry) => (
          <Card key={inquiry.id} className="hover:shadow-md transition-shadow">
            <CardContent className="p-6">
              <div className="flex justify-between items-start mb-4">
                <div className="flex items-center gap-3">
                  {getStatusBadge(inquiry.status)}
                  <div className="flex items-center text-sm text-gray-500">
                    <Clock className="h-4 w-4 mr-1" />
                    {formatDate(inquiry.created_at)}
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={() => handleViewInquiry(inquiry)}>
                    <Eye className="h-4 w-4 mr-1" />
                    View
                  </Button>
                  {inquiry.status !== 'closed' && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleMarkClosed(inquiry)}
                    >
                      <CheckCircle2 className="h-4 w-4 mr-1" />
                      Mark Closed
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleDelete(inquiry)}
                    className="text-red-600 hover:text-red-700"
                  >
                    <Trash2 className="h-4 w-4 mr-1" />
                    Delete
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Contact Info */}
                <div>
                  <h3 className="font-semibold text-gray-900 mb-2">Contact Information</h3>
                  <div className="space-y-2 text-sm">
                    <div className="flex items-center">
                      <MessageSquare className="h-4 w-4 mr-2 text-gray-400" />
                      <span className="font-medium">{inquiry.name}</span>
                    </div>
                    <div className="flex items-center">
                      <Mail className="h-4 w-4 mr-2 text-gray-400" />
                      <span>{inquiry.email}</span>
                    </div>
                    {inquiry.type === 'booking' && (
                      <div className="flex items-center">
                        <Phone className="h-4 w-4 mr-2 text-gray-400" />
                        <span>{inquiry.phone}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Inquiry Details */}
                <div>
                  <h3 className="font-semibold text-gray-900 mb-2">
                    {inquiry.type === 'booking' ? 'Booking Details' : 'Message Details'}
                  </h3>
                  <div className="space-y-2 text-sm">
                    {inquiry.type === 'booking' ? (
                      <>
                        <div className="flex items-center">
                          <MapPin className="h-4 w-4 mr-2 text-gray-400" />
                          <span>{inquiry.properties?.title || 'N/A'}</span>
                        </div>
                        <div className="flex items-center">
                          <Calendar className="h-4 w-4 mr-2 text-gray-400" />
                          <span>
                            {inquiry.check_in_date && inquiry.check_out_date ? 
                              `${new Date(inquiry.check_in_date).toLocaleDateString()} - ${new Date(inquiry.check_out_date).toLocaleDateString()}` :
                              'Dates not specified'}
                          </span>
                        </div>
                        <div className="flex items-center">
                          <Clock className="h-4 w-4 mr-2 text-gray-400" />
                          <span>
                            {inquiry.check_in_date && inquiry.check_out_date ? 
                              calculateStay(inquiry.check_in_date, inquiry.check_out_date) :
                              'Duration not specified'}
                          </span>
                        </div>
                        <div className="flex items-center">
                          <Users className="h-4 w-4 mr-2 text-gray-400" />
                          <span>{inquiry.guests} guests</span>
                        </div>
                      </>
                    ) : (
                      <div>
                        <div className="font-medium mb-1">{inquiry.subject || 'No subject'}</div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Message */}
                <div>
                  <h3 className="font-semibold text-gray-900 mb-2">Message</h3>
                  <div className="text-sm text-gray-600 bg-gray-50 p-3 rounded-lg">
                    {inquiry.message ? (
                      <p>{inquiry.message}</p>
                    ) : (
                      <p className="italic text-gray-400">No message provided</p>
                    )}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
              ))}
            </div>

            {filteredInquiries.length === 0 && (
              <Card>
                <CardContent className="p-12 text-center">
                  <MessageSquare className="h-16 w-16 mx-auto text-gray-300 mb-4" />
                  <h3 className="text-lg font-medium text-gray-900 mb-2">
                    No {activeTab === 'bookings' ? 'booking' : 'contact'} inquiries found
                  </h3>
                  <p className="text-gray-600 mb-4">
                    {searchTerm || statusFilter !== 'all'
                      ? 'Try adjusting your filters to see more results.'
                      : `New ${activeTab} will appear here when submitted.`}
                  </p>
                </CardContent>
              </Card>
            )}
          </TabsContent>
        </Tabs>
      )}

      {/* View Inquiry Dialog */}
      <Dialog open={showViewDialog} onOpenChange={setShowViewDialog}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between">
              <span>Inquiry Details</span>
              <Button variant="ghost" size="sm" onClick={() => setShowViewDialog(false)}>
                <X className="h-4 w-4" />
              </Button>
            </DialogTitle>
          </DialogHeader>

          {selectedInquiry && (
            <div className="space-y-6">
              {/* Status and Type */}
              <div className="flex items-center gap-3">
                {getStatusBadge(selectedInquiry.status)}
                {getTypeBadge(selectedInquiry.type)}
                <div className="flex items-center text-sm text-gray-500">
                  <Clock className="h-4 w-4 mr-1" />
                  {formatDate(selectedInquiry.created_at)}
                </div>
              </div>

              {/* Contact Information */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-lg">Contact Information</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex items-center">
                    <MessageSquare className="h-5 w-5 mr-3 text-gray-400" />
                    <div>
                      <div className="text-sm text-gray-500">Name</div>
                      <div className="font-medium">{selectedInquiry.name}</div>
                    </div>
                  </div>
                  <div className="flex items-center">
                    <Mail className="h-5 w-5 mr-3 text-gray-400" />
                    <div>
                      <div className="text-sm text-gray-500">Email</div>
                      <div className="font-medium">{selectedInquiry.email}</div>
                    </div>
                  </div>
                  {selectedInquiry.type === 'booking' && selectedInquiry.phone && (
                    <div className="flex items-center">
                      <Phone className="h-5 w-5 mr-3 text-gray-400" />
                      <div>
                        <div className="text-sm text-gray-500">Phone</div>
                        <div className="font-medium">{selectedInquiry.phone}</div>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Booking/Contact Details */}
              {selectedInquiry.type === 'booking' ? (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-lg">Booking Details</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="flex items-center">
                      <MapPin className="h-5 w-5 mr-3 text-gray-400" />
                      <div>
                        <div className="text-sm text-gray-500">Property</div>
                        <div className="font-medium">{selectedInquiry.properties?.title || 'N/A'}</div>
                      </div>
                    </div>
                    <div className="flex items-center">
                      <Calendar className="h-5 w-5 mr-3 text-gray-400" />
                      <div>
                        <div className="text-sm text-gray-500">Check-in / Check-out</div>
                        <div className="font-medium">
                          {selectedInquiry.check_in_date && selectedInquiry.check_out_date ?
                            `${new Date(selectedInquiry.check_in_date).toLocaleDateString()} - ${new Date(selectedInquiry.check_out_date).toLocaleDateString()}` :
                            'Dates not specified'}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center">
                      <Clock className="h-5 w-5 mr-3 text-gray-400" />
                      <div>
                        <div className="text-sm text-gray-500">Duration</div>
                        <div className="font-medium">
                          {selectedInquiry.check_in_date && selectedInquiry.check_out_date ?
                            calculateStay(selectedInquiry.check_in_date, selectedInquiry.check_out_date) :
                            'Duration not specified'}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center">
                      <Users className="h-5 w-5 mr-3 text-gray-400" />
                      <div>
                        <div className="text-sm text-gray-500">Guests</div>
                        <div className="font-medium">{selectedInquiry.guests} guests</div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ) : (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-lg">Subject</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="font-medium">{selectedInquiry.subject || 'No subject'}</div>
                  </CardContent>
                </Card>
              )}

              {/* Message */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-lg">Message</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-gray-700 whitespace-pre-wrap">
                    {selectedInquiry.message || 'No message provided'}
                  </div>
                </CardContent>
              </Card>

              {/* Action Buttons */}
              <div className="flex gap-2 pt-4">
                {selectedInquiry.status !== 'closed' && (
                  <Button
                    onClick={() => {
                      handleMarkClosed(selectedInquiry);
                      setShowViewDialog(false);
                    }}
                  >
                    <CheckCircle2 className="h-4 w-4 mr-2" />
                    Mark as Closed
                  </Button>
                )}
                <Button
                  variant="destructive"
                  onClick={() => {
                    handleDelete(selectedInquiry);
                    setShowViewDialog(false);
                  }}
                >
                  <Trash2 className="h-4 w-4 mr-2" />
                  Delete Inquiry
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}