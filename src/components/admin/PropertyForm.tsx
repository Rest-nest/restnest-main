import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ArrowLeft, Upload, Plus, Minus, Link2, Loader2, FileText, Trash2, Paperclip, LockKeyhole, Eye, EyeOff } from 'lucide-react';
import { PhotoManager } from './PhotoManager';
import ReactQuill from 'react-quill';
import 'react-quill/dist/quill.snow.css';
import { supabase, type SleepRoom } from '@/lib/supabase';
import { getNextDisplayOrder } from '@/lib/propertyOrder';
import { revalidateWebsite, propertyPaths } from '@/lib/revalidate';
import { useToast } from '@/hooks/use-toast';
import { getListings, type HostawayListing } from '@/services/hostawayService';
import type { OwnerDocument } from '@/lib/supabase';

interface PropertyFormProps {
  property?: any;
  onClose: () => void;
}

const quillModules = {
  toolbar: [
    [{ 'header': [1, 2, 3, 4, 5, 6, false] }],
    ['bold', 'italic', 'underline', 'strike'],
    ['blockquote', 'code-block'],
    [{ 'list': 'ordered' }, { 'list': 'bullet' }],
    [{ 'align': [] }],
    ['link', 'image'],
    ['clean']
  ],
};

const quillFormats = [
  'header', 'bold', 'italic', 'underline', 'strike', 'blockquote',
  'code-block', 'list', 'bullet', 'align', 'link', 'image'
];


// Helper to parse location from property (handles both string and JSON formats)
function parsePropertyLocation(location: any): { name: string; latitude: string; longitude: string } {
  if (!location) {
    return { name: '', latitude: '', longitude: '' };
  }

  // If it's already an object (JSON parsed by Supabase)
  if (typeof location === 'object' && location !== null) {
    return {
      name: location.name || '',
      latitude: location.latitude?.toString() || '',
      longitude: location.longitude?.toString() || ''
    };
  }

  // If it's a string, try to parse as JSON first
  if (typeof location === 'string') {
    try {
      const parsed = JSON.parse(location);
      return {
        name: parsed.name || '',
        latitude: parsed.latitude?.toString() || '',
        longitude: parsed.longitude?.toString() || ''
      };
    } catch {
      // Legacy string format - just the location name
      return { name: location, latitude: '', longitude: '' };
    }
  }

  return { name: '', latitude: '', longitude: '' };
}

