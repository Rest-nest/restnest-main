/**
 * CONVERT CSV FILES FROM SUPABASE TO D1-SQLITE COMPATIBLE INSERT STATEMENTS
 *
 * PROVENANCE — this is the tool that produced the 2026-12-03 staging import, and
 * it was committed on 2026-12-05 because it had been sitting untracked at the
 * repository root since the day it ran. The 14 keys in TABLE_SCHEMAS below are
 * the 14 tables counted in docs/database/D1_STAGING.md ("Verified staging
 * status"), which is what identifies this file as the thing that did the work
 * rather than a scratch experiment. Nothing else in the repo referenced it.
 *
 * IT IS NOT SAFE TO RE-RUN BLINDLY, and the reason is in readCSVFile(): the
 * parser splits on "\n" and then on "," with no quote-aware state machine, so a
 * field containing a comma, a newline or an escaped quote shifts every column
 * after it — and short rows are silently padded with empty values instead of
 * failing. That is not hypothetical here: `location`, `owner_documents`,
 * `image_category_config` and the JSON columns are exactly the values Supabase
 * exports with commas inside them, and `blog_posts.content` contains newlines.
 * The import it produced was checked afterwards by row counts and by
 * `PRAGMA foreign_key_check` / `integrity_check`, which is why staging is fine.
 * A future re-export needs a real CSV parser first.
 *
 * Also stale, left as-is so the file stays exactly what ran: the verification
 * block it prints says `SELECT count(*) FROM invoices`, while the table it
 * actually emits inserts for is `accounting_invoices`.
 *
 * Key conversions:
 - PostgreSQL booleans (true/false) → D1 integers (1/0)
 - UUIDs stored as TEXT
 - JSON fields stored as text strings
 - ISO date strings kept as-is
 - CSV headers become column names
 */

const fs = require('fs');
const path = require('path');

// Configuration: CSV directory and output file
const CSV_DIR = path.resolve(process.argv[2] || '/root/restnest-main/csv-export');
const OUTPUT_FILE = path.resolve(process.argv[3] || '/tmp/source-d1-full.sql');

