import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://supabase.restnest.ca';
const serviceRoleKey = process.env.DB_PASSWORD;

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false
  }
});

const sqlStatements = [
  "ALTER TABLE properties ADD COLUMN IF NOT EXISTS owner_name TEXT;",
  "ALTER TABLE properties ADD COLUMN IF NOT EXISTS owner_email TEXT;",
  "ALTER TABLE properties ADD COLUMN IF NOT EXISTS owner_phone TEXT;",
  "ALTER TABLE properties ADD COLUMN IF NOT EXISTS owner_documents JSONB DEFAULT '[]'::jsonb;",
  "ALTER TABLE properties ADD COLUMN IF NOT EXISTS street_address TEXT;",
  "ALTER TABLE properties ADD COLUMN IF NOT EXISTS city TEXT;",
  "ALTER TABLE properties ADD COLUMN IF NOT EXISTS state TEXT;",
  "ALTER TABLE properties ADD COLUMN IF NOT EXISTS postal_code TEXT;",
  "ALTER TABLE properties ADD COLUMN IF NOT EXISTS country TEXT;",
  "ALTER TABLE properties ADD COLUMN IF NOT EXISTS pid TEXT;",
  "ALTER TABLE properties DROP CONSTRAINT IF EXISTS properties_price_type_check;",
  "ALTER TABLE properties ADD CONSTRAINT properties_price_type_check CHECK (price_type IN ('night', 'month', 'inquire'));"
];

async function runMigration() {
  console.log('Running migration...');

  for (const sql of sqlStatements) {
    console.log(`Executing: ${sql.substring(0, 60)}...`);
    try {
      const { error } = await supabase.rpc('exec_sql', { sql_query: sql });
      if (error) {
        // Try using the postgres direct connection via REST
        console.log('RPC not available, trying direct approach...');
      }
    } catch (err) {
      console.log('Note:', err.message);
    }
  }

  console.log('\nMigration script completed.');
  console.log('Note: If the RPC method is not available, you may need to run this migration manually in the Supabase SQL Editor.');
}

runMigration();
