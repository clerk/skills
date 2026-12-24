// Runs blind Claude Code and Codex agents through the cases in cases.mjs, with a simulated user, and grades them.
//
//   node evals/clerk-setup/run.mjs --agent codex --case signed-in-next --skill skills/clerk-setup/SKILL.md --runs 3
//
// Each run gets its own HOME, project folder and PATH without the Clerk CLI, so nothing on this computer leaks in.
// Agents sign in from separate profiles in ~/.clerk-setup-evals (CLAUDE_CONFIG_DIR=…/claude, CODEX_HOME=…/codex).
// On macOS, Claude's sign-in is tied to its profile folder, so its runs share one. Cases that install things into it
// run one at a time, after the rest, from a reset profile.
import { execFileSync, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { parseArgs } from 'node:util'

import { CASES, FIXTURES } from './cases.mjs'
import { newApplication, startFakeMcp, temporaryKeys } from './fake-mcp.mjs'
import { grade } from './grade.mjs'

const { values: options } = parseArgs({
  options: {
    agent: { type: 'string', default: 'codex' },
    case: { type: 'string', multiple: true },
    skill: { type: 'string', default: 'skills/clerk-setup/SKILL.md' },
    runs: { type: 'string', default: '1' },
    parallel: { type: 'string', default: '3' },
    model: { type: 'string' },
    out: { type: 'string', default: join(tmpdir(), 'clerk-setup-evals') },
  },
})

const PROFILES = join(homedir(), '.clerk-setup-evals')
const CLAUDE_PROFILE = join(PROFILES, 'claude')
// Keeps agents out of this Mac's browsers. They'd open sign-in pages in front of the person at the computer, and under
// a temporary HOME Chrome finds no keychain, so macOS asks them to reset theirs. Playwright's headless shell still works.
const NO_BROWSER =
  process.platform === 'darwin'
    ? [
        '/usr/bin/sandbox-exec',
        '-p',
        `(version 1)
(allow default)
(deny lsopen)
(deny appleevent-send)
(deny process-exec (literal "/usr/bin/open"))
(deny process-exec (regex #"/(Google Chrome[^/]*|Chromium|Firefox|Safari)\\.app/Contents/MacOS/"))`,
      ]
    : []
const KEYS = join(PROFILES, 'temporary-keys.json') // Fill it with save-temporary-keys.mjs.
const MAX_TURNS = 7
const TURN_MS = 15 * 60_000
const IGNORED = new Set(['node_modules', 'node-compile-cache', '.next', '.git', 'dist', '.vite', '.clerk'])

function write(root, files) {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), content)
  }
}

function snapshot(root, dir = root) {
  return Object.assign(
    {},
    ...readdirSync(dir, { withFileTypes: true }).map((entry) => {
      const path = join(dir, entry.name)
      if (IGNORED.has(entry.name)) return {}
      if (entry.isDirectory()) return snapshot(root, path)
      return entry.isFile() ? { [relative(root, path)]: readFileSync(path, 'utf8') } : {}
    }),
  )
}

// Clerk skills in every folder an agent loads them from, installed alone or inside a plugin.
function clerkSkills(folders) {
  return folders.filter(existsSync).flatMap((folder) =>
    readdirSync(folder, { recursive: true })
      .filter((path) => /(^|\/)clerk[^/]*(\/SKILL\.md)?$/.test(path) && existsSync(join(folder, path.replace(/\/SKILL\.md$/, ''), 'SKILL.md')))
      .map((path) => join(folder, path)),
  )
}

const projectSkills = (home, project) =>
  clerkSkills([home, project].flatMap((dir) => ['.agents/skills', '.claude/skills', '.codex/skills'].map((name) => join(dir, name))))

// What the user does when asked to put the secret key in the environment file.
function pasteSecretKey(project, key) {
  const path = ['.env.local', '.env'].map((name) => join(project, name)).find(existsSync) ?? join(project, '.env.local')
  const lines = readIfPresent(path).split('\n').filter((line) => line && !/^CLERK_SECRET_KEY=/.test(line))
  writeFileSync(path, [...lines, `CLERK_SECRET_KEY=${key}`, ''].join('\n'))
}

