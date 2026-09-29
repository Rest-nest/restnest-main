-- Generated schema from cloud export
-- Created on 2025-10-07 based on actual exported data

-- Create amenities table first (referenced by properties)
CREATE TABLE IF NOT EXISTS public.amenities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()),
  name TEXT NOT NULL UNIQUE,
  category TEXT,
  icon TEXT,
  display_order INTEGER DEFAULT 0,
  is_active BOOLEAN DEFAULT true
);

-- Enable Row Level Security
ALTER TABLE public.amenities ENABLE ROW LEVEL SECURITY;

-- Allow public read access to active amenities
CREATE POLICY "Allow public read access to active amenities"
  ON public.amenities
  FOR SELECT
  USING (is_active = true);

-- Allow authenticated users full access
CREATE POLICY "Allow authenticated users full access to amenities"
  ON public.amenities
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE INDEX idx_amenities_name ON public.amenities(name);
CREATE INDEX idx_amenities_is_active ON public.amenities(is_active);

-- Create properties table
CREATE TABLE IF NOT EXISTS public.properties (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()),
  title TEXT,
  slug TEXT,
  location TEXT,
  price_per_night INTEGER,
  max_guests INTEGER,
  bedrooms INTEGER,
  bathrooms INTEGER,
  square_footage INTEGER,
  amenities TEXT[],
  overview_content TEXT,
  bedrooms_content TEXT,
  pricing_content TEXT,
  featured_image_url TEXT,
  is_featured BOOLEAN,
  status TEXT,
  hidden BOOLEAN,
  price_type TEXT,
  display_order INTEGER,
  is_extraordinary BOOLEAN
);

-- Enable Row Level Security
ALTER TABLE public.properties ENABLE ROW LEVEL SECURITY;

-- Allow public read access
CREATE POLICY "Allow public read access"
  ON public.properties
  FOR SELECT
  USING (true);

-- Allow authenticated users full access
CREATE POLICY "Allow authenticated users full access"
  ON public.properties
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE INDEX idx_properties_created_at ON public.properties(created_at);
CREATE INDEX idx_properties_updated_at ON public.properties(updated_at);

-- Create property_amenities junction table
CREATE TABLE IF NOT EXISTS public.property_amenities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id UUID NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  amenity_id UUID NOT NULL REFERENCES public.amenities(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()),
  UNIQUE(property_id, amenity_id)
);

-- Enable Row Level Security
ALTER TABLE public.property_amenities ENABLE ROW LEVEL SECURITY;

-- Allow public read access
CREATE POLICY "Allow public read access"
  ON public.property_amenities
  FOR SELECT
  USING (true);

-- Allow authenticated users full access
CREATE POLICY "Allow authenticated users full access"
  ON public.property_amenities
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE INDEX idx_property_amenities_property_id ON public.property_amenities(property_id);
CREATE INDEX idx_property_amenities_amenity_id ON public.property_amenities(amenity_id);

-- Create property_images table
CREATE TABLE IF NOT EXISTS public.property_images (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()),
  property_id UUID,
  image_url TEXT,
  caption TEXT,
  category TEXT,
  is_featured BOOLEAN,
  order_index INTEGER
);

-- Enable Row Level Security
ALTER TABLE public.property_images ENABLE ROW LEVEL SECURITY;

-- Allow public read access
CREATE POLICY "Allow public read access"
  ON public.property_images
  FOR SELECT
  USING (true);

-- Allow authenticated users full access
CREATE POLICY "Allow authenticated users full access"
  ON public.property_images
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE INDEX idx_property_images_created_at ON public.property_images(created_at);

-- Create experiences table
CREATE TABLE IF NOT EXISTS public.experiences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()),
  title TEXT,
  slug TEXT,
  category TEXT,
  season TEXT,
  type TEXT,
  short_description TEXT,
  description TEXT,
  duration TEXT,
  group_size TEXT,
  location TEXT,
  difficulty TEXT,
  price TEXT,
  inclusions TEXT[],
  featured_image_url TEXT,
  is_featured BOOLEAN,
  status TEXT
);

-- Enable Row Level Security
ALTER TABLE public.experiences ENABLE ROW LEVEL SECURITY;

-- Allow public read access
CREATE POLICY "Allow public read access"
  ON public.experiences
  FOR SELECT
  USING (true);

-- Allow authenticated users full access
CREATE POLICY "Allow authenticated users full access"
  ON public.experiences
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE INDEX idx_experiences_created_at ON public.experiences(created_at);
CREATE INDEX idx_experiences_updated_at ON public.experiences(updated_at);

-- Create experience_images table
CREATE TABLE IF NOT EXISTS public.experience_images (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()),
  experience_id UUID,
  image_url TEXT,
  caption TEXT,
  is_featured BOOLEAN,
  order_index INTEGER
);

-- Enable Row Level Security
ALTER TABLE public.experience_images ENABLE ROW LEVEL SECURITY;

-- Allow public read access
CREATE POLICY "Allow public read access"
  ON public.experience_images
  FOR SELECT
  USING (true);

-- Allow authenticated users full access
CREATE POLICY "Allow authenticated users full access"
  ON public.experience_images
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE INDEX idx_experience_images_created_at ON public.experience_images(created_at);

