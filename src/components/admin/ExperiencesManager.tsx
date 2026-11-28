import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { SmartImage } from '@/components/ui/SmartImage';
import { Plus, Search, CreditCard as Edit, Trash2, MapPin, Clock, Users, Loader as Loader2, Image } from 'lucide-react';
import { ExperienceForm } from './ExperienceForm';
import { ExperiencePhotoManager } from './ExperiencePhotoManager';
import { useExperiences } from '@/hooks/useExperiences';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/hooks/use-toast';

export function ExperiencesManager() {
  const { toast } = useToast();
  const [searchTerm, setSearchTerm] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [showPhotoManager, setShowPhotoManager] = useState(false);
  const [editingExperience, setEditingExperience] = useState<any>(null);
  const { experiences, loading, error, refetch } = useExperiences();

  const handleDelete = async (experienceId: string, experienceTitle: string) => {
    if (!confirm(`Are you sure you want to delete "${experienceTitle}"? This action cannot be undone.`)) {
      return;
    }

    try {
      const { error } = await supabase
        .from('experiences')
        .delete()
        .eq('id', experienceId);

      if (error) throw error;

      toast({
        title: "Success",
        description: "Experience deleted successfully!"
      });

      // Refresh the experiences list
      refetch();
    } catch (error) {
      console.error('Error deleting experience:', error);
      toast({
        title: "Error",
        description: "Failed to delete experience. Please try again.",
        variant: "destructive"
      });
    }
  };

  const filteredExperiences = experiences.filter(exp =>
    exp.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
    exp.category.toLowerCase().includes(searchTerm.toLowerCase())
  );

  if (showPhotoManager && editingExperience) {
    return (
      <ExperiencePhotoManager
        experienceId={editingExperience.id}
        experienceName={editingExperience.title}
        onClose={() => {
          setShowPhotoManager(false);
          setEditingExperience(null);
        }}
      />
    );
  }

  if (showForm) {
    return (
      <ExperienceForm
        experience={editingExperience}
        onClose={() => {
          setShowForm(false);
          setEditingExperience(null);
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Experiences</h1>
          <p className="mt-2 text-gray-600">Manage curated experiences for your guests</p>
        </div>
        <Button 
          className="flex items-center gap-2"
          onClick={() => setShowForm(true)}
        >
          <Plus className="h-4 w-4" />
          New Experience
        </Button>
      </div>

      {/* Search */}
      <Card>
        <CardContent className="p-6">
          <div className="relative">
            <Search className="absolute left-3 top-3 h-4 w-4 text-gray-400" />
            <Input
              placeholder="Search experiences..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10"
            />
          </div>
        </CardContent>
      </Card>

      {loading && (
        <div className="flex items-center justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin mr-2" />
          <span>Loading experiences...</span>
        </div>
      )}

      {error && (
        <Card>
          <CardContent className="p-6">
            <p className="text-red-600">Error: {error}</p>
          </CardContent>
        </Card>
      )}

      {/* Experiences Grid */}
      {!loading && !error && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filteredExperiences.map((experience) => (
          <Card key={experience.id}>
            <div className="aspect-video bg-gray-200 flex items-center justify-center overflow-hidden">
              {experience.featured_image_url ? (
                <SmartImage
                  src={experience.featured_image_url}
                  alt={experience.title}
                  className="w-full h-full object-cover"
                  width={640}
                  height={360}
                />
              ) : (
                <MapPin className="h-12 w-12 text-gray-400" />
              )}
            </div>
            
            <CardContent className="p-6">
              <div className="flex justify-between items-start mb-2">
                <h3 className="text-lg font-semibold text-gray-900">{experience.title}</h3>
                <Badge variant={experience.status === 'Published' ? 'default' : 'secondary'}>
                  {experience.status}
                </Badge>
              </div>

              <p className="text-gray-600 text-sm mb-4">{experience.short_description}</p>

              <div className="space-y-2 text-sm text-gray-600 mb-4">
                <div className="flex items-center">
                  <MapPin className="h-4 w-4 mr-2" />
                  {experience.location}
                </div>
                <div className="flex items-center">
                  <Clock className="h-4 w-4 mr-2" />
                  {experience.duration}
                </div>
                <div className="flex items-center">
                  <Users className="h-4 w-4 mr-2" />
                  {experience.group_size}
                </div>
              </div>

              <div className="flex gap-2 mb-4">
                <Badge variant="outline" className="text-xs capitalize">
                  {experience.category}
                </Badge>
                <Badge variant="outline" className="text-xs">
                  {experience.season}
                </Badge>
                {experience.is_featured && (
                  <Badge className="text-xs bg-amber-100 text-amber-800">
                    Featured
                  </Badge>
                )}
              </div>

              {experience.price != null && experience.price !== 0 && (
                <div className="text-2xl font-bold text-gray-900 mb-4">
                  ${experience.price.toLocaleString()}
                </div>
              )}

              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1"
                  onClick={() => {
                    setEditingExperience(experience);
                    setShowForm(true);
                  }}
                >
                  <Edit className="h-4 w-4 mr-1" />
                  Edit
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setEditingExperience(experience);
                    setShowPhotoManager(true);
                  }}
                >
                  <Image className="h-4 w-4" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="text-red-600 hover:text-red-700"
                  onClick={() => handleDelete(experience.id, experience.title)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
        </div>
      )}

      {!loading && !error && filteredExperiences.length === 0 && (
        <Card>
          <CardContent className="p-12 text-center">
            <MapPin className="h-16 w-16 mx-auto text-gray-300 mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">No experiences found</h3>
            <p className="text-gray-600 mb-4">
              {searchTerm ? 'Try adjusting your search terms.' : 'Get started by creating your first experience.'}
            </p>
            <Button onClick={() => setShowForm(true)}>
              <Plus className="h-4 w-4 mr-2" />
              Create First Experience
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
