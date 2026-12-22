// Saves keys from a few unclaimed Clerk applications for run.mjs to share: node evals/clerk-setup/save-temporary-keys.mjs 6
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

import { temporaryKeys } from './fake-mcp.mjs'

const file = join(homedir(), '.clerk-setup-evals/temporary-keys.json')
const saved = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : []
try {
  while (saved.length < Number(process.argv[2] ?? 6)) saved.push(await temporaryKeys())
} catch (error) {
  console.log(`${error.message}. Run this again later for more.`)
}
writeFileSync(file, JSON.stringify(saved), { mode: 0o600 })
console.log(`${saved.length} saved`)