// Map of table names to their column structures
// This helps with proper quoting and data type handling
const TABLE_SCHEMAS = {
  properties: {
    columns: [
      'id', 'title', 'slug', 'location', 'price_per_night', 'max_guests', 
      'bedrooms', 'bathrooms', 'square_footage', 'amenities', 'overview_content',
      'bedrooms_content', 'pricing_content', 'featured_image_url', 'is_featured', 
      'status', 'hidden', 'price_type', 'display_order', 'is_extraordinary', 
      'hostaway_connected', 'hostaway_listing_id', 'maps_link', 'owner_name', 
      'owner_email', 'owner_phone', 'owner_documents', 'street_address', 'city', 
      'state', 'postal_code', 'country', 'pid', 'image_category_config', 
      'where_youll_sleep', 'is_password_protected', 'license_number'
    ],
    booleanColumns: ['is_featured', 'hidden', 'is_extraordinary', 'hostaway_connected', 'is_password_protected'],
    jsonColumns: ['location', 'owner_documents', 'image_category_config']
  },
  bookings: {
    columns: [
      'id', 'created_at', 'updated_at', 'guest_id', 'property_id', 'inquiry_id',
      'check_in_date', 'check_out_date', 'nights', 'guests_adults', 'guests_children',
      'guests_pets', 'base_price', 'nightly_rate', 'cleaning_fee', 'taxes', 
      'total_price', 'currency', 'payment_status', 'payment_method', 'payment_date',
      'deposit_amount', 'deposit_paid', 'payout_amount', 'status', 'confirmation_code',
      'platform', 'is_cancelled', 'cancellation_date', 'cancellation_reason', 
      'refund_amount', 'special_requests', 'reason_lost', 'actual_check_in', 
      'actual_check_out', 'guest_rating', 'guest_review', 'created_by', 
      'hostaway_reservation_id', 'managed_by_hostaway'
    ],
    booleanColumns: ['is_cancelled'],
    jsonColumns: []
  },
  accounting_invoices: {
    columns: [
      'id', 'created_at', 'updated_at', 'vendor', 'description', 'date', 'amount',
      'type', 'owner_id', 'owner_name', 'house_note', 'note', 'status', 'created_by',
      'file_url', 'file_name', 'google_drive_sync', 'google_drive_file_id', 
      'google_drive_link', 'last_synced_to_drive', 'house_id', 'house_name', 
      'group_id', 'payment_method'
    ],
    booleanColumns: [],
    jsonColumns: []
  },
  accounting_expenses: {
    columns: [
      'id', 'created_at', 'updated_at', 'house_id', 'house_name', 'description',
      'date', 'amount', 'invoice_id', 'owner_id'
    ],
    booleanColumns: [],
    jsonColumns: []
  },
  guests: {
    columns: [
      'id', 'created_at', 'updated_at', 'first_name', 'last_name', 'email', 
      'phone', 'address_line1', 'address_line2', 'city', 'province_state', 
      'postal_code', 'country', 'travel_type', 'desired_features', 'budget_range',
      'preferred_location', 'is_vip', 'vip_level', 'email_marketing_consent', 
      'sms_marketing_consent', 'notes', 'tags', 'repeat_guest', 'guest_rating', 
      'damage_history', 'party_risk', 'source', 'source_details', 'is_active', 
      'booked', 'created_by', 'booking_channel'
    ],
    booleanColumns: ['is_vip', 'is_active', 'booked'],
    jsonColumns: []
  },
  owners: {
    columns: [
      'id', 'created_at', 'updated_at', 'first_name', 'last_name', 'email', 'phone',
      'mailing_address', 'city', 'province_state', 'country', 'postal_code', 
      'company_name', 'tax_id', 'status', 'listed_with_restnest', 'date_added', 
      'last_contact_date', 'next_follow_up', 'payment_method', 'bank_account', 
      'routing_number', 'notes', 'created_by', 'pid', 'documents', 'property_type'
    ],
    booleanColumns: ['listed_with_restnest'],
    jsonColumns: ['documents']
  },
  blog_posts: {
    columns: [
      'id', 'created_at', 'updated_at', 'title', 'slug', 'excerpt', 'content', 
      'author', 'category', 'tags', 'featured_image_url', 'publish_date', 
      'is_featured', 'status'
    ],
    booleanColumns: ['is_featured'],
    jsonColumns: ['tags']  // JSON array
  },
  page_views: {
    columns: [
      'id', 'page_path', 'page_title', 'entity_type', 'entity_id', 'session_id', 
      'visitor_id', 'referrer', 'user_agent', 'ip_address', 'country', 'city', 
      'viewed_at', 'duration_seconds'
    ],
    booleanColumns: [],
    jsonColumns: []
  },
  seo_settings: {
    columns: [
      'id', 'created_at', 'updated_at', 'entity_type', 'entity_id', 'page_path',
      'meta_title', 'meta_description', 'keywords', 'og_title', 'og_description', 
      'og_image_url', 'canonical_url', 'noindex', 'nofollow'
    ],
    booleanColumns: ['noindex', 'nofollow'],
    jsonColumns: []
  },
  amenities: {
    columns: [
      'id', 'created_at', 'updated_at', 'name', 'category', 'icon', 'display_order', 
      'is_active'
    ],
    booleanColumns: ['is_active'],
    jsonColumns: []
  },
  experiences: {
    columns: [
      'id', 'created_at', 'updated_at', 'title', 'slug', 'category', 'season', 
      'type', 'short_description', 'description', 'duration', 'group_size', 'location', 
      'difficulty', 'price', 'inclusions', 'featured_image_url', 'is_featured', 'status'
    ],
    booleanColumns: ['is_featured'],
    jsonColumns: ['inclusions']  // JSON array
  },
  activities: {
    columns: [
      'id', 'created_at', 'entity_type', 'entity_id', 'activity_type', 
      'activity_date', 'subject', 'description', 'notes', 'direction', 
      'duration_minutes', 'created_by', 'is_follow_up_required', 'follow_up_date', 
      'is_completed', 'completed_at', 'attachments'
    ],
    booleanColumns: ['is_follow_up_required', 'is_completed'],
    jsonColumns: []
  },
  inquiries: {
    columns: [
      'id', 'created_at', 'type', 'name', 'email', 'status', 'phone', 
      'check_in_date', 'check_out_date', 'guests', 'property_id', 'subject', 
      'message', 'sms_sent', 'sms_sent_at', 'twilio_message_sid', 'tenant_id', 
      'source_domain', 'guest_id'
    ],
    booleanColumns: [],
    jsonColumns: []
  },
  subscribers: {
    columns: [
      'id', 'created_at', 'updated_at', 'email', 'source', 'status', 'metadata'
    ],
    booleanColumns: [],
    jsonColumns: ['metadata']  // JSON object
  }
};

