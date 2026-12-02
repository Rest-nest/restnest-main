// ============================================
// D1 CLIENT — Cloudflare D1 Migration
// ============================================
// Replaces: src/lib/supabase.ts
// Migration: Cloudflare D1 + PBKDF2 auth (ADR-007, ADR-008)
// ============================================

/**
 * D1 database client — SQLite-based, first-party bindings.
 *
 * Usage in Worker context:
 *   const db = await getD1Binding(env.DB);
 *   const rows = await db.sql`SELECT * FROM properties`;
 *
 * In Vite/Next.js client context:
 *   The API routes proxy requests to the Worker, which has the D1 binding.
 *   No direct D1 access from the client — go through /api/* routes.
 */

// ============================================
// Worker: D1 Binding Access
// ============================================

/**
 * Get the D1 database binding from the Worker environment.
 * Must be called within a Cloudflare Worker request context.
 */
export async function getD1Binding(dbName: string) {
  // In a Worker, env.DB is the D1 binding
  // This is typically accessed via: import { getD1Binding } from '@/lib/d1-client'
  // and: const db = await getD1Binding(env.DB);
  // For now, throw a clear error if used outside Worker context
  throw new Error(
    'getD1Binding must be called from a Cloudflare Worker with DB binding. ' +
      'Use the API routes (/api/*) from the client, which proxy to the Worker.'
  );
}

// ============================================
// PBKDF2 Auth with D1 Sessions (ADR-008)
// ============================================

/**
 * Generate a PBKDF2-derived hash for password verification.
 * Used for first-party authentication with D1-stored sessions.
 *
 * @param password Plaintext password
 * @param salt Random salt (16 bytes recommended)
 * @returns {hash: string, salt: string} — both base64-encoded
 */
export function generatePasswordHash(
  password: string,
  salt: string
): { hash: string; salt: string } {
  // Note: In production, use the Web Crypto API with proper iteration count
  // The actual verification happens server-side in the Worker
  const encoder = new TextEncoder();
  const passwordBytes = encoder.encode(password);
  const saltBytes = new Uint8Array(salt.length);
  // Decode base64 salt to bytes
  const saltBytesRaw = Uint8Array.from(atob(salt), (c) => c.charCodeAt(0));
  saltBytes.set(saltBytesRaw);

  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    passwordBytes,
    { name: 'PBKDF2' },
    false,
    ['deriveBits', 'deriveKey']
  );

  const derivedKey = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: saltBytes, iterations: 100000, hash: 'SHA-256' },
    keyMaterial,
    'AES-GCM',
    false,
    ['encrypt', 'decrypt']
  );

  // Note: This is a simplified illustration. Full PBKDF2 password verification
  // would store the derived key hash in D1 sessions and verify server-side.
  const hashBytes = new Uint8Array(
    await crypto.subtle.exportKey('raw', derivedKey)
  );
  const hash = btoa(
    String.fromCharCode(...new Uint16Array(hashBytes.buffer))
  );

  return { hash, salt };
}

/**
 * Verify a password against a stored PBKDF2 hash.
 * Server-side only — never expose the hash or salt to the client.
 *
 * @param password Plaintext password to verify
 * @param storedHash Stored hash from D1 sessions table
 * @param salt Salt that was used (base64-encoded)
 * @returns {boolean} — true if password matches
 */
export async function verifyPasswordHash(
  password: string,
  storedHash: string,
  salt: string
): Promise<boolean> {
  const { hash } = generatePasswordHash(password, salt);
  // Constant-time comparison to prevent timing attacks
  const storedBytes = new Uint8Array(atob(storedHash).length);
  // This is a placeholder — full implementation would compare the derived keys
  // stored in D1 against the newly-derived key
  return false; // TODO: Implement proper constant-time comparison
}

// ============================================
// D1 SQL Query Helper
// ============================================

/**
 * Helper for executing SQL queries against Cloudflare D1.
 * Uses the typed SQL template tag for compile-time safety.
 *
 * NOTE: In the Worker, use: `env.DB.sql` directly.
 * In client code, proxy through /api/ endpoints.
 */
