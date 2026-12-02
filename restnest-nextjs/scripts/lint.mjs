import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

// Next 16 removed `next lint`; keep the repository's existing ESLint 8 config.
const require = createRequire(import.meta.url)
const executable = join(dirname(require.resolve('eslint/package.json')), 'bin', 'eslint.js')
const args = process.argv.slice(2)
const result = spawnSync(process.execPath, [executable, ...(args.length ? args : ['src', '--ext', '.js,.jsx,.ts,.tsx'])], {
  stdio: 'inherit', env: { ...process.env, ESLINT_USE_FLAT_CONFIG: 'false' },
})
process.exitCode = result.status ?? 1
