-- Create amenities table
CREATE TABLE IF NOT EXISTS public.amenities (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  name TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL,
  icon TEXT,
  display_order INTEGER DEFAULT 0,
  is_active BOOLEAN DEFAULT true
);

-- Enable Row Level Security
ALTER TABLE public.amenities ENABLE ROW LEVEL SECURITY;

-- Create policies for amenities table
-- Allow public to read active amenities
CREATE POLICY "Allow public read access to active amenities"
  ON public.amenities
  FOR SELECT
  USING (is_active = true);

-- Allow authenticated users to read all amenities
CREATE POLICY "Allow authenticated users to read all amenities"
  ON public.amenities
  FOR SELECT
  TO authenticated
  USING (true);

-- Allow authenticated users to insert amenities
CREATE POLICY "Allow authenticated users to insert amenities"
  ON public.amenities
  FOR INSERT
  TO authenticated
  WITH CHECK (true);

-- Allow authenticated users to update amenities
CREATE POLICY "Allow authenticated users to update amenities"
  ON public.amenities
  FOR UPDATE
  TO authenticated
  USING (true);

-- Allow authenticated users to delete amenities
CREATE POLICY "Allow authenticated users to delete amenities"
  ON public.amenities
  FOR DELETE
  TO authenticated
  USING (true);

-- Create index for faster queries
CREATE INDEX idx_amenities_category ON public.amenities(category);
CREATE INDEX idx_amenities_is_active ON public.amenities(is_active);

-- Insert default amenities
INSERT INTO public.amenities (name, category, display_order) VALUES
  -- Outdoor & Views
  ('Hot Tub', 'Outdoor & Views', 1),
  ('Infinity Pool', 'Outdoor & Views', 2),
  ('Pool', 'Outdoor & Views', 3),
  ('Fire Pit', 'Outdoor & Views', 4),
  ('Mountain View', 'Outdoor & Views', 5),
  ('Lake View', 'Outdoor & Views', 6),
  ('Ocean Views', 'Outdoor & Views', 7),
  ('City Views', 'Outdoor & Views', 8),
  ('Private Dock', 'Outdoor & Views', 9),
  ('Direct Lake Access', 'Outdoor & Views', 10),
  ('Private Beach Access', 'Outdoor & Views', 11),
  ('Boat Lift', 'Outdoor & Views', 12),
  ('Helicopter Pad', 'Outdoor & Views', 13),
  ('Outdoor Kitchen', 'Outdoor & Views', 14),

  -- Indoor Comfort
  ('Fireplace', 'Indoor Comfort', 1),
  ('Wine Cellar', 'Indoor Comfort', 2),
  ('Chef''s Kitchen', 'Indoor Comfort', 3),
  ('Gourmet Kitchen', 'Indoor Comfort', 4),
  ('Home Theater', 'Indoor Comfort', 5),
  ('Library', 'Indoor Comfort', 6),
  ('Wellness Spa', 'Indoor Comfort', 7),
  ('Gym Access', 'Indoor Comfort', 8),
  ('Heated Floors', 'Indoor Comfort', 9),
  ('Air Conditioning', 'Indoor Comfort', 10),
  ('Smart Home', 'Indoor Comfort', 11),

  -- Location & Access
  ('Ski-in/Ski-out', 'Location & Access', 1),
  ('Walk to Restaurants', 'Location & Access', 2),
  ('Parking', 'Location & Access', 3),
  ('Concierge', 'Location & Access', 4),

  -- Technology
  ('High-Speed Wi-Fi', 'Technology', 1),
  ('Smart Home', 'Technology', 2),
  ('Home Theater', 'Technology', 3),
  ('Sound System', 'Technology', 4)
ON CONFLICT (name) DO NOTHING;

-- Create updated_at trigger
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = timezone('utc'::text, now());
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_amenities_updated_at
  BEFORE UPDATE ON public.amenities
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();
