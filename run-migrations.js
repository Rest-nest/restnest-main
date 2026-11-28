const { readFileSync } = require('fs');
const { Client } = require('pg');

async function runMigration(filePath) {
    const client = new Client({
        host: 'aws-0-us-east-1.pooler.supabase.com',
        port: 6543,
        database: 'postgres',
        user: 'postgres.oqwl5sePwlX5ojZF',
        password: process.env.DB_PASSWORD,
        ssl: { rejectUnauthorized: false }
    });

    try {
        await client.connect();
        console.log('Connected to database');

        const sql = readFileSync(filePath, 'utf8');
        console.log(`Running migration: ${filePath}`);

        await client.query(sql);
        console.log(`✓ Migration completed: ${filePath}`);
    } catch (error) {
        console.error(`✗ Error running migration: ${filePath}`);
        console.error(error.message);
        throw error;
    } finally {
        await client.end();
    }
}

async function main() {
    try {
        await runMigration('supabase/migrations/20260204_create_analytics_tables.sql');
        console.log('\n---\n');
        await runMigration('supabase/migrations/20260204_fix_analytics_rls.sql');
        console.log('\n✓ All migrations completed successfully!');
    } catch (error) {
        console.error('\n✗ Migration failed');
        process.exit(1);
    }
}

main();