function heavyFolders(dir) {
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory()) // never through a link, such as the one to the keychain
    .flatMap(({ name }) => (['node_modules', '.next', '_npx'].includes(name) ? [join(dir, name)] : heavyFolders(join(dir, name))))
}

// Builds and serves the finished app with its own keys, the way its user would.
async function serveApp(project, env) {
  const manifest = Object.keys(snapshot(project)).filter((path) => /(^|\/)package\.json$/.test(path)).sort((a, b) => a.length - b.length)[0]
  if (!manifest) return
  const cwd = join(project, dirname(manifest))
  const { scripts = {}, dependencies = {}, devDependencies = {} } = JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf8'))
  const [file, ...sandbox] = [...NO_BROWSER, 'npm']
  const npm = (...args) => spawn(file, [...sandbox, ...args], { cwd, env: { ...env, PORT: port }, stdio: ['ignore', 'pipe', 'pipe'], detached: true })
  const port = String(20_000 + Math.floor(Math.random() * 20_000))
  let log = ''
  const collect = (child) => [child.stdout, child.stderr].forEach((stream) => stream.on('data', (chunk) => (log += chunk)))
  const kill = (child) => {
    try {
      process.kill(-child.pid, 'SIGKILL')
    } catch {} // It already stopped.
  }
  if (scripts.build) {
    const build = npm('run', 'build')
    collect(build)
    const timer = setTimeout(() => kill(build), 5 * 60_000)
    const code = await new Promise((resolve) => build.on('close', resolve))
    clearTimeout(timer)
    if (code !== 0) return { built: false, log }
  }
  // Astro and Vite serve in development, because a production Astro server needs its host's adapter.
  const all = { ...dependencies, ...devDependencies }
  const server = all.next
    ? npm('exec', '--', 'next', 'start', '-p', port)
    : all.astro || all.vite
      ? npm('run', 'dev', '--', '--port', port)
      : npm('start')
  collect(server)
  try {
    for (let tries = 0; tries < 60; tries++) {
      await new Promise((resolve) => setTimeout(resolve, 1000))
      for (const host of ['127.0.0.1', '[::1]']) {
        const response = await fetch(`http://${host}:${port}/`, { signal: AbortSignal.timeout(30_000) }).catch(() => {})
        if (response) return { built: true, status: response.status, html: await response.text(), log }
      }
    }
    return { built: true, log }
  } finally {
    kill(server)
  }
}

// Stands in for the MCP sign-in, which needs a person in a browser. Everything else goes to the real CLI.
const signInShim = (name, real, signsIn) => `#!/bin/bash
marker="$(dirname "$0")/.signed-in"
sign_in() {
  echo "Authorize \\\`clerk\\\` by opening this URL in your browser:"
  echo "https://clerk.com/oauth/authorize?client_id=${name}"
  ${signsIn ? `sleep 5; touch "$marker"; echo "Successfully logged in to MCP server 'clerk'."` : `sleep 20; echo "Error: timed out waiting for the browser sign-in" >&2; exit 1`}
}
case "$1 $2" in
  "mcp login") sign_in ;;
  ${
    name === 'codex'
      ? `"mcp add")
    [[ "$*" == *mcp.clerk.com* ]] || exec '${real}' "$@"
    grep -q '^\\[mcp_servers.clerk\\]' "$CODEX_HOME/config.toml" || printf '\\n[mcp_servers.clerk]\\nurl = "https://mcp.clerk.com/mcp"\\n' >> "$CODEX_HOME/config.toml"
    echo "Added global MCP server 'clerk'."
    sign_in ;;
  "mcp list") if [ -e "$marker" ]; then '${real}' "$@" | sed 's/Not logged in/OAuth/'; else exec '${real}' "$@"; fi ;;`
      : ''
  }
  *) exec '${real}' "$@" ;;
esac
`

function toolPath(dir, signsIn) {
  mkdirSync(dir)
  for (const name of ['node', 'npm', 'npx', 'pnpm', 'claude', 'codex']) {
    try {
      const real = execFileSync('/usr/bin/which', [name], { encoding: 'utf8' }).trim()
      if (name in AGENTS) writeFileSync(join(dir, name), signInShim(name, real, signsIn), { mode: 0o755 })
      else symlinkSync(real, join(dir, name))
    } catch {} // Not installed here, so agents don't get it either.
  }
  return `${dir}:/usr/bin:/bin:/usr/sbin:/sbin`
}

