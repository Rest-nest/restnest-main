/**
 * Search Engine Notification Script
 * Uses IndexNow protocol for instant Bing/Yandex indexing
 * (Google/Bing deprecated their ping endpoints in 2023)
 */

const SITE_URL = 'https://restnest.ca';
const SITEMAP_URL = `${SITE_URL}/sitemap.xml`;
const INDEXNOW_KEY = 'restnest-indexnow-key-2024';

async function notifySearchEngines() {
  console.log('🚀 Submitting to IndexNow (instant indexing)...\n');

  const indexNowEndpoints = [
    { name: 'Bing', host: 'www.bing.com' },
    { name: 'Yandex', host: 'yandex.com' },
    { name: 'IndexNow.org', host: 'api.indexnow.org' }
  ];

  // Key pages to submit for instant indexing
  const keyPages = [
    '/',
    '/properties',
    '/experiences',
    '/blog',
    '/about',
    '/contact',
    '/faq',
    '/journey'
  ];

  for (const endpoint of indexNowEndpoints) {
    try {
      const response = await fetch(`https://${endpoint.host}/indexnow`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          host: 'restnest.ca',
          key: INDEXNOW_KEY,
          keyLocation: `${SITE_URL}/${INDEXNOW_KEY}.txt`,
          urlList: keyPages.map(page => `${SITE_URL}${page}`)
        })
      });

      if (response.ok || response.status === 200 || response.status === 202) {
        console.log(`✅ ${endpoint.name}: ${keyPages.length} URLs submitted`);
      } else {
        console.log(`⚠️ ${endpoint.name}: ${response.status}`);
      }
    } catch (error) {
      console.log(`❌ ${endpoint.name}: ${error.message}`);
    }
  }

  console.log('\n📍 Sitemap:', SITEMAP_URL);
  console.log('\n📋 Next steps for maximum SEO:');
  console.log('   1. Submit sitemap at https://search.google.com/search-console');
  console.log('   2. Verify site at https://www.bing.com/webmasters');
  console.log('   3. Both will auto-discover new pages via IndexNow + sitemap');
}

if (process.env.RESTNEST_INDEXNOW === 'true') {
  notifySearchEngines();
} else {
  console.log('IndexNow notification skipped (set RESTNEST_INDEXNOW=true to enable).');
}
