#!/usr/bin/env node
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'

const AUTH_USER_SAFE_COLUMNS = [
  'id', 'aud', 'role', 'email', 'email_confirmed_at', 'invited_at',
  'confirmation_sent_at', 'recovery_sent_at', 'email_change_sent_at',
  'last_sign_in_at', 'raw_app_meta_data', 'raw_user_meta_data',
  'is_super_admin', 'created_at', 'updated_at', 'phone',
  'phone_confirmed_at', 'phone_change_sent_at', 'confirmed_at',
  'email_change_confirm_status', 'banned_until', 'reauthentication_sent_at',
  'is_sso_user', 'deleted_at', 'is_anonymous',
]

export function quoteIdent(name) {
  return `"${String(name).replaceAll('"', '""')}"`
}

export function mapType(column) {
  const type = String(column?.data_type || '').toLowerCase()
  const udt = String(column?.udt_name || '').toLowerCase()
  if (type === 'array' || udt.startsWith('_')) return 'TEXT'
  if (type.includes('character varying') || ['uuid', 'text', 'citext', 'json', 'jsonb', 'inet', 'name', 'xml'].includes(type)) return 'TEXT'
  if (['smallint', 'integer', 'bigint'].includes(type)) return 'INTEGER'
  if (['real', 'double precision'].includes(type)) return 'REAL'
  if (type === 'numeric' || type === 'decimal') return 'NUMERIC'
  if (type === 'boolean') return 'INTEGER'
  if (['date', 'time without time zone', 'time with time zone', 'timestamp without time zone', 'timestamp with time zone'].includes(type)) return 'TEXT'
  return 'TEXT'
}

function stripPgCast(value) {
  return String(value).replace(/::[A-Za-z0-9_[\].]+/g, '').trim()
}

export function defaultLiteral(column) {
  if (!column || column.column_default == null) return null
  const raw = stripPgCast(column.column_default)
  if (!raw) return null
  if (/\b(nextval|gen_random_uuid|uuid_generate|now\(|current_timestamp|statement_timestamp|clock_timestamp)\b/i.test(raw)) return null
  if (/^null$/i.test(raw)) return 'NULL'
  if (/^true$/i.test(raw)) return '1'
  if (/^false$/i.test(raw)) return '0'
  if (/^-?\d+(\.\d+)?$/.test(raw)) return raw
  if (/^'(?:[^']|'')*'$/.test(raw)) return raw
  return null
}

function splitIdentList(value) {
  return String(value || '')
    .split(',')
    .map((part) => part.trim().replace(/^"|"$/g, ''))
    .filter(Boolean)
}

function unquoteSchemaTable(schema, table) {
  const s = String(schema || '').replace(/^"|"$/g, '')
  const t = String(table || '').replace(/^"|"$/g, '')
  return { schema: s, table: t }
}

export function remapTarget(schema, table, knownTables) {
  const normalized = unquoteSchemaTable(schema, table)
  if (normalized.schema === 'auth' && normalized.table === 'users') return 'users'
  if (normalized.schema === 'public' || !normalized.schema) return normalized.table
  return knownTables.has(normalized.table) ? normalized.table : null
}

export function tableLoadOrder(constraints, tableNames) {
  const known = new Set(['users', ...tableNames])
  const deps = new Map([...known].map((name) => [name, new Set()]))

  for (const constraint of constraints) {
    if (constraint.schema_name !== 'public' || constraint.contype !== 'f') continue
    const match = String(constraint.definition || '').match(
      /^FOREIGN KEY\s+\(([^)]+)\)\s+REFERENCES\s+(?:"?([^".\s]+)"?\.)?"?([A-Za-z0-9_]+)"?\s*\(([^)]+)\)(.*)$/i,
    )
    if (!match) continue
    const source = constraint.table_name
    const target = remapTarget(match[2], match[3], known)
    if (!target || !known.has(source) || source === target) continue
    deps.get(source).add(target)
  }

  const indegree = new Map([...known].map((name) => [name, deps.get(name).size]))
  const queue = []
  if (known.has('users')) queue.push('users')
  queue.push(...[...known].filter((name) => name !== 'users' && indegree.get(name) === 0).sort())

  const order = []
  while (queue.length) {
    const table = queue.shift()
    if (order.includes(table)) continue
    order.push(table)
    for (const name of known) {
      if (deps.get(name).has(table)) {
        indegree.set(name, indegree.get(name) - 1)
        if (indegree.get(name) === 0) queue.push(name)
      }
    }
    queue.sort((a, b) => (a === 'users' ? -1 : b === 'users' ? 1 : a.localeCompare(b)))
  }

  for (const name of [...known].sort()) {
    if (!order.includes(name)) order.push(name)
  }
  return order
}