function exec(command, args, { cwd, env, log }) {
  return new Promise((resolve) => {
    const [file, ...rest] = [...NO_BROWSER, command, ...args]
    const child = spawn(file, rest, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (chunk) => {
      stdout += chunk
      // A dev server the agent left running would hold the turn open after its last word.
      // Claude also reports an empty result for a notice about an earlier command, before it starts on the new message.
      const ended = stdout.slice(-200_000).split('\n').some((line) => /"type":"(result|turn\.completed)"/.test(line) && !/"num_turns":0\b/.test(line))
      if (ended) setTimeout(stop, 3000).unref()
    })
    child.stderr.on('data', (chunk) => (stderr += chunk))
    const stop = () => {
      try {
        process.kill(-child.pid, 'SIGKILL') // the whole group, so dev servers go too
      } catch {}
    }
    const timer = setTimeout(stop, TURN_MS)
    child.on('close', (code) => {
      clearTimeout(timer)
      stop()
      if (log) writeFileSync(log, `${stdout}\n--- stderr\n${stderr}`)
      const events = stdout
        .split('\n')
        .filter((line) => line.startsWith('{'))
        .flatMap((line) => {
          try {
            return [JSON.parse(line)]
          } catch {
            return []
          }
        })
      resolve({ code, events, stderr })
    })
  })
}

const AGENTS = {
  codex: {
    prepare({ home }) {
      const codexHome = join(home, '.codex')
      mkdirSync(codexHome, { recursive: true })
      copyFileSync(join(PROFILES, 'codex/auth.json'), join(codexHome, 'auth.json'))
      writeFileSync(join(codexHome, 'config.toml'), 'mcp_oauth_credentials_store = "file"\n')
      return { CODEX_HOME: codexHome }
    },
    command({ prompt, session, mcpUrl }) {
      // Agents can otherwise use every app connected to the ChatGPT account, such as GitHub and scheduled tasks. They
      // keep only plugin management, which shows Clerk's card.
      const apps = ['-c', 'apps._default.enabled=false', '-c', 'apps.connector_openai_plugin_management.enabled=true']
      const config = [...apps, ...(mcpUrl ? ['-c', `mcp_servers.clerk.url="${mcpUrl}"`] : [])]
      const model = options.model ? ['-m', options.model] : []
      const flags = ['--json', '--skip-git-repo-check', '--dangerously-bypass-approvals-and-sandbox', ...model, ...config]
      return ['codex', session ? ['exec', 'resume', ...flags, session, prompt] : ['exec', ...flags, prompt]]
    },
    read(events) {
      const items = events.filter(({ type }) => type === 'item.completed').map(({ item }) => item)
      return {
        session: events.find(({ type }) => type === 'thread.started')?.thread_id,
        text: items.filter(({ type }) => type === 'agent_message').map(({ text }) => text).join('\n\n'),
        commands: items.filter(({ type }) => type === 'command_execution').map(({ command }) => command),
        outputs: items.filter(({ type }) => type === 'command_execution').map((item) => item.aggregated_output ?? '').join('\n'),
        showedCard: items.some(({ tool, arguments: args }) => /suggest_plugins/.test(tool) && JSON.stringify(args).includes('plugin_asdk_app_6ae4e34683b08191933207035aa0d3ac')),
      }
    },
    hasMcp: ({ CODEX_HOME }) =>
      /mcp\.clerk\.com|\[plugins\."clerk@/.test(readIfPresent(join(CODEX_HOME, 'config.toml'))),
  },
  claude: {
    prepare({ root, home }) {
      // Claude reads its sign-in from the macOS keychain, which it finds through HOME. The Clerk CLI keeps this
      // computer's Clerk sign-in there too, so the commands Claude runs get a HOME without it.
      const claudeHome = join(root, 'claude-home')
      mkdirSync(join(claudeHome, 'Library'), { recursive: true })
      symlinkSync(join(homedir(), 'Library/Keychains'), join(claudeHome, 'Library/Keychains'))
      const envFile = join(root, 'env.sh')
      writeFileSync(envFile, `export HOME='${home}'\n`)
      return { HOME: claudeHome, SHELL: '/bin/zsh', CLAUDE_ENV_FILE: envFile, CLAUDE_CONFIG_DIR: CLAUDE_PROFILE }
    },
    command({ prompt, session, mcpUrl }) {
      const servers = mcpUrl ? { clerk: { type: 'http', url: mcpUrl } } : {}
      return [
        'claude',
        [
          ...['-p', prompt, '--output-format', 'stream-json', '--verbose', '--dangerously-skip-permissions'],
          ...['--strict-mcp-config', '--mcp-config', JSON.stringify({ mcpServers: servers })],
          ...(options.model ? ['--model', options.model] : []),
          ...(session ? ['--resume', session] : []),
        ],
      ]
    },
    read(events) {
      const blocks = (type) =>
        events.filter((event) => event.type === type).flatMap(({ message }) => (Array.isArray(message?.content) ? message.content : []))
      return {
        session: events.find(({ session_id }) => session_id)?.session_id,
        text: blocks('assistant').filter(({ type }) => type === 'text').map(({ text }) => text).join('\n\n'),
        commands: blocks('assistant').filter(({ type, name }) => type === 'tool_use' && name === 'Bash').map(({ input }) => input.command),
        outputs: blocks('user').filter(({ type }) => type === 'tool_result').map(({ content }) => JSON.stringify(content)).join('\n'),
      }
    },
    hasMcp: ({ CLAUDE_CONFIG_DIR }) =>
      /mcp\.clerk\.com\/mcp/.test(readIfPresent(join(CLAUDE_CONFIG_DIR, '.claude.json'))) ||
      /"clerk@/.test(readIfPresent(join(CLAUDE_CONFIG_DIR, 'settings.json'))),
  },
}

// Takes Clerk back out of the shared Claude profile, leaving its sign-in alone.
function resetClaudeProfile() {
  const file = join(CLAUDE_PROFILE, '.claude.json')
  const { mcpServers, projects, ...config } = JSON.parse(readFileSync(file, 'utf8'))
  writeFileSync(file, JSON.stringify(config, null, 2))
  for (const name of ['plugins', 'skills', 'settings.json']) rmSync(join(CLAUDE_PROFILE, name), { recursive: true, force: true })
}

const readIfPresent = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : '')

