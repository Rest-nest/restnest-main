import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ArrowLeft, Upload, Trash2, GripVertical, Star, Eye, Image, FolderOpen, Download, Plus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/hooks/use-toast';

interface Photo {
  id: string;
  name: string;
  is_featured: boolean;
  category: string;
  image_url: string;
  caption?: string;
  order_index: number;
  created_at: string;
}

interface PropertyImageCategoryConfig {
  id: string;
  slug: string;
  name: string;
  display_order: number;
  max_images: number;
}

interface PhotoManagerProps {
  propertyId: string | null;
  propertyName: string;
  onClose: () => void;
}

export function PhotoManager({ propertyId, propertyName, onClose }: PhotoManagerProps) {
  const { toast } = useToast();
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [categoryConfigs, setCategoryConfigs] = useState<PropertyImageCategoryConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedCategory, setSelectedCategory] = useState('all');
  const [selectedPhotos, setSelectedPhotos] = useState<string[]>([]);
  const [draggedPhoto, setDraggedPhoto] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<{ [key: string]: number }>({});

  const slugifyCategory = (value: string) =>
    value
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'uncategorized';

  const buildDefaultCategoryConfigs = (existingPhotos: Photo[] = []): PropertyImageCategoryConfig[] => {
    const existingCategories = Array.from(
      new Set(
        existingPhotos
          .map((photo) => photo.category?.trim())
          .filter((category): category is string => Boolean(category))
      )
    );

    if (existingCategories.length > 0) {
      return existingCategories.map((category, index) => ({
        id: `${slugifyCategory(category)}-${index + 1}`,
        slug: slugifyCategory(category),
        name: category
          .split(/[-_]/)
          .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
          .join(' '),
        display_order: index,
        max_images: existingPhotos.filter((photo) => slugifyCategory(photo.category || '') === slugifyCategory(category)).length || 1,
      }));
    }

    return [
      { id: 'showcase', slug: 'showcase', name: 'Showcase', display_order: 0, max_images: 2 },
      { id: 'exterior', slug: 'exterior', name: 'Exterior', display_order: 1, max_images: 3 },
      { id: 'bedrooms', slug: 'bedrooms', name: 'Bedrooms', display_order: 2, max_images: 2 },
    ];
  };

  // Fetch photos from Supabase
  useEffect(() => {
    const fetchPhotos = async () => {
      if (!propertyId) {
        setLoading(false);
        setPhotos([]);
        setCategoryConfigs([]);
        return;
      }
      
      try {
        setLoading(true);
        const [{ data, error }, { data: propertyData, error: propertyError }] = await Promise.all([
          supabase
          .from('property_images')
          .select('*')
          .eq('property_id', propertyId)
          .order('order_index', { ascending: true }),
          supabase
            .from('properties')
            .select('image_category_config')
            .eq('id', propertyId)
            .single()
        ]);

        if (error) throw error;
        if (propertyError) throw propertyError;
        const nextPhotos = data || [];
        setPhotos(nextPhotos);
        const savedConfig = Array.isArray(propertyData?.image_category_config)
          ? propertyData.image_category_config
          : [];
        setCategoryConfigs(
          savedConfig.length > 0
            ? [...savedConfig].sort((a, b) => (a.display_order ?? 999) - (b.display_order ?? 999))
            : buildDefaultCategoryConfigs(nextPhotos)
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to fetch photos');
      } finally {
        setLoading(false);
      }
    };

    fetchPhotos();
  }, [propertyId]);

  const configuredCategories = [...categoryConfigs].sort((a, b) => a.display_order - b.display_order);
  const configuredSlugs = new Set(configuredCategories.map((category) => category.slug));
  const uncategorizedCount = photos.filter((photo) => !photo.category || !configuredSlugs.has(photo.category)).length;

  const categories = [
    { value: 'all', label: 'All Photos', count: photos.length },
    ...configuredCategories.map((category) => ({
      value: category.slug,
      label: category.name,
      count: photos.filter((photo) => photo.category === category.slug).length,
    })),
    ...(uncategorizedCount > 0
      ? [{ value: 'uncategorized', label: 'Uncategorized', count: uncategorizedCount }]
      : []),
  ];

  const filteredPhotos = selectedCategory === 'all' 
    ? photos 
    : selectedCategory === 'uncategorized'
      ? photos.filter(photo => !photo.category || !configuredSlugs.has(photo.category))
      : photos.filter(photo => photo.category === selectedCategory);

  const saveCategoryConfigs = async (nextConfigs: PropertyImageCategoryConfig[]) => {
    if (!propertyId) return;

    const payload = nextConfigs.map((config, index) => ({
      ...config,
      display_order: index,
      max_images: Math.max(1, Number(config.max_images) || 1),
    }));

    const { error } = await supabase
      .from('properties')
      .update({ image_category_config: payload })
      .eq('id', propertyId);

    if (error) throw error;

    setCategoryConfigs(payload);
  };

  const handleAddCategory = async () => {
    const nextName = `Category ${categoryConfigs.length + 1}`;
    const nextSlugBase = slugifyCategory(nextName);
    let nextSlug = nextSlugBase;
    let suffix = 2;

    while (categoryConfigs.some((category) => category.slug === nextSlug)) {
      nextSlug = `${nextSlugBase}-${suffix}`;
      suffix += 1;
    }

    const nextConfigs = [
      ...categoryConfigs,
      {
        id: crypto.randomUUID(),
        slug: nextSlug,
        name: nextName,
        display_order: categoryConfigs.length,
        max_images: 3,
      },
    ];

    try {
      await saveCategoryConfigs(nextConfigs);
      toast({
        title: 'Success',
        description: 'Image category added.',
      });
    } catch (error) {
      console.error('Error adding category:', error);
      toast({
        title: 'Error',
        description: 'Failed to add image category.',
        variant: 'destructive',
      });
    }
  };

  const handleCategoryFieldChange = (id: string, field: 'name' | 'max_images', value: string) => {
    setCategoryConfigs((prev) =>
      prev.map((category) => {
        if (category.id !== id) return category;

        if (field === 'name') {
          return {
            ...category,
            name: value,
            slug: slugifyCategory(value),
          };
        }

        return {
          ...category,
          max_images: Math.max(1, Number(value) || 1),
        };
      })
    );
  };

  const handleSaveCategories = async () => {
    try {
      const dedupedConfigs = categoryConfigs.map((category, index) => {
        let slug = slugifyCategory(category.slug || category.name);
        const duplicateCount = categoryConfigs
          .slice(0, index)
          .filter((prevCategory) => slugifyCategory(prevCategory.slug || prevCategory.name) === slug).length;
        if (duplicateCount > 0) {
          slug = `${slug}-${duplicateCount + 1}`;
        }

        return {
          ...category,
          slug,
          display_order: index,
        };
      });

      await saveCategoryConfigs(dedupedConfigs);
      toast({
        title: 'Success',
        description: 'Image categories saved.',
      });
    } catch (error) {
      console.error('Error saving categories:', error);
      toast({
        title: 'Error',
        description: 'Failed to save image categories.',
        variant: 'destructive',
      });
    }
  };

  const handleRemoveCategory = async (id: string) => {
    const nextConfigs = categoryConfigs.filter((category) => category.id !== id);

    try {
      await saveCategoryConfigs(nextConfigs);
      toast({
        title: 'Success',
        description: 'Category removed. Existing images were kept and may appear as uncategorized.',
      });
    } catch (error) {
      console.error('Error removing category:', error);
      toast({
        title: 'Error',
        description: 'Failed to remove category.',
        variant: 'destructive',
      });
    }
  };

  const syncPropertyFeaturedImage = async (imageUrl: string | null) => {
    if (!propertyId) return;

    const { error } = await supabase
      .from('properties')
      .update({ featured_image_url: imageUrl })
      .eq('id', propertyId);

    if (error) {
      throw error;
    }
  };

  const setFeatured = async (photoId: string) => {
    if (!propertyId) return;
    
    try {
      // First, remove featured status from all photos
      await supabase
        .from('property_images')
        .update({ is_featured: false })
        .eq('property_id', propertyId);

      // Then set the selected photo as featured
      const { error } = await supabase
        .from('property_images')
        .update({ is_featured: true })
        .eq('id', photoId);

      if (error) throw error;

      const featuredPhoto = photos.find((photo) => photo.id === photoId);
      await syncPropertyFeaturedImage(featuredPhoto?.image_url ?? null);

      setPhotos(prev => prev.map(photo => ({
        ...photo,
        is_featured: photo.id === photoId
      })));

      toast({
        title: "Success",
        description: "Featured image updated!"
      });
    } catch (error) {
      console.error('Error setting featured image:', error);
      toast({
        title: "Error",
        description: "Failed to update featured image.",
        variant: "destructive"
      });
    }
  };

  const deletePhoto = async (photoId: string) => {
    try {
      const deletedPhoto = photos.find((photo) => photo.id === photoId);

      const { error } = await supabase
        .from('property_images')
        .delete()
        .eq('id', photoId);

      if (error) throw error;

      const remainingPhotos = photos.filter((photo) => photo.id !== photoId);

      if (deletedPhoto?.is_featured) {
        const nextFeaturedPhoto =
          remainingPhotos.find((photo) => photo.is_featured) ??
          remainingPhotos[0] ??
          null;

        if (nextFeaturedPhoto) {
          await supabase
            .from('property_images')
            .update({ is_featured: false })
            .eq('property_id', propertyId);

          await supabase
            .from('property_images')
            .update({ is_featured: true })
            .eq('id', nextFeaturedPhoto.id);

          await syncPropertyFeaturedImage(nextFeaturedPhoto.image_url);

          nextFeaturedPhoto.is_featured = true;
        } else {
          await syncPropertyFeaturedImage(null);
        }
      }

      setPhotos(remainingPhotos);
      setSelectedPhotos(prev => prev.filter(id => id !== photoId));

      toast({
        title: "Success",
        description: "Photo deleted successfully!"
      });
    } catch (error) {
      console.error('Error deleting photo:', error);
      toast({
        title: "Error",
        description: "Failed to delete photo.",
        variant: "destructive"
      });
    }
  };

  const handlePhotoSelect = (photoId: string, selected: boolean) => {
    if (selected) {
      setSelectedPhotos(prev => [...prev, photoId]);
    } else {
      setSelectedPhotos(prev => prev.filter(id => id !== photoId));
    }
  };

  const handleBulkDelete = async () => {
    try {
      const { error } = await supabase
        .from('property_images')
        .delete()
        .in('id', selectedPhotos);

      if (error) throw error;

      setPhotos(prev => prev.filter(photo => !selectedPhotos.includes(photo.id)));
      setSelectedPhotos([]);

      toast({
        title: "Success",
        description: `${selectedPhotos.length} photos deleted successfully!`
      });
    } catch (error) {
      console.error('Error deleting photos:', error);
      toast({
        title: "Error",
        description: "Failed to delete photos.",
        variant: "destructive"
      });
    }
  };

  const handleBulkCategoryChange = async (newCategory: string) => {
    try {
      const { error } = await supabase
        .from('property_images')
        .update({ category: newCategory })
        .in('id', selectedPhotos);

      if (error) throw error;

      setPhotos(prev => prev.map(photo => 
        selectedPhotos.includes(photo.id) 
          ? { ...photo, category: newCategory }
          : photo
      ));

      toast({
        title: "Success",
        description: `${selectedPhotos.length} photos updated!`
      });
    } catch (error) {
      console.error('Error updating photos:', error);
      toast({
        title: "Error",
        description: "Failed to update photos.",
        variant: "destructive"
      });
    }
  };

  const handleDragStart = (photoId: string) => {
    setDraggedPhoto(photoId);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = (e: React.DragEvent, targetIndex: number) => {
    e.preventDefault();
    if (draggedPhoto === null) return;

    const draggedIndex = photos.findIndex(p => p.id === draggedPhoto);
    if (draggedIndex === -1) return;

    // Find the target photo index in the main photos array
    const targetPhoto = filteredPhotos[targetIndex];
    const actualTargetIndex = photos.findIndex(p => p.id === targetPhoto.id);
    
    if (actualTargetIndex === -1) return;

    // Create a new photos array with reordered items
    const newPhotos = [...photos];
    const draggedItem = newPhotos[draggedIndex];
    
    // Remove from old position
    newPhotos.splice(draggedIndex, 1);
    
    // Insert at new position (adjust index if dragging to a position after the original)
    const insertIndex = draggedIndex < actualTargetIndex ? actualTargetIndex - 1 : actualTargetIndex;
    newPhotos.splice(insertIndex, 0, draggedItem);

    setPhotos(newPhotos);
    setDraggedPhoto(null);
  };

  const handleFileUpload = async (files: FileList | null) => {
    if (!propertyId) {
      toast({
        title: "Error",
        description: "Please save the property first before uploading photos.",
        variant: "destructive"
      });
      return;
    }
    
    if (!files) return;

    Array.from(files).forEach(async (file, index) => {
      // Start upload progress simulation
      setUploadProgress(prev => ({ ...prev, [file.name]: 0 }));
      
      try {
        // Upload file to Supabase Storage
        const fileExt = file.name.split('.').pop();
        const fileName = `${propertyId}/${Date.now()}-${index}.${fileExt}`;
        
        const { data: uploadData, error: uploadError} = await supabase.storage
          .from('stoarge')
          .upload(fileName, file);

        if (uploadError) throw uploadError;

        // Get public URL
        const { data: { publicUrl } } = supabase.storage
          .from('stoarge')
          .getPublicUrl(fileName);

        // Verify user is authenticated before database insert
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) {
          throw new Error('User not authenticated. Please log in again.');
        }

        // Save to database
        const { data: insertData, error: dbError } = await supabase
          .from('property_images')
          .insert([{
            property_id: propertyId,
            image_url: publicUrl,
            caption: null,
            category:
              selectedCategory !== 'all' && selectedCategory !== 'uncategorized'
                ? selectedCategory
                : configuredCategories[0]?.slug || null,
            is_featured: photos.length === 0,
            order_index: photos.length + index + 1
          }])
          .select()
          .single();

        if (dbError) {
          console.error('Database insert error:', dbError);
          throw new Error(`Database error: ${dbError.message}`);
        }

        if (photos.length === 0 && insertData?.image_url) {
          await syncPropertyFeaturedImage(insertData.image_url);
        }

        setUploadProgress(prev => ({ ...prev, [file.name]: 100 }));
        
        // Refresh photos
        const { data: newPhotos, error: fetchError } = await supabase
          .from('property_images')
          .select('*')
          .eq('property_id', propertyId)
          .order('order_index', { ascending: true });

        if (!fetchError) {
          setPhotos(newPhotos || []);
        }

        toast({
          title: "Success",
          description: `${file.name} uploaded successfully!`
        });

      } catch (error) {
        console.error('Error uploading file:', error);
        toast({
          title: "Error",
          description: `Failed to upload ${file.name}`,
          variant: "destructive"
        });
        setUploadProgress(prev => {
          const { [file.name]: removed, ...rest } = prev;
          return rest;
        });
      }
    });
  };

  useEffect(() => {
    if (selectedCategory === 'all') return;
    const hasSelectedCategory = categories.some((category) => category.value === selectedCategory);
    if (!hasSelectedCategory) {
      setSelectedCategory('all');
    }
  }, [categories, selectedCategory]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button variant="ghost" onClick={onClose}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Property
          </Button>
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Photo Manager</h1>
            <p className="text-gray-600">
              {propertyName} - {propertyId ? `${photos.length} photos` : 'Property not saved yet'}
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline">
            <Download className="h-4 w-4 mr-2" />
            Export All
          </Button>
          <Button onClick={async () => {
            try {
              // Update order_index for all photos
              const updates = photos.map((photo, index) => 
                supabase
                  .from('property_images')
                  .update({ order_index: index + 1 })
                  .eq('id', photo.id)
              );
              
              await Promise.all(updates);
              
              toast({
                title: "Success",
                description: "Photo order saved successfully!"
              });
            } catch (error) {
              console.error('Error saving photo order:', error);
              toast({
                title: "Error",
                description: "Failed to save photo order.",
                variant: "destructive"
              });
            }
          }}>
            Save Changes
          </Button>
        </div>
      </div>

      {loading && (
        <div className="flex items-center justify-center py-8">
          <span>Loading photos...</span>
        </div>
      )}

      {error && (
        <Card>
          <CardContent className="p-6">
            <p className="text-red-600">Error: {error}</p>
          </CardContent>
        </Card>
      )}

      {/* Upload Area */}
      {!loading && !error && propertyId && (
        <Card>
        <CardContent className="p-6">
          <div 
            className="border-2 border-dashed border-gray-300 rounded-lg p-8 text-center hover:border-amber-400 transition-colors"
            onDrop={(e) => {
              e.preventDefault();
              handleFileUpload(e.dataTransfer.files);
            }}
            onDragOver={(e) => e.preventDefault()}
          >
            <Upload className="h-12 w-12 mx-auto text-gray-400" />
            <p className="mt-4 text-lg font-medium text-gray-900">
              Drop photos here or click to upload
            </p>
            <p className="mt-2 text-gray-600">
              Support for JPG, PNG files up to 10MB each. Upload multiple photos at once.
            </p>
            <input
              type="file"
              multiple
              accept="image/*"
              className="hidden"
              id="photo-upload"
              onChange={(e) => handleFileUpload(e.target.files)}
            />
            <label htmlFor="photo-upload">
              <Button className="mt-4" asChild>
                <span>Choose Files</span>
              </Button>
            </label>
          </div>

          {/* Upload Progress */}
          {Object.keys(uploadProgress).length > 0 && (
            <div className="mt-4 space-y-2">
              {Object.entries(uploadProgress).map(([filename, progress]) => (
                <div key={filename} className="flex items-center gap-3">
                  <div className="flex-1">
                    <div className="flex justify-between text-sm">
                      <span>{filename}</span>
                      <span>{progress}%</span>
                    </div>
                    <div className="w-full bg-gray-200 rounded-full h-2">
                      <div
                        className="bg-amber-600 h-2 rounded-full transition-all duration-300"
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
      )}

      {!loading && !error && propertyId && (
        <Card>
          <CardHeader>
            <CardTitle>Gallery Categories</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-gray-600">
              Add flexible gallery sections like Showcase, Exterior, Bedrooms, and choose how many images each section should display on the property page. Existing saved photos stay untouched.
            </p>

            <div className="space-y-3">
              {categoryConfigs.map((category, index) => (
                <div key={category.id} className="grid grid-cols-1 md:grid-cols-[1.2fr_120px_auto] gap-3 items-center rounded-lg border p-3">
                  <div>
                    <Label className="text-xs text-gray-500">Category Name</Label>
                    <Input
                      value={category.name}
                      onChange={(e) => handleCategoryFieldChange(category.id, 'name', e.target.value)}
                      placeholder="Showcase"
                    />
                    <p className="mt-1 text-xs text-gray-500">Slug: {slugifyCategory(category.slug || category.name)}</p>
                  </div>

                  <div>
                    <Label className="text-xs text-gray-500">Max Images</Label>
                    <Input
                      type="number"
                      min="1"
                      value={category.max_images}
                      onChange={(e) => handleCategoryFieldChange(category.id, 'max_images', e.target.value)}
                    />
                  </div>

                  <div className="flex items-center gap-2 md:justify-end">
                    <Badge variant="outline">#{index + 1}</Badge>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleRemoveCategory(category.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={handleAddCategory}>
                <Plus className="h-4 w-4 mr-2" />
                Add Category
              </Button>
              <Button type="button" onClick={handleSaveCategories}>
                Save Categories
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Message for unsaved property */}
      {!propertyId && (
        <Card>
          <CardContent className="p-12 text-center">
            <FolderOpen className="h-16 w-16 mx-auto text-gray-300 mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">Property Not Saved</h3>
            <p className="text-gray-600 mb-4">
              Please save the property first before managing photos.
            </p>
            <Button variant="outline" onClick={onClose}>
              Back to Property Form
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Category Filter */}
      {propertyId && (
        <Card>
        <CardContent className="p-6">
          <div className="flex gap-2 flex-wrap">
            {categories.map(category => (
              <Button
                key={category.value}
                variant={selectedCategory === category.value ? "default" : "outline"}
                size="sm"
                onClick={() => setSelectedCategory(category.value)}
                className="capitalize"
              >
                {category.label} ({category.count})
              </Button>
            ))}
          </div>
        </CardContent>
      </Card>
      )}

      {/* Bulk Actions */}
      {propertyId && selectedPhotos.length > 0 && (
        <Card className="border-amber-200 bg-amber-50">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-amber-800">
                {selectedPhotos.length} photos selected
              </p>
              <div className="flex gap-2">
                <Select onValueChange={handleBulkCategoryChange}>
                  <SelectTrigger className="w-40">
                    <SelectValue placeholder="Change category" />
                  </SelectTrigger>
                  <SelectContent>
                    {configuredCategories.map((category) => (
                      <SelectItem key={category.slug} value={category.slug}>
                        {category.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button variant="outline" size="sm" onClick={handleBulkDelete}>
                  <Trash2 className="h-4 w-4 mr-1" />
                  Delete Selected
                </Button>
                <Button variant="outline" size="sm" onClick={() => setSelectedPhotos([])}>
                  Clear Selection
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Photo Grid */}
      {propertyId && (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
        {filteredPhotos.map((photo, index) => (
          <div
            key={photo.id}
            draggable
            onDragStart={() => handleDragStart(photo.id)}
            onDragOver={handleDragOver}
            onDrop={(e) => handleDrop(e, index)}
          >
          <Card 
            className={`relative group cursor-move transition-all duration-200 ${
              draggedPhoto === photo.id ? 'opacity-50 scale-95' : 'opacity-100 scale-100'
            }`}
          >
            <CardContent className="p-2">
              {/* Selection Checkbox */}
              <div className="absolute top-3 left-3 z-10">
                <input
                  type="checkbox"
                  checked={selectedPhotos.includes(photo.id)}
                  onChange={(e) => handlePhotoSelect(photo.id, e.target.checked)}
                  className="w-4 h-4 rounded border-gray-300 text-amber-600 focus:ring-amber-500"
                />
              </div>

              <div className="aspect-video bg-gray-200 rounded-md flex items-center justify-center relative overflow-hidden">
                {photo.image_url ? (
                  <img 
                    src={photo.image_url} 
                    alt={photo.caption || `Photo ${index + 1}`}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Image className="h-8 w-8 text-gray-400" />
                )}
                
                {/* Photo Order Number */}
                <div className="absolute bottom-2 left-2 bg-black bg-opacity-70 text-white text-xs px-2 py-1 rounded">
                  #{index + 1}
                </div>

                {/* Overlay Controls */}
                <div className="absolute inset-0 bg-black bg-opacity-0 group-hover:bg-opacity-50 transition-all rounded-md flex items-center justify-center opacity-0 group-hover:opacity-100">
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setFeatured(photo.id)}
                    >
                      <Star className={`h-4 w-4 ${photo.is_featured ? 'fill-yellow-400 text-yellow-400' : ''}`} />
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                    >
                      <Eye className="h-4 w-4" />
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => deletePhoto(photo.id)}
                    >
                      <Trash2 className="h-4 w-4 text-red-500" />
                    </Button>
                  </div>
                </div>

                {/* Drag Handle */}
                <div className="absolute top-2 right-2 cursor-move opacity-0 group-hover:opacity-100 transition-opacity">
                  <GripVertical className="h-4 w-4 text-white drop-shadow-lg" />
                </div>

                {/* Featured Badge */}
                {photo.is_featured && (
                  <Badge className="absolute top-2 left-2 bg-yellow-500 text-xs">
                    <Star className="h-3 w-3 mr-1" />
                    Featured
                  </Badge>
                )}
              </div>
              
              <div className="mt-2 space-y-1">
                <p className="text-sm font-medium text-gray-900 truncate">
                  {photo.caption || `Image ${index + 1}`}
                </p>
                <div className="flex items-center justify-between">
                  <Badge variant="outline" className="text-xs capitalize">
                    {photo.category && configuredSlugs.has(photo.category) ? photo.category : 'uncategorized'}
                  </Badge>
                  <span className="text-xs text-gray-500">
                    {new Date(photo.created_at).toLocaleDateString()}
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>
          </div>
        ))}
        </div>
      )}

      {!loading && !error && propertyId && filteredPhotos.length === 0 && (
        <Card>
          <CardContent className="p-12 text-center">
            <FolderOpen className="h-16 w-16 mx-auto text-gray-300 mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">No photos in this category</h3>
            <p className="text-gray-600 mb-4">Upload some photos to get started</p>
            <Button variant="outline">Upload Photos</Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