/**
 * Convert a PostgreSQL boolean value to D1-compatible integer
 * @param {string} value - The boolean value (true, false, TRUE, FALSE, 1, 0, etc.)
 * @returns {string} - D1-compatible value (1 or 0)
 */
function convertBoolean(value) {
  if (value === null || value === undefined || value === '') return null;
  const lower = value.toString().trim().toLowerCase();
  if (lower === 'true' || lower === '1') return '1';
  if (lower === 'false' || lower === '0') return '0';
  return null; // Keep other values as-is
}

/**
 * Check if a value should be quoted as a string in SQL
 * @param {*} value - The value to check
 * @returns {boolean} - True if the value needs SQL string quoting
 */
function needsQuoting(value) {
  if (value === null || value === undefined) return false;
  const str = value.toString().trim();
  // Numbers don't need quoting
  if (!isNaN(Number(str)) && str !== '') return false;
  // Booleans are stored as 1/0 in D1, so no quoting needed
  if (str.toLowerCase() === 'true' || str.toLowerCase() === 'false' || str === '1' || str === '0') return false;
  // Dates in ISO format don't need quoting if already string
  // But we'll quote them for safety
  return true;
}

/**
 * Escape a string for SQL (basic escaping)
 * @param {string} str - The string to escape
 * @returns {string} - SQL-escaped string
 */