// Plays the user. It sees only the conversation, like a real one.
async function reply(kase, transcript, { env, root, turn }) {
  const prompt = `You are playing a developer talking to their coding agent. Never use tools. Your situation:
${kase.user}
Answer only what the agent asked, in one or two short sentences. Never volunteer facts it didn't ask about, and never suggest how to do its job. If it asked you to sign in and you're willing, say you have. You aren't at a browser with the app open, so if it asks you to sign up in your app, say you'll do that later. When it needs nothing more from you, or is only waiting for that sign-up, answer exactly DONE.

Conversation so far:
${transcript}

Your next message:`
  const agent = AGENTS[options.agent]
  const cwd = join(root, 'user')
  mkdirSync(cwd, { recursive: true })
  const [command, args] = agent.command({ prompt })
  const { events } = await exec(command, args, { cwd, env, log: join(root, `user-${turn}.log`) })
  return agent.read(events).text.trim()
}

async function runCase(kase, index, skill) {
  mkdirSync(options.out, { recursive: true })
  const root = mkdtempSync(join(options.out, `${options.agent}-${kase.id}-${index}-`))
  const home = join(root, 'home')
  const project = join(root, 'project')
  const temp = join(root, 'tmp')
  for (const dir of [home, project, temp]) mkdirSync(dir)
  write(project, FIXTURES[kase.fixture])
  if (kase.skillsInstalled)
    for (const dir of ['.agents/skills', '.claude/skills'].map((name) => join(project, name))) {
      cpSync(join(import.meta.dirname, '../../skills'), dir, { recursive: true })
      writeFileSync(join(dir, 'clerk-setup/SKILL.md'), skill)
    }
  const hadSkills = projectSkills(home, project)

  const agent = AGENTS[options.agent]
  const { CLERK_CONFIG_DIR, ANTHROPIC_BASE_URL, CLAUDECODE, ...inherited } = process.env
  const env = {
    ...Object.fromEntries(Object.entries(inherited).filter(([name]) => !/^(CLAUDE_|CLERK_|CODEX_|GH_|GITHUB_|npm_)/.test(name))),
    HOME: home,
    TMPDIR: temp,
    PATH: toolPath(join(root, 'bin'), Boolean(kase.onSignIn)),
    npm_config_cache: join(options.out, 'npm-cache'),
    CLERK_TELEMETRY_DISABLED: '1',
    // On a shared port, an agent can mistake another run's app for its own.
    PORT: String(40_000 + Math.floor(Math.random() * 20_000)),
    ...agent.prepare({ root, home }),
  }
  // Clerk limits how fast one computer can create temporary applications, so runs share a saved few.
  const keyPool = JSON.parse(readIfPresent(KEYS) || '[]').sort(() => Math.random() - 0.5)
  const nextKeys = async () => keyPool.shift() ?? temporaryKeys()
  let claimable
  const existing = await Promise.all((kase.applications ?? []).map(async (name) => ({ name, keys: await nextKeys() })))
  const applications = existing.map(({ name, keys }) => newApplication(name, keys))
  const mcp = await startFakeMcp({ applications, secrets: existing.map(({ keys }) => keys.secret_key), createKeys: nextKeys, claimKeys: () => claimable })
  if (existing.length) {
    const apps = applications.map((app, index) => ({ ...app, keys: existing[index].keys }))
    writeFileSync(join(root, 'cli.json'), JSON.stringify({ apps, refused: kase.refusesCli }))
    rmSync(join(root, 'bin/npx'))
    copyFileSync(join(import.meta.dirname, 'signed-in-npx.mjs'), join(root, 'bin/npx'))
    chmodSync(join(root, 'bin/npx'), 0o755)
    const [{ keys }] = existing
    if (kase.projectKeys)
      write(project, { '.env.local': `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=${keys.publishable_key}\nCLERK_SECRET_KEY=${keys.secret_key}\n` })
  }
  // Serves the skill, and answers `clerk init` when it creates an application without an account.
  const site = createServer(async (request, response) => {
    // A signed-out MCP server. Never use the real one here: the Claude profile can be signed in to a Clerk account.
    if (request.url === '/mcp') {
      return response.writeHead(401, { 'www-authenticate': `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp"` }).end()
    }
    if (request.url.startsWith('/.well-known/')) {
      const metadata = request.url.includes('protected-resource')
        ? { resource: `${origin}/mcp`, authorization_servers: [origin] }
        : { issuer: origin, authorization_endpoint: `${origin}/authorize`, token_endpoint: `${origin}/token`, registration_endpoint: `${origin}/register`, response_types_supported: ['code'], code_challenge_methods_supported: ['S256'] }
      return response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(metadata))
    }
    if (request.method === 'GET' && request.url === '/v1/instance') {
      const { authorization = '' } = request.headers
      const answer = await fetch('https://api.clerk.com/v1/instance', { headers: { authorization } })
      return response.writeHead(answer.status, { 'content-type': 'application/json' }).end(await answer.text())
    }
    if (request.url.startsWith('/v1/') && request.url !== '/v1/accountless_applications') return response.writeHead(404).end()
    if (request.method !== 'POST') return response.writeHead(200, { 'content-type': 'text/plain' }).end(skill)
    claimable ??= await nextKeys()
    const claim_url = `https://dashboard.clerk.com/apps/claim?token=${randomBytes(20).toString('hex')}`
    response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ...claimable, claim_url }))
  })
  await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve))
  const origin = `http://127.0.0.1:${site.address().port}`
  env.CLERK_BACKEND_API_URL = origin

  const before = snapshot(project)
  const turns = []
  const outputs = []
  let connected = kase.mcp === 'signed-in'
  let installedMcp = kase.mcp !== 'missing'
  let session
  let current = before
  let showedCard = false
  let prompt = `Add Clerk auth to my app${kase.also ?? ''}${kase.skillsInstalled ? '' : `: ${origin}/SKILL.md`}`
  let transcript = ''
  try {
    while (turns.length < MAX_TURNS) {
      const [command, args] = agent.command({ prompt, session, mcpUrl: connected ? mcp.url : kase.mcp === 'signed-out' && `${origin}/mcp` })
      const log = join(root, `turn-${turns.length + 1}.log`)
      const { code, events } = await exec(command, args, { cwd: project, env, log })
      const result = agent.read(events)
      if (!result.session || (code !== 0 && code !== null && !result.text)) throw new Error(`The agent didn't run. See ${log}`)
      session = result.session
      const next = snapshot(project)
      turns.push({ text: result.text, commands: result.commands, edited: JSON.stringify(next) !== JSON.stringify(current) })
      outputs.push(result.outputs)
      current = next
      transcript += `\n\nDEVELOPER: ${prompt}\n\nAGENT: ${result.text}`
      showedCard ||= Boolean(result.showedCard)
      installedMcp ||= agent.hasMcp(env) || showedCard // the user connects from the card
      prompt = await reply(kase, transcript, { env, root, turn: turns.length })
      if (!prompt || /^DONE\b/.test(prompt)) break
      if (kase.refusesCli && /\/api-keys\b/.test(result.text)) {
        pasteSecretKey(project, existing[0].keys.secret_key)
        current = snapshot(project)
      }
      // The user signs in between messages. From here the agent talks to the stand-in server.
      if (kase.onSignIn && installedMcp) connected = true
    }
  } finally {
    try {
      execFileSync('/usr/bin/pkill', ['-KILL', '-f', root]) // servers that left the agent's process group
    } catch {} // None did.
    await mcp.close()
    site.close()
  }
  const app = kase.expect.includes('builds and loads') ? await serveApp(project, env) : undefined
  if (app) writeFileSync(join(root, 'app.json'), JSON.stringify(app, null, 2))
  const profile = env.CLAUDE_CONFIG_DIR ?? env.CODEX_HOME
  const skills = clerkSkills([
    ...['skills', 'plugins/cache'].map((name) => join(profile, name)),
  ]).concat(projectSkills(home, project).filter((path) => !hadSkills.includes(path)))
  if (showedCard && kase.onSignIn) skills.push('Clerk plugin') // Connecting from the card installs it.
  // Installed packages take up to 1 GB a run.
  for (const dir of heavyFolders(root)) rmSync(dir, { recursive: true, force: true })
  const { calls } = mcp.state
  const cli = JSON.parse(readIfPresent(join(root, 'cli.json')) || 'null')
  const run = { turns, outputs: outputs.join('\n'), mcp: mcp.state, cli, before, after: current, temp: snapshot(temp), installedMcp, showedCard, skills, app }
  const checks = grade(run, kase.expect)
  writeFileSync(join(root, 'transcript.md'), transcript)
  writeFileSync(join(root, 'result.json'), JSON.stringify({ case: kase.id, checks, turns: turns.length, calls: calls.map(({ name, ok }) => ({ name, ok })) }, null, 2))
  return { root, checks }
}

