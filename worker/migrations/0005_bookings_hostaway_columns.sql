-- Align bookings with production Supabase schema (Hostaway reservation linkage)
ALTER TABLE bookings ADD COLUMN hostaway_reservation_id TEXT;
ALTER TABLE bookings ADD COLUMN managed_by_hostaway INTEGER;
