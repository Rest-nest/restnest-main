import { useMemo, useState } from 'react';
import { Card } from '../ui/card';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Input } from '../ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Label } from '../ui/label';
import { SortableTableHead } from '../ui/sortable-table-head';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../ui/table';
import { Target, Mail, Calendar, Bed, Users, DollarSign, CheckCircle, X, MapPin, Edit, ChevronLeft, ChevronRight, Filter, Search, Download } from 'lucide-react';
import { compareHumanName, sortCollection, type SortState } from '../../lib/sortUtils';
import { useGuestInterests } from '../../hooks/useGuestInterests';
import { useProperties } from '../../hooks/useProperties';
import { toast } from 'sonner';
import type { Property } from '../../lib/supabase';
import { GuestInterestForm } from './GuestInterestForm';
import { convertToCSV, downloadCSV, generateTimestamp } from '../../lib/csvUtils';

interface MatchResult {
  interest: any;
  property: Property;
  score: number;
  matchPercentage: number;
  matchedFields: string[];
}

export function ReEngagementDashboard() {
  type MatchSortKey = 'guest' | 'property' | 'requirements' | 'score' | 'dates';
  const [selectedPropertyId, setSelectedPropertyId] = useState<string | null>(null);
  const [editingInterest, setEditingInterest] = useState<any | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [guestNameFilter, setGuestNameFilter] = useState<string>('all');
  const [matchQualityFilter, setMatchQualityFilter] = useState<string>('all');
  const [budgetFilter, setBudgetFilter] = useState<string>('');
  const [cityFilter, setCityFilter] = useState<string>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [sortState, setSortState] = useState<SortState<MatchSortKey>>({ key: 'score', direction: 'desc' });
  const { interests, loading: loadingInterests } = useGuestInterests();
  const { properties, loading: loadingProperties } = useProperties();

  // Calculate matching score between guest interest and property
  const calculateMatchScore = (interest: any, property: Property): MatchResult => {
    let score = 0;
    const maxScore = 100;
    const matchedFields: string[] = [];

    // City match (40 points) - most important
    const propertyCity = property.location || '';
    if (propertyCity.toLowerCase().includes(interest.desired_city.toLowerCase()) ||
        interest.desired_city.toLowerCase().includes(propertyCity.toLowerCase())) {
      score += 40;
      matchedFields.push('Location');
    }

    // Bedrooms match (20 points)
    if (property.bedrooms >= interest.min_bedrooms) {
      score += 20;
      matchedFields.push('Bedrooms');
    }

    // Amenities match (25 points - 5 points each)
    if (interest.desired_amenities && interest.desired_amenities.length > 0) {
      const propertyAmenities = property.amenities || [];
      const matchingAmenities = interest.desired_amenities.filter((amenity: string) =>
        propertyAmenities.some((pa) => pa.toLowerCase().includes(amenity.toLowerCase()))
      );
      const amenityPoints = Math.min(matchingAmenities.length * 5, 25);
      score += amenityPoints;
      if (amenityPoints > 0) {
        matchedFields.push(`${matchingAmenities.length} amenities`);
      }
    } else {
      // No specific amenities requested, give partial credit
      score += 10;
    }

    // Budget match (15 points)
    if (interest.budget_range != null && property.price_per_night) {
      // Property nightly rate is within budget
      if (property.price_per_night <= interest.budget_range) {
        score += 15;
        matchedFields.push('Budget');
      } else if (property.price_per_night <= interest.budget_range * 1.2) {
        // Within 20% over budget - partial match
        score += 7;
        matchedFields.push('Budget (close)');
      }
    } else {
      score += 7; // Partial credit if no budget specified
    }

    return {
      interest,
      property,
      score,
      matchPercentage: Math.round((score / maxScore) * 100),
      matchedFields
    };
  };

  // Get all active interests and match them to properties
  const matches: MatchResult[] = useMemo(() => {
    if (!interests.length || !properties.length) return [];

    const activeInterests = interests.filter(i => i.status === 'active');
    const allMatches: MatchResult[] = [];

    activeInterests.forEach(interest => {
      properties.forEach(property => {
        // Only match published properties
        if (property.status !== 'Published') return;

        const match = calculateMatchScore(interest, property);

        // Only show matches with 50%+ score
        if (match.score >= 50) {
          allMatches.push(match);
        }
      });
    });

    // Sort by match percentage descending
    return allMatches.sort((a, b) => b.matchPercentage - a.matchPercentage);
  }, [interests, properties]);

  // Get unique properties that have matches
  const propertiesWithMatches = useMemo(() => {
    const propertyIds = [...new Set(matches.map(m => m.property.id))];
    return properties.filter(p => propertyIds.includes(p.id));
  }, [matches, properties]);

  // Get unique cities for filter
  const uniqueCities = useMemo(() => {
    const cities = [...new Set(interests.map(i => i.desired_city).filter(Boolean))];
    return cities.sort();
  }, [interests]);

  // Get unique guests for filter
  const uniqueGuests = useMemo(() => {
    const guestMap = new Map<string, { id: string; name: string; email?: string }>();
    matches.forEach(m => {
      if (m.interest.guest) {
        const guest = m.interest.guest;
        const name = `${guest.first_name} ${guest.last_name}`;
        if (!guestMap.has(guest.id)) {
          guestMap.set(guest.id, { id: guest.id, name, email: guest.email });
        }
      }
    });
    return Array.from(guestMap.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [matches]);

  // Apply all filters
  const filteredMatches = useMemo(() => {
    let filtered = matches;

    // Property filter
    if (selectedPropertyId) {
      filtered = filtered.filter(m => m.property.id === selectedPropertyId);
    }

    // Search filter
    if (searchTerm) {
      const searchLower = searchTerm.toLowerCase();
      filtered = filtered.filter(m =>
        m.interest.guest?.first_name?.toLowerCase().includes(searchLower) ||
        m.interest.guest?.last_name?.toLowerCase().includes(searchLower) ||
        m.interest.guest?.email?.toLowerCase().includes(searchLower) ||
        m.property.title?.toLowerCase().includes(searchLower) ||
        m.property.location?.toLowerCase().includes(searchLower) ||
        m.interest.desired_city?.toLowerCase().includes(searchLower)
      );
    }

    // Match quality filter
    if (matchQualityFilter !== 'all') {
      if (matchQualityFilter === 'high') {
        filtered = filtered.filter(m => m.matchPercentage >= 80);
      } else if (matchQualityFilter === 'medium') {
        filtered = filtered.filter(m => m.matchPercentage >= 60 && m.matchPercentage < 80);
      } else if (matchQualityFilter === 'low') {
        filtered = filtered.filter(m => m.matchPercentage < 60);
      }
    }

    // Budget filter
    if (budgetFilter) {
      const budgetNum = parseFloat(budgetFilter);
      if (!isNaN(budgetNum)) {
        filtered = filtered.filter(m => m.interest.budget_range != null && m.interest.budget_range >= budgetNum);
      }
    }

    // City filter
    if (cityFilter !== 'all') {
      filtered = filtered.filter(m =>
        m.interest.desired_city.toLowerCase().includes(cityFilter.toLowerCase())
      );
    }

    // Guest name filter
    if (guestNameFilter !== 'all') {
      filtered = filtered.filter(m => m.interest.guest?.id === guestNameFilter);
    }

    return filtered;
  }, [matches, selectedPropertyId, searchTerm, matchQualityFilter, budgetFilter, cityFilter, guestNameFilter]);

  const sortedMatches = useMemo(
    () =>
      sortCollection(filteredMatches, sortState, {
        guest: {
          accessor: (match) => match.interest.guest ? `${match.interest.guest.first_name} ${match.interest.guest.last_name}` : '',
          compare: compareHumanName,
        },
        property: (match) => match.property.title,
        requirements: (match) => `${match.interest.desired_city} ${match.interest.min_bedrooms} ${match.interest.num_guests}`,
        score: (match) => match.matchPercentage,
        dates: (match) => match.interest.flexible_dates ? Number.MAX_SAFE_INTEGER : (match.interest.date_range_start ? new Date(match.interest.date_range_start).getTime() : null),
      }),
    [filteredMatches, sortState]
  );

  // Pagination
  const totalPages = Math.ceil(filteredMatches.length / itemsPerPage);
  const paginatedMatches = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    return sortedMatches.slice(startIndex, endIndex);
  }, [sortedMatches, currentPage, itemsPerPage]);

  // Reset to page 1 when filters change
  useMemo(() => {
    setCurrentPage(1);
  }, [selectedPropertyId, searchTerm, matchQualityFilter, budgetFilter, cityFilter, guestNameFilter]);

  const toggleSort = (key: MatchSortKey) => {
    setSortState((current) => ({
      key,
      direction: current.key === key && current.direction === 'asc' ? 'desc' : 'asc',
    }));
  };

  const handleSendEmail = (match: MatchResult) => {
    const guest = match.interest.guest;
    if (!guest?.email) {
      toast.error('Guest email not found');
      return;
    }

    // In a real app, this would open an email client or integrate with an email service
    const subject = encodeURIComponent(`New Property Match: ${match.property.title}`);
    const body = encodeURIComponent(
      `Hi ${guest.first_name},\n\n` +
      `We found a new property that matches your requirements!\n\n` +
      `Property: ${match.property.title}\n` +
      `Location: ${match.property.location}\n` +
      `Match Score: ${match.matchPercentage}%\n\n` +
      `Matched Features:\n${match.matchedFields.map(f => `- ${f}`).join('\n')}\n\n` +
      `Would you like to learn more or schedule a viewing?\n\n` +
      `Best regards,\nRestNest Team`
    );

    window.open(`mailto:${guest.email}?subject=${subject}&body=${body}`);

    toast.success(`Draft email for ${guest.first_name} ${guest.last_name}`);
  };

  const handleExport = () => {
    try {
      // Create simplified export data with key match information
      const exportData = filteredMatches.map(match => ({
        guest_name: match.interest.guest ? `${match.interest.guest.first_name} ${match.interest.guest.last_name}` : 'N/A',
        guest_email: match.interest.guest?.email || 'N/A',
        property_title: match.property.title,
        property_location: match.property.location,
        match_percentage: `${match.matchPercentage}%`,
        matched_fields: match.matchedFields.join(', '),
        desired_city: match.interest.desired_city,
        min_bedrooms: match.interest.min_bedrooms,
        budget_range: match.interest.budget_range != null ? `$${Number(match.interest.budget_range).toLocaleString()}` : 'N/A',
        date_range_start: match.interest.date_range_start || 'Flexible',
        date_range_end: match.interest.date_range_end || 'Flexible',
      }));

      const csv = convertToCSV(exportData);
      const filename = generateTimestamp('guest-matches');
      downloadCSV(csv, filename);
      toast.success(`Exported ${filteredMatches.length} matches to ${filename}`);
    } catch (error: any) {
      toast.error(`Failed to export matches: ${error.message}`);
    }
  };

  // Show edit form if editing
  if (editingInterest) {
    return (
      <GuestInterestForm
        interest={editingInterest}
        onClose={() => setEditingInterest(null)}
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
              <h1 className="text-3xl font-light text-gray-900 mb-2 flex items-center gap-3">
                <Target className="h-8 w-8 text-restnest-gold" />
                Re-Engagement Dashboard
              </h1>
              <p className="text-gray-600">
                Match new properties to past guest inquiries automatically
              </p>
            </div>
            <Button
              variant="outline"
              onClick={handleExport}
              disabled={filteredMatches.length === 0}
            >
              <Download className="h-4 w-4 mr-2" />
              Export CSV
            </Button>
          </div>

          {/* Stats */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="bg-blue-50 rounded-lg p-4">
              <div className="text-2xl font-bold text-blue-900">{interests.filter(i => i.status === 'active').length}</div>
              <div className="text-sm text-blue-600">Active Interests</div>
            </div>
            <div className="bg-green-50 rounded-lg p-4">
              <div className="text-2xl font-bold text-green-900">{matches.length}</div>
              <div className="text-sm text-green-600">Total Matches</div>
            </div>
            <div className="bg-purple-50 rounded-lg p-4">
              <div className="text-2xl font-bold text-purple-900">{propertiesWithMatches.length}</div>
              <div className="text-sm text-purple-600">Properties with Matches</div>
            </div>
            <div className="bg-yellow-50 rounded-lg p-4">
              <div className="text-2xl font-bold text-yellow-900">
                {matches.filter(m => m.matchPercentage >= 80).length}
              </div>
              <div className="text-sm text-yellow-600">High Quality Matches (80%+)</div>
            </div>
          </div>
        </div>
      </Card>

      {/* Filters */}
      <Card>
        <div className="p-6">
          <div className="flex items-center gap-2 mb-4">
            <Filter className="h-4 w-4 text-gray-500" />
            <h3 className="text-sm font-medium text-gray-700">Filters & Search</h3>
            <Badge variant="secondary" className="ml-2">
              {filteredMatches.length} matches
            </Badge>
            {(searchTerm || matchQualityFilter !== 'all' || budgetFilter || cityFilter !== 'all' || selectedPropertyId || guestNameFilter !== 'all') && (
              <Button
                variant="ghost"
                size="sm"
                className="ml-auto text-xs"
                onClick={() => {
                  setSearchTerm('');
                  setMatchQualityFilter('all');
                  setBudgetFilter('');
                  setCityFilter('all');
                  setSelectedPropertyId(null);
                  setGuestNameFilter('all');
                }}
              >
                Clear All
              </Button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
            {/* Search */}
            <div>
              <Label className="text-xs text-gray-600">Search</Label>
              <div className="relative mt-1">
                <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <Input
                  placeholder="Guest, property, city..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-9"
                />
              </div>
            </div>

            {/* Match Quality */}
            <div>
              <Label className="text-xs text-gray-600">Match Quality</Label>
              <Select value={matchQualityFilter} onValueChange={setMatchQualityFilter}>
                <SelectTrigger className="mt-1">
                  <SelectValue placeholder="All" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Matches</SelectItem>
                  <SelectItem value="high">High (80%+)</SelectItem>
                  <SelectItem value="medium">Medium (60-79%)</SelectItem>
                  <SelectItem value="low">Low (&lt;60%)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Budget */}
            <div>
              <Label className="text-xs text-gray-600">Min Budget ($)</Label>
              <Input
                type="number"
                min="0"
                step="any"
                placeholder="Any budget"
                value={budgetFilter}
                onChange={(e) => setBudgetFilter(e.target.value)}
                className="mt-1"
              />
            </div>

            {/* City */}
            <div>
              <Label className="text-xs text-gray-600">Desired City</Label>
              <Select value={cityFilter} onValueChange={setCityFilter}>
                <SelectTrigger className="mt-1">
                  <SelectValue placeholder="All" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Cities</SelectItem>
                  {uniqueCities.map(city => (
                    <SelectItem key={city} value={city}>{city}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Guest */}
            <div>
              <Label className="text-xs text-gray-600">Guest</Label>
              <Select value={guestNameFilter} onValueChange={setGuestNameFilter}>
                <SelectTrigger className="mt-1">
                  <SelectValue placeholder="All" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Guests</SelectItem>
                  {uniqueGuests.map(guest => (
                    <SelectItem key={guest.id} value={guest.id}>
                      {guest.name} {guest.email && `(${guest.email})`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Property Quick Filter */}
          {propertiesWithMatches.length > 0 && (
            <div className="mt-4 pt-4 border-t">
              <Label className="text-xs text-gray-600 mb-2 block">Quick Filter by Property</Label>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant={selectedPropertyId === null ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setSelectedPropertyId(null)}
                >
                  All Properties ({matches.length})
                </Button>
                {propertiesWithMatches.slice(0, 5).map(property => (
                  <Button
                    key={property.id}
                    variant={selectedPropertyId === property.id ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => setSelectedPropertyId(property.id)}
                  >
                    {property.title} ({matches.filter(m => m.property.id === property.id).length})
                  </Button>
                ))}
                {propertiesWithMatches.length > 5 && (
                  <Select value={selectedPropertyId || ''} onValueChange={(value) => setSelectedPropertyId(value || null)}>
                    <SelectTrigger className="w-auto h-8">
                      <SelectValue placeholder="More properties..." />
                    </SelectTrigger>
                    <SelectContent>
                      {propertiesWithMatches.slice(5).map(property => (
                        <SelectItem key={property.id} value={property.id}>
                          {property.title} ({matches.filter(m => m.property.id === property.id).length})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>
            </div>
          )}
        </div>
      </Card>

      {/* Loading State */}
      {(loadingInterests || loadingProperties) && (
        <Card>
          <div className="p-12 text-center">
            <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-restnest-gold mr-2"></div>
            <span className="text-gray-600">Loading matches...</span>
          </div>
        </Card>
      )}

      {/* Matches List */}
      {!loadingInterests && !loadingProperties && (
        <>
          {filteredMatches.length === 0 ? (
            <Card>
              <div className="p-12 text-center">
                <Target className="h-16 w-16 mx-auto text-gray-300 mb-4" />
                <h3 className="text-lg font-medium text-gray-900 mb-2">No matches found</h3>
                <p className="text-gray-600">
                  {selectedPropertyId || searchTerm || matchQualityFilter !== 'all' || budgetFilter !== 'all' || cityFilter !== 'all'
                    ? 'Try adjusting your filters or search term.'
                    : 'No guest interests match the current property portfolio.'}
                </p>
              </div>
            </Card>
          ) : (
            <>
              <div className="flex items-center justify-between text-sm text-gray-600">
                <span>
                  Showing {((currentPage - 1) * itemsPerPage) + 1} to {Math.min(currentPage * itemsPerPage, filteredMatches.length)} of {filteredMatches.length} matches
                </span>
                <div className="flex items-center gap-2">
                  <Label className="text-xs">Per page:</Label>
                  <Select
                    value={itemsPerPage.toString()}
                    onValueChange={(val) => {
                      setItemsPerPage(parseInt(val));
                      setCurrentPage(1);
                    }}
                  >
                    <SelectTrigger className="w-20 h-8">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="10">10</SelectItem>
                      <SelectItem value="25">25</SelectItem>
                      <SelectItem value="50">50</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <Card>
                <div className="p-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <SortableTableHead active={sortState.key === 'guest'} direction={sortState.direction} onClick={() => toggleSort('guest')}>Guest</SortableTableHead>
                        <SortableTableHead active={sortState.key === 'property'} direction={sortState.direction} onClick={() => toggleSort('property')}>Property</SortableTableHead>
                        <SortableTableHead active={sortState.key === 'requirements'} direction={sortState.direction} onClick={() => toggleSort('requirements')}>Requirements</SortableTableHead>
                        <SortableTableHead active={sortState.key === 'score'} direction={sortState.direction} onClick={() => toggleSort('score')}>Match Score</SortableTableHead>
                        <SortableTableHead active={sortState.key === 'dates'} direction={sortState.direction} onClick={() => toggleSort('dates')}>Dates</SortableTableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedMatches.map((match) => (
                        <TableRow key={`${match.interest.id}-${match.property.id}`}>
                          <TableCell>
                            {match.interest.guest ? (
                              <div>
                                <div className="font-medium">
                                  {match.interest.guest.first_name} {match.interest.guest.last_name}
                                </div>
                                <div className="text-sm text-gray-500">{match.interest.guest.email}</div>
                              </div>
                            ) : (
                              <span className="text-gray-400">No guest</span>
                            )}
                          </TableCell>
                          <TableCell>
                            <div className="font-medium">{match.property.title}</div>
                            <div className="text-sm text-gray-500">{match.property.location}</div>
                            <div className="text-sm text-gray-500">{match.property.bedrooms} beds • {match.property.bathrooms} baths</div>
                          </TableCell>
                          <TableCell>
                            <div className="space-y-1 text-sm">
                              <div className="flex items-center gap-1">
                                <MapPin className="h-3 w-3 text-gray-400" />
                                {match.interest.desired_city}
                              </div>
                              <div className="flex items-center gap-1">
                                <Bed className="h-3 w-3 text-gray-400" />
                                {match.interest.min_bedrooms}+ bedrooms
                              </div>
                              <div className="flex items-center gap-1">
                                <Users className="h-3 w-3 text-gray-400" />
                                {match.interest.num_guests} guests
                              </div>
                              {match.interest.budget_range != null && (
                                <div className="flex items-center gap-1">
                                  <DollarSign className="h-3 w-3 text-gray-400" />
                                  <span>${Number(match.interest.budget_range).toLocaleString()}</span>
                                </div>
                              )}
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <div className={`text-lg font-bold ${
                                match.matchPercentage >= 80 ? 'text-green-600' :
                                match.matchPercentage >= 60 ? 'text-yellow-600' :
                                'text-orange-600'
                              }`}>
                                {match.matchPercentage}%
                              </div>
                              {match.matchPercentage >= 80 && (
                                <CheckCircle className="h-5 w-5 text-green-500" />
                              )}
                            </div>
                          </TableCell>
                          <TableCell>
                            {match.interest.flexible_dates ? (
                              <Badge className="bg-green-100 text-green-800 text-xs">
                                <Calendar className="h-3 w-3 mr-1" />
                                Flexible
                              </Badge>
                            ) : (
                              match.interest.date_range_start && match.interest.date_range_end && (
                                <div className="text-sm">
                                  <div>{new Date(match.interest.date_range_start).toLocaleDateString()}</div>
                                  <div className="text-gray-500">{new Date(match.interest.date_range_end).toLocaleDateString()}</div>
                                </div>
                              )
                            )}
                          </TableCell>
                          <TableCell>
                            <div className="flex justify-end gap-2">
                              <Button
                                size="sm"
                                onClick={() => handleSendEmail(match)}
                                className="restnest-button"
                                title="Send Email"
                              >
                                <Mail className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setEditingInterest(match.interest)}
                                title="Edit Interest"
                              >
                                <Edit className="h-4 w-4" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </Card>

            {/* Pagination */}
            {totalPages > 1 && (
              <Card>
                <div className="p-4">
                  <div className="flex items-center justify-between">
                    <div className="text-sm text-gray-600">
                      Page {currentPage} of {totalPages}
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                        disabled={currentPage === 1}
                      >
                        <ChevronLeft className="h-4 w-4 mr-1" />
                        Previous
                      </Button>
                      <div className="flex items-center gap-1">
                        {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                          let pageNum: number;
                          if (totalPages <= 5) {
                            pageNum = i + 1;
                          } else if (currentPage <= 3) {
                            pageNum = i + 1;
                          } else if (currentPage >= totalPages - 2) {
                            pageNum = totalPages - 4 + i;
                          } else {
                            pageNum = currentPage - 2 + i;
                          }

                          return (
                            <Button
                              key={pageNum}
                              variant={currentPage === pageNum ? 'default' : 'outline'}
                              size="sm"
                              className="w-10 h-10 p-0"
                              onClick={() => setCurrentPage(pageNum)}
                            >
                              {pageNum}
                            </Button>
                          );
                        })}
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                        disabled={currentPage === totalPages}
                      >
                        Next
                        <ChevronRight className="h-4 w-4 ml-1" />
                      </Button>
                    </div>
                  </div>
                </div>
              </Card>
            )}
          </>
          )}
        </>
      )}
    </div>
  );
}

export default ReEngagementDashboard;
