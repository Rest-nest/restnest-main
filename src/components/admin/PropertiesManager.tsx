import React, { useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Plus, Search, Loader as Loader2, GripVertical } from 'lucide-react';
import { PropertyForm } from './PropertyForm';
import { PropertyRow } from './PropertyRow';
import { PropertyLightbox, LightboxPhoto } from './PropertyLightbox';
import { useProperties } from '@/hooks/useProperties';
import { usePropertyOrder } from '@/hooks/usePropertyOrder';
import { supabase, getLocationDetails, Property } from '@/lib/supabase';
import { revalidateWebsite, propertyPaths } from '@/lib/revalidate';
import { useToast } from '@/hooks/use-toast';

const columnClass = 'px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider';

export function PropertiesManager() {
  const { toast } = useToast();
  const [showForm, setShowForm] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [editingProperty, setEditingProperty] = useState<Property | null>(null);
  const { properties, loading, error, refetch } = useProperties();

  // Drag-and-drop ordering — the list is in the same order as the public website
  const { ordered, saving: savingOrder, moveToProperty, moveBy } = usePropertyOrder({
    properties,
    onSaved: async (changed) => {
      if (changed > 0) {
        // Ask the website to re-render its cached pages now (otherwise it refreshes within a minute)
        const refreshed = await revalidateWebsite();
        toast({
          title: 'Order updated',
          description: refreshed
            ? 'The website now shows the properties in this order.'
            : 'Saved. The website will pick up the new order within a minute.',
        });
      }
      refetch();
    },
    onError: (err) => {
      toast({ title: 'Could not save order', description: err.message, variant: 'destructive' });
    },
  });
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);

  const isSearching = searchTerm.trim().length > 0;
  const canReorder = !isSearching && !savingOrder;

  // Photo lightbox state
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxImages, setLightboxImages] = useState<LightboxPhoto[]>([]);
  const [lightboxIndex, setLightboxIndex] = useState(0);

  const filteredProperties = ordered.filter(property =>
    property.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
    getLocationDetails(property.location).name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  // 1-based position in the full list (the same position the website uses)
  const positionOf = (id: string) => ordered.findIndex(p => p.id === id) + 1;

  const resetDrag = () => {
    setDraggingId(null);
    setDropTargetId(null);
  };

  const handleDragStart = (e: React.DragEvent<HTMLTableRowElement>, id: string) => {
    if (!canReorder) {
      e.preventDefault();
      return;
    }
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', id); // Firefox needs data for the drag to start
    setDraggingId(id);
  };

  const handleDragOver = (e: React.DragEvent<HTMLTableRowElement>, id: string) => {
    if (!draggingId) return;
    e.preventDefault(); // allow dropping
    e.dataTransfer.dropEffect = 'move';
    if (dropTargetId !== id) setDropTargetId(id);
  };

  const handleDrop = (e: React.DragEvent<HTMLTableRowElement>, id: string) => {
    e.preventDefault();
    if (draggingId) moveToProperty(draggingId, id);
    resetDrag();
  };

  const handleDelete = async (property: Property) => {
    if (!window.confirm(`Are you sure you want to delete "${property.title}"? This action cannot be undone.`)) {
      return;
    }

    try {
      const { error } = await supabase
        .from('properties')
        .delete()
        .eq('id', property.id);

      if (error) throw error;

      toast({
        title: 'Success',
        description: `Property "${property.title}" has been deleted successfully.`,
      });
      void revalidateWebsite(propertyPaths(property.slug));
      refetch();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      toast({
        title: 'Error',
        description: `Error deleting property: ${message}`,
        variant: 'destructive',
      });
      console.error('Delete error:', error);
    }
  };

  // Open the lightbox with the featured image first, then the gallery
  const handleOpenLightbox = (property: Property) => {
    const images: LightboxPhoto[] = [];

    if (property.featured_image_url) {
      images.push({ id: 'featured', image_url: property.featured_image_url });
    }
    if (property.property_images && property.property_images.length > 0) {
      images.push(...property.property_images);
    }

    if (images.length > 0) {
      setLightboxImages(images);
      setLightboxIndex(0);
      setLightboxOpen(true);
    }
  };

  if (showForm) {
    return (
      <PropertyForm
        property={editingProperty}
        onClose={() => {
          setShowForm(false);
          setEditingProperty(null);
          refetch(); // Refresh the properties list
        }}
      />
    );
  }

  return (
    <div className="space-y-8 animate-fade-in-up">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-4xl restnest-heading restnest-dark mb-2">Properties</h1>
          <div className="h-px w-16 bg-primary mb-4"></div>
          <p className="text-lg restnest-subheading">Manage your luxury rental properties</p>
        </div>
        <Button
          onClick={() => setShowForm(true)}
          className="btn-primary flex items-center gap-2 px-6 py-3"
        >
          <Plus className="h-4 w-4" />
          New Property
        </Button>
      </div>

      {/* Search and Filters */}
      <Card className="restnest-card">
        <CardContent className="p-8">
          <div className="flex gap-4">
            <div className="relative flex-1">
              <Search className="absolute left-4 top-1/2 transform -translate-y-1/2 h-5 w-5 restnest-text-muted" />
              <Input
                placeholder="Search properties by name or location..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-12 h-12 text-base"
              />
            </div>
          </div>
          <p className="flex items-center gap-2 text-sm text-gray-500 mt-4">
            <GripVertical className="h-4 w-4 flex-shrink-0" />
            {isSearching
              ? 'Clear the search to drag properties into a new order.'
              : 'Drag rows (or use the arrows) to reorder. This is the order shown on the website.'}
            {savingOrder && (
              <span className="flex items-center gap-1 text-primary">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Saving order…
              </span>
            )}
          </p>
        </CardContent>
      </Card>

      {loading && (
        <div className="flex items-center justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin mr-2" />
          <span>Loading properties...</span>
        </div>
      )}

      {error && (
        <Card>
          <CardContent className="p-6">
            <p className="text-red-600">Error: {error}</p>
          </CardContent>
        </Card>
      )}

      {/* Properties Table */}
      {!loading && !error && (
        <div className="overflow-hidden shadow ring-1 ring-black ring-opacity-5 md:rounded-lg">
          <table className="min-w-full divide-y divide-gray-300">
            <thead className="bg-gray-50">
              <tr>
                <th className="pl-4 pr-2 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Order</th>
                <th className={columnClass}>Property</th>
                <th className={columnClass}>Location</th>
                <th className={columnClass}>Price/Night</th>
                <th className={columnClass}>Details</th>
                <th className={columnClass}>Status</th>
                <th className={`${columnClass} text-right`}>Actions</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {filteredProperties.map((property) => (
                <PropertyRow
                  key={property.id}
                  property={property}
                  position={positionOf(property.id)}
                  total={ordered.length}
                  canReorder={canReorder}
                  isDragging={draggingId === property.id}
                  isDropTarget={dropTargetId === property.id && draggingId !== property.id}
                  onDragStart={(e) => handleDragStart(e, property.id)}
                  onDragOver={(e) => handleDragOver(e, property.id)}
                  onDrop={(e) => handleDrop(e, property.id)}
                  onDragEnd={resetDrag}
                  onMove={(delta) => moveBy(property.id, delta)}
                  onOpenPhotos={() => handleOpenLightbox(property)}
                  onEdit={() => {
                    setEditingProperty(property);
                    setShowForm(true);
                  }}
                  onDelete={() => handleDelete(property)}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Photo Lightbox */}
      {lightboxOpen && (
        <PropertyLightbox
          images={lightboxImages}
          index={lightboxIndex}
          onIndexChange={setLightboxIndex}
          onClose={() => setLightboxOpen(false)}
        />
      )}
    </div>
  );
}
