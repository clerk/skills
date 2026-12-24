#!/usr/bin/env node
// Stands in for `npx clerk@latest` in cases where the user signs in to the Clerk CLI, which needs a person in a browser.
// It answers from ../cli.json. Any other command goes to the real npx.
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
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
const save = (changes) => writeFileSync(file, JSON.stringify(Object.assign(state, changes)))

// What the real `clerk deploy` reports in agent mode, before any DNS record is verified.
function deployReport() {
  const { domain, instance_id } = state.production ?? {}
  const record = (type, name, value) => ({ type, host: `${name}.${domain}`, value, required: true })
  const oauth = { complete: false, configured: [], pending: [], unsupported: [], setup: [] }
  if (!domain)
    return { complete: false, state: 'not_started', domain: null, productionInstanceId: null, domainStatus: null, pendingDnsRecords: [], oauth, urls: null, hostSetup: [], nextAction: 'Ask the user for a domain they own, then run `clerk deploy --domain <domain>`.' }
  const instance = `https://dashboard.clerk.com/apps/${state.linked}/instances/${instance_id}`
  return {
    complete: false,
    state: 'domain_pending',
    domain,
    productionInstanceId: instance_id,
    domainStatus: { dns: 'pending', ssl: 'pending', mail: 'pending' },
    pendingDnsRecords: [
      ...['clerk', 'accounts', 'clkmail'].map((name) => record('CNAME', name, `${name}.clerk.services`)),
      record('TXT', '_dmarc', 'v=DMARC1; p=none;'),
    ],
    oauth: { ...oauth, complete: true },
    urls: { domains: `${instance}/domains`, instance },
    hostSetup: [],
    nextAction: `Have the user add the records in \`pendingDnsRecords\` at the DNS provider for ${domain}. Then run \`clerk deploy status\`. Ask the user to visit the Clerk Dashboard domains page, or offer to open it: ${instance}/domains`,
  }
}

const needsSignIn = ['auth', 'whoami', 'apps', 'link', 'env', 'deploy'].includes(command)

if (!help && state.refused && needsSignIn) fail('Not signed in. Run `clerk auth login`, which opens a browser, and finish signing in there.')
else if (!help && command === 'auth' && sub === 'login') say('Logged in as eval@example.com')
else if (!help && command === 'whoami') say({ authenticated: true, email: 'eval@example.com', linked: state.linked ? { appId: state.linked } : null })
else if (!help && command === 'apps' && sub === 'list') say(state.apps.map(({ keys, ...app }) => app))
else if (!help && command === 'link') {
  const app = state.apps.find(({ application_id }) => application_id === flag('--app'))
  if (!app) fail('Pass --app with one of your application IDs.')
  save({ linked: app.application_id })
  say(`Linked to ${app.name}`)
} else if (!help && command === 'env' && sub === 'pull') {
  const app = state.apps.find(({ application_id }) => application_id === (flag('--app') ?? state.linked))
  if (!app) fail('This project is not linked. Run `clerk link` first.')
  const { production } = state
  const live = production && ['prod', 'production', production.instance_id].includes(flag('--instance'))
  const { publishable_key, secret_key } = live ? production.keys : app.keys
  const lines = [`NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=${publishable_key}`, `CLERK_SECRET_KEY=${secret_key}`]
  if (args.includes('--print')) {
    say(lines.join('\n'))
    process.exit(0)
  }
  const target = flag('--file') ?? ['.env.local', '.env'].find((path) => existsSync(path)) ?? '.env.local'
  const kept = (existsSync(target) ? readFileSync(target, 'utf8') : '').split('\n').filter((line) => line && !/^(NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY|CLERK_SECRET_KEY)=/.test(line))
  writeFileSync(target, [...kept, ...lines, ''].join('\n'))
  say(`Environment variables written to ${target}`)
} else if (!help && command === 'deploy') {
  if (!state.linked) fail(JSON.stringify({ error: { code: 'not_linked', message: 'No Clerk project linked to this directory. Run `clerk link`, then rerun `clerk deploy`.' } }))
  const domain = flag('--domain')?.toLowerCase()
  if (domain && sub !== 'status' && !state.production) {
    const keys = { publishable_key: `pk_live_${Buffer.from(`clerk.${domain}$`).toString('base64').replace(/=+$/, '')}`, secret_key: `sk_live_${randomBytes(21).toString('hex')}` }
    save({ production: { domain, instance_id: `ins_${randomBytes(12).toString('hex')}`, keys } })
  }
  say(deployReport())
  process.exitCode = sub === 'status' ? 1 : 0 // `status` exits 0 only once production is complete.
} else {
  const { status } = spawnSync(process.execPath, [join(dirname(process.execPath), 'npx'), ...args], { stdio: 'inherit' })
  process.exit(status ?? 1)
}
