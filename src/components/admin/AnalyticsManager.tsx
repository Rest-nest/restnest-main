import { FirstPartyAnalyticsPanel } from './FirstPartyAnalyticsPanel';
import { useState, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  LineChart,
  Line,
} from 'recharts';
import { ChevronLeft, ChevronRight, TrendingUp, TrendingDown, Users, Eye, Clock, ArrowUpDown, Filter, BarChart3, Globe, MapPin, BarChart2, Search, Calendar } from 'lucide-react';
import { useAnalytics, useTodayStats } from '@/hooks/useAnalytics';

type TabType = 'overview' | 'pages' | 'locations' | 'first-party';

export function AnalyticsManager() {
  const [days, setDays] = useState(30);
  const [activeTab, setActiveTab] = useState<TabType>('overview');
  const [pageFilter, setPageFilter] = useState<'all' | 'properties' | 'experiences' | 'blog' | 'other'>('all');
  const [chartType, setChartType] = useState<'area' | 'line'>('line');
  const [countryFilter, setCountryFilter] = useState<string>('all');
  const [locationPage, setLocationPage] = useState(1);
  const [pagesPage, setPagesPage] = useState(1);
  const [customStartDate, setCustomStartDate] = useState<string>('');
  const [customEndDate, setCustomEndDate] = useState<string>('');
  const [showCustomRange, setShowCustomRange] = useState(false);
  const locationsPerPage = 5;
  const pagesPerPage = 5;
  const { stats, loading } = useAnalytics(
    showCustomRange ? undefined : days,
    showCustomRange ? customStartDate : undefined,
    showCustomRange ? customEndDate : undefined
  );
  const { stats: todayStats } = useTodayStats();

  const formatNumber = (num: number) => {
    return new Intl.NumberFormat('en-US').format(num);
  };

  const formatDuration = (seconds: number) => {
    if (!seconds || seconds === 0) return '--';
    if (seconds < 60) return `${Math.round(seconds)}s`;
    const mins = Math.floor(seconds / 60);
    const secs = Math.round(seconds % 60);
    if (mins >= 60) {
      const hours = Math.floor(mins / 60);
      const remainingMins = mins % 60;
      return `${hours}h ${remainingMins}m`;
    }
    return `${mins}m ${secs}s`;
  };

  // Get date range text for display
  const getDateRangeText = () => {
    if (showCustomRange && customStartDate && customEndDate) {
      const start = new Date(customStartDate);
      const end = new Date(customEndDate);
      return `${start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} - ${end.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;
    }
    return `Last ${days} days`;
  };

  // Calculate growth compared to previous period
  const calculateGrowth = (current: number, previous: number) => {
    if (previous === 0) return current > 0 ? 100 : 0;
    return ((current - previous) / previous) * 100;
  };

  // Get page category for filtering
  const getPageCategory = (path: string): 'properties' | 'experiences' | 'blog' | 'other' => {
    if (path.startsWith('/properties')) return 'properties';
    if (path.startsWith('/experiences')) return 'experiences';
    if (path.startsWith('/blog')) return 'blog';
    return 'other';
  };

  // Filter pages based on selected category
  const filteredPages = useMemo(() => {
    if (pageFilter === 'all') return stats.topPages;
    return stats.topPages.filter(page => getPageCategory(page.page_path) === pageFilter);
  }, [stats.topPages, pageFilter]);

  // Pagination for pages
  const totalPagesCount = Math.ceil(filteredPages.length / pagesPerPage);
  const paginatedPages = useMemo(() => {
    const startIndex = (pagesPage - 1) * pagesPerPage;
    return filteredPages.slice(startIndex, startIndex + pagesPerPage);
  }, [filteredPages, pagesPage]);

  // Reset page when filter changes
  useMemo(() => {
    setPagesPage(1);
  }, [pageFilter]);

  // Get unique countries for filter
  const uniqueCountries = useMemo(() => {
    const countries = new Set(stats.visitorLocations.map(l => l.country));
    return ['all', ...Array.from(countries).sort()];
  }, [stats.visitorLocations]);

  // Filter locations by country
  const filteredLocations = useMemo(() => {
    if (countryFilter === 'all') return stats.visitorLocations;
    return stats.visitorLocations.filter(l => l.country === countryFilter);
  }, [stats.visitorLocations, countryFilter]);

  // Pagination for locations
  const totalPages = Math.ceil(filteredLocations.length / locationsPerPage);
  const paginatedLocations = useMemo(() => {
    const startIndex = (locationPage - 1) * locationsPerPage;
    return filteredLocations.slice(startIndex, startIndex + locationsPerPage);
  }, [filteredLocations, locationPage]);

  // Reset page when country filter changes
  useMemo(() => {
    setLocationPage(1);
  }, [countryFilter]);

  // Calculate growth for today vs yesterday
  const todayVsYesterdayGrowth = useMemo(() => {
    if (stats.dailyStats.length < 2) return 0;
    const today = stats.dailyStats[stats.dailyStats.length - 1]?.views || 0;
    const yesterday = stats.dailyStats[stats.dailyStats.length - 2]?.views || 0;
    return calculateGrowth(today, yesterday);
  }, [stats.dailyStats]);

  // Calculate week over week growth
  const weekOverWeekGrowth = useMemo(() => {
    if (stats.dailyStats.length < 8) return 0;
    const thisWeek = stats.dailyStats.slice(-7).reduce((sum, d) => sum + d.views, 0);
    const prevWeek = stats.dailyStats.slice(-14, -7).reduce((sum, d) => sum + d.views, 0);
    return calculateGrowth(thisWeek, prevWeek);
  }, [stats.dailyStats]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Analytics</h1>
          <p className="text-sm text-gray-600 mt-1">Track your site traffic and visitor engagement</p>
        </div>
        {activeTab === 'first-party' ? <span className="text-sm text-gray-500">Last 30 days</span> : <div className="flex gap-2">
          {[7, 30, 90].map((dayCount) => (
            <Button
              key={dayCount}
              variant={days === dayCount && !showCustomRange ? 'default' : 'outline'}
              size="sm"
              onClick={() => {
                setDays(dayCount);
                setShowCustomRange(false);
              }}
            >
              {dayCount}d
            </Button>
          ))}
          <Button
            variant={showCustomRange ? 'default' : 'outline'}
            size="sm"
            onClick={() => setShowCustomRange(!showCustomRange)}
          >
            <Calendar className="h-4 w-4 mr-1" />
            Custom
          </Button>
        </div>}
      </div>

      {/* Custom Date Range Picker */}
      {activeTab !== 'first-party' && showCustomRange && (
        <Card className="mb-6">
          <CardContent className="pt-6">
            <div className="flex items-end gap-4">
              <div className="flex-1">
                <label className="block text-sm font-medium text-gray-700 mb-2">Start Date</label>
                <input
                  type="date"
                  value={customStartDate}
                  onChange={(e) => setCustomStartDate(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-color"
                  max={new Date().toISOString().split('T')[0]}
                />
              </div>
              <div className="flex-1">
                <label className="block text-sm font-medium text-gray-700 mb-2">End Date</label>
                <input
                  type="date"
                  value={customEndDate}
                  onChange={(e) => setCustomEndDate(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-color"
                  max={new Date().toISOString().split('T')[0]}
                />
              </div>
              <div className="flex gap-2">
          
                <Button
                  variant="outline"
                  onClick={() => {
                    setShowCustomRange(false);
                    setCustomStartDate('');
                    setCustomEndDate('');
                    setDays(30);
                  }}
                >
                  Clear
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b">
        <button
          onClick={() => setActiveTab('overview')}
          className={`px-4 py-2 font-medium text-sm transition-colors ${
            activeTab === 'overview'
              ? 'text-primary-color border-b-2 border-primary-color'
              : 'text-gray-500 hover:text-gray-700'
          }`}
        >
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4" />
            Overview
          </div>
        </button>
        <button
          onClick={() => setActiveTab('pages')}
          className={`px-4 py-2 font-medium text-sm transition-colors ${
            activeTab === 'pages'
              ? 'text-primary-color border-b-2 border-primary-color'
              : 'text-gray-500 hover:text-gray-700'
          }`}
        >
          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4" />
            Pages
          </div>
        </button>
        <button
          onClick={() => setActiveTab('locations')}
          className={`px-4 py-2 font-medium text-sm transition-colors ${
            activeTab === 'locations'
              ? 'text-primary-color border-b-2 border-primary-color'
              : 'text-gray-500 hover:text-gray-700'
          }`}
        >
          <div className="flex items-center gap-2">
            <Globe className="h-4 w-4" />
            Locations
          </div>
        </button>
        <button
          onClick={() => setActiveTab('first-party')}
          className={`px-4 py-2 font-medium text-sm transition-colors ${
            activeTab === 'first-party'
              ? 'text-primary-color border-b-2 border-primary-color'
              : 'text-gray-500 hover:text-gray-700'
          }`}
        >
          First-party analytics
        </button>
      </div>

      {activeTab === 'first-party' && <FirstPartyAnalyticsPanel />}
      {activeTab === 'overview' && (
        <>
          {/* Overview Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {/* Total Page Views */}
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium text-gray-600">
                  Total Page Views
                </CardTitle>
                <Eye className="h-4 w-4 text-gray-500" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {loading ? '-' : formatNumber(stats.overview.totalPageViews)}
                </div>
                <p className="text-xs text-gray-500 mt-1">
                  {getDateRangeText()}
                </p>
              </CardContent>
            </Card>

            {/* Unique Visitors */}
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium text-gray-600">
                  Unique Visitors
                </CardTitle>
                <Users className="h-4 w-4 text-gray-500" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {loading ? '-' : formatNumber(stats.overview.uniqueVisitors)}
                </div>
                <p className="text-xs text-gray-500 mt-1">
                  {getDateRangeText()}
                </p>
              </CardContent>
            </Card>

            {/* Today's Views */}
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium text-gray-600">
                  Today's Views
                </CardTitle>
                <TrendingUp className="h-4 w-4 text-gray-500" />
              </CardHeader>
              <CardContent>
                <div className="flex items-center gap-2">
                  <div className="text-2xl font-bold">
                    {loading ? '-' : formatNumber(stats.overview.todayViews)}
                  </div>
                  {!loading && todayVsYesterdayGrowth !== 0 && (
                    <div className={`flex items-center text-xs font-medium ${
                      todayVsYesterdayGrowth > 0 ? 'text-green-600' : 'text-red-600'
                    }`}>
                      {todayVsYesterdayGrowth > 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                      {Math.abs(todayVsYesterdayGrowth).toFixed(0)}%
                    </div>
                  )}
                </div>
                <p className="text-xs text-gray-500 mt-1">
                  {formatNumber(stats.overview.todayVisitors)} unique visitors
                </p>
              </CardContent>
            </Card>

            {/* Avg Duration */}
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium text-gray-600">
                  Avg. Duration
                </CardTitle>
                <Clock className="h-4 w-4 text-gray-500" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {loading ? '-' : formatDuration(stats.overview.avgDuration)}
                </div>
                <p className="text-xs text-gray-500 mt-1">
                  Per page view
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Traffic Trends Line Chart */}
          <Card className="border-gray-200">
            <CardHeader className="pb-4">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-xl font-semibold text-gray-900">Traffic Trends</CardTitle>
                  <p className="text-sm text-gray-500 mt-1">Daily page views for {showCustomRange ? 'selected date range' : `the last ${days} days`}</p>
                </div>
                <div className="flex items-center gap-3">
                  {!loading && weekOverWeekGrowth !== 0 && (
                    <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-semibold ${
                      weekOverWeekGrowth > 0 ? 'bg-emerald-50 text-emerald-600' : 'bg-red-50 text-red-600'
                    }`}>
                      {weekOverWeekGrowth > 0 ? <TrendingUp className="h-4 w-4" /> : <TrendingDown className="h-4 w-4" />}
                      {weekOverWeekGrowth > 0 ? '+' : ''}{weekOverWeekGrowth.toFixed(0)}% vs last week
                    </div>
                  )}
                  <div className="flex items-center border border-gray-200 rounded-md p-1">
          
                    <button
                      onClick={() => setChartType('line')}
                      className={`p-1.5 rounded ${chartType === 'line' ? 'bg-gray-100 text-gray-900' : 'text-gray-500 hover:text-gray-900'}`}
                    >
                      <BarChart2 size={16} />
                    </button>
                  </div>
                </div>
              </div>
            </CardHeader>
            <CardContent className="pt-0">
              {loading ? (
                <div className="h-[350px] bg-gradient-to-br from-gray-50 to-gray-100 rounded-xl animate-pulse" />
              ) : stats.dailyStats.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-[350px] bg-gradient-to-br from-gray-50 to-gray-100 rounded-xl">
                  <BarChart3 className="h-12 w-12 text-gray-300 mb-3" />
                  <p className="text-sm text-gray-500 font-medium">No data available yet</p>
                  <p className="text-xs text-gray-400 mt-1">Start tracking your analytics</p>
                </div>
              ) : (
                <div className="h-[350px] w-full [&_*]:outline-none">
                  <ResponsiveContainer width="100%" height="100%">
                    {chartType === 'area' ? (
                      <AreaChart data={stats.dailyStats} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                        <defs>
                          <linearGradient id="colorViews" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.15} />
                            <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F3F4F6" />
                        <XAxis
                          dataKey="date"
                          axisLine={false}
                          tickLine={false}
                          tick={{ fill: '#9CA3AF', fontSize: 12 }}
                          tickFormatter={(value) => {
                            const date = new Date(value);
                            return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
                          }}
                          dy={10}
                        />
                        <YAxis
                          axisLine={false}
                          tickLine={false}
                          tick={{ fill: '#9CA3AF', fontSize: 12 }}
                          tickFormatter={(value) => {
                            if (Math.abs(value) >= 1000) {
                              return `${(value / 1000).toFixed(1)}K`;
                            }
                            return value.toString();
                          }}
                        />
                        <Tooltip
                          content={({ active, payload, label }) => {
                            if (active && payload && payload.length) {
                              const date = new Date(label);
                              return (
                                <div className="bg-white p-4 border border-gray-100 rounded-lg shadow-sm">
                                  <p className="text-sm font-semibold text-gray-900 mb-2">
                                    {date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                                  </p>
                                  <div className="flex items-center gap-2 text-sm">
                                    <div className="w-2 h-2 rounded-full bg-blue-500" />
                                    <span className="text-gray-600">Page Views:</span>
                                    <span className="font-medium text-gray-900">{formatNumber(payload[0].value as number)}</span>
                                  </div>
                                  <div className="flex items-center gap-2 text-sm mt-1">
                                    <div className="w-2 h-2 rounded-full bg-gray-400" />
                                    <span className="text-gray-600">Visitors:</span>
                                    <span className="font-medium text-gray-900">{formatNumber(payload[0].payload?.visitors || 0)}</span>
                                  </div>
                                </div>
                              );
                            }
                            return null;
                          }}
                        />
                        <Area
                          type="monotone"
                          dataKey="views"
                          stroke="#3b82f6"
                          fill="url(#colorViews)"
                          strokeWidth={2}
                        />
                      </AreaChart>
                    ) : (
                      <LineChart data={stats.dailyStats} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F3F4F6" />
                        <XAxis
                          dataKey="date"
                          axisLine={false}
                          tickLine={false}
                          tick={{ fill: '#9CA3AF', fontSize: 12 }}
                          tickFormatter={(value) => {
                            const date = new Date(value);
                            return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
                          }}
                          dy={10}
                        />
                        <YAxis
                          axisLine={false}
                          tickLine={false}
                          tick={{ fill: '#9CA3AF', fontSize: 12 }}
                          tickFormatter={(value) => {
                            if (Math.abs(value) >= 1000) {
                              return `${(value / 1000).toFixed(1)}K`;
                            }
                            return value.toString();
                          }}
                        />
                        <Tooltip
                          content={({ active, payload, label }) => {
                            if (active && payload && payload.length) {
                              const date = new Date(label);
                              return (
                                <div className="bg-white p-4 border border-gray-100 rounded-lg shadow-sm">
                                  <p className="text-sm font-semibold text-gray-900 mb-2">
                                    {date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                                  </p>
                                  <div className="flex items-center gap-2 text-sm">
                                    <div className="w-2 h-2 rounded-full bg-blue-500" />
                                    <span className="text-gray-600">Page Views:</span>
                                    <span className="font-medium text-gray-900">{formatNumber(payload[0].value as number)}</span>
                                  </div>
                                  <div className="flex items-center gap-2 text-sm mt-1">
                                    <div className="w-2 h-2 rounded-full bg-gray-400" />
                                    <span className="text-gray-600">Visitors:</span>
                                    <span className="font-medium text-gray-900">{formatNumber(payload[0].payload?.visitors || 0)}</span>
                                  </div>
                                </div>
                              );
                            }
                            return null;
                          }}
                        />
                        <Line
                          type="monotone"
                          dataKey="views"
                          stroke="#3b82f6"
                          strokeWidth={2}
                          dot={{ r: 4, fill: '#3b82f6', strokeWidth: 0 }}
                          activeDot={{ r: 6 }}
                        />
                      </LineChart>
                    )}
                  </ResponsiveContainer>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Quick Stats */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <Card>
              <CardContent className="pt-6">
                <div className="flex items-center gap-4">
                  <div className="p-3 bg-blue-100 rounded-lg">
                    <Eye className="h-5 w-5 text-blue-600" />
                  </div>
                  <div>
                    <p className="text-sm text-gray-600">Avg. Daily Views</p>
                    <p className="text-2xl font-bold text-gray-900">
                      {loading ? '-' : formatNumber(Math.round(stats.overview.totalPageViews / days))}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="pt-6">
                <div className="flex items-center gap-4">
                  <div className="p-3 bg-green-100 rounded-lg">
                    <Users className="h-5 w-5 text-green-600" />
                  </div>
                  <div>
                    <p className="text-sm text-gray-600">Avg. Daily Visitors</p>
                    <p className="text-2xl font-bold text-gray-900">
                      {loading ? '-' : formatNumber(Math.round(stats.overview.uniqueVisitors / days))}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="pt-6">
                <div className="flex items-center gap-4">
                  <div className="p-3 bg-purple-100 rounded-lg">
                    <Clock className="h-5 w-5 text-purple-600" />
                  </div>
                  <div>
                    <p className="text-sm text-gray-600">Views per Visitor</p>
                    <p className="text-2xl font-bold text-gray-900">
                      {loading ? '-' : stats.overview.uniqueVisitors > 0
                        ? (stats.overview.totalPageViews / stats.overview.uniqueVisitors).toFixed(1)
                        : '0'}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </>
      )}

      {activeTab === 'pages' && (
        <>
          {/* Page Filter */}
          <Card>
            <CardHeader>
              <CardTitle>Filter Pages</CardTitle>
              <p className="text-sm text-gray-600">View analytics by page category</p>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap gap-2">
                {[
                  { value: 'all' as const, label: 'All Pages', count: stats.topPages.length },
                  { value: 'properties' as const, label: 'Properties', count: stats.topPages.filter(p => getPageCategory(p.page_path) === 'properties').length },
                  { value: 'experiences' as const, label: 'Experiences', count: stats.topPages.filter(p => getPageCategory(p.page_path) === 'experiences').length },
                  { value: 'blog' as const, label: 'Blog Posts', count: stats.topPages.filter(p => getPageCategory(p.page_path) === 'blog').length },
                  { value: 'other' as const, label: 'Other Pages', count: stats.topPages.filter(p => getPageCategory(p.page_path) === 'other').length },
                ].map((filter) => (
                  <Button
                    key={filter.value}
                    variant={pageFilter === filter.value ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => setPageFilter(filter.value)}
                    className="relative"
                  >
                    {filter.label}
                    <span className={`ml-2 px-2 py-0.5 rounded-full text-xs ${
                      pageFilter === filter.value ? 'bg-white/20' : 'bg-gray-200'
                    }`}>
                      {filter.count}
                    </span>
                  </Button>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Pages List */}
          <Card>
            <CardHeader>
              <CardTitle>
                {pageFilter === 'all' ? 'All Pages' :
                 pageFilter === 'properties' ? 'Properties' :
                 pageFilter === 'experiences' ? 'Experiences' :
                 pageFilter === 'blog' ? 'Blog Posts' : 'Other Pages'}
              </CardTitle>
              <p className="text-sm text-gray-600">
                {filteredPages.length} pages found
              </p>
            </CardHeader>
            <CardContent>
              {loading ? (
                <div className="space-y-3">
                  {[...Array(5)].map((_, i) => (
                    <div key={i} className="h-16 bg-gray-100 rounded animate-pulse" />
                  ))}
                </div>
              ) : filteredPages.length === 0 ? (
                <p className="text-sm text-gray-500 text-center py-8">No pages found in this category</p>
              ) : (
                <>
                  <div className="space-y-3">
                    {paginatedPages.map((page, index) => {
                      const maxViews = Math.max(...filteredPages.map(p => p.views));
                      const percentage = maxViews > 0 ? (page.views / maxViews) * 100 : 0;
                      const globalIndex = (pagesPage - 1) * pagesPerPage + index;

                      return (
                        <div key={index} className="p-4 border rounded-lg hover:bg-gray-50 transition-colors">
                          <div className="flex items-start justify-between mb-3">
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 mb-1">
                                <span className="text-lg font-bold text-gray-400">#{globalIndex + 1}</span>
                                <h3 className="text-sm font-semibold text-gray-900 truncate">
                                  {page.page_title || 'Untitled Page'}
                                </h3>
                              </div>
                              <p className="text-xs text-gray-500 truncate">{page.page_path}</p>
                            </div>
                            <div className="text-right ml-4">
                              <p className="text-xl font-bold text-gray-900">
                                {formatNumber(page.views)}
                              </p>
                              <p className="text-xs text-gray-500">
                                {formatNumber(page.unique_visitors)} unique
                              </p>
                            </div>
                          </div>

                          {/* Views bar */}
                          <div className="h-2 bg-gray-100 rounded-full overflow-hidden mb-2">
                            <div
                              className="h-full bg-gradient-to-r from-primary-color to-primary-color/70 rounded-full transition-all duration-500"
                              style={{ width: `${percentage}%` }}
                            />
                          </div>

                          {/* Additional stats */}
                          <div className="flex items-center gap-4 text-xs text-gray-600">
                            {page.avg_duration && (
                              <div className="flex items-center gap-1">
                                <Clock className="h-3 w-3" />
                                <span>{formatDuration(page.avg_duration)} avg</span>
                              </div>
                            )}
                            <div className="flex items-center gap-1">
                              <Users className="h-3 w-3" />
                              <span>{page.unique_visitors > 0 ? (page.views / page.unique_visitors).toFixed(1) : '0'} views/visitor</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Pagination */}
                  {totalPagesCount > 1 && (
                    <div className="flex items-center justify-between mt-6 pt-4 border-t">
                      <p className="text-sm text-gray-600">
                        Showing {(pagesPage - 1) * pagesPerPage + 1} to {Math.min(pagesPage * pagesPerPage, filteredPages.length)} of {filteredPages.length} pages
                      </p>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setPagesPage(p => Math.max(1, p - 1))}
                          disabled={pagesPage === 1}
                        >
                          <ChevronLeft className="h-4 w-4 mr-1" />
                          Previous
                        </Button>
                        <div className="flex items-center gap-1">
                          {Array.from({ length: Math.min(5, totalPagesCount) }, (_, i) => {
                            let pageNum: number;
                            if (totalPagesCount <= 5) {
                              pageNum = i + 1;
                            } else if (pagesPage <= 3) {
                              pageNum = i + 1;
                            } else if (pagesPage >= totalPagesCount - 2) {
                              pageNum = totalPagesCount - 4 + i;
                            } else {
                              pageNum = pagesPage - 2 + i;
                            }

                            return (
                              <Button
                                key={pageNum}
                                variant={pagesPage === pageNum ? 'default' : 'outline'}
                                size="sm"
                                className="w-9 h-9 p-0"
                                onClick={() => setPagesPage(pageNum)}
                              >
                                {pageNum}
                              </Button>
                            );
                          })}
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setPagesPage(p => Math.min(totalPagesCount, p + 1))}
                          disabled={pagesPage === totalPagesCount}
                        >
                          Next
                          <ChevronRight className="h-4 w-4 ml-1" />
                        </Button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {activeTab === 'locations' && (
        <>
          {/* Country Filter */}
          <Card>
            <CardHeader>
              <CardTitle>Filter by Country</CardTitle>
              <p className="text-sm text-gray-600">Select a country to view detailed location data</p>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap gap-2">
                {uniqueCountries.map((country) => (
                  <Button
                    key={country}
                    variant={countryFilter === country ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => setCountryFilter(country)}
                    className="relative"
                  >
                    {country === 'all' ? 'All Countries' : country}
                    <span className={`ml-2 px-2 py-0.5 rounded-full text-xs ${
                      countryFilter === country ? 'bg-white/20' : 'bg-gray-200'
                    }`}>
                      {country === 'all'
                        ? stats.visitorLocations.length
                        : stats.visitorLocations.filter(l => l.country === country).length}
                    </span>
                  </Button>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Visitor Locations */}
          <Card>
            <CardHeader>
              <CardTitle>
                {countryFilter === 'all' ? 'All Locations' : `${countryFilter} Locations`}
              </CardTitle>
              <p className="text-sm text-gray-600">
                {filteredLocations.length} locations found
              </p>
            </CardHeader>
            <CardContent>
              {loading ? (
                <div className="space-y-3">
                  {[...Array(5)].map((_, i) => (
                    <div key={i} className="h-16 bg-gray-100 rounded animate-pulse" />
                  ))}
                </div>
              ) : filteredLocations.length === 0 ? (
                <div className="text-center py-12">
                  <Globe className="h-12 w-12 text-gray-300 mx-auto mb-4" />
                  <p className="text-sm text-gray-500">No location data available.</p>
                </div>
              ) : (
                <>
                  <div className="space-y-3">
                    {paginatedLocations.map((location, index) => {
                      const maxVisitors = Math.max(...filteredLocations.map(l => l.visitors));
                      const percentage = maxVisitors > 0 ? (location.visitors / maxVisitors) * 100 : 0;
                      const globalIndex = (locationPage - 1) * locationsPerPage + index;

                      return (
                        <div key={index} className="p-4 border rounded-lg hover:bg-gray-50 transition-colors">
                          <div className="flex items-start justify-between mb-3">
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 mb-1">
                                <span className="text-lg font-bold text-gray-400">#{globalIndex + 1}</span>
                                <div className="flex items-center gap-1.5">
                                  <Globe className="h-4 w-4 text-gray-400" />
                                  <h3 className="text-sm font-semibold text-gray-900">
                                    {location.country}
                                  </h3>
                                </div>
                              </div>
                              {location.city && (
                                <div className="flex items-center gap-1.5 ml-7">
                                  <MapPin className="h-3 w-3 text-gray-400" />
                                  <p className="text-xs text-gray-600">{location.city}</p>
                                </div>
                              )}
                            </div>
                            <div className="text-right ml-4">
                              <p className="text-xl font-bold text-gray-900">
                                {formatNumber(location.visitors)}
                              </p>
                              <p className="text-xs text-gray-500">
                                {formatNumber(location.views)} views
                              </p>
                            </div>
                          </div>

                          {/* Visitors bar */}
                          <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-gradient-to-r from-blue-500 to-blue-400 rounded-full transition-all duration-500"
                              style={{ width: `${percentage}%` }}
                            />
                          </div>

                          {/* Additional stats */}
                          <div className="flex items-center gap-4 text-xs text-gray-600 mt-2">
                            <div className="flex items-center gap-1">
                              <Users className="h-3 w-3" />
                              <span>{location.views > 0 ? (location.views / location.visitors).toFixed(1) : '0'} views/visitor</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Pagination */}
                  {totalPages > 1 && (
                    <div className="flex items-center justify-between mt-6 pt-4 border-t">
                      <p className="text-sm text-gray-600">
                        Showing {(locationPage - 1) * locationsPerPage + 1} to {Math.min(locationPage * locationsPerPage, filteredLocations.length)} of {filteredLocations.length} locations
                      </p>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setLocationPage(p => Math.max(1, p - 1))}
                          disabled={locationPage === 1}
                        >
                          <ChevronLeft className="h-4 w-4 mr-1" />
                          Previous
                        </Button>
                        <div className="flex items-center gap-1">
                          {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                            let pageNum: number;
                            if (totalPages <= 5) {
                              pageNum = i + 1;
                            } else if (locationPage <= 3) {
                              pageNum = i + 1;
                            } else if (locationPage >= totalPages - 2) {
                              pageNum = totalPages - 4 + i;
                            } else {
                              pageNum = locationPage - 2 + i;
                            }

                            return (
                              <Button
                                key={pageNum}
                                variant={locationPage === pageNum ? 'default' : 'outline'}
                                size="sm"
                                className="w-9 h-9 p-0"
                                onClick={() => setLocationPage(pageNum)}
                              >
                                {pageNum}
                              </Button>
                            );
                          })}
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setLocationPage(p => Math.min(totalPages, p + 1))}
                          disabled={locationPage === totalPages}
                        >
                          Next
                          <ChevronRight className="h-4 w-4 ml-1" />
                        </Button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>

          {/* Location Summary */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <Card>
              <CardContent className="pt-6">
                <div className="flex items-center gap-4">
                  <div className="p-3 bg-blue-100 rounded-lg">
                    <Globe className="h-5 w-5 text-blue-600" />
                  </div>
                  <div>
                    <p className="text-sm text-gray-600">Total Countries</p>
                    <p className="text-2xl font-bold text-gray-900">
                      {loading ? '-' : new Set(stats.visitorLocations.map(l => l.country)).size}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="pt-6">
                <div className="flex items-center gap-4">
                  <div className="p-3 bg-green-100 rounded-lg">
                    <MapPin className="h-5 w-5 text-green-600" />
                  </div>
                  <div>
                    <p className="text-sm text-gray-600">Top Country</p>
                    <p className="text-lg font-bold text-gray-900 truncate">
                      {loading ? '-' : stats.visitorLocations[0]?.country || 'N/A'}
                    </p>
                    <p className="text-xs text-gray-500">
                      {loading ? '-' : stats.visitorLocations[0] ? `${stats.visitorLocations[0].visitors} visitors` : ''}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="pt-6">
                <div className="flex items-center gap-4">
                  <div className="p-3 bg-purple-100 rounded-lg">
                    <Users className="h-5 w-5 text-purple-600" />
                  </div>
                  <div>
                    <p className="text-sm text-gray-600">Avg. Visitors/Country</p>
                    <p className="text-2xl font-bold text-gray-900">
                      {loading ? '-' : stats.visitorLocations.length > 0
                        ? (stats.overview.uniqueVisitors / stats.visitorLocations.length).toFixed(1)
                        : '0'}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </>
      )}

      {/* Info Card */}
      <Card className="bg-blue-50 border-blue-200">
        <CardContent className="pt-6">
          <div className="flex gap-4">
            <div className="text-blue-600">
              <ArrowUpDown className="h-6 w-6" />
            </div>
            <div>
              <h3 className="font-semibold text-blue-900">About Analytics</h3>
              <p className="text-sm text-blue-700 mt-1">
                Track page views, unique visitors, and user engagement across your site. Data is automatically collected when users visit your pages.
                Stats are updated in real-time and show aggregated data for the selected time period.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