export function PropertyForm({ property, onClose }: PropertyFormProps) {
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const [savedPropertyId, setSavedPropertyId] = useState(property?.id || null);
  const [user, setUser] = useState<any>(null);
  const [availableAmenities, setAvailableAmenities] = useState<any[]>([]);
  const [loadingAmenities, setLoadingAmenities] = useState(true);

  // Parse location data from property
  const initialLocation = parsePropertyLocation(property?.location);

  const [formData, setFormData] = useState({
    title: property?.title || '',
    slug: property?.slug || '',
    location: initialLocation.name,
    latitude: initialLocation.latitude,
    longitude: initialLocation.longitude,
    mapsLink: property?.maps_link || '',
    price: property?.price_per_night || '',
    priceType: property?.price_type || 'night',
    displayOrder: property?.display_order || 0,
    guests: property?.max_guests || '',
    bedrooms: property?.bedrooms || '',
    bathrooms: property?.bathrooms || '',
    sqft: property?.square_footage || '',
    selectedAmenityIds: [] as string[],

    // Tab Content
    overviewContent: property?.overview_content || '',
    bedroomsContent: property?.bedrooms_content || '',
    pricingContent: property?.pricing_content || '',
    licenseNumber: property?.license_number || '',
    whereYoullSleep: Array.isArray(property?.where_youll_sleep)
      ? property.where_youll_sleep.map((room: SleepRoom, index: number) => ({
          id: room.id || `${Date.now()}-${index}`,
          image_url: room.image_url || '',
          title: room.title || '',
          description: room.description || '',
        }))
      : [],

    featuredImage: property?.featured_image_url || null,
    images: property?.images || [],
    featured: property?.is_featured || false,
    extraordinary: property?.is_extraordinary || false,
    hidden: property?.hidden || false,
    isPasswordProtected: property?.is_password_protected || false,
    propertyPassword: '',
    status: property?.status || 'Draft',

    // Hostaway Integration
    hostaway_connected: property?.hostaway_connected || false,
    hostaway_listing_id: property?.hostaway_listing_id || null as number | null,

    // Owner Information
    ownerName: property?.owner_name || '',
    ownerEmail: property?.owner_email || '',
    ownerPhone: property?.owner_phone || '',
    ownerDocuments: (property?.owner_documents || []) as OwnerDocument[],

    // Address Information
    streetAddress: property?.street_address || '',
    city: property?.city || '',
    state: property?.state || '',
    postalCode: property?.postal_code || '',
    country: property?.country || '',
    pid: property?.pid || '',
  });

  // Hostaway state
  const [hostawayListings, setHostawayListings] = useState<HostawayListing[]>([]);
  const [loadingHostaway, setLoadingHostaway] = useState(false);
  const [hostawayError, setHostawayError] = useState<string | null>(null);
  const [showPropertyPassword, setShowPropertyPassword] = useState(false);

  // Document upload state
  const [uploadingDocument, setUploadingDocument] = useState(false);

  const [showPhotoManager, setShowPhotoManager] = useState(false);
  const [photoCount, setPhotoCount] = useState(0);
  const [propertyPhotoOptions, setPropertyPhotoOptions] = useState<Array<{ id: string; image_url: string; category?: string | null }>>([]);
  const [sleepRoomUploadingIndex, setSleepRoomUploadingIndex] = useState<number | null>(null);
  const [newLocation, setNewLocation] = useState('');
  const [showNewLocationInput, setShowNewLocationInput] = useState(false);
  const [locations, setLocations] = useState<any[]>([]);
  const [loadingLocations, setLoadingLocations] = useState(true);

  useEffect(() => {
    // Check authentication status
    const checkUser = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      setUser(user);
      if (!user) {
        toast({
          title: "Authentication Required",
          description: "Please log in to manage properties.",
          variant: "destructive",
        });
      }
    };
    checkUser();
  }, [toast]);

  // Fetch amenities from database
  useEffect(() => {
    const fetchAmenities = async () => {
      try {
        setLoadingAmenities(true);
        const { data, error } = await supabase
          .from('amenities')
          .select('*')
          .eq('is_active', true)
          .order('category', { ascending: true })
          .order('display_order', { ascending: true });

        if (error) throw error;
        setAvailableAmenities(data || []);
      } catch (error) {
        console.error('Error fetching amenities:', error);
        toast({
          title: "Error",
          description: "Failed to load amenities. Using defaults.",
          variant: "destructive"
        });
      } finally {
        setLoadingAmenities(false);
      }
    };

    fetchAmenities();
  }, [toast]);

  // Fetch locations from database
  useEffect(() => {
    const fetchLocations = async () => {
      try {
        setLoadingLocations(true);
        const { data, error } = await supabase
          .from('locations')
          .select('*')
          .eq('is_active', true)
          .order('display_order', { ascending: true })
          .order('name', { ascending: true });

        if (error) throw error;
        setLocations(data || []);
      } catch (error) {
        console.error('Error fetching locations:', error);
        toast({
          title: "Error",
          description: "Failed to load locations. Using defaults.",
          variant: "destructive"
        });
        // Fallback to default locations
        setLocations([
          { name: 'Whistler', slug: 'whistler' },
          { name: 'Kelowna', slug: 'kelowna' },
          { name: 'West Kelowna', slug: 'west-kelowna' },
          { name: 'Penticton', slug: 'penticton' },
          { name: 'Vancouver', slug: 'vancouver' },
          { name: 'Victoria', slug: 'victoria' },
          { name: 'Sunshine Coast', slug: 'sunshine-coast' }
        ]);
      } finally {
        setLoadingLocations(false);
      }
    };

    fetchLocations();
  }, [toast]);

  // Load existing property amenities from junction table
  useEffect(() => {
    const loadPropertyAmenities = async () => {
      if (property?.id) {
        try {
          const { data, error } = await supabase
            .from('property_amenities')
            .select('amenity_id')
            .eq('property_id', property.id);

          if (!error && data) {
            setFormData(prev => ({
              ...prev,
              selectedAmenityIds: data.map(pa => pa.amenity_id)
            }));
          }
        } catch (error) {
          console.error('Error loading property amenities:', error);
        }
      }
    };

    loadPropertyAmenities();
  }, [property?.id]);

  // Fetch photo count and featured image when property ID is available
  useEffect(() => {
    const fetchPhotoData = async () => {
      if (savedPropertyId) {
        // Get photo count
        const { count } = await supabase
          .from('property_images')
          .select('*', { count: 'exact', head: true })
          .eq('property_id', savedPropertyId);

        setPhotoCount(count || 0);

        // Get current property data including featured image
        const { data: propertyData } = await supabase
          .from('properties')
          .select('featured_image_url')
          .eq('id', savedPropertyId)
          .single();

        const { data: propertyImages } = await supabase
          .from('property_images')
          .select('id, image_url, category')
          .eq('property_id', savedPropertyId)
          .order('order_index', { ascending: true });

        if (propertyData?.featured_image_url) {
          setFormData(prev => ({ ...prev, featuredImage: propertyData.featured_image_url }));
        }

        setPropertyPhotoOptions(propertyImages || []);
      } else {
        setPropertyPhotoOptions([]);
      }
    };

    fetchPhotoData();
  }, [savedPropertyId, showPhotoManager]); // Refresh when photo manager closes

  // Fetch Hostaway listings when checkbox is checked
  useEffect(() => {
    const fetchHostawayListings = async () => {
      if (!formData.hostaway_connected) {
        setHostawayListings([]);
        setHostawayError(null);
        return;
      }

      try {
        setLoadingHostaway(true);
        setHostawayError(null);
        const listings = await getListings();
        setHostawayListings(listings);
      } catch (error) {
        console.error('Error fetching Hostaway listings:', error);
        setHostawayError(error instanceof Error ? error.message : 'Failed to load Hostaway listings from the secure server.');
      } finally {
        setLoadingHostaway(false);
      }
    };

    fetchHostawayListings();
  }, [formData.hostaway_connected]);

  // Function to extract coordinates from Google Maps URL
  const extractCoordinatesFromMapsUrl = (url: string): { lat: string; lng: string } | null => {
    if (!url || typeof url !== 'string') return null;

    // Handle shortened URLs (maps.app.goo.gl, goo.gl)
    if (url.includes('maps.app.goo.gl') || url.includes('goo.gl/maps')) {
      // For shortened URLs, we need to show a message asking for the full URL
      toast({
        title: "Shortened URL Detected",
        description: "Please use the full Google Maps URL. Click the shortened link, then copy the URL from your browser's address bar.",
        variant: "destructive",
      });
      return null;
    }

    // Pattern for Google Maps URL with @coordinates
    const coordPattern = /@(-?\d+\.?\d*),(-?\d+\.?\d*)/;
    // Pattern for URL with query params (lat, lng)
    const queryPattern = /[?&](?:lat|latitude)=(-?\d+\.?\d*)[?&]*(?:lng|longitude)=(-?\d+\.?\d*)/i;
    // Pattern for /place/ format with coordinates
    const placePattern = /\/place\/[^\/@]+@(-?\d+\.?\d*),(-?\d+\.?\d*)/;
    // Pattern for /search/ format with coordinates
    const searchPattern = /\/search\/[^\/@]+@(-?\d+\.?\d*),(-?\d+\.?\d*)/;
    // Pattern for /dir/ format with coordinates
    const dirPattern = /\/dir\/[^\/@]+@(-?\d+\.?\d*),(-?\d+\.?\d*)/;

    let match = url.match(coordPattern);
    if (!match) match = url.match(queryPattern);
    if (!match) match = url.match(placePattern);
    if (!match) match = url.match(searchPattern);
    if (!match) match = url.match(dirPattern);

    if (match && match[1] && match[2]) {
      return {
        lat: match[1],
        lng: match[2]
      };
    }

    return null;
  };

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

    // Extract coordinates from Google Maps URL
    if (field === 'mapsLink' && value) {
      const coords = extractCoordinatesFromMapsUrl(value);
      if (coords) {
        setFormData(prev => ({
          ...prev,
          latitude: coords.lat,
          longitude: coords.lng
        }));
        toast({
          title: "Coordinates Extracted",
          description: `Latitude: ${coords.lat}, Longitude: ${coords.lng}`,
          variant: "default",
        });
      } else {
        toast({
          title: "Could Not Extract Coordinates",
          description: "Please ensure the Google Maps link contains location coordinates",
          variant: "destructive",
        });
      }
    }
  };

  const updateSleepRoom = (index: number, field: keyof SleepRoom, value: string) => {
    setFormData((prev) => ({
      ...prev,
      whereYoullSleep: prev.whereYoullSleep.map((room: SleepRoom, roomIndex: number) =>
        roomIndex === index
          ? { ...room, [field]: value }
          : room
      ),
    }));
  };

  const addSleepRoom = () => {
    setFormData((prev) => ({
      ...prev,
      whereYoullSleep: [
        ...prev.whereYoullSleep,
        {
          id: `${Date.now()}-${prev.whereYoullSleep.length + 1}`,
          image_url: '',
          title: '',
          description: '',
        },
      ],
    }));
  };

  const removeSleepRoom = (index: number) => {
    setFormData((prev) => ({
      ...prev,
      whereYoullSleep: prev.whereYoullSleep.filter((_: SleepRoom, roomIndex: number) => roomIndex !== index),
    }));
  };

  const uploadSleepRoomImage = async (index: number, file: File | null) => {
    if (!file) return;
    if (!savedPropertyId) {
      toast({
        title: "Save Property First",
        description: "Please save the property before uploading room images.",
        variant: "destructive",
      });
      return;
    }

    try {
      setSleepRoomUploadingIndex(index);
      const fileExt = file.name.split('.').pop();
      const fileName = `${savedPropertyId}/sleep-rooms/${Date.now()}-${index}.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from('stoarge')
        .upload(fileName, file);

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from('stoarge')
        .getPublicUrl(fileName);

      updateSleepRoom(index, 'image_url', publicUrl);

      toast({
        title: "Success",
        description: "Room image uploaded.",
      });
    } catch (error) {
      console.error('Error uploading sleep room image:', error);
      toast({
        title: "Error",
        description: "Failed to upload room image.",
        variant: "destructive",
      });
    } finally {
      setSleepRoomUploadingIndex(null);
    }
  };

  // Handle document upload for owner
  const handleDocumentUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      setUploadingDocument(true);

      // Create unique filename
      const fileExt = file.name.split('.').pop();
      const fileName = `${Date.now()}_${Math.random().toString(36).substring(7)}.${fileExt}`;
      const filePath = `owner-documents/${fileName}`;

      // Upload to Supabase Storage
      const { error: uploadError } = await supabase.storage
        .from('stoarge')
        .upload(filePath, file);

      if (uploadError) throw uploadError;

      // Get public URL
      const { data: urlData } = supabase.storage
        .from('stoarge')
        .getPublicUrl(filePath);

      // Add to documents array
      const newDocument: OwnerDocument = {
        name: file.name,
        url: urlData.publicUrl,
        uploaded_at: new Date().toISOString()
      };

      setFormData(prev => ({
        ...prev,
        ownerDocuments: [...prev.ownerDocuments, newDocument]
      }));

      toast({
        title: "Success",
        description: "Document uploaded successfully!"
      });
    } catch (error) {
      console.error('Error uploading document:', error);
      toast({
        title: "Error",
        description: "Failed to upload document. Please try again.",
        variant: "destructive"
      });
    } finally {
      setUploadingDocument(false);
      // Reset the input
      event.target.value = '';
    }
  };

  // Handle document removal
  const handleDocumentRemove = (index: number) => {
    setFormData(prev => ({
      ...prev,
      ownerDocuments: prev.ownerDocuments.filter((_, i) => i !== index)
    }));
  };

  const handleSave = async (publishStatus: string = 'Draft') => {
    if (!user) {
      toast({
        title: "Authentication Required",
        description: "Please log in to save properties.",
        variant: "destructive",
      });
      return;
    }

    try {
      setSaving(true);

      // Validate required fields
      const priceRequired = formData.priceType !== 'inquire';
      if (!formData.title || !formData.slug || !formData.location || (priceRequired && !formData.price) || !formData.guests || !formData.bedrooms || !formData.bathrooms || !formData.sqft) {
        toast({
          title: "Validation Error",
          description: "Please fill in all required fields.",
          variant: "destructive"
        });
        return;
      }

      const passwordWasAlreadyConfigured = Boolean(property?.is_password_protected);
      if (
        formData.isPasswordProtected &&
        (!passwordWasAlreadyConfigured || formData.propertyPassword.length > 0) &&
        formData.propertyPassword.length < 8
      ) {
        toast({
          title: "Password Required",
          description: "Use at least 8 characters for the listing password.",
          variant: "destructive"
        });
        return;
      }

      // Step 1: Save property data (WITHOUT amenities field)
      // Build location as JSON object with name and optional coordinates
      const locationData = {
        name: formData.location,
        latitude: formData.latitude ? parseFloat(formData.latitude) : null,
        longitude: formData.longitude ? parseFloat(formData.longitude) : null
      };

      // New properties without an explicit order go to the end of the website list
      const requestedDisplayOrder = parseInt(formData.displayOrder) || 0;
      const displayOrder =
        requestedDisplayOrder > 0 || property?.id ? requestedDisplayOrder : await getNextDisplayOrder();

      const propertyData = {
        title: formData.title,
        slug: formData.slug,
        location: locationData, // Store as JSON object
        maps_link: formData.mapsLink || null, // Save Google Maps link
        price_per_night: formData.priceType === 'inquire' ? 0 : parseFloat(formData.price),
        price_type: formData.priceType,
        display_order: displayOrder,
        max_guests: parseInt(formData.guests),
        bedrooms: parseInt(formData.bedrooms),
        bathrooms: parseFloat(formData.bathrooms),
        square_footage: parseInt(formData.sqft),
        overview_content: formData.overviewContent,
        bedrooms_content: formData.bedroomsContent,
        pricing_content: formData.pricingContent,
        license_number: formData.licenseNumber.trim() || null,
        where_youll_sleep: formData.whereYoullSleep
          .map((room: SleepRoom) => ({
            id: room.id,
            image_url: room.image_url?.trim() || '',
            title: room.title?.trim() || '',
            description: room.description?.trim() || '',
          }))
          .filter((room: SleepRoom) => room.image_url || room.title || room.description),
        featured_image_url: formData.featuredImage,
        is_featured: formData.featured,
        is_extraordinary: formData.extraordinary,
        hidden: formData.hidden,
        status: publishStatus,
        // Hostaway Integration
        hostaway_connected: formData.hostaway_connected,
        hostaway_listing_id: formData.hostaway_connected ? formData.hostaway_listing_id : null,
        // Owner Information
        owner_name: formData.ownerName || null,
        owner_email: formData.ownerEmail || null,
        owner_phone: formData.ownerPhone || null,
        owner_documents: formData.ownerDocuments,
        // Address Information
        street_address: formData.streetAddress || null,
        city: formData.city || null,
        state: formData.state || null,
        postal_code: formData.postalCode || null,
        country: formData.country || null,
        pid: formData.pid || null,
      };

      let propertyId: string;

      if (property?.id) {
        // Update existing property
        const { error } = await supabase
          .from('properties')
          .update(propertyData)
          .eq('id', property.id);

        if (error) throw error;
        propertyId = property.id;
        setSavedPropertyId(property.id);
      } else {
        // Create new property
        const { data, error } = await supabase
          .from('properties')
          .insert([propertyData])
          .select()
          .single();

        if (error) throw error;
        propertyId = data.id;
        setSavedPropertyId(data.id);
      }

      if (formData.isPasswordProtected || property?.is_password_protected) {
        const { error: passwordError } = await supabase.rpc('set_property_password', {
          target_property_id: propertyId,
          new_password: formData.propertyPassword || null,
          enabled: formData.isPasswordProtected,
        });

        if (passwordError) throw passwordError;
      }

      // Step 2: Update property_amenities junction table
      // Delete existing amenities for this property
      const { error: deleteError } = await supabase
        .from('property_amenities')
        .delete()
        .eq('property_id', propertyId);

      if (deleteError) throw deleteError;

      // Insert new amenities
      if (formData.selectedAmenityIds.length > 0) {
        const amenityInserts = formData.selectedAmenityIds.map((amenityId: string) => ({
          property_id: propertyId,
          amenity_id: amenityId
        }));

        const { error: insertError } = await supabase
          .from('property_amenities')
          .insert(amenityInserts);

        if (insertError) throw insertError;
      }

      toast({
        title: "Success",
        description: property?.id ? "Property updated successfully!" : "Property created successfully!"
      });

      // Refresh the website's cached pages now (list pages + this property's page, incl. its old slug)
      const websitePaths = propertyPaths(formData.slug);
      if (property?.slug && property.slug !== formData.slug) websitePaths.push(`/properties/${property.slug}`);
      void revalidateWebsite(websitePaths);

      // Only close if publishing, keep open for draft saves
      if (publishStatus === 'Published') {
        onClose();
      }
    } catch (error) {
      console.error('Error saving property:', error);
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to save property. Please try again.",
        variant: "destructive"
      });
    } finally {
      setSaving(false);
    }
  };
  // Group amenities by category
  const groupedAmenities = availableAmenities.reduce((acc, amenity) => {
    if (!acc[amenity.category]) {
      acc[amenity.category] = [];
    }
    acc[amenity.category].push(amenity);
    return acc;
  }, {} as Record<string, any[]>);

  // Function to add a new location to the database
  const addNewLocation = async (locationName: string) => {
    try {
      // Check if location already exists
      if (locations.some(loc => loc.name.toLowerCase() === locationName.toLowerCase())) {
        toast({
          title: "Location Already Exists",
          description: "This location has already been added.",
          variant: "destructive"
        });
        return;
      }

      // Generate slug from name
      const slug = locationName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');

      // Insert new location into database
      const { data, error } = await supabase
        .from('locations')
        .insert({
          name: locationName,
          slug: slug,
          is_active: true,
          display_order: locations.length + 1
        })
        .select()
        .single();

      if (error) throw error;

      // Update local state
      setLocations(prev => [...prev, data]);

      toast({
        title: "Location Added",
        description: `${locationName} has been successfully added.`,
        variant: "default"
      });
    } catch (error) {
      console.error('Error adding location:', error);
      toast({
        title: "Error",
        description: "Failed to add new location. Please try again.",
        variant: "destructive"
      });
    }
  };

  if (showPhotoManager) {
    return (
      <PhotoManager
        propertyId={savedPropertyId}
        propertyName={formData.title}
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
            Back to Properties
          </Button>
          <div>
            <h1 className="text-3xl font-bold text-gray-900">
              {property ? 'Edit Property' : 'Add New Property'}
            </h1>
            <p className="text-gray-600">
              {property ? `Editing ${property.title}` : 'Create a new luxury rental property'}
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={() => setShowPhotoManager(true)}
            disabled={!savedPropertyId}
          >
            Manage Photos
          </Button>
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
            {saving ? 'Publishing...' : 'Publish Property'}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Main Form */}
        <div className="lg:col-span-3">
          <Tabs defaultValue="basic" className="w-full">
            <TabsList className="grid w-full grid-cols-5">
              <TabsTrigger value="basic">Basic Info</TabsTrigger>
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="bedrooms">Bedrooms</TabsTrigger>
              <TabsTrigger value="pricing">Pricing</TabsTrigger>
              <TabsTrigger value="license">License</TabsTrigger>
            </TabsList>

            {/* Basic Information Tab */}
            <TabsContent value="basic" className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>Basic Information</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <Label htmlFor="title">Property Title *</Label>
                    <Input
                      id="title"
                      value={formData.title}
                      onChange={(e) => handleInputChange('title', e.target.value)}
                      placeholder="e.g., Belmont Estate"
                    />
                  </div>

                  <div>
                    <Label htmlFor="slug">URL Slug *</Label>
                    <Input
                      id="slug"
                      value={formData.slug}
                      onChange={(e) => handleInputChange('slug', e.target.value)}
                      placeholder="e.g., belmont-estate"
                    />
                    <p className="text-sm text-gray-500 mt-1">
                      URL: restnest.ca/properties/{formData.slug}
                    </p>
                  </div>

                  <div>
                    <Label htmlFor="location">Location *</Label>
                    {!showNewLocationInput ? (
                      <Select
                        value={formData.location}
                        onValueChange={(value) => {
                          if (value === 'ADD_NEW') {
                            setShowNewLocationInput(true);
                          } else {
                            handleInputChange('location', value);
                          }
                        }}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select or add a location" />
                        </SelectTrigger>
                        <SelectContent className="p-0">
                          <div className="max-h-40 overflow-y-auto">
                            {locations.map((location: any) => {
                              const defaultLocations = ['Whistler', 'Kelowna', 'West Kelowna', 'Penticton', 'Vancouver', 'Victoria', 'Sunshine Coast'];
                              const isCustom = !defaultLocations.includes(location.name);
                              return (
                                <SelectItem key={location.id} value={location.name}>
                                  <div className="flex items-center gap-2">
                                    {location.name}
                                    {isCustom && (
                                      <span className="text-xs bg-gray-100 text-gray-600 px-1.5 py-0.5 rounded">
                                        Custom
                                      </span>
                                    )}
                                  </div>
                                </SelectItem>
                              );
                            })}
                          </div>

                          <div className="sticky bottom-0 bg-white border-t">
                            <SelectItem
                              value="ADD_NEW"
                              className="text-blue-600 font-medium"
                            >
                              + Add New Location
                            </SelectItem>
                          </div>
                        </SelectContent>


                      </Select>
                    ) : (
                      <div className="space-y-2">
                        <div className="flex gap-2">
                          <Input
                            value={newLocation}
                            onChange={(e) => setNewLocation(e.target.value)}
                            placeholder="Enter new location name"
                            className="flex-1"
                          />
                          <Button
                            type="button"
                            onClick={async () => {
                              if (newLocation.trim()) {
                                const trimmedLocation = newLocation.trim();
                                // Add to database
                                await addNewLocation(trimmedLocation);
                                handleInputChange('location', trimmedLocation);
                                // Reset new location input
                                setNewLocation('');
                                setShowNewLocationInput(false);
                              }
                            }}
                            disabled={!newLocation.trim()}
                            className="px-4"
                          >
                            Add
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => {
                              setNewLocation('');
                              setShowNewLocationInput(false);
                            }}
                          >
                            Cancel
                          </Button>
                        </div>
                        {/* <div className="flex justify-between items-start">
                          <p className="text-xs text-gray-500">
                            Enter a new location name and click "Add" to save it to the database
                          </p>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={async () => {
                              if (confirm('Refresh locations from database?')) {
                                // Re-fetch locations
                                const { data, error } = await supabase
                                  .from('locations')
                                  .select('*')
                                  .eq('is_active', true)
                                  .order('display_order', { ascending: true })
                                  .order('name', { ascending: true });

                                if (!error && data) {
                                  setLocations(data);
                                  toast({
                                    title: "Locations Refreshed",
                                    description: "Location list has been updated from database.",
                                    variant: "default"
                                  });
                                }
                              }
                            }}
                            className="text-xs text-gray-600 hover:text-gray-700"
                          >
                            Refresh Locations
                          </Button>
                        </div> */}
                      </div>
                    )}
                  </div>

                  {/* Google Maps Link */}
                  <div>
                    <Label htmlFor="mapsLink">Google Maps Link</Label>
                    <Input
                      id="mapsLink"
                      value={formData.mapsLink || ''}
                      onChange={(e) => handleInputChange('mapsLink', e.target.value)}
                      placeholder="https://www.google.com/maps/place/..."
                    />
                    <p className="text-sm text-gray-500 mt-1">
                      Paste the full Google Maps URL to automatically extract coordinates.
                      <br />
                      <span className="text-xs">Note: Shortened URLs (maps.app.goo.gl) are not supported.
                        Get the full URL by clicking the link and copying from your browser's address bar.</span>
                    </p>
                  </div>

                  {/* Map Coordinates */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <Label htmlFor="latitude">Latitude</Label>
                      <Input
                        id="latitude"
                        type="number"
                        step="any"
                        value={formData.latitude}
                        onChange={(e) => handleInputChange('latitude', e.target.value)}
                        placeholder="e.g., 49.8844"
                      />
                    </div>
                    <div>
                      <Label htmlFor="longitude">Longitude</Label>
                      <Input
                        id="longitude"
                        type="number"
                        step="any"
                        value={formData.longitude}
                        onChange={(e) => handleInputChange('longitude', e.target.value)}
                        placeholder="e.g., -119.4959"
                      />
                    </div>
                  </div>
                  <p className="text-sm text-gray-500 -mt-2">
                    Or enter coordinates manually. Get coordinates from{' '}
                    <a
                      href="https://www.google.com/maps"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-indigo-600 hover:underline"
                    >
                      Google Maps
                    </a>
                    {' '}(right-click location → "What's here?")
                  </p>

                  <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                    <div>
                      <Label htmlFor="price">Price {formData.priceType !== 'inquire' && '*'}</Label>
                      <Input
                        id="price"
                        type="number"
                        value={formData.price}
                        onChange={(e) => handleInputChange('price', e.target.value)}
                        placeholder="1200"
                        disabled={formData.priceType === 'inquire'}
                      />
                    </div>
                    <div>
                      <Label htmlFor="priceType">Price Type *</Label>
                      <Select
                        value={formData.priceType}
                        onValueChange={(value) => handleInputChange('priceType', value)}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select type" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="night">Per Night</SelectItem>
                          <SelectItem value="month">Per Month</SelectItem>
                          <SelectItem value="inquire">Inquire</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label htmlFor="guests">Max Guests *</Label>
                      <Input
                        id="guests"
                        type="number"
                        value={formData.guests}
                        onChange={(e) => handleInputChange('guests', e.target.value)}
                        placeholder="14"
                      />
                    </div>
                    <div>
                      <Label htmlFor="bedrooms">Bedrooms *</Label>
                      <Input
                        id="bedrooms"
                        type="number"
                        value={formData.bedrooms}
                        onChange={(e) => handleInputChange('bedrooms', e.target.value)}
                        placeholder="5"
                      />
                    </div>
                    <div>
                      <Label htmlFor="bathrooms">Bathrooms *</Label>
                      <Input
                        id="bathrooms"
                        type="number"
                        step="0.5"
                        value={formData.bathrooms}
                        onChange={(e) => handleInputChange('bathrooms', e.target.value)}
                        placeholder="6"
                      />
                    </div>
                  </div>

                  <div>
                    <Label htmlFor="sqft">Square Footage *</Label>
                    <Input
                      id="sqft"
                      type="number"
                      value={formData.sqft}
                      onChange={(e) => handleInputChange('sqft', e.target.value)}
                      placeholder="9000"
                    />
                  </div>
                </CardContent>
              </Card>

              {/* Amenities */}
              <Card>
                <CardHeader>
                  <CardTitle>Amenities</CardTitle>
                </CardHeader>
                <CardContent>
                  {loadingAmenities ? (
                    <div className="text-center py-8 text-gray-500">Loading amenities...</div>
                  ) : (
                    <div className="space-y-6">
                      {Object.entries(groupedAmenities).map(([category, amenities]: [string, any[]]) => (
                        <div key={category}>
                          <h3 className="text-sm font-semibold text-gray-700 mb-3">{category}</h3>
                          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                            {amenities.map((amenity: any) => (
                              <div
                                key={amenity.id}
                                className={`cursor-pointer p-3 rounded-lg border transition-colors ${formData.selectedAmenityIds.includes(amenity.id)
                                  ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
                                  : 'bg-white border-gray-200 hover:border-gray-300'
                                  }`}
                                onClick={() => {
                                  const updatedAmenityIds = formData.selectedAmenityIds.includes(amenity.id)
                                    ? formData.selectedAmenityIds.filter((id: string) => id !== amenity.id)
                                    : [...formData.selectedAmenityIds, amenity.id];
                                  handleInputChange('selectedAmenityIds', updatedAmenityIds);
                                }}
                              >
                                <div className="flex items-center gap-2">
                                  {amenity.icon && <span className="text-lg">{amenity.icon}</span>}
                                  <span className="text-sm font-medium">{amenity.name}</span>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                      {Object.keys(groupedAmenities).length === 0 && (
                        <div className="text-center py-8 text-gray-500">
                          No amenities available. Please add some in the Amenities Manager.
                        </div>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            {/* Overview Tab */}
            <TabsContent value="overview" className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>Overview Content</CardTitle>
                </CardHeader>
                <CardContent>
                  <ReactQuill
                    theme="snow"
                    value={formData.overviewContent}
                    onChange={(content) => handleInputChange('overviewContent', content)}
                    modules={quillModules}
                    formats={quillFormats}
                    style={{ height: '400px', marginBottom: '50px' }}
                    placeholder="Enter the complete overview content..."
                  />
                </CardContent>
              </Card>
            </TabsContent>

            {/* Bedrooms Tab */}
            <TabsContent value="bedrooms" className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>Bedrooms Content</CardTitle>
                </CardHeader>
                <CardContent>
                  <ReactQuill
                    theme="snow"
                    value={formData.bedroomsContent}
                    onChange={(content) => handleInputChange('bedroomsContent', content)}
                    modules={quillModules}
                    formats={quillFormats}
                    style={{ height: '350px', marginBottom: '50px' }}
                    placeholder="Describe all bedrooms including main house and guest house details, bed configurations, and amenities..."
                  />
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <CardTitle>Where You&apos;ll Sleep</CardTitle>
                      <p className="text-sm text-gray-500 mt-1">
                        Add multiple room cards with image, title, and description for the property detail page.
                      </p>
                    </div>
                    <Button type="button" variant="outline" onClick={addSleepRoom}>
                      <Plus className="h-4 w-4 mr-2" />
                      Add Room
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  {formData.whereYoullSleep.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-gray-300 p-8 text-center text-sm text-gray-500">
                      No sleep rooms added yet.
                    </div>
                  ) : (
                    formData.whereYoullSleep.map((room: SleepRoom, index: number) => (
                      <div key={room.id || index} className="rounded-lg border p-4 space-y-4">
                        <div className="flex items-center justify-between gap-4">
                          <h3 className="font-medium text-gray-900">Room {index + 1}</h3>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => removeSleepRoom(index)}
                          >
                            <Minus className="h-4 w-4 mr-2" />
                            Remove
                          </Button>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div>
                            <Label>Room Image</Label>
                            <div className="space-y-3">
                              {room.image_url ? (
                                <div className="w-full h-40 rounded-lg overflow-hidden bg-gray-100 border">
                                  <img
                                    src={room.image_url}
                                    alt={room.title || `Room ${index + 1}`}
                                    className="w-full h-full object-cover"
                                  />
                                </div>
                              ) : (
                                <div className="w-full h-40 rounded-lg border border-dashed border-gray-300 flex items-center justify-center text-sm text-gray-500">
                                  No room image selected
                                </div>
                              )}

                              <Select
                                value={room.image_url || undefined}
                                onValueChange={(value) => updateSleepRoom(index, 'image_url', value)}
                                disabled={!savedPropertyId || propertyPhotoOptions.length === 0}
                              >
                                <SelectTrigger>
                                  <SelectValue placeholder={savedPropertyId ? 'Select from property photos' : 'Save property to use uploaded photos'} />
                                </SelectTrigger>
                                <SelectContent>
                                  {propertyPhotoOptions.map((photo) => (
                                    <SelectItem key={photo.id} value={photo.image_url}>
                                      {photo.category ? `${photo.category} · ` : ''}{photo.image_url.split('/').pop()}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>

                              <div className="flex flex-wrap gap-2">
                                <input
                                  id={`sleep-room-upload-${index}`}
                                  type="file"
                                  accept="image/*"
                                  className="hidden"
                                  onChange={(e) => uploadSleepRoomImage(index, e.target.files?.[0] || null)}
                                />
                                <label htmlFor={`sleep-room-upload-${index}`}>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    asChild
                                    disabled={!savedPropertyId || sleepRoomUploadingIndex === index}
                                  >
                                    <span>
                                      {sleepRoomUploadingIndex === index ? (
                                        <>
                                          <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                                          Uploading...
                                        </>
                                      ) : (
                                        <>
                                          <Upload className="h-4 w-4 mr-2" />
                                          Upload Image
                                        </>
                                      )}
                                    </span>
                                  </Button>
                                </label>

                                {room.image_url && (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    onClick={() => updateSleepRoom(index, 'image_url', '')}
                                  >
                                    Clear Image
                                  </Button>
                                )}
                              </div>
                            </div>
                          </div>

                          <div>
                            <Label>Room Title</Label>
                            <Input
                              value={room.title}
                              onChange={(e) => updateSleepRoom(index, 'title', e.target.value)}
                              placeholder="Primary Bedroom"
                            />
                          </div>
                        </div>

                        <div>
                          <Label>Description</Label>
                          <Textarea
                            value={room.description}
                            onChange={(e) => updateSleepRoom(index, 'description', e.target.value)}
                            placeholder="King bed, ensuite bathroom, lake views..."
                            rows={3}
                          />
                        </div>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            {/* Pricing Tab */}
            <TabsContent value="pricing" className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>Pricing Content</CardTitle>
                </CardHeader>
                <CardContent>
                  <ReactQuill
                    theme="snow"
                    value={formData.pricingContent}
                    onChange={(content) => handleInputChange('pricingContent', content)}
                    modules={quillModules}
                    formats={quillFormats}
                    style={{ height: '350px', marginBottom: '50px' }}
                    placeholder="Enter pricing details including rates, minimum stay requirements, fees, taxes, and seasonal pricing..."
                  />
                </CardContent>
              </Card>
            </TabsContent>

            {/* Property License Tab */}
            <TabsContent value="license" className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>Property License</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  <Label htmlFor="license-number">License Number</Label>
                  <Input
                    id="license-number"
                    value={formData.licenseNumber}
                    onChange={(event) => handleInputChange('licenseNumber', event.target.value)}
                    placeholder="Enter the property license number"
                  />
                  <p className="text-sm text-gray-500">
                    When provided, this number appears at the bottom of the public property page.
                  </p>
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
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

              <div>
                <Label htmlFor="displayOrder">Display Order</Label>
                <Input
                  id="displayOrder"
                  type="number"
                  value={formData.displayOrder}
                  onChange={(e) => handleInputChange('displayOrder', e.target.value)}
                  placeholder="0"
                />
                <p className="text-xs text-gray-500 mt-1">
                  Lower numbers appear first on the website. Leave 0 on a new property to add it to the end. Tip: drag rows in the Properties list to reorder.
                </p>
              </div>

              <div className="space-y-4">
                <div className="flex items-center space-x-2">
                  <Checkbox
                    id="featured"
                    checked={formData.featured}
                    onCheckedChange={(checked) => handleInputChange('featured', checked)}
                  />
                  <Label htmlFor="featured" className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">
                    Featured Property
                  </Label>
                </div>
                <p className="text-sm text-gray-500">
                  Featured properties appear on the home page
                </p>

                <div className="flex items-center space-x-2">
                  <Checkbox
                    id="extraordinary"
                    checked={formData.extraordinary}
                    onCheckedChange={(checked) => handleInputChange('extraordinary', checked)}
                  />
                  <Label htmlFor="extraordinary" className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">
                    Extraordinary Space
                  </Label>
                </div>
                <p className="text-sm text-gray-500">
                  Show in "Extraordinary Spaces" section on home page (max 4)
                </p>

                <div className="flex items-center space-x-2">
                  <Checkbox
                    id="hidden"
                    checked={formData.hidden}
                    onCheckedChange={(checked) => handleInputChange('hidden', checked)}
                  />
                  <Label htmlFor="hidden" className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">
                    Hide from Listings
                  </Label>
                </div>
                <p className="text-sm text-gray-500">
                  Hidden properties won't appear in search results or listings but remain accessible via direct link. Hidden properties are also blocked from search engine indexing.
                </p>
              </div>
            </CardContent>
          </Card>

          {/* Public listing access */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <LockKeyhole className="h-5 w-5" />
                Page Access
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-start space-x-3">
                <Checkbox
                  id="password-protected"
                  checked={formData.isPasswordProtected}
                  onCheckedChange={(checked) => handleInputChange('isPasswordProtected', checked === true)}
                />
                <div className="space-y-1">
                  <Label htmlFor="password-protected" className="text-sm font-medium leading-none">
                    Require a password to view this listing
                  </Label>
                  <p className="text-xs leading-5 text-gray-500">
                    Visitors will see a password popup over a blurred property preview.
                  </p>
                </div>
              </div>

              {formData.isPasswordProtected && (
                <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-4">
                  <Label htmlFor="property-password">
                    {property?.is_password_protected ? 'Change password' : 'Listing password'}
                  </Label>
                  <div className="relative mt-2">
                    <Input
                      id="property-password"
                      type={showPropertyPassword ? 'text' : 'password'}
                      value={formData.propertyPassword}
                      onChange={(event) => handleInputChange('propertyPassword', event.target.value)}
                      placeholder={property?.is_password_protected ? 'Leave blank to keep the current password' : 'Minimum 8 characters'}
                      autoComplete="new-password"
                      className="pr-11 bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPropertyPassword((visible) => !visible)}
                      className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-gray-400 hover:text-gray-700"
                      aria-label={showPropertyPassword ? 'Hide listing password' : 'Show listing password'}
                    >
                      {showPropertyPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <p className="mt-2 text-xs leading-5 text-amber-900/70">
                    {property?.is_password_protected
                      ? 'Leave this empty to keep the existing password. Enter a new value only when you want to replace it.'
                      : 'Use at least 8 characters. The password is stored securely and cannot be viewed later.'}
                  </p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Hostaway Integration */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Link2 className="h-5 w-5" />
                Hostaway Integration
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center space-x-2">
                <Checkbox
                  id="hostaway_connected"
                  checked={formData.hostaway_connected}
                  onCheckedChange={(checked) => {
                    handleInputChange('hostaway_connected', checked);
                    if (!checked) {
                      handleInputChange('hostaway_listing_id', null);
                    }
                  }}
                />
                <Label htmlFor="hostaway_connected" className="text-sm font-medium leading-none">
                  Connect to Hostaway
                </Label>
              </div>

              {formData.hostaway_connected && (
                <>
                  {loadingHostaway ? (
                    <div className="flex items-center gap-2 text-sm text-gray-500 py-2">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Loading Hostaway listings...
                    </div>
                  ) : hostawayError ? (
                    <div className="text-sm text-red-500 bg-red-50 p-3 rounded-md">
                      {hostawayError}
                    </div>
                  ) : (
                    <div>
                      <Label htmlFor="hostaway_listing">Select Hostaway Listing</Label>
                      <Select
                        value={formData.hostaway_listing_id?.toString() || ''}
                        onValueChange={(value) => handleInputChange('hostaway_listing_id', parseInt(value))}
                      >
                        <SelectTrigger className="mt-1">
                          <SelectValue placeholder="Select a listing" />
                        </SelectTrigger>
                        <SelectContent>
                          {hostawayListings.map((listing) => (
                            <SelectItem key={listing.id} value={listing.id.toString()}>
                              {listing.name} — ID {listing.id}{listing.city ? ` — ${listing.city}` : ''}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}

                  <p className="text-xs text-gray-500">
                    When connected, this property will show real-time availability and allow direct bookings through Hostaway.
                  </p>
                </>
              )}
            </CardContent>
          </Card>

          {/* Owner Information */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileText className="h-5 w-5" />
                Owner Information
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="ownerName">Owner Name</Label>
                <Input
                  id="ownerName"
                  value={formData.ownerName}
                  onChange={(e) => handleInputChange('ownerName', e.target.value)}
                  placeholder="John Doe"
                />
              </div>
              <div>
                <Label htmlFor="ownerEmail">Owner Email</Label>
                <Input
                  id="ownerEmail"
                  type="email"
                  value={formData.ownerEmail}
                  onChange={(e) => handleInputChange('ownerEmail', e.target.value)}
                  placeholder="owner@example.com"
                />
              </div>
              <div>
                <Label htmlFor="ownerPhone">Owner Phone</Label>
                <Input
                  id="ownerPhone"
                  type="tel"
                  value={formData.ownerPhone}
                  onChange={(e) => handleInputChange('ownerPhone', e.target.value)}
                  placeholder="+1 (555) 123-4567"
                />
              </div>

              {/* Document Upload */}
              <div>
                <Label>Documents</Label>
                <div className="mt-2 space-y-2">
                  {formData.ownerDocuments.length > 0 && (
                    <div className="space-y-2">
                      {formData.ownerDocuments.map((doc, index) => (
                        <div
                          key={index}
                          className="flex items-center justify-between p-2 bg-gray-50 rounded-md border"
                        >
                          <div className="flex items-center gap-2 flex-1 min-w-0">
                            <Paperclip className="h-4 w-4 text-gray-500 flex-shrink-0" />
                            <a
                              href={doc.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-sm text-indigo-600 hover:underline truncate"
                            >
                              {doc.name}
                            </a>
                          </div>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleDocumentRemove(index)}
                            className="text-red-500 hover:text-red-700 hover:bg-red-50"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    <label className="cursor-pointer">
                      <input
                        type="file"
                        className="hidden"
                        onChange={handleDocumentUpload}
                        accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.txt"
                        disabled={uploadingDocument}
                      />
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={uploadingDocument}
                        asChild
                      >
                        <span>
                          {uploadingDocument ? (
                            <>
                              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                              Uploading...
                            </>
                          ) : (
                            <>
                              <Upload className="h-4 w-4 mr-2" />
                              Attach Document
                            </>
                          )}
                        </span>
                      </Button>
                    </label>
                  </div>
                  <p className="text-xs text-gray-500">
                    Upload contracts, agreements, or other owner documents (PDF, DOC, JPG, PNG)
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Address Information */}
          <Card>
            <CardHeader>
              <CardTitle>Address</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="streetAddress">Street Address</Label>
                <Input
                  id="streetAddress"
                  value={formData.streetAddress}
                  onChange={(e) => handleInputChange('streetAddress', e.target.value)}
                  placeholder="123 Main Street"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="city">City</Label>
                  <Input
                    id="city"
                    value={formData.city}
                    onChange={(e) => handleInputChange('city', e.target.value)}
                    placeholder="Whistler"
                  />
                </div>
                <div>
                  <Label htmlFor="state">State/Province</Label>
                  <Input
                    id="state"
                    value={formData.state}
                    onChange={(e) => handleInputChange('state', e.target.value)}
                    placeholder="BC"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="postalCode">Postal/ZIP Code</Label>
                  <Input
                    id="postalCode"
                    value={formData.postalCode}
                    onChange={(e) => handleInputChange('postalCode', e.target.value)}
                    placeholder="V0N 1B0"
                  />
                </div>
                <div>
                  <Label htmlFor="country">Country</Label>
                  <Input
                    id="country"
                    value={formData.country}
                    onChange={(e) => handleInputChange('country', e.target.value)}
                    placeholder="Canada"
                  />
                </div>
              </div>
              <div>
                <Label htmlFor="pid">PID (Property ID)</Label>
                <Input
                  id="pid"
                  value={formData.pid}
                  onChange={(e) => handleInputChange('pid', e.target.value)}
                  placeholder="000-000-000"
                />
                <p className="text-xs text-gray-500 mt-1">
                  Property Identification Number
                </p>
              </div>
            </CardContent>
          </Card>

          {/* Photo Summary */}
          <Card>
            <CardHeader>
              <CardTitle>Photos</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {formData.featuredImage && (
                  <div className="w-full aspect-video rounded-lg overflow-hidden bg-gray-100">
                    <img
                      src={formData.featuredImage}
                      alt="Featured"
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
                <div className={`text-center ${formData.featuredImage ? 'py-4' : 'py-8'} border-2 border-dashed border-gray-300 rounded-lg`}>
                  {!formData.featuredImage && <Upload className="h-8 w-8 mx-auto text-gray-400" />}
                  <p className={`${formData.featuredImage ? '' : 'mt-2'} text-sm text-gray-600`}>
                    {savedPropertyId ? `${photoCount} photo${photoCount !== 1 ? 's' : ''} uploaded` : 'Save property first to manage photos'}
                  </p>
                  <p className="text-xs text-gray-500 mb-2">
                    {savedPropertyId ? `Featured image: ${formData.featuredImage ? 'Set' : 'Not set'}` : ''}
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-2"
                    onClick={() => setShowPhotoManager(true)}
                    disabled={!savedPropertyId}
                  >
                    Manage Photos
                  </Button>
                </div>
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
                  {formData.title || 'Property Title'} | RestNest Luxury Properties
                </div>
                <div className="text-green-600 text-xs">
                  restnest.ca/properties/{formData.slug || 'property-slug'}
                </div>
                <div className="text-gray-600 text-sm">
                  {formData.overviewContent
                    ? formData.overviewContent.replace(/<[^>]*>/g, '').substring(0, 160) + '...'
                    : 'Property description will appear here...'}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
