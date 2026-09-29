import React, { useState, useEffect } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ArrowLeft, Upload, Trash2, GripVertical, Star, Image, FolderOpen } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/hooks/use-toast';

interface ExperiencePhoto {
  id: string;
  image_url: string;
  caption?: string;
  order_index: number;
  created_at: string;
}

interface ExperiencePhotoManagerProps {
  experienceId: string | null;
  experienceName: string;
  onClose: () => void;
}

export function ExperiencePhotoManager({ experienceId, experienceName, onClose }: ExperiencePhotoManagerProps) {
  const { toast } = useToast();
  const [photos, setPhotos] = useState<ExperiencePhoto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [heroImageUrl, setHeroImageUrl] = useState<string | null>(null);

  const [selectedPhotos, setSelectedPhotos] = useState<string[]>([]);
  const [draggedPhoto, setDraggedPhoto] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<{ [key: string]: number }>({});

  // Fetch photos from Supabase
  useEffect(() => {
    const fetchPhotos = async () => {
      if (!experienceId) {
        setLoading(false);
        setPhotos([]);
        return;
      }

      try {
        setLoading(true);
        const [{ data: imagesData, error: imagesError }, { data: expData, error: expError }] = await Promise.all([
          supabase
            .from('experience_images')
            .select('*')
            .eq('experience_id', experienceId)
            .order('order_index', { ascending: true }),
          supabase
            .from('experiences')
            .select('featured_image_url')
            .eq('id', experienceId)
            .single(),
        ]);

        if (imagesError) throw imagesError;
        setPhotos(imagesData || []);
        if (!expError && expData) setHeroImageUrl(expData.featured_image_url || null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to fetch photos');
      } finally {
        setLoading(false);
      }
    };

    fetchPhotos();
  }, [experienceId]);

  const deletePhoto = async (photoId: string) => {
    try {
      const { error } = await supabase
        .from('experience_images')
        .delete()
        .eq('id', photoId);

      if (error) throw error;

      setPhotos(prev => prev.filter(photo => photo.id !== photoId));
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

  const setAsHero = async (imageUrl: string) => {
    if (!experienceId) return;
    try {
      const { error } = await supabase
        .from('experiences')
        .update({ featured_image_url: imageUrl })
        .eq('id', experienceId);
      if (error) throw error;
      setHeroImageUrl(imageUrl);
      toast({ title: 'Success', description: 'Hero image updated!' });
    } catch (err) {
      toast({ title: 'Error', description: 'Failed to set hero image.', variant: 'destructive' });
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
        .from('experience_images')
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
    if (draggedIndex === -1 || draggedIndex === targetIndex) return;

    // Create a new photos array with reordered items
    const newPhotos = [...photos];
    const draggedItem = newPhotos[draggedIndex];

    // Remove from old position
    newPhotos.splice(draggedIndex, 1);

    // Insert at new position
    const insertIndex = draggedIndex < targetIndex ? targetIndex : targetIndex;
    newPhotos.splice(insertIndex, 0, draggedItem);

    setPhotos(newPhotos);
    setDraggedPhoto(null);
  };

  const handleFileUpload = async (files: FileList | null) => {
    if (!experienceId) {
      toast({
        title: "Error",
        description: "Please save the experience first before uploading photos.",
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
        const fileName = `experiences/${experienceId}/${Date.now()}-${index}.${fileExt}`;

        const { data: uploadData, error: uploadError } = await supabase.storage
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
          .from('experience_images')
          .insert([{
            experience_id: experienceId,
            image_url: publicUrl,
            caption: null,
            order_index: photos.length + index + 1
          }]);

        if (dbError) {
          console.error('Database insert error:', dbError);
          throw new Error(`Database error: ${dbError.message}`);
        }

        setUploadProgress(prev => ({ ...prev, [file.name]: 100 }));

        // Refresh photos
        const { data: newPhotos, error: fetchError } = await supabase
          .from('experience_images')
          .select('*')
          .eq('experience_id', experienceId)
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

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button variant="ghost" onClick={onClose}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Experience
          </Button>
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Gallery Manager</h1>
            <p className="text-gray-600">
              {experienceName} - {experienceId ? `${photos.length} photos` : 'Experience not saved yet'}
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <Button onClick={async () => {
            try {
              // Update order_index for all photos
              const updates = photos.map((photo, index) =>
                supabase
                  .from('experience_images')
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
      {!loading && !error && experienceId && (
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

      {/* Message for unsaved experience */}
      {!experienceId && (
        <Card>
          <CardContent className="p-12 text-center">
            <FolderOpen className="h-16 w-16 mx-auto text-gray-300 mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">Experience Not Saved</h3>
            <p className="text-gray-600 mb-4">
              Please save the experience first before managing photos.
            </p>
            <Button variant="outline" onClick={onClose}>
              Back to Experience Form
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Bulk Actions */}
      {experienceId && selectedPhotos.length > 0 && (
        <Card className="border-amber-200 bg-amber-50">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-amber-800">
                {selectedPhotos.length} photos selected
              </p>
              <div className="flex gap-2">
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
      {experienceId && (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
        {photos.map((photo, index) => (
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

                {/* Hero badge */}
                {heroImageUrl === photo.image_url && (
                  <div className="absolute top-2 left-2 bg-amber-500 text-white text-xs px-2 py-1 rounded flex items-center gap-1">
                    <Star className="h-3 w-3 fill-white" /> Hero
                  </div>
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
                      onClick={() => setAsHero(photo.image_url)}
                      title="Set as hero image"
                    >
                      <Star className={`h-4 w-4 ${heroImageUrl === photo.image_url ? 'fill-amber-500 text-amber-500' : ''}`} />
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
              </div>

              <div className="mt-2 space-y-1">
                <p className="text-sm font-medium text-gray-900 truncate">
                  {photo.caption || `Image ${index + 1}`}
                </p>
                <span className="text-xs text-gray-500">
                  {new Date(photo.created_at).toLocaleDateString()}
                </span>
              </div>
            </CardContent>
          </Card>
          </div>
        ))}
        </div>
      )}

      {!loading && !error && experienceId && photos.length === 0 && (
        <Card>
          <CardContent className="p-12 text-center">
            <FolderOpen className="h-16 w-16 mx-auto text-gray-300 mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">No photos yet</h3>
            <p className="text-gray-600 mb-4">Upload some photos to get started</p>
            <label htmlFor="photo-upload">
              <Button variant="outline" asChild>
                <span>Upload Photos</span>
              </Button>
            </label>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
