#!/usr/bin/env node

/**
 * Image Optimization Script
 *
 * This script generates responsive image variants for optimal LCP performance.
 * It creates multiple sizes of each image to serve the appropriate size based on device.
 *
 * Usage: node generate-responsive-images.js
 *
 * Requirements:
 * - npm install sharp
 */

const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

// Configuration
const CONFIG = {
  inputDir: './restnest-react/public',
  outputDir: './restnest-react/public',

  // Images to optimize (critical for LCP)
  images: [
    {
      input: 'hero.avif',
      sizes: [
        { width: 640, suffix: '-640' },   // Mobile
        { width: 1280, suffix: '-1280' }, // Tablet
        { width: 1920, suffix: '-1920' }, // Desktop
      ],
      quality: 85,
      format: 'avif'
    },
    {
      input: 'Whistler.avif',
      sizes: [
        { width: 640, suffix: '-640' },
        { width: 1280, suffix: '-1280' },
      ],
      quality: 85,
      format: 'avif'
    },
    {
      input: 'assets/Kelowna.jpg',
      sizes: [
        { width: 640, suffix: '-640' },
        { width: 1280, suffix: '-1280' },
      ],
      quality: 85,
      format: 'avif',
      outputName: 'Kelowna.avif'
    },
    {
      input: 'Elevated.avif',
      sizes: [
        { width: 640, suffix: '-640' },
        { width: 1280, suffix: '-1280' },
      ],
      quality: 85,
      format: 'avif'
    },
    {
      input: 'Immersive.avif',
      sizes: [
        { width: 640, suffix: '-640' },
        { width: 1280, suffix: '-1280' },
      ],
      quality: 85,
      format: 'avif'
    },
    {
      input: 'Columbia.avif',
      sizes: [
        { width: 640, suffix: '-640' },
        { width: 1280, suffix: '-1280' },
        { width: 1920, suffix: '-1920' },
      ],
      quality: 85,
      format: 'avif'
    }
  ]
};

/**
 * Generate responsive image variants
 */
async function generateResponsiveImages() {
  console.log('🖼️  Generating responsive images...\n');

  for (const imageConfig of CONFIG.images) {
    const inputPath = path.join(CONFIG.inputDir, imageConfig.input);

    // Check if input file exists
    if (!fs.existsSync(inputPath)) {
      console.warn(`⚠️  Warning: ${inputPath} not found, skipping...`);
      continue;
    }

    console.log(`📸 Processing: ${imageConfig.input}`);

    // Get original image metadata
    const metadata = await sharp(inputPath).metadata();
    console.log(`   Original: ${metadata.width}x${metadata.height}`);

    // Generate each size variant
    for (const size of imageConfig.sizes) {
      try {
        const outputName = imageConfig.outputName || imageConfig.input;
        const baseName = path.basename(outputName, path.extname(outputName));
        const outputFileName = `${baseName}${size.suffix}.${imageConfig.format}`;
        const outputPath = path.join(CONFIG.outputDir, path.dirname(imageConfig.input), outputFileName);

        // Ensure output directory exists
        const outputDir = path.dirname(outputPath);
        if (!fs.existsSync(outputDir)) {
          fs.mkdirSync(outputDir, { recursive: true });
        }

        // Generate resized image
        await sharp(inputPath)
          .resize(size.width, null, {
            withoutEnlargement: true,
            fit: 'inside'
          })
          .avif({ quality: imageConfig.quality })
          .toFile(outputPath);

        const stats = fs.statSync(outputPath);
        const sizeMB = (stats.size / 1024 / 1024).toFixed(2);

        console.log(`   ✓ Created ${outputFileName} (${size.width}w, ${sizeMB}MB)`);
      } catch (error) {
        console.error(`   ✗ Error creating ${size.width}w variant:`, error.message);
      }
    }

    console.log('');
  }

  console.log('✅ Image optimization complete!\n');
}

/**
 * Generate WebP fallbacks for broader browser support
 */
async function generateWebPFallbacks() {
  console.log('🌐 Generating WebP fallbacks...\n');

  for (const imageConfig of CONFIG.images) {
    const inputPath = path.join(CONFIG.inputDir, imageConfig.input);

    if (!fs.existsSync(inputPath)) {
      continue;
    }

    console.log(`📸 Processing WebP for: ${imageConfig.input}`);

    for (const size of imageConfig.sizes) {
      try {
        const outputName = imageConfig.outputName || imageConfig.input;
        const baseName = path.basename(outputName, path.extname(outputName));
        const outputFileName = `${baseName}${size.suffix}.webp`;
        const outputPath = path.join(CONFIG.outputDir, path.dirname(imageConfig.input), outputFileName);

        const outputDir = path.dirname(outputPath);
        if (!fs.existsSync(outputDir)) {
          fs.mkdirSync(outputDir, { recursive: true });
        }

        await sharp(inputPath)
          .resize(size.width, null, {
            withoutEnlargement: true,
            fit: 'inside'
          })
          .webp({ quality: imageConfig.quality })
          .toFile(outputPath);

        const stats = fs.statSync(outputPath);
        const sizeMB = (stats.size / 1024 / 1024).toFixed(2);

        console.log(`   ✓ Created ${outputFileName} (${size.width}w, ${sizeMB}MB)`);
      } catch (error) {
        console.error(`   ✗ Error creating WebP ${size.width}w variant:`, error.message);
      }
    }

    console.log('');
  }

  console.log('✅ WebP generation complete!\n');
}

/**
 * Main execution
 */
async function main() {
  try {
    console.log('='.repeat(60));
    console.log('Image Optimization for LCP Improvement');
    console.log('='.repeat(60));
    console.log('');

    // Check if sharp is installed
    try {
      require.resolve('sharp');
    } catch (e) {
      console.error('❌ Error: sharp is not installed.');
      console.error('   Please run: npm install sharp');
      process.exit(1);
    }

    // Generate responsive variants
    await generateResponsiveImages();

    // Generate WebP fallbacks
    await generateWebPFallbacks();

    console.log('='.repeat(60));
    console.log('🎉 All optimizations complete!');
    console.log('='.repeat(60));
    console.log('');
    console.log('Next steps:');
    console.log('1. Update your components to use the new responsive images');
    console.log('2. Test with Lighthouse to verify LCP improvements');
    console.log('3. Deploy to production');
    console.log('');

  } catch (error) {
    console.error('❌ Fatal error:', error);
    process.exit(1);
  }
}

// Run the script
main();
