import React from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { SmartImage } from '@/components/ui/SmartImage';
import {
  CreditCard as Edit, Trash2, Image, MapPin, Users, Bed, Bath, GripVertical, ArrowUp, ArrowDown, LockKeyhole,
} from 'lucide-react';
import { getLocationDetails, Property } from '@/lib/supabase';

interface PropertyRowProps {
  property: Property;
  /** 1-based position in the full list — the same position the website uses */
  position: number;
  total: number;
  canReorder: boolean;
  isDragging: boolean;
  isDropTarget: boolean;
  onDragStart: (e: React.DragEvent<HTMLTableRowElement>) => void;
  onDragOver: (e: React.DragEvent<HTMLTableRowElement>) => void;
  onDrop: (e: React.DragEvent<HTMLTableRowElement>) => void;
  onDragEnd: () => void;
  /** Move up (negative) or down (positive) by a number of rows */
  onMove: (delta: number) => void;
  onOpenPhotos: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

const moveButtonClass =
  'p-0.5 rounded text-gray-400 hover:text-gray-700 hover:bg-gray-100 disabled:opacity-30 disabled:hover:bg-transparent';

export function PropertyRow({
  property, position, total, canReorder, isDragging, isDropTarget,
  onDragStart, onDragOver, onDrop, onDragEnd, onMove, onOpenPhotos, onEdit, onDelete,
}: PropertyRowProps) {
  const isOnWebsite = property.status === 'Published' && !property.hidden;
  const photoCount = property.property_images?.length ?? 0;

  return (
    <tr
      draggable={canReorder}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      className={`transition-colors ${isDragging ? 'opacity-40' : 'hover:bg-gray-50'} ${isDropTarget ? 'bg-primary/10' : ''}`}
    >
      {/* Order: drag handle, arrows and website position */}
      <td className="pl-4 pr-2 py-4 whitespace-nowrap">
        <div className="flex items-center gap-2">
          <span
            className={canReorder ? 'cursor-grab active:cursor-grabbing text-gray-400 hover:text-gray-600' : 'cursor-not-allowed text-gray-200'}
            title={canReorder ? 'Drag to reorder' : 'Clear the search to reorder'}
          >
            <GripVertical className="h-5 w-5" />
          </span>
          <div className="flex flex-col items-center">
            <button
              type="button"
              onClick={() => onMove(-1)}
              disabled={!canReorder || position <= 1}
              className={moveButtonClass}
              aria-label={`Move ${property.title} up`}
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </button>
            <span className="text-sm font-semibold text-gray-900 leading-none py-0.5">#{position}</span>
            <button
              type="button"
              onClick={() => onMove(1)}
              disabled={!canReorder || position >= total}
              className={moveButtonClass}
              aria-label={`Move ${property.title} down`}
            >
              <ArrowDown className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
        {!isOnWebsite && (
          <div className="text-[10px] text-gray-400 mt-1">not on website</div>
        )}
      </td>

      {/* Property */}
      <td className="px-6 py-4">
        <div className="flex items-start gap-4">
          <div
            className="h-20 w-20 flex-shrink-0 bg-gray-200 rounded-lg overflow-hidden cursor-pointer hover:opacity-90 transition-opacity"
            onClick={onOpenPhotos}
            title="Click to view all photos"
          >
            {property.featured_image_url ? (
              <SmartImage
                src={property.featured_image_url}
                alt={property.title}
                className="h-full w-full object-cover"
                width={160}
                height={160}
              />
            ) : (
              <div className="h-full w-full flex items-center justify-center">
                <Image className="h-8 w-8 text-gray-400" />
              </div>
            )}
          </div>

          <div className="flex-1 min-w-0">
            <div className="text-sm font-medium text-gray-900">{property.title}</div>
            <div className="flex items-center flex-wrap gap-2 mt-1">
              {property.is_featured && (
                <Badge variant="outline" className="text-xs">Featured</Badge>
              )}
              {property.hidden && (
                <Badge variant="outline" className="text-xs bg-gray-100">Hidden</Badge>
              )}
              {property.is_password_protected && (
                <Badge variant="outline" className="gap-1 text-xs border-amber-300 bg-amber-50 text-amber-800">
                  <LockKeyhole className="h-3 w-3" />
                  Password protected
                </Badge>
              )}
              <span className="text-sm text-gray-500">{property.square_footage?.toLocaleString()} sqft</span>
            </div>

            {photoCount > 0 && (
              <div className="flex items-center gap-1 mt-2">
                <button
                  type="button"
                  className="inline-flex items-center gap-2 rounded-md bg-gray-100 px-2.5 py-1 text-xs text-gray-600 transition-colors hover:bg-gray-200 hover:text-gray-800"
                  onClick={onOpenPhotos}
                  title="Click to view all photos"
                >
                  <Image className="h-3.5 w-3.5" />
                  {photoCount} photo{photoCount !== 1 ? 's' : ''}
                </button>
              </div>
            )}
          </div>
        </div>
      </td>

      {/* Location */}
      <td className="px-6 py-4 whitespace-nowrap">
        <div className="flex items-center text-sm text-gray-500">
          <MapPin className="h-4 w-4 mr-1" />
          {getLocationDetails(property.location).name}
        </div>
      </td>

      {/* Price */}
      <td className="px-6 py-4 whitespace-nowrap">
        {property.price_type === 'inquire' ? (
          <div>
            <div className="text-sm font-medium text-gray-900">Inquire</div>
            <div className="text-sm text-gray-500">Contact for price</div>
          </div>
        ) : (
          <div>
            <div className="text-sm font-medium text-gray-900">
              ${property.price_per_night?.toLocaleString()}
            </div>
            <div className="text-sm text-gray-500">
              per {property.price_type === 'month' ? 'month' : 'night'}
            </div>
          </div>
        )}
      </td>

      {/* Details */}
      <td className="px-6 py-4 whitespace-nowrap">
        <div className="flex space-x-4 text-sm text-gray-500">
          <div className="flex items-center">
            <Users className="h-4 w-4 mr-1" />
            {property.max_guests}
          </div>
          <div className="flex items-center">
            <Bed className="h-4 w-4 mr-1" />
            {property.bedrooms}
          </div>
          <div className="flex items-center">
            <Bath className="h-4 w-4 mr-1" />
            {property.bathrooms}
          </div>
        </div>
      </td>

      {/* Status */}
      <td className="px-6 py-4 whitespace-nowrap">
        <Badge
          className={`${property.status === 'Published' ? 'badge-published' : 'badge-draft'} px-3 py-1 text-xs font-medium rounded-full`}
        >
          {property.status}
        </Badge>
      </td>

      {/* Actions */}
      <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
        <div className="flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onEdit}>
            <Edit className="h-4 w-4 mr-1" />
            Edit
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="text-red-500 hover:text-red-600 hover:border-red-200"
            onClick={onDelete}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </td>
    </tr>
  );
}
