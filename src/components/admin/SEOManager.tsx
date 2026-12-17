import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Search, Globe, FileText, Tag, CheckCircle2, AlertCircle, Sparkles, Copy, TrendingUp, Share2 } from 'lucide-react';
import { useSEOSettings } from '@/hooks/useSEOSettings';
import { useProperties } from '@/hooks/useProperties';
import { useBlogPosts } from '@/hooks/useBlogPosts';
import { useExperiences } from '@/hooks/useExperiences';
import { useToast } from '@/hooks/use-toast';

export function SEOManager() {
  const [selectedPage, setSelectedPage] = useState('home');
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState('all');
  const { toast } = useToast();
  const { seoSettings, loading, error, saveSEOSetting } = useSEOSettings();
  const { properties, refetch: refetchProperties } = useProperties();
  const { blogPosts, refetch: refetchBlogs } = useBlogPosts();
  const { experiences, refetch: refetchExperiences } = useExperiences();

  // Dynamic pages based on actual content
  const staticPages = [
    { id: 'home', name: 'Home Page', url: '/', type: 'page' },
    { id: 'about', name: 'About', url: '/about', type: 'page' },
    { id: 'properties', name: 'Properties List', url: '/properties', type: 'page' },
    { id: 'blog', name: 'Blog Index', url: '/blog', type: 'page' },
    { id: 'experiences', name: 'Experiences', url: '/experiences', type: 'page' },
    { id: 'contact', name: 'Contact', url: '/contact', type: 'page' },
    // 'collective-rentals' removed 2026-12-17 with the page itself. Any seo_settings row
    // already stored under that path is untouched and simply stops being reachable here.
    { id: 'management', name: 'Management', url: '/management', type: 'page' },
    { id: 'faq', name: 'FAQ', url: '/faq', type: 'page' },
    { id: 'booking-policy', name: 'Booking Policy', url: '/booking-policy', type: 'page' },
    { id: 'privacy-policy', name: 'Privacy Policy', url: '/privacy-policy', type: 'page' },
    { id: 'terms', name: 'Terms & Conditions', url: '/terms', type: 'page' },
    { id: 'travel-insurance', name: 'Travel Insurance', url: '/travel-insurance', type: 'page' },
    { id: 'lodging-router', name: 'Lodging Router', url: '/lodging-router', type: 'page' },
  ];

  const propertyPages = (properties || []).map(property => ({
    id: property.id,
    name: property.title,
    url: `/properties/${property.slug}`,
    type: 'property'
  }));

  const blogPages = (blogPosts || []).map(post => ({
    id: post.id,
    name: post.title,
    url: `/blog/${post.slug}`,
    type: 'blog'
  }));

  const experiencePages = (experiences || []).map(experience => ({
    id: experience.id,
    name: experience.title,
    url: `/experiences/${experience.slug}`,
    type: 'experience'
  }));

  const pages = [...staticPages, ...propertyPages, ...blogPages, ...experiencePages];

  // Find current SEO settings for selected page
  const currentSEOSetting = seoSettings.find(setting => {
    if (setting.entity_type === 'page') {
      return setting.page_path === pages.find(p => p.id === selectedPage)?.url;
    } else {
      return setting.entity_id === selectedPage;
    }
  });

  const [seoData, setSeoData] = useState({
    title: '',
    description: '',
    keywords: '',
    ogTitle: '',
    ogDescription: '',
    ogImage: '',
    canonicalUrl: '',
    noindex: false,
    nofollow: false
  });

  // Update form when page selection changes
  React.useEffect(() => {
    if (currentSEOSetting) {
      setSeoData({
        title: currentSEOSetting.meta_title || '',
        description: currentSEOSetting.meta_description || '',
        keywords: currentSEOSetting.keywords || '',
        ogTitle: currentSEOSetting.og_title || '',
        ogDescription: currentSEOSetting.og_description || '',
        ogImage: currentSEOSetting.og_image_url || '',
        canonicalUrl: currentSEOSetting.canonical_url || '',
        noindex: currentSEOSetting.noindex || false,
        nofollow: currentSEOSetting.nofollow || false
      });
    } else {
      // Default values for new pages
      const selectedPageInfo = pages.find(p => p.id === selectedPage);
      setSeoData({
        title: `${selectedPageInfo?.name || 'Page'} | RestNest`,
        description: '',
        keywords: '',
        ogTitle: selectedPageInfo?.name || '',
        ogDescription: '',
        ogImage: '',
        canonicalUrl: `https://restnest.ca${selectedPageInfo?.url || ''}`,
        noindex: false,
        nofollow: false
      });
    }
  }, [selectedPage, currentSEOSetting]);

  const filteredPages = pages.filter(page => {
    const matchesSearch = page.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      page.url.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesFilter = filterType === 'all' || page.type === filterType;
    return matchesSearch && matchesFilter;
  });

  // SEO Health Check
  const getSEOHealth = () => {
    const checks = {
      hasTitle: !!seoData.title && seoData.title.length >= 30 && seoData.title.length <= 60,
      hasDescription: !!seoData.description && seoData.description.length >= 120 && seoData.description.length <= 160,
      hasKeywords: !!seoData.keywords && seoData.keywords.length > 0,
      hasOG: !!seoData.ogTitle && !!seoData.ogDescription,
      hasCanonical: !!seoData.canonicalUrl,
    };

    const score = Object.values(checks).filter(Boolean).length;
    const total = Object.keys(checks).length;

    return { checks, score, total, percentage: (score / total) * 100 };
  };

  const health = getSEOHealth();

  // Get recommendations
  const getRecommendations = () => {
    const recommendations = [];

    if (!health.checks.hasTitle) {
      recommendations.push({ type: 'error', text: 'Add a meta title between 30-60 characters' });
    } else if (seoData.title.length < 30) {
      recommendations.push({ type: 'warning', text: 'Title is too short - aim for 30-60 characters' });
    } else if (seoData.title.length > 60) {
      recommendations.push({ type: 'warning', text: 'Title is too long - it may be truncated in search results' });
    }

    if (!health.checks.hasDescription) {
      recommendations.push({ type: 'error', text: 'Add a meta description between 120-160 characters' });
    } else if (seoData.description.length < 120) {
      recommendations.push({ type: 'warning', text: 'Description is too short - aim for 120-160 characters' });
    } else if (seoData.description.length > 160) {
      recommendations.push({ type: 'warning', text: 'Description is too long - it may be truncated' });
    }

    if (!health.checks.hasKeywords) {
      recommendations.push({ type: 'warning', text: 'Add relevant keywords to improve discoverability' });
    }

    if (!health.checks.hasOG) {
      recommendations.push({ type: 'warning', text: 'Add Open Graph tags for better social media sharing' });
    }

    if (!health.checks.hasCanonical) {
      recommendations.push({ type: 'warning', text: 'Set a canonical URL to avoid duplicate content issues' });
    }

    if (recommendations.length === 0) {
      recommendations.push({ type: 'success', text: '🎉 Perfect! Your SEO is fully optimized' });
    }

    return recommendations;
  };

  const recommendations = getRecommendations();

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    toast({
      title: 'Copied!',
      description: `${label} copied to clipboard`,
    });
  };

  const handleInputChange = (field: string, value: any) => {
    setSeoData(prev => ({ ...prev, [field]: value }));
  };

  const handleSave = async () => {
    const selectedPageInfo = pages.find(p => p.id === selectedPage);
    if (!selectedPageInfo) return;

    const seoSetting = {
      ...currentSEOSetting,
      entity_type: selectedPageInfo.type,
      entity_id: selectedPageInfo.type === 'page' ? null : selectedPage,
      page_path: selectedPageInfo.type === 'page' ? selectedPageInfo.url : null,
      meta_title: seoData.title,
      meta_description: seoData.description,
      keywords: seoData.keywords,
      og_title: seoData.ogTitle,
      og_description: seoData.ogDescription,
      og_image_url: seoData.ogImage,
      canonical_url: seoData.canonicalUrl,
      noindex: seoData.noindex,
      nofollow: seoData.nofollow,
    };

    const success = await saveSEOSetting(seoSetting);
    if (success) {
      // Refetch all content to ensure we have the latest data
      await Promise.all([
        refetchProperties(),
        refetchBlogs(),
        refetchExperiences()
      ]);
      toast({
        title: 'Success!',
        description: 'SEO settings saved successfully',
      });
    }
  };

  const autoFillFromTitle = () => {
    const selectedPageInfo = pages.find(p => p.id === selectedPage);
    let fieldsUpdated = 0;

    if (!seoData.description && selectedPageInfo) {
      handleInputChange('description', `Discover ${selectedPageInfo.name.toLowerCase()} at RestNest - premium vacation rentals and curated experiences in stunning locations.`);
      fieldsUpdated++;
    }
    if (!seoData.ogTitle && seoData.title) {
      handleInputChange('ogTitle', seoData.title);
      fieldsUpdated++;
    }
    if (!seoData.ogDescription && seoData.description) {
      handleInputChange('ogDescription', seoData.description);
      fieldsUpdated++;
    }
    if (!seoData.keywords && selectedPageInfo) {
      const defaultKeywords = selectedPageInfo.type === 'property'
        ? 'luxury rental, vacation home, premium stay'
        : selectedPageInfo.type === 'experience'
        ? 'curated experience, travel activity, guest experience'
        : selectedPageInfo.type === 'blog'
        ? 'travel guide, vacation tips, destination insights'
        : 'restnest, vacation rentals, luxury stays';
      handleInputChange('keywords', defaultKeywords);
      fieldsUpdated++;
    }

    toast({
      title: fieldsUpdated > 0 ? 'Auto-filled!' : 'Already complete',
      description: fieldsUpdated > 0 ? `${fieldsUpdated} field${fieldsUpdated > 1 ? 's' : ''} populated with smart defaults` : 'All fields already have values',
    });
  };

  const clearAllFields = () => {
    setSeoData({
      title: '',
      description: '',
      keywords: '',
      ogTitle: '',
      ogDescription: '',
      ogImage: '',
      canonicalUrl: '',
      noindex: false,
      nofollow: false
    });
    toast({
      title: 'Cleared',
      description: 'All SEO fields have been cleared',
    });
  };
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">SEO Manager</h1>
          <p className="mt-2 text-gray-600">Manage meta titles, descriptions, and SEO settings for all pages</p>
        </div>
        <div className="flex gap-2">
          <Button onClick={autoFillFromTitle} variant="outline" className="gap-2">
            <Sparkles className="h-4 w-4" />
            Auto-fill
          </Button>
          <Button onClick={clearAllFields} variant="outline" className="gap-2 text-red-600 hover:text-red-700">
            Clear All
          </Button>
        </div>
      </div>

      {/* SEO Health Score */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card className="bg-gradient-to-br from-amber-50 to-amber-100 border-amber-200 md:col-span-2">
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-semibold text-gray-900">SEO Health Score</h3>
                <p className="text-sm text-gray-600 mt-1">Current page optimization status</p>
              </div>
              <div className="text-center">
                <div className={`text-4xl font-bold ${health.percentage >= 80 ? 'text-green-600' : health.percentage >= 50 ? 'text-amber-600' : 'text-red-600'}`}>
                  {Math.round(health.percentage)}%
                </div>
                <div className="text-sm text-gray-600">{health.score}/{health.total} checks</div>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Badge variant={health.checks.hasTitle ? "default" : "secondary"} className="gap-1">
                {health.checks.hasTitle ? <CheckCircle2 className="h-3 w-3" /> : <AlertCircle className="h-3 w-3" />}
                Title
              </Badge>
              <Badge variant={health.checks.hasDescription ? "default" : "secondary"} className="gap-1">
                {health.checks.hasDescription ? <CheckCircle2 className="h-3 w-3" /> : <AlertCircle className="h-3 w-3" />}
                Description
              </Badge>
              <Badge variant={health.checks.hasKeywords ? "default" : "secondary"} className="gap-1">
                {health.checks.hasKeywords ? <CheckCircle2 className="h-3 w-3" /> : <AlertCircle className="h-3 w-3" />}
                Keywords
              </Badge>
              <Badge variant={health.checks.hasOG ? "default" : "secondary"} className="gap-1">
                {health.checks.hasOG ? <CheckCircle2 className="h-3 w-3" /> : <AlertCircle className="h-3 w-3" />}
                Open Graph
              </Badge>
              <Badge variant={health.checks.hasCanonical ? "default" : "secondary"} className="gap-1">
                {health.checks.hasCanonical ? <CheckCircle2 className="h-3 w-3" /> : <AlertCircle className="h-3 w-3" />}
                Canonical
              </Badge>
            </div>
          </CardContent>
        </Card>

        {/* Recommendations */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Quick Tips</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {recommendations.slice(0, 3).map((rec, index) => (
              <div key={index} className={`text-xs p-2 rounded-lg flex items-start gap-2 ${
                rec.type === 'error' ? 'bg-red-50 text-red-700' :
                rec.type === 'warning' ? 'bg-amber-50 text-amber-700' :
                'bg-green-50 text-green-700'
              }`}>
                {rec.type === 'error' ? <AlertCircle className="h-3 w-3 mt-0.5 flex-shrink-0" /> :
                 rec.type === 'warning' ? <AlertCircle className="h-3 w-3 mt-0.5 flex-shrink-0" /> :
                 <CheckCircle2 className="h-3 w-3 mt-0.5 flex-shrink-0" />}
                <span className="flex-1">{rec.text}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {loading && (
        <div className="flex items-center justify-center py-8">
          <span>Loading SEO settings...</span>
        </div>
      )}

      {error && (
        <Card>
          <CardContent className="p-6">
            <p className="text-red-600">Error: {error}</p>
          </CardContent>
        </Card>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Page Selection */}
        <div className="lg:col-span-1">
          <Card>
            <CardHeader>
              <CardTitle>Select Page</CardTitle>
              <div className="space-y-3">
                <div className="relative">
                  <Search className="absolute left-3 top-3 h-4 w-4 text-gray-400" />
                  <Input
                    placeholder="Search pages..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-10"
                  />
                </div>
                <Select value={filterType} onValueChange={setFilterType}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Types</SelectItem>
                    <SelectItem value="page">Static Pages</SelectItem>
                    <SelectItem value="property">Properties</SelectItem>
                    <SelectItem value="blog">Blog Posts</SelectItem>
                    <SelectItem value="experience">Experiences</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <div className="max-h-96 overflow-y-auto">
                {filteredPages.length === 0 ? (
                  <div className="p-8 text-center text-gray-500">
                    <Search className="h-8 w-8 mx-auto mb-2 opacity-50" />
                    <p>No pages found</p>
                  </div>
                ) : (
                  filteredPages.map((page) => {
                    const pageSEO = seoSettings.find(s =>
                      s.entity_type === page.type &&
                      (s.entity_id === page.id || s.page_path === page.url)
                    );
                    const isConfigured = !!pageSEO;

                    return (
                      <button
                        key={page.id}
                        onClick={() => setSelectedPage(page.id)}
                        className={`w-full text-left p-4 hover:bg-gray-50 border-b transition-colors ${
                          selectedPage === page.id ? 'bg-amber-50 border-amber-200' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex-1 min-w-0">
                            <div className="font-medium text-gray-900 flex items-center gap-2">
                              {page.name}
                              {isConfigured && <CheckCircle2 className="h-4 w-4 text-green-600 flex-shrink-0" />}
                            </div>
                            <div className="text-sm text-gray-600 truncate">{page.url}</div>
                          </div>
                          <Badge variant="outline" className="capitalize ml-2">
                            {page.type}
                          </Badge>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* SEO Form */}
        <div className="lg:col-span-2 space-y-6">
          <Tabs defaultValue="basic" className="w-full">
            <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger value="basic">Basic SEO</TabsTrigger>
              <TabsTrigger value="social">Social Media</TabsTrigger>
              <TabsTrigger value="preview">Preview</TabsTrigger>
            </TabsList>

            <TabsContent value="basic" className="space-y-4 mt-4">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <FileText className="h-5 w-5" />
                    Basic SEO Settings
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <Label htmlFor="title">Meta Title</Label>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => copyToClipboard(seoData.title, 'Title')}
                        className="h-7 text-xs gap-1"
                      >
                        <Copy className="h-3 w-3" />
                        Copy
                      </Button>
                    </div>
                    <Input
                      id="title"
                      value={seoData.title}
                      onChange={(e) => handleInputChange('title', e.target.value)}
                      placeholder="Page title for search engines"
                    />
                    <p className={`text-sm mt-1 ${seoData.title.length > 60 || seoData.title.length < 30 ? 'text-red-500' : 'text-green-600'}`}>
                      {seoData.title.length}/60 characters {seoData.title.length >= 30 && seoData.title.length <= 60 ? '✓' : '⚠️'}
                    </p>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <Label htmlFor="description">Meta Description</Label>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => copyToClipboard(seoData.description, 'Description')}
                        className="h-7 text-xs gap-1"
                      >
                        <Copy className="h-3 w-3" />
                        Copy
                      </Button>
                    </div>
                    <Textarea
                      id="description"
                      value={seoData.description}
                      onChange={(e) => handleInputChange('description', e.target.value)}
                      rows={3}
                      placeholder="Brief description for search engine results"
                    />
                    <p className={`text-sm mt-1 ${seoData.description.length > 160 || seoData.description.length < 120 ? 'text-red-500' : 'text-green-600'}`}>
                      {seoData.description.length}/160 characters {seoData.description.length >= 120 && seoData.description.length <= 160 ? '✓' : '⚠️'}
                    </p>
                  </div>

                  <div>
                    <Label htmlFor="keywords">Keywords (comma-separated)</Label>
                    <Textarea
                      id="keywords"
                      value={seoData.keywords}
                      onChange={(e) => handleInputChange('keywords', e.target.value)}
                      rows={2}
                      placeholder="luxury rentals, vacation homes, premium stays"
                    />
                    <div className="flex items-center justify-between mt-1">
                      <p className="text-sm text-gray-500">
                        {seoData.keywords.split(',').filter(k => k.trim()).length} keywords
                      </p>
                      {seoData.keywords && (
                        <div className="flex flex-wrap gap-1">
                          {seoData.keywords.split(',').slice(0, 3).map((keyword, i) => (
                            <Badge key={i} variant="outline" className="text-xs">
                              {keyword.trim()}
                            </Badge>
                          ))}
                          {seoData.keywords.split(',').length > 3 && (
                            <Badge variant="outline" className="text-xs">
                              +{seoData.keywords.split(',').length - 3}
                            </Badge>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div>
                    <Label htmlFor="canonicalUrl">Canonical URL</Label>
                    <Input
                      id="canonicalUrl"
                      value={seoData.canonicalUrl}
                      onChange={(e) => handleInputChange('canonicalUrl', e.target.value)}
                      placeholder="https://restnest.ca/page-url"
                    />
                  </div>

                  <div className="flex items-center gap-6 pt-2">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={seoData.noindex}
                        onChange={(e) => handleInputChange('noindex', e.target.checked)}
                        className="rounded"
                      />
                      <span className="text-sm">No Index (hide from search)</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={seoData.nofollow}
                        onChange={(e) => handleInputChange('nofollow', e.target.checked)}
                        className="rounded"
                      />
                      <span className="text-sm">No Follow (don't follow links)</span>
                    </label>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="social" className="space-y-4 mt-4">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Globe className="h-5 w-5" />
                    Open Graph & Social Media
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <Label htmlFor="ogTitle">Social Media Title</Label>
                    <Input
                      id="ogTitle"
                      value={seoData.ogTitle}
                      onChange={(e) => handleInputChange('ogTitle', e.target.value)}
                      placeholder="Title when shared on social media"
                    />
                  </div>

                  <div>
                    <Label htmlFor="ogDescription">Social Media Description</Label>
                    <Textarea
                      id="ogDescription"
                      value={seoData.ogDescription}
                      onChange={(e) => handleInputChange('ogDescription', e.target.value)}
                      rows={2}
                      placeholder="Description when shared on social media"
                    />
                  </div>

                  <div>
                    <Label htmlFor="ogImage">Social Media Image URL</Label>
                    <Input
                      id="ogImage"
                      value={seoData.ogImage}
                      onChange={(e) => handleInputChange('ogImage', e.target.value)}
                      placeholder="https://restnest.ca/images/og-image.jpg"
                    />
                    {seoData.ogImage && (
                      <div className="mt-3 border rounded-lg overflow-hidden">
                        <img
                          src={seoData.ogImage}
                          alt="OG Preview"
                          className="w-full h-48 object-cover"
                          onError={(e) => { e.currentTarget.src = 'https://via.placeholder.com/800x400?text=Image+Not+Found'; }}
                        />
                      </div>
                    )}
                    <p className="text-xs text-gray-500 mt-2">Recommended: 1200x630px (1.91:1 ratio)</p>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="preview" className="space-y-4 mt-4">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Search className="h-5 w-5" />
                    Google Search Preview
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="p-6 border rounded-lg bg-white shadow-sm">
                    <div className="text-blue-600 text-xl hover:underline cursor-pointer font-medium">
                      {seoData.title || 'Page Title'}
                    </div>
                    <div className="text-green-700 text-sm mt-1 flex items-center gap-1">
                      <Globe className="h-3 w-3" />
                      {seoData.canonicalUrl || 'https://restnest.ca/page-url'}
                    </div>
                    <div className="text-gray-600 text-sm mt-2 leading-relaxed">
                      {seoData.description || 'No description provided'}
                    </div>
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-4">
                    <div className="p-3 bg-blue-50 rounded-lg">
                      <div className="flex items-center gap-2 text-blue-700 text-sm font-medium">
                        <TrendingUp className="h-4 w-4" />
                        Click Potential
                      </div>
                      <div className="text-2xl font-bold text-blue-900 mt-1">
                        {health.checks.hasTitle && health.checks.hasDescription ? 'High' : health.checks.hasTitle || health.checks.hasDescription ? 'Medium' : 'Low'}
                      </div>
                    </div>
                    <div className="p-3 bg-green-50 rounded-lg">
                      <div className="flex items-center gap-2 text-green-700 text-sm font-medium">
                        <Share2 className="h-4 w-4" />
                        Share Ready
                      </div>
                      <div className="text-2xl font-bold text-green-900 mt-1">
                        {health.checks.hasOG ? 'Yes' : 'No'}
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Share2 className="h-5 w-5" />
                    Social Media Preview (Facebook, LinkedIn, etc.)
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="border rounded-lg overflow-hidden bg-gray-50 shadow-sm">
                    {seoData.ogImage ? (
                      <img
                        src={seoData.ogImage}
                        alt="Social preview"
                        className="w-full h-64 object-cover"
                        onError={(e) => { e.currentTarget.style.display = 'none'; }}
                      />
                    ) : (
                      <div className="w-full h-64 bg-gradient-to-br from-amber-100 to-amber-200 flex items-center justify-center">
                        <div className="text-center text-gray-500">
                          <FileText className="h-12 w-12 mx-auto mb-2 opacity-50" />
                          <p className="text-sm">No image set</p>
                        </div>
                      </div>
                    )}
                    <div className="p-4 bg-white">
                      <div className="text-gray-500 text-xs uppercase mb-1">restnest.ca</div>
                      <div className="font-semibold text-gray-900 text-lg">
                        {seoData.ogTitle || seoData.title || 'Page Title'}
                      </div>
                      <div className="text-gray-600 text-sm mt-1 line-clamp-2">
                        {seoData.ogDescription || seoData.description || 'No description'}
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>

          <div className="flex items-center justify-between">
            <div className="flex gap-2">
              <Button onClick={handleSave} className="admin-button-primary">
                Save SEO Settings
              </Button>
              <Button
                variant="outline"
                onClick={() => window.open(pages.find(p => p.id === selectedPage)?.url, '_blank')}
              >
                Preview Page
              </Button>
            </div>
            <div className="text-sm text-gray-500">
              Last updated: {currentSEOSetting?.updated_at ? new Date(currentSEOSetting.updated_at).toLocaleDateString() : 'Never'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}