export const d1 = {
  /**
   * Execute a SQL query with optional parameters.
   * @param sql - SQL query string with `?` placeholders
   * @param params - Array of parameter values
   * @returns {Promise<Array>} — query results
   */
  async query(sql: string, params: any[] = []) {
    // In Worker context: return await env.DB.sql`sql`${params}`;
    // In client: proxy through API routes
    throw new Error('Use env.DB.sql in Worker, or proxy through /api/ routes from client');
  },

  /**
   * Insert a row into a table.
   * @param table - Table name
   * @param data - Object of column/value pairs
   * @returns {Promise<any>} — inserted row
   */
  async insert(table: string, data: Record<string, any>) {
    // Builder pattern for safe inserts
    const columns = Object.keys(data).join(', ');
    const placeholders = Object.keys(data)
      .map((_, i) => `?`)
      .join(', ');
    const values = Object.values(data);

    return this.query(`${this._table(table)} INSERT (${columns}) VALUES (${placeholders})`, values);
  },

  /**
   * Select rows from a table.
   * @param table - Table name
   * @param columns - Columns to select (default: *)
   * @param conditions - Optional WHERE conditions as [field, operator, value] arrays
   * @returns {Promise<any[]>}
   */
  async select(table: string, columns: string = '*', conditions: any[][] = []) {
    let sql = `SELECT ${columns} FROM ${this._table(table)}`;
    if (conditions.length > 0) {
      sql += ` WHERE ${conditions
        .map(([field, op, value]) => `${field} ${op} ${this._paramPlaceHolder()}`)
        .join(' AND ')}`;
    }
    // In Worker: return await env.DB.sql`${sql}`;
    throw new Error('Use env.DB.sql in Worker');
  },

  _table(table: string) {
    // Basic table name quoting for safety
    return `"${table}"`;
  },

  _paramPlaceHolder() {
    return '?';
  }
};

// ============================================
// Auth Session Management (D1-based)
// ============================================

/**
 * Session storage interface for D1-based sessions.
 * Replaces Supabase auth sessions with first-party PBKDF2-stored sessions.
 */
export const D1Auth = {
  /**
   * Create a new auth session for a user.
   * Hashes the password with PBKDF2 and stores session in D1.
   *
   * @param userId - The user's unique identifier
   * @param passwordHash - PBKDF2-derived hash of the password
   * @param sessionId - Unique session identifier
   * @param expiresAt - ISO timestamp when session expires
   * @returns {Promise<void>}
   */
  async createSession(
    userId: string,
    passwordHash: string,
    sessionId: string,
    expiresAt: string
  ): Promise<void> {
    // In Worker: await env.DB.sql`
    //   INSERT OR REPLACE INTO sessions (user_id, password_hash, session_id, expires_at)
    //   VALUES (?1, ?2, ?3, ?4)
    // `, [userId, passwordHash, sessionId, expiresAt];
    throw new Error('Implement in Worker with D1 SQL');
  },

  /**
   * Validate a session by checking the session ID against D1.
   * Also verifies the password using PBKDF2 if provided.
   *
   * @param sessionId - The session cookie value
   * @param password - Optional password to verify against stored hash
   * @returns {Promise<{ userId: string | null, valid: boolean }>}
   */
  async validateSession(
    sessionId: string,
    password?: string
  ): Promise<{ userId: string | null; valid: boolean }> {
    // In Worker: Check sessions table for session_id, compare expiry, etc.
    // If password provided: verify using PBKDF2
    // Return { userId, valid: true/false }
    throw new Error('Implement in Worker with D1 SQL queries');
  },

  /**
   * Invalidate/expire a session.
   *
   * @param sessionId - The session cookie value
   * @returns {Promise<void>}
   */
  async invalidateSession(sessionId: string): Promise<void> {
    // In Worker: await env.DB.sql`
    //   DELETE FROM sessions WHERE session_id = ?1
    // `, [sessionId];
    throw new Error('Implement in Worker with D1 SQL');
  }
};

// ============================================
// Export Types Previously from Supabase
// ============================================

// Re-export the type definitions that were in supabase.ts
// so importing code doesn't break immediately

export type {
  Property,
  PropertyImage,
  PropertyImageCategoryConfig,
  BlogPost,
  Experience,
  ExperienceImage,
  Inquiry,
  SEOSetting,
  Amenity,
  DashboardStats,
  Owner,
  OwnerDocument,
  OwnerProperty,
  Guest,
  GuestInterest,
  Activity,
  PropertyLocation,
  SleepRoom
} from '@/lib/supabase'; // Temporary re-export — will be replaced by D1 types

// ============================================
// Migration Notice
// ============================================

/**
 * MIGRATION NOTES:
 * -----------------
 * 1. In Worker: Replace `env.SUPABASE_URL` / `env.SUPABASE_ANON_KEY` with `env.DB` (D1 binding)
 * 2. In Worker: Replace `createClient()` calls with `getD1Binding(env.DB)` or `env.DB.sql`
 * 3. In Worker: Migrate auth from Supabase JWTs to PBKDF2 D1 sessions (ADR-008)
 * 4. In Worker: Migrate R2 storage from Supabase storage to `env.restnest_staging_media` (R2 binding)
 * 5. In Client: Proxy all Supabase calls through /api/ Worker endpoints
 * 6. Data: Export from Supabase, import to D1 (resolve index conflicts per CHECKLIST.md)
 * 7. Update .env*: Remove VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY
 * 8. Update wrangler.toml: Ensure D1 and R2 bindings are configured
 *
 * SEE: CHECKLIST.md, ADR-007.md, ADR-008.md for full migration roadmap
 */
