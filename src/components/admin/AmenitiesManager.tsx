import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Plus, Pencil, Trash2, Check, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/hooks/use-toast';

interface Amenity {
  id: string;
  name: string;
  category: string;
  icon: string | null;
  display_order: number;
  is_active: boolean;
}

const categories = [
  'Outdoor & Views',
  'Indoor Comfort',
  'Location & Access',
  'Technology'
];

export function AmenitiesManager() {
  const { toast } = useToast();
  const [amenities, setAmenities] = useState<Amenity[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    category: 'Outdoor & Views',
    icon: '',
    display_order: 0,
    is_active: true
  });

  useEffect(() => {
    fetchAmenities();
  }, []);

  const fetchAmenities = async () => {
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from('amenities')
        .select('*')
        .order('category', { ascending: true })
        .order('display_order', { ascending: true });

      if (error) throw error;
      setAmenities(data || []);
    } catch (error) {
      console.error('Error fetching amenities:', error);
      toast({
        title: 'Error',
        description: 'Failed to load amenities',
        variant: 'destructive'
      });
    } finally {
      setLoading(false);
    }
  };

  const handleAdd = async () => {
    try {
      if (!formData.name.trim()) {
        toast({
          title: 'Validation Error',
          description: 'Amenity name is required',
          variant: 'destructive'
        });
        return;
      }

      const { error } = await supabase
        .from('amenities')
        .insert([formData]);

      if (error) throw error;

      toast({
        title: 'Success',
        description: 'Amenity added successfully'
      });

      setFormData({
        name: '',
        category: 'Outdoor & Views',
        icon: '',
        display_order: 0,
        is_active: true
      });
      setIsAdding(false);
      fetchAmenities();
    } catch (error: any) {
      console.error('Error adding amenity:', error);
      toast({
        title: 'Error',
        description: error.message || 'Failed to add amenity',
        variant: 'destructive'
      });
    }
  };

  const handleEdit = (amenity: Amenity) => {
    setEditingId(amenity.id);
    setFormData({
      name: amenity.name,
      category: amenity.category,
      icon: amenity.icon || '',
      display_order: amenity.display_order,
      is_active: amenity.is_active
    });
  };

  const handleUpdate = async (id: string) => {
    try {
      if (!formData.name.trim()) {
        toast({
          title: 'Validation Error',
          description: 'Amenity name is required',
          variant: 'destructive'
        });
        return;
      }

      const { error } = await supabase
        .from('amenities')
        .update(formData)
        .eq('id', id);

      if (error) throw error;

      toast({
        title: 'Success',
        description: 'Amenity updated successfully'
      });

      setEditingId(null);
      setFormData({
        name: '',
        category: 'Outdoor & Views',
        icon: '',
        display_order: 0,
        is_active: true
      });
      fetchAmenities();
    } catch (error: any) {
      console.error('Error updating amenity:', error);
      toast({
        title: 'Error',
        description: error.message || 'Failed to update amenity',
        variant: 'destructive'
      });
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this amenity?')) return;

    try {
      const { error } = await supabase
        .from('amenities')
        .delete()
        .eq('id', id);

      if (error) throw error;

      toast({
        title: 'Success',
        description: 'Amenity deleted successfully'
      });

      fetchAmenities();
    } catch (error: any) {
      console.error('Error deleting amenity:', error);
      toast({
        title: 'Error',
        description: error.message || 'Failed to delete amenity',
        variant: 'destructive'
      });
    }
  };

  const toggleActive = async (amenity: Amenity) => {
    try {
      const { error } = await supabase
        .from('amenities')
        .update({ is_active: !amenity.is_active })
        .eq('id', amenity.id);

      if (error) throw error;

      toast({
        title: 'Success',
        description: `Amenity ${!amenity.is_active ? 'activated' : 'deactivated'} successfully`
      });

      fetchAmenities();
    } catch (error: any) {
      console.error('Error toggling amenity status:', error);
      toast({
        title: 'Error',
        description: error.message || 'Failed to update amenity status',
        variant: 'destructive'
      });
    }
  };

  const cancelEdit = () => {
    setEditingId(null);
    setIsAdding(false);
    setFormData({
      name: '',
      category: 'Outdoor & Views',
      icon: '',
      display_order: 0,
      is_active: true
    });
  };

  const groupedAmenities = categories.reduce((acc, category) => {
    acc[category] = amenities.filter(a => a.category === category);
    return acc;
  }, {} as Record<string, Amenity[]>);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-gray-500">Loading amenities...</div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Amenities Manager</h1>
          <p className="text-gray-600">Manage property amenities that appear across the site</p>
        </div>
        <Button onClick={() => setIsAdding(true)} disabled={isAdding}>
          <Plus className="h-4 w-4 mr-2" />
          Add Amenity
        </Button>
      </div>

      {/* Add New Amenity Form */}
      {isAdding && (
        <Card>
          <CardHeader>
            <CardTitle>Add New Amenity</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="name">Amenity Name *</Label>
                <Input
                  id="name"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="e.g., Hot Tub"
                />
              </div>
              <div>
                <Label htmlFor="category">Category *</Label>
                <Select
                  value={formData.category}
                  onValueChange={(value) => setFormData({ ...formData, category: value })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {categories.map((cat) => (
                      <SelectItem key={cat} value={cat}>
                        {cat}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="icon">Icon (optional)</Label>
                <Input
                  id="icon"
                  value={formData.icon}
                  onChange={(e) => setFormData({ ...formData, icon: e.target.value })}
                  placeholder="Icon name or emoji"
                />
              </div>
              <div>
                <Label htmlFor="displayOrder">Display Order</Label>
                <Input
                  id="displayOrder"
                  type="number"
                  value={formData.display_order}
                  onChange={(e) => setFormData({ ...formData, display_order: parseInt(e.target.value) || 0 })}
                  placeholder="0"
                />
              </div>
            </div>
            <div className="flex gap-2">
              <Button onClick={handleAdd}>
                <Check className="h-4 w-4 mr-2" />
                Save Amenity
              </Button>
              <Button variant="outline" onClick={cancelEdit}>
                <X className="h-4 w-4 mr-2" />
                Cancel
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Amenities by Category */}
      {categories.map((category) => (
        <Card key={category}>
          <CardHeader>
            <CardTitle>{category}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {groupedAmenities[category]?.length > 0 ? (
                groupedAmenities[category].map((amenity) => (
                  <div
                    key={amenity.id}
                    className="flex items-center justify-between p-3 border rounded-lg hover:bg-gray-50"
                  >
                    {editingId === amenity.id ? (
                      <div className="flex-1 grid grid-cols-3 gap-3">
                        <Input
                          value={formData.name}
                          onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                          placeholder="Amenity name"
                        />
                        <Input
                          value={formData.icon}
                          onChange={(e) => setFormData({ ...formData, icon: e.target.value })}
                          placeholder="Icon"
                        />
                        <Input
                          type="number"
                          value={formData.display_order}
                          onChange={(e) => setFormData({ ...formData, display_order: parseInt(e.target.value) || 0 })}
                          placeholder="Order"
                        />
                      </div>
                    ) : (
                      <div className="flex items-center gap-3 flex-1">
                        {amenity.icon && <span className="text-lg">{amenity.icon}</span>}
                        <span className={`font-medium ${!amenity.is_active ? 'text-gray-400' : ''}`}>
                          {amenity.name}
                        </span>
                        <Badge variant={amenity.is_active ? 'default' : 'secondary'}>
                          {amenity.is_active ? 'Active' : 'Inactive'}
                        </Badge>
                        <span className="text-sm text-gray-500">Order: {amenity.display_order}</span>
                      </div>
                    )}
                    <div className="flex gap-2">
                      {editingId === amenity.id ? (
                        <>
                          <Button size="sm" onClick={() => handleUpdate(amenity.id)}>
                            <Check className="h-4 w-4" />
                          </Button>
                          <Button size="sm" variant="outline" onClick={cancelEdit}>
                            <X className="h-4 w-4" />
                          </Button>
                        </>
                      ) : (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => toggleActive(amenity)}
                          >
                            {amenity.is_active ? 'Deactivate' : 'Activate'}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleEdit(amenity)}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            size="sm"
                            variant="destructive"
                            onClick={() => handleDelete(amenity.id)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-center py-4 text-gray-500">
                  No amenities in this category
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
