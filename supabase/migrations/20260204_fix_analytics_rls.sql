-- Update RLS policies to allow inserts from authenticated users (including anon/public)
-- Run this in Supabase SQL Editor after the initial migration

-- Drop existing policies
DROP POLICY IF EXISTS "Service role can manage page_views" ON public.page_views;
DROP POLICY IF EXISTS "Service role can manage daily_page_stats" ON public.daily_page_stats;
DROP POLICY IF EXISTS "Admins can view page_views" ON public.page_views;
DROP POLICY IF EXISTS "Admins can view daily_page_stats" ON public.daily_page_stats;

-- Allow inserts from authenticated users (for tracking)
CREATE POLICY "Users can insert page_views" ON public.page_views
  FOR INSERT
  TO authenticated
  WITH CHECK (true);

-- Allow everyone to insert page views (for anonymous tracking)
CREATE POLICY "Public can insert page_views" ON public.page_views
  FOR INSERT
  TO public
  WITH CHECK (true);

-- Allow service role full access (for data management)
CREATE POLICY "Service role full access on page_views" ON public.page_views
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- Allow authenticated users to view analytics
CREATE POLICY "Authenticated can view page_views" ON public.page_views
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Authenticated can view daily_page_stats" ON public.daily_page_stats
  FOR SELECT
  TO authenticated
  USING (true);

-- Allow service role full access on daily stats
CREATE POLICY "Service role full access on daily_page_stats" ON public.daily_page_stats
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- Allow inserts for the trigger (trigger runs with elevated permissions)
CREATE POLICY "Trigger can insert daily_page_stats" ON public.daily_page_stats
  FOR INSERT
  TO public
  WITH CHECK (true);
