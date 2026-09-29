import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { ArrowLeft, Upload, X, Plus, Minus } from 'lucide-react';
import ReactQuill from 'react-quill';
import 'react-quill/dist/quill.snow.css';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/hooks/use-toast';
import { ExperiencePhotoManager } from './ExperiencePhotoManager';

const quillModules = {
  toolbar: [
    [{ 'header': [1, 2, 3, 4, 5, 6, false] }],
    ['bold', 'italic', 'underline', 'strike'],
    ['blockquote', 'code-block'],
    [{ 'list': 'ordered'}, { 'list': 'bullet' }],
    [{ 'align': [] }],
    ['link', 'image'],
    ['clean']
  ],
};

const quillFormats = [
  'header', 'bold', 'italic', 'underline', 'strike', 'blockquote',
  'code-block', 'list', 'bullet', 'align', 'link', 'image'
];

interface ExperienceFormProps {
  experience?: any;
  onClose: () => void;
}

export function ExperienceForm({ experience, onClose }: ExperienceFormProps) {
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const [savedExperienceId, setSavedExperienceId] = useState<string | null>(experience?.id ?? null);
  const [showPhotoManager, setShowPhotoManager] = useState(false);
  const [photoCount, setPhotoCount] = useState(0);
  const photoExperienceId = experience?.id ?? savedExperienceId;

  React.useEffect(() => {
    if (experience?.id && experience.id !== savedExperienceId) {
      setSavedExperienceId(experience.id);
    }
  }, [experience?.id]);
  const [formData, setFormData] = useState({
    title: experience?.title || '',
    slug: experience?.slug || '',
    category: experience?.category || '',
    season: experience?.season || '',
    type: experience?.type || '',
    shortDescription: experience?.short_description || '',
    description: experience?.description || '',
    duration: experience?.duration || '',
    groupSize: experience?.group_size || '',
    location: experience?.location || '',
    difficulty: experience?.difficulty || '',
    price: experience?.price || '',
    inclusions: experience?.inclusions || [''],
    featuredImage: experience?.featured_image_url || null,
    images: experience?.images || [],
    featured: experience?.is_featured || false,
    status: experience?.status || 'Draft'
  });

  // Fetch photo count when experience ID is available
  React.useEffect(() => {
    const fetchPhotoCount = async () => {
      if (!savedExperienceId) return;

      const { data, error } = await supabase
        .from('experience_images')
        .select('id', { count: 'exact' })
        .eq('experience_id', savedExperienceId);

      if (!error && data) {
        setPhotoCount(data.length);
      }
    };

    fetchPhotoCount();

    // Subscribe to photo changes
    const subscription = supabase
      .channel('experience_images_form')
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'experience_images', filter: `experience_id=eq.${savedExperienceId}` },
        () => {
          fetchPhotoCount();
        }
      )
      .subscribe();

    return () => {
      subscription.unsubscribe();
    };
  }, [savedExperienceId]);

  const handleInputChange = (field: string, value: any) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    
    // Auto-generate slug from title
    if (field === 'title') {
      const slug = value
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');
      setFormData(prev => ({ ...prev, slug }));
    }
  };

  const addInclusion = () => {
    setFormData(prev => ({
      ...prev,
      inclusions: [...prev.inclusions, '']
    }));
  };

  const removeInclusion = (index: number) => {
    setFormData(prev => ({
      ...prev,
      inclusions: prev.inclusions.filter((_, i) => i !== index)
    }));
  };

  const updateInclusion = (index: number, value: string) => {
    setFormData(prev => ({
      ...prev,
      inclusions: prev.inclusions.map((item, i) => i === index ? value : item)
    }));
  };
  const handleSave = async (publishStatus: string = 'Draft') => {
    try {
      setSaving(true);
      
      // Validate required fields
      if (!formData.title || !formData.slug || !formData.category || !formData.season || !formData.shortDescription || !formData.description || !formData.duration || !formData.groupSize || !formData.location || !formData.price) {
        toast({
          title: "Validation Error",
          description: "Please fill in all required fields.",
          variant: "destructive"
        });
        return;
      }

      const experienceData = {
        title: formData.title,
        slug: formData.slug,
        category: formData.category,
        season: formData.season,
        type: formData.type,
        short_description: formData.shortDescription,
        description: formData.description,
        duration: formData.duration,
        group_size: formData.groupSize,
        location: formData.location,
        difficulty: formData.difficulty,
        price: parseFloat(formData.price),
        inclusions: formData.inclusions.filter(inc => inc.trim()),
        featured_image_url: formData.featuredImage,
        is_featured: formData.featured,
        status: publishStatus
      };

      if (experience?.id) {
        // Update existing experience
        const { error } = await supabase
          .from('experiences')
          .update(experienceData)
          .eq('id', experience.id);
        
        if (error) throw error;
        toast({
          title: "Success",
          description: "Experience updated successfully!"
        });
      } else {
        // Create new experience
        const { data, error } = await supabase
          .from('experiences')
          .insert([experienceData])
          .select()
          .single();

        if (error) throw error;

        // Save the experience ID for photo management
        if (data) {
          setSavedExperienceId(data.id);
        }

        toast({
          title: "Success",
          description: "Experience created successfully! You can now manage photos."
        });
      }

      onClose();
    } catch (error) {
      console.error('Error saving experience:', error);
      toast({
        title: "Error",
        description: "Failed to save experience. Please try again.",
        variant: "destructive"
      });
    } finally {
      setSaving(false);
    }
  };

  const categoryOptions = [
    'Adventure', 'Culinary', 'Wine & Dining', 'Wellness', 'Culture', 'Nature', 'Luxury Transport'
  ];

  const seasonOptions = [
    'Winter', 'Spring', 'Summer', 'Fall', 'Year-round'
  ];

  const typeOptions = [
    'Signature Experience', 'Premium Experience', 'Exclusive Experience'
  ];

  const difficultyOptions = [
    'Easy', 'Moderate', 'Challenging', 'Expert'
  ];

  const locationOptions = [
    'Whistler', 'Kelowna', 'Vancouver', 'Victoria', 'Various locations throughout British Columbia'
  ];

  if (showPhotoManager && savedExperienceId) {
    return (
      <ExperiencePhotoManager
        experienceId={savedExperienceId}
        experienceName={formData.title}
        onClose={() => setShowPhotoManager(false)}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button variant="ghost" onClick={onClose}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Experiences
          </Button>
          <div>
            <h1 className="text-3xl font-bold text-gray-900">
              {experience ? 'Edit Experience' : 'Add New Experience'}
            </h1>
            <p className="text-gray-600">
              {experience ? `Editing ${experience.title}` : 'Create a new luxury experience'}
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <Button 
            variant="outline" 
            onClick={() => handleSave('Draft')}
            disabled={saving}
          >
            {saving ? 'Saving...' : 'Save Draft'}
          </Button>
          <Button 
            onClick={() => handleSave('Published')}
            disabled={saving}
          >
            {saving ? 'Publishing...' : 'Publish Experience'}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Main Form */}
        <div className="lg:col-span-2 space-y-6">
          {/* Basic Information */}
          <Card>
            <CardHeader>
              <CardTitle>Basic Information</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="title">Experience Title *</Label>
                <Input
                  id="title"
                  value={formData.title}
                  onChange={(e) => handleInputChange('title', e.target.value)}
                  placeholder="e.g., Heli Skiing"
                />
              </div>

              <div>
                <Label htmlFor="slug">URL Slug *</Label>
                <Input
                  id="slug"
                  value={formData.slug}
                  onChange={(e) => handleInputChange('slug', e.target.value)}
                  placeholder="e.g., heli-skiing"
                />
                <p className="text-sm text-gray-500 mt-1">
                  URL: restnest.ca/experiences/{formData.slug}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <Label htmlFor="category">Category *</Label>
                  <Select value={formData.category} onValueChange={(value) => handleInputChange('category', value)}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select category" />
                    </SelectTrigger>
                    <SelectContent>
                      {categoryOptions.map((category) => (
                        <SelectItem key={category} value={category.toLowerCase()}>
                          {category}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="season">Season *</Label>
                  <Select value={formData.season} onValueChange={(value) => handleInputChange('season', value)}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select season" />
                    </SelectTrigger>
                    <SelectContent>
                      {seasonOptions.map((season) => (
                        <SelectItem key={season} value={season.toUpperCase()}>
                          {season}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="type">Type</Label>
                  <Select value={formData.type} onValueChange={(value) => handleInputChange('type', value)}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select type" />
                    </SelectTrigger>
                    <SelectContent>
                      {typeOptions.map((type) => (
                        <SelectItem key={type} value={type}>
                          {type}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div>
                <Label htmlFor="price">Price *</Label>
                <Input
                  id="price"
                  type="number"
                  value={formData.price}
                  onChange={(e) => handleInputChange('price', e.target.value)}
                  placeholder="2500"
                />
              </div>
            </CardContent>
          </Card>

          {/* Descriptions */}
          <Card>
            <CardHeader>
              <CardTitle>Experience Descriptions</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="shortDescription">Short Description *</Label>
                <Textarea
                  id="shortDescription"
                  value={formData.shortDescription}
                  onChange={(e) => handleInputChange('shortDescription', e.target.value)}
                  rows={3}
                  placeholder="Brief tagline that appears under the title (max 200 characters)"
                  maxLength={200}
                />
                <p className="text-sm text-gray-500 mt-1">
                  {formData.shortDescription.length}/200 characters
                </p>
              </div>
              
              <div>
                <Label htmlFor="description">Full Description *</Label>
                <div className="mt-2">
                  <ReactQuill
                    theme="snow"
                    value={formData.description}
                    onChange={(value) => handleInputChange('description', value)}
                    modules={quillModules}
                    formats={quillFormats}
                    placeholder="Detailed experience description including what guests can expect, the journey, activities, and special features..."
                    className="bg-white"
                    style={{ minHeight: '400px' }}
                  />
                </div>
                <p className="text-sm text-gray-500 mt-2">
                  Use the formatting toolbar to create headings, lists, bold/italic text, links, and more.
                </p>
              </div>
            </CardContent>
          </Card>

          {/* Experience Details */}
          <Card>
            <CardHeader>
              <CardTitle>Experience Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="duration">Duration *</Label>
                  <Input
                    id="duration"
                    value={formData.duration}
                    onChange={(e) => handleInputChange('duration', e.target.value)}
                    placeholder="e.g., Full day (8 hours)"
                  />
                </div>
                <div>
                  <Label htmlFor="groupSize">Group Size *</Label>
                  <Input
                    id="groupSize"
                    value={formData.groupSize}
                    onChange={(e) => handleInputChange('groupSize', e.target.value)}
                    placeholder="e.g., 4-5 people per group"
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="location">Location *</Label>
                <Select value={formData.location} onValueChange={(value) => handleInputChange('location', value)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select location" />
                  </SelectTrigger>
                  <SelectContent>
                    {locationOptions.map((location) => (
                      <SelectItem key={location} value={location}>
                        {location}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label htmlFor="difficulty">Difficulty Level</Label>
                <Select value={formData.difficulty} onValueChange={(value) => handleInputChange('difficulty', value)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select difficulty" />
                  </SelectTrigger>
                  <SelectContent>
                    {difficultyOptions.map((difficulty) => (
                      <SelectItem key={difficulty} value={difficulty.toLowerCase()}>
                        {difficulty}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>

          {/* What's Included */}
          <Card>
            <CardHeader>
              <CardTitle>What's Included</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {formData.inclusions.map((inclusion, index) => (
                <div key={index} className="flex gap-2">
                  <Input
                    value={inclusion}
                    onChange={(e) => updateInclusion(index, e.target.value)}
                    placeholder="e.g., Multiple helicopter lifts (6-8 runs)"
                    className="flex-1"
                  />
                  {formData.inclusions.length > 1 && (
                    <Button
                      variant="outline"
                      size="icon"
                      onClick={() => removeInclusion(index)}
                    >
                      <Minus className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              ))}
              <Button
                variant="outline"
                onClick={addInclusion}
                className="w-full"
              >
                <Plus className="h-4 w-4 mr-2" />
                Add Inclusion
              </Button>
            </CardContent>
          </Card>
        </div>

        {/* Sidebar */}
        <div className="space-y-6">
          {/* Status & Actions */}
          <Card>
            <CardHeader>
              <CardTitle>Publishing</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="status">Status</Label>
                <Select value={formData.status} onValueChange={(value) => handleInputChange('status', value)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Draft">Draft</SelectItem>
                    <SelectItem value="Published">Published</SelectItem>
                    <SelectItem value="Archived">Archived</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center space-x-2">
                <Checkbox
                  id="featured"
                  checked={formData.featured}
                  onCheckedChange={(checked) => handleInputChange('featured', checked)}
                />
                <Label htmlFor="featured" className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">
                  Featured Experience
                </Label>
              </div>
              <p className="text-sm text-gray-500">
                Featured experiences appear on the home page
              </p>
            </CardContent>
          </Card>

          {/* Photo Summary */}
          <Card>
            <CardHeader>
              <CardTitle>Photos</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-center py-8 border-2 border-dashed border-gray-300 rounded-lg">
                <Upload className="h-8 w-8 mx-auto text-gray-400" />
                <p className="mt-2 text-sm text-gray-600">
                  {photoCount} photos uploaded
                </p>
                <p className="text-xs text-gray-500 mb-2">
                  Featured image: {formData.featuredImage ? 'Set' : 'Not set'}
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-2"
                  onClick={() => setShowPhotoManager(true)}
                  disabled={!photoExperienceId}
                >
                  Manage Photos
                </Button>
                {!photoExperienceId && (
                  <p className="text-xs text-gray-500 mt-2">Save experience first to manage photos</p>
                )}
              </div>
            </CardContent>
          </Card>

          {/* SEO Preview */}
          <Card>
            <CardHeader>
              <CardTitle>SEO Preview</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                <div className="text-blue-600 text-sm">
                  {formData.title || 'Experience Title'} | RestNest Luxury Experiences
                </div>
                <div className="text-green-600 text-xs">
                  restnest.ca/experiences/{formData.slug || 'experience-slug'}
                </div>
                <div className="text-gray-600 text-sm">
                  {formData.shortDescription || 'Experience short description will appear here...'}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

    </div>
  );
}