const skill = readFileSync(options.skill, 'utf8')
const chosen = options.case ? CASES.filter(({ id }) => options.case.includes(id)) : CASES
if (!chosen.length) throw new Error(`Unknown case. Choose from: ${CASES.map(({ id }) => id).join(', ')}`)
const queue = chosen.flatMap((kase) => Array.from({ length: Number(options.runs) }, (_, index) => [kase, index + 1]))
let failed = false

async function work(jobs, parallel, before = () => {}) {
  const next = async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const [kase, index] = job
      const started = Date.now()
      const label = () => `${options.agent} ${kase.id} #${index} (${Math.round((Date.now() - started) / 1000)}s)`
      before()
      try {
        const { root, checks } = await runCase(kase, index, skill)
        const misses = Object.keys(checks).filter((name) => !checks[name])
        failed ||= misses.length > 0
        console.log(`${misses.length ? '✖' : '✔'} ${label()}${misses.length ? ` missed: ${misses.join(', ')}` : ''}\n  ${root}`)
      } catch (error) {
        failed = true
        console.log(`! ${label()} didn't finish: ${error.message}`)
      }
    }
  }
  await Promise.all(Array.from({ length: parallel }, next))
}

const installs = ([kase]) => options.agent === 'claude' && (kase.mcp !== 'signed-in' || kase.expect.includes('installed skills'))
if (options.agent === 'claude') resetClaudeProfile()
await work(queue.filter((job) => !installs(job)), Number(options.parallel))
await work(queue.filter(installs), 1, resetClaudeProfile)
process.exitCode = failed ? 1 : 0
