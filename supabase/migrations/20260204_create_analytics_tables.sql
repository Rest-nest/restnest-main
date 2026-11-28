-- Create analytics tables for traffic tracking
-- Run this in Supabase SQL Editor or via CLI

-- Page views tracking table
CREATE TABLE IF NOT EXISTS public.page_views (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  page_path TEXT NOT NULL,
  page_title TEXT,
  entity_type TEXT, -- 'property', 'blog', 'experience', or NULL for static pages
  entity_id TEXT,
  session_id TEXT,
  visitor_id TEXT,
  referrer TEXT,
  user_agent TEXT,
  ip_address TEXT,
  country TEXT,
  city TEXT,
  viewed_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  duration_seconds INTEGER
);

-- Daily aggregated stats table for performance
CREATE TABLE IF NOT EXISTS public.daily_page_stats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  date DATE NOT NULL,
  page_path TEXT NOT NULL,
  page_title TEXT,
  views_count INTEGER DEFAULT 0,
  unique_visitors INTEGER DEFAULT 0,
  avg_duration_seconds NUMERIC,
  bounce_rate NUMERIC,
  UNIQUE(date, page_path)
);

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_page_views_path ON public.page_views(page_path);
CREATE INDEX IF NOT EXISTS idx_page_views_entity ON public.page_views(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_page_views_date ON public.page_views(viewed_at);
CREATE INDEX IF NOT EXISTS idx_page_views_session ON public.page_views(session_id);
CREATE INDEX IF NOT EXISTS idx_page_views_visitor ON public.page_views(visitor_id);
CREATE INDEX IF NOT EXISTS idx_daily_stats_date ON public.daily_page_stats(date);

-- Enable Row Level Security
ALTER TABLE public.page_views ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_page_stats ENABLE ROW LEVEL SECURITY;

-- Allow service role to insert/view analytics
CREATE POLICY "Service role can manage page_views" ON public.page_views
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Service role can manage daily_page_stats" ON public.daily_page_stats
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- Allow authenticated admins to view analytics (adjust role as needed)
CREATE POLICY "Admins can view page_views" ON public.page_views
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Admins can view daily_page_stats" ON public.daily_page_stats
  FOR SELECT
  TO authenticated
  USING (true);

-- Create function to update daily stats
-- SECURITY DEFINER allows the trigger to insert into daily_page_stats with elevated permissions
CREATE OR REPLACE FUNCTION public.update_daily_stats()
RETURNS TRIGGER
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.daily_page_stats (
    date,
    page_path,
    page_title,
    views_count,
    unique_visitors
  )
  VALUES (
    CURRENT_DATE,
    NEW.page_path,
    NEW.page_title,
    1,
    1
  )
  ON CONFLICT (date, page_path)
  DO UPDATE SET
    views_count = daily_page_stats.views_count + 1,
    unique_visitors = (
      SELECT COUNT(DISTINCT visitor_id)
      FROM public.page_views
      WHERE DATE(viewed_at) = CURRENT_DATE
      AND page_path = NEW.page_path
    );

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger to automatically update daily stats
DROP TRIGGER IF EXISTS update_daily_page_stats_trigger ON public.page_views;
CREATE TRIGGER update_daily_page_stats_trigger
  AFTER INSERT ON public.page_views
  FOR EACH ROW
  EXECUTE FUNCTION public.update_daily_stats();

-- Add comment
COMMENT ON TABLE public.page_views IS 'Tracks page views and visitor analytics';
COMMENT ON TABLE public.daily_page_stats IS 'Aggregated daily statistics for performance';
