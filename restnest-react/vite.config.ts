import { defineConfig, type PluginOption, type UserConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import Sitemap from 'vite-plugin-sitemap'
import { createClient } from '@supabase/supabase-js'
import viteImagemin from 'vite-plugin-imagemin'

// Twilio SMS plugin for development server
function twilioSmsPlugin(env: Record<string, string>): PluginOption {
  return {
    name: 'twilio-sms',
    configureServer(server) {
      server.middlewares.use('/api/sms/send', async (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405
          res.end(JSON.stringify({ error: 'Method not allowed' }))
          return
        }

        let body = ''
        req.on('data', chunk => { body += chunk })
        req.on('end', async () => {
          try {
            const { to, firstName } = JSON.parse(body)

            if (!to || !firstName) {
              res.statusCode = 400
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ error: 'Missing required fields: to, firstName' }))
              return
            }

            const TWILIO_ACCOUNT_SID = env.TWILIO_ACCOUNT_SID
            const TWILIO_AUTH_TOKEN = env.TWILIO_AUTH_TOKEN
            const TWILIO_PHONE_NUMBER = env.TWILIO_PHONE_NUMBER

            if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_PHONE_NUMBER) {
              console.error('Twilio credentials not configured. Check your .env file.')
              console.error('TWILIO_ACCOUNT_SID:', TWILIO_ACCOUNT_SID ? 'set' : 'missing')
              console.error('TWILIO_AUTH_TOKEN:', TWILIO_AUTH_TOKEN ? 'set' : 'missing')
              console.error('TWILIO_PHONE_NUMBER:', TWILIO_PHONE_NUMBER ? 'set' : 'missing')
              res.statusCode = 500
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ error: 'SMS service not configured' }))
              return
            }

            // Format phone number
            let formattedPhone = to.replace(/\D/g, '')
            if (formattedPhone.length === 10) {
              formattedPhone = '1' + formattedPhone
            }
            if (!formattedPhone.startsWith('+')) {
              formattedPhone = '+' + formattedPhone
            }

            const twilioUrl = `https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID}/Messages.json`
            const auth = Buffer.from(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`).toString('base64')

            // Message 1: Opt-out compliance
            const message1 = 'This is a conversation sent by RestNest. Reply STOP at any time to unsubscribe.'

            // Message 2: Personalized response
            const message2 = `Hi ${firstName}, this is Shervin from RestNest. Thanks for reaching out to RestNest Hospitality! We've received your inquiry and someone from our team will be in touch soon. If it's urgent, feel free to call reception at 778-858-4942`

            // Send first message
            const response1 = await fetch(twilioUrl, {
              method: 'POST',
              headers: {
                'Authorization': `Basic ${auth}`,
                'Content-Type': 'application/x-www-form-urlencoded',
              },
              body: new URLSearchParams({
                To: formattedPhone,
                From: TWILIO_PHONE_NUMBER,
                Body: message1,
              }),
            })

            if (!response1.ok) {
              const error = await response1.json()
              console.error('Twilio error (message 1):', error)
              res.statusCode = response1.status
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ error: 'Failed to send SMS', details: error }))
              return
            }

            // Small delay between messages
            await new Promise(resolve => setTimeout(resolve, 500))

            // Send second message
            const response2 = await fetch(twilioUrl, {
              method: 'POST',
              headers: {
                'Authorization': `Basic ${auth}`,
                'Content-Type': 'application/x-www-form-urlencoded',
              },
              body: new URLSearchParams({
                To: formattedPhone,
                From: TWILIO_PHONE_NUMBER,
                Body: message2,
              }),
            })

            if (!response2.ok) {
              const error = await response2.json()
              console.error('Twilio error (message 2):', error)
              res.statusCode = response2.status
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ error: 'Failed to send second SMS', details: error }))
              return
            }

            const result = await response2.json() as { sid: string }
            console.log(`SMS sent successfully to ${formattedPhone}`)
            res.statusCode = 200
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ success: true, sid: result.sid }))

          } catch (error: any) {
            console.error('SMS send error:', error)
            res.statusCode = 500
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ error: 'Internal server error', message: error.message }))
          }
        })
      })
    }
  }
}

// Static routes for sitemap generation (homepage '/' added automatically by plugin)
const staticRoutes = [
  '/properties',
  '/experiences',
  '/about',
  '/blog',
  '/contact',
  '/journey',
  '/faq',
  '/management',
  '/collective-rentals',
  '/travel-insurance',
  '/booking-policy',
  '/privacy-policy',
  '/terms',
]

// Fetch dynamic routes from Supabase at build time
async function getDynamicRoutes(): Promise<string[]> {
  const supabaseUrl = process.env.VITE_SUPABASE_URL || 'https://supabase.restnest.ca'
  const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY || 'eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9.eyJpc3MiOiJzdXBhYmFzZSIsImlhdCI6MTc2NDE2MTIyMCwiZXhwIjo0OTE5ODM0ODIwLCJyb2xlIjoiYW5vbiJ9.sKUVwJze3QtM5NYdAM5G7-fZmKI8uJiWGcD-PLcfj8s'

  const supabase = createClient(supabaseUrl, supabaseKey)
  const routes: string[] = [...staticRoutes]

  try {
    // Fetch properties
    const { data: properties } = await supabase
      .from('properties')
      .select('slug')
      .eq('status', 'Published')
      .eq('hidden', false)

    if (properties) {
      properties.forEach(p => routes.push(`/property/${p.slug}`))
      console.log(`✓ Sitemap: Added ${properties.length} properties`)
    }

    // Fetch experiences
    const { data: experiences } = await supabase
      .from('experiences')
      .select('slug')
      .eq('status', 'Published')

    if (experiences) {
      experiences.forEach(e => routes.push(`/experience/${e.slug}`))
      console.log(`✓ Sitemap: Added ${experiences.length} experiences`)
    }

    // Fetch blog posts
    const { data: blogPosts } = await supabase
      .from('blog_posts')
      .select('slug')
      .eq('status', 'Published')

    if (blogPosts) {
      blogPosts.forEach(b => routes.push(`/blog/${b.slug}`))
      console.log(`✓ Sitemap: Added ${blogPosts.length} blog posts`)
    }

    console.log(`📍 Sitemap: Total ${routes.length} routes`)
  } catch (error) {
    console.error('Failed to fetch dynamic routes:', error)
  }

  return routes
}

// https://vite.dev/config/
export default defineConfig(async ({ mode }): Promise<UserConfig> => {
  // Load env file - empty prefix '' loads all env vars, not just VITE_ prefixed ones
  const env = loadEnv(mode, process.cwd(), '')
  const dynamicRoutes = await getDynamicRoutes()

  return {
    plugins: [
      react(),
      twilioSmsPlugin(env),
      Sitemap({
        hostname: 'https://restnest.ca',
        dynamicRoutes,
        exclude: ['/admin', '/lodging-router'],
        changefreq: 'weekly',
        priority: 0.8,
        lastmod: new Date(),
        robots: [
          { userAgent: '*', allow: '/' },
          { userAgent: '*', disallow: ['/admin', '/lodging-router'] },
        ],
      }),
      // Image optimization plugin for build-time compression
      viteImagemin({
        gifsicle: {
          optimizationLevel: 7,
          interlaced: false,
        },
        optipng: {
          optimizationLevel: 7,
        },
        mozjpeg: {
          quality: 80,
          progressive: true,
        },
        pngquant: {
          quality: [0.8, 0.9],
        },
        svgo: {
          plugins: [
            {
              name: 'removeViewBox',
              active: false,
            },
            {
              name: 'removeEmptyAttrs',
              active: false,
            },
            {
              name: 'removeEmptyContainers',
              active: true,
            },
            {
              name: 'cleanupIDs',
              active: true,
            },
          ],
        },
      }),
    ],
    build: {
      // Enable code splitting
      rollupOptions: {
        output: {
          // Manual chunks for better caching
          manualChunks: (id) => {
            // Vendor chunks
            if (id.includes('node_modules/react') || id.includes('node_modules/react-dom') || id.includes('node_modules/react-router')) {
              return 'react-vendor';
            }
            if (id.includes('node_modules/@headlessui') || id.includes('node_modules/lucide-react')) {
              return 'ui-vendor';
            }
          },
          // Chunk file naming
          chunkFileNames: 'assets/js/[name]-[hash].js',
          entryFileNames: 'assets/js/[name]-[hash].js',
          // Separate CSS files for better caching
          assetFileNames: (assetInfo) => {
            if (assetInfo.name?.endsWith('.css')) {
              return 'assets/css/[name]-[hash][extname]';
            }
            return 'assets/[ext]/[name]-[hash][extname]';
          },
        },
        // Reduce bundle size
        treeshake: {
          moduleSideEffects: false,
          propertyReadSideEffects: false,
          unknownGlobalSideEffects: false,
        },
      },
      // Chunk size warning limit
      chunkSizeWarningLimit: 1000,
      // CSS code splitting - disable to prevent render-blocking CSS
      cssCodeSplit: false,
      // Inline critical CSS (threshold in bytes)
      cssMinify: true,
      // Source maps (only in development)
      sourcemap: mode === 'development',
      // Minify (using esbuild which is built-in)
      minify: 'esbuild',
      target: 'es2015',
    },
    // Optimize dependencies
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-router-dom'],
      exclude: ['@googlemaps/js-api-loader'],
    },
    server: {
      proxy: {
        // Proxy Supabase requests to avoid CORS in development
        '/rest/v1': {
          target: 'https://supabase.restnest.ca',
          changeOrigin: true,
          secure: true,
        },
        '/api/hostaway': {
          target: 'https://api.hostaway.com',
          changeOrigin: true,
          rewrite: (path: string) => path.replace(/^\/api\/hostaway/, ''),
          secure: true,
        },
      },
    },
  }
})