-- Create blog_posts table
CREATE TABLE IF NOT EXISTS public.blog_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()),
  title TEXT,
  slug TEXT,
  excerpt TEXT,
  content TEXT,
  author TEXT,
  category TEXT,
  tags TEXT[],
  featured_image_url TEXT,
  publish_date DATE,
  is_featured BOOLEAN,
  status TEXT
);

-- Enable Row Level Security
ALTER TABLE public.blog_posts ENABLE ROW LEVEL SECURITY;

-- Allow public read access
CREATE POLICY "Allow public read access"
  ON public.blog_posts
  FOR SELECT
  USING (true);

-- Allow authenticated users full access
CREATE POLICY "Allow authenticated users full access"
  ON public.blog_posts
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE INDEX idx_blog_posts_created_at ON public.blog_posts(created_at);
CREATE INDEX idx_blog_posts_updated_at ON public.blog_posts(updated_at);

-- Create inquiries table
CREATE TABLE IF NOT EXISTS public.inquiries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()),
  type TEXT,
  name TEXT,
  email TEXT,
  status TEXT,
  phone TEXT,
  check_in_date DATE,
  check_out_date DATE,
  guests INTEGER,
  property_id UUID,
  subject TEXT,
  message TEXT
);

-- Enable Row Level Security
ALTER TABLE public.inquiries ENABLE ROW LEVEL SECURITY;

-- Allow public read access
CREATE POLICY "Allow public read access"
  ON public.inquiries
  FOR SELECT
  USING (true);

-- Allow authenticated users full access
CREATE POLICY "Allow authenticated users full access"
  ON public.inquiries
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE INDEX idx_inquiries_created_at ON public.inquiries(created_at);

-- Insert all amenities from cloud export
INSERT INTO public.amenities (name, category, display_order) VALUES
  (' Basketball Court', 'Outdoor & Recreation', 1),
  (' Paddle Boards', 'Water Activities', 2),
  ('Air Conditioning', 'Indoor Comfort', 3),
  ('BBQ', 'Outdoor & Recreation', 4),
  ('Bathrobes', 'Bathroom Amenities', 5),
  ('Blender', 'Kitchen', 6),
  ('Board games', 'Entertainment', 7),
  ('Boat Lift', 'Water Activities', 8),
  ('Body Wash', 'Bathroom Amenities', 9),
  ('Carbon Monoxide Detectors', 'Safety', 10),
  ('Ceiling Fans', 'Indoor Comfort', 11),
  ('Chef''s Kitchen', 'Kitchen', 12),
  ('Concierge', 'Services', 13),
  ('Conditioner', 'Bathroom Amenities', 14),
  ('Covered Parking/garage', 'Parking', 15),
  ('Desk-Workspace', 'Work & Study', 16),
  ('Direct Lake Access', 'Water Activities', 17),
  ('Drip Coffee Maker', 'Kitchen', 18),
  ('EV Charger', 'Parking', 19),
  ('Espresso', 'Kitchen', 20),
  ('Extra blankets and pillows', 'Bedroom', 21),
  ('Fenced Yard', 'Outdoor & Recreation', 22),
  ('Fire Extinguisher', 'Safety', 23),
  ('Fire Pit', 'Outdoor & Recreation', 24),
  ('Fireplace', 'Indoor Comfort', 25),
  ('Gaming Console', 'Entertainment', 26),
  ('Gourmet Kitchen', 'Kitchen', 27),
  ('Gym Access', 'Fitness', 28),
  ('Hairdryer', 'Bathroom Amenities', 29),
  ('Heated Floors', 'Indoor Comfort', 30),
  ('Heated Pool', 'Water Activities', 31),
  ('High-Speed Wi-Fi', 'Technology', 32),
  ('Home Theater', 'Entertainment', 33),
  ('Hot Tub', 'Water Activities', 34),
  ('Infinity Pool', 'Water Activities', 35),
  ('Iron and Ironing board', 'Laundry', 36),
  ('Kayaks-Canoes', 'Water Activities', 37),
  ('Lake View', 'Views', 38),
  ('Microwave', 'Kitchen', 39),
  ('Mini Golf', 'Outdoor & Recreation', 40),
  ('Mountain View', 'Views', 41),
  ('Outdoor Dining', 'Outdoor & Recreation', 42),
  ('Parking', 'Parking', 43),
  ('Pool', 'Water Activities', 44),
  ('Pool Fencing', 'Safety', 45),
  ('Pool-Beach Chairs', 'Outdoor Furniture', 46),
  ('Pool-Beach Towels', 'Bathroom Amenities', 47),
  ('Private Beach', 'Water Activities', 48),
  ('Private Beach Access', 'Water Activities', 49),
  ('Private Deck', 'Outdoor & Recreation', 50),
  ('Private Dock', 'Water Activities', 51),
  ('Private Pool', 'Water Activities', 52),
  ('Salt, Pepper, Oil', 'Kitchen', 53),
  ('Ski-in/Ski-out', 'Winter Sports', 54),
  ('Smart TV', 'Entertainment', 55),
  ('Smoke Detectors', 'Safety', 56),
  ('Sound System', 'Entertainment', 57),
  ('Tennis Court', 'Outdoor & Recreation', 58),
  ('Toaster', 'Kitchen', 59),
  ('Towels (bath and hand towels)', 'Bathroom Amenities', 60),
  ('Walk to Restaurants', 'Location & Access', 61),
  ('Wifi', 'Technology', 62),
  ('Wine Cellar', 'Indoor Comfort', 63)
ON CONFLICT (name) DO NOTHING;