export function buildSchemaDDL({ columns, constraints, indexes, tableNames }) {
  const known = new Set(['users', ...tableNames])
  const byTable = new Map()
  for (const column of columns) {
    if (column.table_schema === 'public' && known.has(column.table_name)) {
      if (!byTable.has(column.table_name)) byTable.set(column.table_name, [])
      byTable.get(column.table_name).push(column)
    }
  }
  for (const column of columns) {
    if (column.table_schema === 'auth' && column.table_name === 'users') {
      if (!AUTH_USER_SAFE_COLUMNS.includes(column.column_name)) continue
      if (!byTable.has('users')) byTable.set('users', [])
      byTable.get('users').push({ ...column, table_name: 'users' })
    }
  }

  const pk = new Map()
  const unique = []
  const foreign = []
  for (const constraint of constraints) {
    if (constraint.schema_name !== 'public') continue
    const definition = String(constraint.definition || '')
    if (constraint.contype === 'p') {
      const match = definition.match(/^PRIMARY KEY\s*\(([^)]+)\)/i)
      if (match) pk.set(constraint.table_name, splitIdentList(match[1]))
    } else if (constraint.contype === 'u') {
      const match = definition.match(/^UNIQUE\s*\(([^)]+)\)/i)
      if (match) unique.push({ table: constraint.table_name, columns: splitIdentList(match[1]) })
    } else if (constraint.contype === 'f') {
      const match = definition.match(
        /^FOREIGN KEY\s+\(([^)]+)\)\s+REFERENCES\s+(?:"?([^".\s]+)"?\.)?"?([A-Za-z0-9_]+)"?\s*\(([^)]+)\)(.*)$/i,
      )
      if (!match) continue
      const target = remapTarget(match[2], match[3], known)
      if (!target || !known.has(target) || !known.has(constraint.table_name)) continue
      const tail = String(match[5] || '').trim()
      foreign.push({
        table: constraint.table_name,
        columns: splitIdentList(match[1]),
        target,
        targetColumns: splitIdentList(match[4]),
        tail,
      })
    }
  }

  const lines = [
    '-- Generated from the read-only production export. Schema only; no row data.',
    'PRAGMA foreign_keys = ON;',
    '',
  ]

  for (const table of tableLoadOrder(constraints, tableNames)) {
    const tableColumns = byTable.get(table) || []
    if (!tableColumns.length) continue
    const tableConstraints = []
    if (table === 'users' && !pk.has('users')) tableConstraints.push('PRIMARY KEY ("id")')
    if (pk.has(table)) tableConstraints.push(`PRIMARY KEY (${pk.get(table).map(quoteIdent).join(', ')})`)
    for (const entry of unique.filter((item) => item.table === table)) {
      tableConstraints.push(`UNIQUE (${entry.columns.map(quoteIdent).join(', ')})`)
    }
    for (const entry of foreign.filter((item) => item.table === table)) {
      tableConstraints.push(
        `FOREIGN KEY (${entry.columns.map(quoteIdent).join(', ')}) REFERENCES ${quoteIdent(entry.target)} (${entry.targetColumns.map(quoteIdent).join(', ')})${entry.tail ? ` ${entry.tail}` : ''}`,
      )
    }

    lines.push(`CREATE TABLE IF NOT EXISTS ${quoteIdent(table)} (`)
    const columnLines = tableColumns.map((column) => {
      const pieces = [quoteIdent(column.column_name), mapType(column)]
      if (column.is_nullable === 'NO') pieces.push('NOT NULL')
      const fallback = defaultLiteral(column)
      if (fallback) pieces.push(`DEFAULT ${fallback}`)
      return `  ${pieces.join(' ')}`
    })
    if (tableConstraints.length) {
      columnLines.push(...tableConstraints.map((entry) => `  ${entry}`))
    }
    lines.push(columnLines.join(',\n'))
    lines.push(');')
    lines.push('')
  }

  for (const index of indexes) {
    if (index.schemaname !== 'public' || !known.has(index.tablename)) continue
    const definition = String(index.indexdef || '')
    const match = definition.match(
      /^CREATE\s+(UNIQUE\s+)?INDEX\s+(?:IF NOT EXISTS\s+)?(?:"?[^".\s]+"?\.)?"?([A-Za-z0-9_]+)"?\s+ON\s+(?:"?[^".\s]+"?\.)?"?([A-Za-z0-9_]+)"?\s+(?:USING\s+\w+\s+)?(\(.+)$/i,
    )
    if (!match) continue
    const uniquePrefix = match[1] ? 'UNIQUE ' : ''
    const indexName = `idx_${index.tablename}_${match[2]}`
    const expression = match[4].replace(/"?public"?\./gi, '')
    lines.push(`CREATE ${uniquePrefix}INDEX IF NOT EXISTS ${quoteIdent(indexName)} ON ${quoteIdent(index.tablename)} ${expression};`)
  }

  return lines.join('\n').trim() + '\n'
}

