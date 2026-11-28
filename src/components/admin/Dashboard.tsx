import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Building, CreditCard as Edit, MapPin, Users, Calendar, ArrowUpRight, Plus, Loader as Loader2 } from 'lucide-react';
import { useProperties } from '@/hooks/useProperties';
import { useBlogPosts } from '@/hooks/useBlogPosts';
import { useExperiences } from '@/hooks/useExperiences';
import { useInquiries } from '@/hooks/useInquiries';
import { useDashboardStats } from '@/hooks/useDashboardStats';

interface DashboardProps {
  setActiveSection?: (section: string) => void;
}

export function Dashboard({ setActiveSection }: DashboardProps = {}) {
  const { properties, loading: propertiesLoading } = useProperties();
  const { blogPosts, loading: blogLoading } = useBlogPosts();
  const { experiences, loading: experiencesLoading } = useExperiences();
  const { inquiries, loading: inquiriesLoading } = useInquiries();
  const { stats, loading: statsLoading } = useDashboardStats();

  const loading = propertiesLoading || blogLoading || experiencesLoading || inquiriesLoading || statsLoading;

  const publishedProperties = properties?.filter(p => p.status === 'Published') || [];
  const publishedBlogPosts = blogPosts?.filter(p => p.status === 'Published') || [];
  const publishedExperiences = experiences?.filter(e => e.status === 'Published') || [];
  const newInquiries = inquiries?.filter(i => i.status === 'new') || [];

  const statsCards = [
    { 
      name: 'Active Properties', 
      value: loading ? '...' : publishedProperties.length.toString(), 
      change: `${publishedProperties.length} published`, 
      icon: Building, 
      color: 'text-gray-600 bg-gray-100',
      trend: 'up'
    },
    {
      name: 'Total Bookings',
      value: loading ? '...' : stats.monthlyBookings.toString(),
      change: loading ? '...' : `${stats.bookingsGrowth > 0 ? '+' : ''}${stats.bookingsGrowth.toFixed(1)}% (30 days)`,
      icon: Calendar,
      color: 'text-gold bg-gold/10',
      trend: 'up'
    },
    { 
      name: 'New Inquiries', 
      value: loading ? '...' : newInquiries.length.toString(), 
      change: `${newInquiries.length} pending`, 
      icon: Users, 
      color: 'text-blue-600 bg-blue-100',
      trend: 'up'
    },
  ];

  const quickActions = [
    {
      title: 'Add New Property',
      description: 'Create a new luxury rental listing',
      icon: Building,
      color: 'bg-gradient-to-br from-gold to-gold/80 hover:from-gold/90 hover:to-gold/70',
      action: 'properties'
    },
    {
      title: 'Write Blog Post',
      description: 'Share insights and travel guides',
      icon: Edit,
      color: 'bg-gradient-to-br from-dark to-gray-700 hover:from-gray-800 hover:to-gray-600',
      action: 'blog'
    },
    {
      title: 'Create Experience',
      description: 'Add curated activities for guests',
      icon: MapPin,
      color: 'bg-gradient-to-br from-gold to-gold/80 hover:from-gold/90 hover:to-gold/70',
      action: 'experiences'
    },
  ];

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Dashboard</h1>
          <p className="text-gray-600 mt-1">Welcome back! Here's what's happening with RestNest.</p>
        </div>
        <Button className="admin-button-primary" onClick={() => setActiveSection?.('properties')}>
          <Plus className="h-4 w-4 mr-2" />
          Add Property
        </Button>
      </div>

      {loading && (
        <div className="flex items-center justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin mr-2" />
          <span>Loading dashboard data...</span>
        </div>
      )}

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {statsCards.map((stat) => {
          const Icon = stat.icon;
          return (
            <Card key={stat.name} className="admin-card">
              <CardContent className="p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-gray-600">{stat.name}</p>
                    <p className="text-3xl font-bold text-gray-900 mt-2">{stat.value}</p>
                    <p className="text-sm text-green-600 mt-1 flex items-center">
                      <ArrowUpRight className="h-3 w-3 mr-1" />
                      {stat.change}
                    </p>
                  </div>
                  <div className={`w-12 h-12 rounded-lg ${stat.color} flex items-center justify-center`}>
                    <Icon className="h-6 w-6" />
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div>
        {/* Quick Actions */}
        <Card className="admin-card">
          <CardHeader className="admin-card-header">
            <CardTitle className="text-xl font-semibold text-gray-900">Quick Actions</CardTitle>
          </CardHeader>
          <CardContent className="pt-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {quickActions.map((action) => {
              const Icon = action.icon;
              return (
                <button
                  key={action.title}
                  onClick={() => setActiveSection?.(action.action)}
                  className={`w-full p-6 rounded-xl text-white text-left transition-all duration-200 transform hover:scale-[1.02] ${action.color}`}
                >
                  <div className="flex items-start space-x-3">
                    <div className="bg-white/20 p-2 rounded-lg">
                      <Icon className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="font-semibold">{action.title}</h3>
                      <p className="text-sm opacity-90 mt-1">{action.description}</p>
                    </div>
                  </div>
                </button>
              );
            })}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Quick Stats */}
      {!loading && (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
          <Card>
            <CardContent className="p-6">
              <div className="text-center">
                <div className="text-2xl font-bold text-gray-900">{properties?.length || 0}</div>
                <div className="text-sm text-gray-600">Total Properties</div>
                <div className="text-xs text-green-600">{publishedProperties.length} published</div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-6">
              <div className="text-center">
                <div className="text-2xl font-bold text-gray-900">{blogPosts?.length || 0}</div>
                <div className="text-sm text-gray-600">Blog Posts</div>
                <div className="text-xs text-green-600">{publishedBlogPosts.length} published</div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-6">
              <div className="text-center">
                <div className="text-2xl font-bold text-gray-900">{experiences?.length || 0}</div>
                <div className="text-sm text-gray-600">Experiences</div>
                <div className="text-xs text-green-600">{publishedExperiences.length} published</div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-6">
              <div className="text-center">
                <div className="text-2xl font-bold text-gray-900">{inquiries?.length || 0}</div>
                <div className="text-sm text-gray-600">Total Inquiries</div>
                <div className="text-xs text-blue-600">{newInquiries.length} new</div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}