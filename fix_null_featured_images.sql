-- SQL Script to Fix Properties with NULL featured_image_url
-- This script will help you identify and update properties that have NULL featured images

-- ============================================
-- Step 1: Identify Properties with NULL featured_image_url
-- ============================================

-- View all properties with NULL featured_image_url
SELECT
    id,
    title,
    slug,
    status,
    created_at,
    featured_image_url,
    (SELECT COUNT(*) FROM property_images WHERE property_id = properties.id) as image_count
FROM properties
WHERE featured_image_url IS NULL
ORDER BY created_at DESC;

-- ============================================
-- Step 2: Update featured_image_url from property_images
-- ============================================

-- Option A: Set featured_image_url to the first image (by order_index)
UPDATE properties
SET featured_image_url = (
    SELECT pi.image_url
    FROM property_images pi
    WHERE pi.property_id = properties.id
    ORDER BY pi.order_index ASC
    LIMIT 1
)
WHERE featured_image_url IS NULL
AND EXISTS (
    SELECT 1 FROM property_images
    WHERE property_id = properties.id
);

-- Check how many were updated
SELECT COUNT(*) as updated_count
FROM properties
WHERE featured_image_url IS NOT NULL;

-- ============================================
-- Step 3: For properties with NO images at all, set a default image
-- ============================================

-- Set a default luxury property image for properties with no images
UPDATE properties
SET featured_image_url = 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?ixlib=rb-4.0.3&auto=format&fit=crop&w=1920&q=80'
WHERE featured_image_url IS NULL
AND NOT EXISTS (
    SELECT 1 FROM property_images
    WHERE property_id = properties.id
);

-- ============================================
-- Step 4: Verify the fix
-- ============================================

-- Check remaining NULL values (should be 0 or close to it)
SELECT
    id,
    title,
    slug,
    status,
    featured_image_url,
    (SELECT COUNT(*) FROM property_images WHERE property_id = properties.id) as image_count
FROM properties
WHERE featured_image_url IS NULL;

-- ============================================
-- Step 5: Create a trigger to automatically set featured_image_url
-- ============================================

-- Function to automatically update featured_image_url when images are added
CREATE OR REPLACE FUNCTION update_featured_image_url()
RETURNS TRIGGER AS $$
BEGIN
    -- If featured_image_url is NULL, set it to the first image
    IF NEW.featured_image_url IS NULL THEN
        SELECT image_url INTO NEW.featured_image_url
        FROM property_images
        WHERE property_id = NEW.id
        ORDER BY order_index ASC
        LIMIT 1;

        -- If still NULL, use default image
        IF NEW.featured_image_url IS NULL THEN
            NEW.featured_image_url := 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?ixlib=rb-4.0.3&auto=format&fit=crop&w=1920&q=80';
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger for properties table
DROP TRIGGER IF EXISTS set_featured_image_on_insert ON properties;
CREATE TRIGGER set_featured_image_on_insert
    BEFORE INSERT ON properties
    FOR EACH ROW
    EXECUTE FUNCTION update_featured_image_url();

-- Create trigger for property_images table (update parent property when image is added)
CREATE OR REPLACE FUNCTION update_property_featured_on_image_add()
RETURNS TRIGGER AS $$
BEGIN
    UPDATE properties
    SET featured_image_url = (
        SELECT image_url
        FROM property_images
        WHERE property_id = NEW.property_id
        ORDER BY order_index ASC
        LIMIT 1
    )
    WHERE id = NEW.property_id
    AND featured_image_url IS NULL;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS update_property_featured_on_image_insert ON property_images;
CREATE TRIGGER update_property_featured_on_image_insert
    AFTER INSERT ON property_images
    FOR EACH ROW
    EXECUTE FUNCTION update_property_featured_on_image_add();

-- ============================================
-- Summary
-- ============================================

-- After running this script:
-- 1. All properties with existing images will have their featured_image_url set
-- 2. Properties with no images will get a default luxury property image
-- 3. Future properties will automatically get a featured_image_url when created
-- 4. When images are added to a property, the featured_image_url will auto-update

-- To see the final result:
SELECT
    COUNT(*) as total_properties,
    COUNT(featured_image_url) as properties_with_featured_image,
    COUNT(*) - COUNT(featured_image_url) as properties_still_null
FROM properties;