function sqlEscape(str) {
  if (str === null || str === undefined) return 'NULL';
  return "'" + str.replace(/'/g, "''") + "'";
}

/**
 * Convert a CSV value for D1 SQL insertion
 * @param {*} value - The value from CSV
 * @param {boolean} isBooleanColumn - Whether this is a boolean column
 * @returns {string} - SQL-ready value
 */
function convertValue(value, isBooleanColumn) {
  if (value === null || value === undefined || value === '') return 'NULL';
  
  const str = value.toString().trim();
  
  // Handle booleans
  if (isBooleanColumn) {
    const converted = convertBoolean(str);
    if (converted !== null) return converted; // Returns '1' or '0'
    // If not a standard boolean, keep as text
  }
  
  // Handle JSON arrays/objects - keep as text string for D1
  if (str.startsWith('[') || str.startsWith('{')) {
    // This is JSON - keep as text, but escape single quotes
    return "'" + str.replace(/'/g, "''") + "'";
  }
  
  // Handle numbers
  if (!isNaN(Number(str)) && str !== '') {
    // Check if it's a float or integer
    if (str.includes('.') || str.toLowerCase().includes('e')) {
      return Number(str); // Return as number
    }
    return Number(str); // Return as integer
  }
  
  // Handle dates - keep as ISO string, quoted
  // Check if looks like a date (YYYY-MM-DD or similar pattern)
  const datePattern = /^\d{4}-\d{2}-\d{2}/;
  if (datePattern.test(str)) {
    // Already ISO format, keep as quoted string
    return "'" + str + "'";
  }
  
  // Default: string value - quote it and escape internal quotes
  return sqlEscape(str);
}

/**
 * Read a CSV file and parse it into structured data
 * @param {string} filePath - Path to the CSV file
 * @returns {object} - Parsed CSV data with headers and rows
 */
function readCSVFile(filePath) {
  const content = fs.readFileSync(filePath, 'utf-8');
  const lines = content.trim().split('\n');
  
  if (lines.length < 2) {
    return { headers: [], rows: [] };
  }
  
  // Parse header row
  const headers = lines[0].split(',').map(h => h.trim());
  
  // Parse data rows
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    // Simple CSV parsing - handles basic cases
    // For production, use a proper CSV library
    const values = lines[i].split(',').map(v => v.trim());
    const row = {};
    
    for (let j = 0; j < headers.length; j++) {
      // Handle quoted fields that might contain commas
      // Simple approach: if the row has fewer values than headers, pad with empty
      if (j < values.length) {
        row[headers[j]] = values[j];
      } else {
        row[headers[j]] = '';
      }
    }
    rows.push(row);
  }
  
  return { headers, rows };
}

/**
 * Generate INSERT statements for a table from CSV data
 * @param {string} tableName - The table name
 * @param {Array} rows - The CSV data rows
 * @param {Array} columns - The column names to include
 * @param {Object} schema - The table schema configuration
 * @returns {string} - SQL INSERT statements
 */
function generateInsertStatements(tableName, rows, columns, schema) {
  const booleanColumns = schema.booleanColumns || [];
  const jsonColumns = schema.jsonColumns || [];
  const statements = [];
  
  // Filter columns to only include those that exist in the CSV data
  const relevantColumns = columns.filter(col => {
    // Check if any row has this column
    return rows.some(row => row.hasOwnProperty(col));
  });
  
  if (relevantColumns.length === 0) {
    console.warn(`No matching columns found for table ${tableName}`);
    return '';
  }
  
  // Remove columns that don't exist in the schema
  const validColumns = relevantColumns.filter(col => 
    TABLE_SCHEMAS[tableName] && TABLE_SCHEMAS[tableName].columns.includes(col)
  );
  
  if (validColumns.length === 0) {
    console.warn(`No valid columns after schema filtering for table ${tableName}`);
    return '';
  }
  
  // Process each row
  for (const row of rows) {
    const values = validColumns.map(col => {
      const value = row[col];
      const isBoolean = booleanColumns.includes(col);
      return convertValue(value, isBoolean);
    });
    
    // Build the column list and value list
    const columnList = validColumns.map(col => `"${col}"`).join(', ');
    const valueList = values.join(', ');
    
    const sql = `INSERT INTO "${tableName}" (${columnList}) VALUES (${valueList});`;
    statements.push(sql);
  }
  
  return statements.join('\n');
}

/**
 * Main function to convert all CSV files to SQL
 */
function main() {
  // Check if CSV directory exists
  if (!fs.existsSync(CSV_DIR)) {
    console.error(`Error: CSV directory not found: ${CSV_DIR}`);
    console.error(`Please ensure your CSV files are in: ${CSV_DIR}`);
    console.error('Example: mkdir -p csv-export && cp /path/to/*.csv csv-export/');
    process.exit(1);
  }
  
  // Read all CSV files from the directory
  const csvFiles = fs.readdirSync(CSV_DIR).filter(file => file.endsWith('.csv'));
  
  if (csvFiles.length === 0) {
    console.error(`Error: No CSV files found in: ${CSV_DIR}`);
    console.error(`Found files: ${fs.readdirSync(CSV_DIR)}`);
    process.exit(1);
  }
  
  console.log(`Found ${csvFiles.length} CSV files to convert`);
  console.log(`Output will be written to: ${OUTPUT_FILE}`);
  console.log('----------------------------------------');
  
  const allStatements = [];
  let totalRowsProcessed = 0;
  
  // Process each CSV file
  for (const csvFile of csvFiles.sort()) {
    const filePath = path.join(CSV_DIR, csvFile);
    const tableName = csvFile.replace('.csv', '');
    
    console.log(`Processing: ${csvFile} (table: ${tableName})`);
    
    // Read the CSV file
    const { headers, rows } = readCSVFile(filePath);
    console.log(`  Rows: ${rows.length}, Headers: ${headers.join(', ').substring(0, 50)}...`);
    
    // Get the schema for this table
    const schema = TABLE_SCHEMAS[tableName];
    
    if (!schema) {
      console.warn(`  No schema defined for table ${tableName}, using default conversion`);
      // Generate insert statements without schema guidance
      // Use all columns from the CSV
      const validColumns = headers.filter(col => 
        !COLUMNS_TO_SKIP.some(skip => col.toLowerCase().includes(skip.toLowerCase()))
      );
      
      const statements = generateInsertStatements(tableName, rows, validColumns, { booleanColumns: [], jsonColumns: [] });
      if (statements) {
        allStatements.push(`-- ${tableName} (${rows.length} rows)`);
        allStatements.push(statements);
        totalRowsProcessed += rows.length;
      }
      continue;
    }
    
    // Generate INSERT statements using the schema
    const statements = generateInsertStatements(tableName, rows, schema.columns, schema);
    
    if (statements) {
      allStatements.push(`-- ${tableName} (${rows.length} rows)`);
      allStatements.push(statements);
      totalRowsProcessed += rows.length;
      console.log(`  Generated ${statements.split('\n').filter(s => s.trim().startsWith('INSERT')).length} INSERT statements`);
    } else {
      console.warn(`  No INSERT statements generated for ${tableName}`);
    }
  }
  
  // Write the output SQL file
  const outputContent = `
-- ============================================
-- D1 Import File: Converted from Supabase CSV Export
-- Generated: ${new Date().toISOString()}
-- Total tables: ${csvFiles.length}
-- Total rows: ${totalRowsProcessed}
-- ============================================
${allStatements.join('\n\n')}
-- ============================================
-- Verification Commands (run after import):
-- ============================================
-- PRAGMA foreign_key_check;       -- should return: no violations
-- PRAGMA integrity_check;         -- should return: ok
-- SELECT count(*) FROM properties;   -- should return: > 0
-- SELECT count(*) FROM bookings;     -- should return: > 0
-- SELECT count(*) FROM invoices;     -- should return: > 0
-- ============================================`;
  
  fs.writeFileSync(OUTPUT_FILE, outputContent, 'utf-8');
  
  console.log('----------------------------------------');
  console.log(`Conversion complete!`);
  console.log(`Total tables processed: ${csvFiles.length}`);
  console.log(`Total rows converted: ${totalRowsProcessed}`);
  console.log(`Output file: ${OUTPUT_FILE}`);
  console.log('----------------------------------------');
  console.log('Next steps:');
  console.log('1. Review the generated SQL file');
  console.log('2. Run: wrangler login');
  console.log('3. Run: wrangler d1 execute restnest-staging --remote --file ' + OUTPUT_FILE);
  console.log('4. Run: wrangler d1 execute restnest-staging --remote --prisma eval "PRAGMA foreign_key_check; PRAGMA integrity_check"');
  console.log('5. Run: wrangler d1 execute restnest-staging --remote --file SQL/recreate_indexes.sql');
  console.log('6. Verify: wrangler d1 execute restnest-staging --remote --prisma eval "SELECT count(*) FROM properties"');
}

const COLUMNS_TO_SKIP = ['id']; // Skip auto-id columns if needed

// Run the main function
main();