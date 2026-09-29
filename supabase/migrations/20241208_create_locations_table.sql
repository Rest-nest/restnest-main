-- Create locations table
CREATE TABLE IF NOT EXISTS locations (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  name TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  is_active BOOLEAN DEFAULT true,
  display_order INTEGER DEFAULT 0,
  latitude DECIMAL(10, 8),
  longitude DECIMAL(11, 8),
  description TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

-- Enable RLS
ALTER TABLE locations ENABLE ROW LEVEL SECURITY;

-- Create policies
CREATE POLICY "Anyone can view active locations" ON locations
  FOR SELECT USING (is_active = true);

CREATE POLICY "Only authenticated users can insert locations" ON locations
  FOR INSERT WITH CHECK (auth.role() = 'authenticated');

CREATE POLICY "Only authenticated users can update locations" ON locations
  FOR UPDATE USING (auth.role() = 'authenticated');

CREATE POLICY "Only authenticated users can delete locations" ON locations
  FOR DELETE USING (auth.role() = 'authenticated');

-- Create trigger for updated_at
CREATE TRIGGER update_locations_updated_at
  BEFORE UPDATE ON locations
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- Insert default locations
INSERT INTO locations (name, slug, display_order) VALUES
('Whistler', 'whistler', 1),
('Kelowna', 'kelowna', 2),
('West Kelowna', 'west-kelowna', 3),
('Penticton', 'penticton', 4),
('Vancouver', 'vancouver', 5),
('Victoria', 'victoria', 6),
('Sunshine Coast', 'sunshine-coast', 7)
ON CONFLICT (name) DO NOTHING;