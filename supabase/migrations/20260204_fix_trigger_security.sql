-- Fix trigger function to use SECURITY DEFINER
-- This allows the trigger to insert into daily_page_stats with elevated permissions

-- Drop the old trigger and function
DROP TRIGGER IF EXISTS update_daily_page_stats_trigger ON public.page_views;
DROP FUNCTION IF EXISTS public.update_daily_stats();

-- Recreate the function with SECURITY DEFINER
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
    views_count = EXCLUDED.views_count + 1,
    unique_visitors = (
      SELECT COUNT(DISTINCT visitor_id)
      FROM public.page_views
      WHERE DATE(viewed_at) = CURRENT_DATE
      AND page_path = NEW.page_path
    );

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Recreate the trigger
CREATE TRIGGER update_daily_page_stats_trigger
  AFTER INSERT ON public.page_views
  FOR EACH ROW
  EXECUTE FUNCTION public.update_daily_stats();