export function sqlLiteral(value) {
  if (value === null || value === undefined) return 'NULL'
  if (typeof value === 'boolean') return value ? '1' : '0'
  if (typeof value === 'number') return String(value)
  if (typeof value === 'string') {
    return `'${value.replace(/\u0000/g, '').replaceAll("'", "''")}'`
  }
  return `'${JSON.stringify(value).replace(/\u0000/g, '').replaceAll("'", "''")}'`
}

export function buildSeedSQL({ rowsByTable, columnsByTable, order }) {
  // D1's remote SQL importer rejects explicit BEGIN TRANSACTION statements.
  // Keep the file as a plain ordered INSERT stream for both local and remote.
  const lines = ['-- Generated staging seed from the read-only production export.', '']
  let total = 0
  for (const table of order) {
    const rows = rowsByTable[table]
    if (!Array.isArray(rows) || rows.length === 0) continue
    const declared = columnsByTable[table] || []
    const observed = new Set()
    for (const row of rows) {
      for (const key of Object.keys(row || {})) observed.add(key)
    }
    const keys = [
      ...declared.filter((key) => observed.has(key)),
      ...[...observed].filter((key) => !declared.includes(key)).sort(),
    ]
    if (!keys.length) continue
    lines.push(`-- ${table}: ${rows.length} rows`)
    for (const row of rows) {
      const values = keys.map((key) => sqlLiteral(row[key]))
      lines.push(`INSERT INTO ${quoteIdent(table)} (${keys.map(quoteIdent).join(', ')}) VALUES (${values.join(', ')});`)
    }
    lines.push('')
    total += rows.length
  }
  return { sql: lines.join('\n') + '\n', rows: total }
}

function parseArgs(argv) {
  const args = {}
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i].startsWith('--')) args[argv[i].slice(2)] = argv[i + 1]
  }
  return args
}

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

function main() {
  const args = parseArgs(process.argv.slice(2))
  const schemaDir = args['schema-dir']
  const dataDir = args['data-dir']
  const outSchema = args['out-schema']
  const outSeed = args['out-seed']
  if (!schemaDir || !outSchema) {
    console.error('usage: generate-sqlite.mjs --schema-dir DIR --out-schema FILE [--data-dir DIR --out-seed FILE]')
    process.exit(2)
  }

  const columns = readJson(join(schemaDir, 'columns.json'))
  const constraints = readJson(join(schemaDir, 'constraints.json'))
  const indexes = readJson(join(schemaDir, 'indexes.json'))
  const tableCounts = readJson(join(schemaDir, 'table_counts.json'))
  const tableNames = Object.keys(tableCounts).sort()
  const order = tableLoadOrder(constraints, tableNames)
  const ddl = buildSchemaDDL({ columns, constraints, indexes, tableNames })

  mkdirSync(dirname(outSchema), { recursive: true })
  writeFileSync(outSchema, ddl)

  const result = { tables: tableNames.length, seedRows: 0, seedTables: 0, order }
  if (dataDir && outSeed) {
    const rowsByTable = {}
    for (const table of tableNames) {
      const path = join(dataDir, 'public', `${table}.json`)
      if (existsSync(path)) rowsByTable[table] = readJson(path)
    }
    const authUsers = join(dataDir, 'auth', 'users.safe.json')
    if (existsSync(authUsers)) rowsByTable.users = readJson(authUsers)

    const columnsByTable = {}
    for (const column of columns) {
      if (column.table_schema === 'public') {
        if (!columnsByTable[column.table_name]) columnsByTable[column.table_name] = []
        columnsByTable[column.table_name].push(column.column_name)
      }
    }
    columnsByTable.users = AUTH_USER_SAFE_COLUMNS

    const seed = buildSeedSQL({ rowsByTable, columnsByTable, order })
    mkdirSync(dirname(outSeed), { recursive: true })
    writeFileSync(outSeed, seed.sql)
    result.seedRows = seed.rows
    result.seedTables = order.filter((table) => Array.isArray(rowsByTable[table]) && rowsByTable[table].length).length
  }

  console.log(JSON.stringify(result, null, 2))
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  main()
}
