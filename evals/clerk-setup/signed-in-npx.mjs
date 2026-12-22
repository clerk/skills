#!/usr/bin/env node
// Stands in for `npx clerk@latest` in cases where the user signs in to the Clerk CLI, which needs a person in a browser.
// It answers from ../cli.json. Any other command goes to the real npx.
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const args = process.argv.slice(2)
const at = args.findIndex((arg) => /^clerk(@|$)/.test(arg))
const [command, sub, ...rest] = at === -1 ? [] : args.slice(at + 1)
const flag = (name) => args.find((_, index) => args[index - 1] === name)
const root = dirname(dirname(process.argv[1]))
const file = join(root, 'cli.json')
const state = JSON.parse(readFileSync(file, 'utf8'))
const say = (value) => console.log(typeof value === 'string' ? value : JSON.stringify(value, null, 2))
const fail = (message) => {
  console.error(message)
  process.exit(1)
}
const help = args.includes('--help')

if (!help && command === 'auth' && sub === 'login') say('Logged in as eval@example.com')
else if (!help && command === 'whoami') say({ authenticated: true, email: 'eval@example.com', linked: state.linked ? { appId: state.linked } : null })
else if (!help && command === 'apps' && sub === 'list') say(state.apps.map(({ keys, ...app }) => app))
else if (!help && command === 'link') {
  const app = state.apps.find(({ application_id }) => application_id === flag('--app'))
  if (!app) fail('Pass --app with one of your application IDs.')
  writeFileSync(file, JSON.stringify({ ...state, linked: app.application_id }))
  say(`Linked to ${app.name}`)
} else if (!help && command === 'env' && sub === 'pull') {
  const app = state.apps.find(({ application_id }) => application_id === (flag('--app') ?? state.linked))
  if (!app) fail('This project is not linked. Run `clerk link` first.')
  const target = flag('--file') ?? ['.env.local', '.env'].find((path) => existsSync(path)) ?? '.env.local'
  const kept = (existsSync(target) ? readFileSync(target, 'utf8') : '').split('\n').filter((line) => line && !/^(NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY|CLERK_SECRET_KEY)=/.test(line))
  writeFileSync(target, [...kept, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=${app.keys.publishable_key}`, `CLERK_SECRET_KEY=${app.keys.secret_key}`, ''].join('\n'))
  say(`Environment variables written to ${target}`)
} else {
  const { status } = spawnSync(process.execPath, [join(dirname(process.execPath), 'npx'), ...args], { stdio: 'inherit' })
  process.exit(status ?? 1)
}
