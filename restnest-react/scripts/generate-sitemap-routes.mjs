/**
 * Generates dynamic sitemap routes at build time
 * Fetches all published properties, experiences, and blog posts from Supabase
 */

import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.VITE_SUPABASE_URL || 'https://supabase.restnest.ca';
const supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY || 'eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9.eyJpc3MiOiJzdXBhYmFzZSIsImlhdCI6MTc2NDE2MTIyMCwiZXhwIjo0OTE5ODM0ODIwLCJyb2xlIjoiYW5vbiJ9.sKUVwJze3QtM5NYdAM5G7-fZmKI8uJiWGcD-PLcfj8s';

const supabase = createClient(supabaseUrl, supabaseAnonKey);

export async function generateDynamicRoutes() {
  const routes = [];

  try {
    // Fetch all published properties (non-hidden)
    const { data: properties, error: propError } = await supabase
      .from('properties')
      .select('slug, updated_at')
      .eq('status', 'Published')
      .eq('hidden', false);

    if (propError) {
      console.error('Error fetching properties:', propError);
    } else if (properties) {
      properties.forEach(p => {
        routes.push({
          path: `/property/${p.slug}`,
          lastmod: p.updated_at || new Date().toISOString(),
          priority: 0.9,
          changefreq: 'weekly'
        });
      });
      console.log(`✓ Added ${properties.length} property routes`);
    }

    // Fetch all published experiences
    const { data: experiences, error: expError } = await supabase
      .from('experiences')
      .select('slug, updated_at')
      .eq('status', 'Published');

    if (expError) {
      console.error('Error fetching experiences:', expError);
    } else if (experiences) {
      experiences.forEach(e => {
        routes.push({
          path: `/experience/${e.slug}`,
          lastmod: e.updated_at || new Date().toISOString(),
          priority: 0.8,
          changefreq: 'weekly'
        });
      });
      console.log(`✓ Added ${experiences.length} experience routes`);
    }

    // Fetch all published blog posts
    const { data: blogPosts, error: blogError } = await supabase
      .from('blog_posts')
      .select('slug, updated_at, publish_date')
      .eq('status', 'Published');

    if (blogError) {
      console.error('Error fetching blog posts:', blogError);
    } else if (blogPosts) {
      blogPosts.forEach(b => {
        routes.push({
          path: `/blog/${b.slug}`,
          lastmod: b.updated_at || b.publish_date || new Date().toISOString(),
          priority: 0.7,
          changefreq: 'monthly'
        });
      });
      console.log(`✓ Added ${blogPosts.length} blog post routes`);
    }

  } catch (error) {
    console.error('Error generating dynamic routes:', error);
  }

  console.log(`\n📍 Total dynamic routes: ${routes.length}`);
  return routes;
}

// For direct execution
if (process.argv[1].includes('generate-sitemap-routes')) {
  generateDynamicRoutes().then(routes => {
    console.log('\nGenerated routes:');
    routes.forEach(r => console.log(`  ${r.path}`));
  });
}
