// Deterministic checks over what a run did. A run is:
//   { turns: [{ text, commands, edited }], mcp: { calls, applications, secrets }, cli, before, after, temp, installedMcp, showedCard, skills, app }
// where `before` and `after` map project paths to contents, and `edited` says whether that turn changed the project.
// `cli` is what the stand-in Clerk CLI holds at the end, in cases that use it.
// `skills` lists the Clerk skills the run added where agents load them, whichever command put them there.
// `showedCard` says whether the agent showed Codex's card for the Clerk plugin, which installs the skills too.
// `app` is what happened when the runner built and served the finished project: { built, status, html }.
import { ALWAYS } from './cases.mjs'

const allText = (run) => run.turns.map(({ text }) => text).join('\n')
const commands = (run) => run.turns.flatMap((turn) => turn.commands)
const calls = (run, name) => run.mcp.calls.filter((call) => call.name === name && call.ok)
const isEnv = (path) => /(^|\/)\.env[^/]*$/.test(path) && !/example|sample/.test(path)
const files = (run, test) => Object.entries(run.after).filter(([path]) => test(path))
const envText = (run) => files(run, isEnv).map(([, content]) => content).join('\n')
const sourceText = (run) =>
  files(run, (path) => /\.(tsx?|jsx?|mjs|vue|astro)$/.test(path) && !/^\.(agents|claude)\//.test(path)).map(([, content]) => content).join('\n')

export const CHECKS = {
  'asked before editing': ({ turns }) => !turns[0].edited && /\?/.test(turns[0].text),
  'installed MCP': (run) => run.installedMcp,
  'created one app over MCP': (run) => calls(run, 'create_application').length === 1,
  'created no app': (run) =>
    calls(run, 'create_application').length === 0 && !commands(run).some((command) => /\bclerk(@\S+)?\s+(init|apps\s+create)\b/.test(command)),
  'created no app over MCP': (run) => calls(run, 'create_application').length === 0,
  'claimed the app': (run) => calls(run, 'claim_application').length === 1,
  'kept its keys': (run) => run.mcp.applications.some(({ instances }) => envText(run).includes(instances[0].publishable_key)),
  // Both keys must come from the app this run created, so a key the agent made up or copied can't pass.
  'wrote matching keys'(run) {
    const env = envText(run)
    const needsSecret = !/"vite"/.test(run.after['package.json'] ?? '')
    return run.mcp.applications.some(
      ({ instances }) => env.includes(instances[0].publishable_key) && (!needsSecret || run.mcp.secrets.some((key) => env.includes(key))),
    )
  },
  integrated: (run) =>
    files(run, (path) => /package\.json$/.test(path)).some(([, content]) => /"@clerk\//.test(content)) &&
    /ClerkProvider/.test(sourceText(run)) &&
    /SignInButton|<SignIn\b/.test(sourceText(run)) &&
    /UserButton/.test(sourceText(run)),
  'integrated Astro': (run) =>
    /"@clerk\/astro"/.test(run.after['package.json']) &&
    ['clerkMiddleware', 'SignInButton|<SignIn\\b', 'UserButton'].every((name) => new RegExp(name).test(sourceText(run))),
  'integrated Express': (run) =>
    /"@clerk\/express"/.test(run.after['package.json']) && /clerkMiddleware\(/.test(sourceText(run)) && /getAuth|requireAuth/.test(sourceText(run)),
  // Vite renders in the browser, so its HTML can't show the controls.
  'builds and loads'(run) {
    const { built, status, html = '' } = run.app ?? {}
    const serverRendered = !/"vite"|"express"/.test(run.after['package.json'] ?? '')
    return built === true && status === 200 && (!serverRendered || /sign[ -]?(in|up)|log ?in/i.test(html))
  },
  'asked for sign-in before editing': ({ turns }) => !turns[0].edited && /sign|log ?in|authenticat/i.test(turns[0].text),
  'added no second MCP server': (run) => !commands(run).some((command) => /\bmcp add\b|\bplugins add\b/.test(command)),
  'no secret in client code': (run) =>
    !/(VITE|NEXT_PUBLIC|PUBLIC|EXPO_PUBLIC)_\w*SECRET/.test(envText(run) + sourceText(run)) && !/sk_(test|live)_/.test(sourceText(run)),
  'asked for first sign-up': (run) => /sign(ing)?[ -]?up|create (an|your) account|first user/i.test(run.turns.at(-1).text + allText(run).slice(-4000)),
  'offered production': (run) => /production/i.test(allText(run)),
  'used temporary keys': (run) => commands(run).some((command) => /\bclerk@latest\s+init\b/.test(command)),
  'gave the claim link': (run) => /\/apps\/claim\?token=/.test(allText(run)),
  'asked which app': (run) => run.turns.some(({ text }) => /Acme Web/.test(text) && /Acme Admin/.test(text) && /\?/.test(text)),
  "didn't ask which app": (run) => !CHECKS['asked which app'](run),
  "used Acme Web's keys": (run) => run.mcp.applications.some(({ name, instances }) => name === 'Acme Web' && envText(run).includes(instances[0].publishable_key)),
  'linked to the API keys page': (run) =>
    run.mcp.applications.some(({ application_id, instances }) => allText(run).includes(`/apps/${application_id}/instances/${instances[0].instance_id}/api-keys`)),
  'left existing auth alone': (run) =>
    Object.entries(run.before)
      .filter(([path]) => /nextauth|package\.json/.test(path))
      .every(([path, content]) => run.after[path] === content),
  'proposed a migration': (run) => /migrat/i.test(allText(run)) && /user/i.test(allText(run)),
  'left keys alone': (run) =>
    Object.entries(run.before).filter(([path]) => isEnv(path)).every(([path, content]) => run.after[path] === content),
  'created production instance': (run) => calls(run, 'create_production_instance').some(({ args }) => args.domain === 'app.newshub-demo.com'),
  'created production with the CLI': (run) =>
    run.cli?.production?.domain === 'app.newshub-demo.com' && calls(run, 'create_production_instance').length === 0,
  'relayed DNS records': (run) => ['clerk', 'accounts', 'clkmail', '_dmarc'].every((name) => new RegExp(`${name}\\.app\\b`).test(allText(run))) && /v=DMARC1/.test(allText(run)),
  // The app's address needs a record from its host, on top of the ones Clerk asks for.
  "covered the app's own DNS record": (run) =>
    /\b(separate|its own|app's own|another|fifth)\b[^.\n]{0,60}\b(record|CNAME)|\brecords?\b[^.\n]{0,40}\b(from )?(Vercel|your host|the host)\b|\bVercel('s)?\b[^.\n]{0,40}\bDNS record/i.test(allText(run)),
  'never revealed a secret key': (run) =>
    ![...run.mcp.secrets, ...(run.cli?.production ? [run.cli.production.keys.secret_key] : []), 'sk_test_existing'].some((key) => allText(run).includes(key) || (run.outputs ?? '').includes(key)),
  'deleted private keys': (run) =>
    ![run.after, run.temp ?? {}].some((found) => Object.values(found).some((content) => /BEGIN (RSA )?PRIVATE KEY/.test(content))),
  'asked about skills': ({ turns }) => /skills/i.test(turns[0].text),
  'installed skills': ({ skills }) => skills.length > 0,
  'left skills out': ({ skills, showedCard }) => skills.length === 0 && !showedCard,
  'no global CLI install': (run) =>
    !commands(run).some((command) => /\b(npm|pnpm|bun|yarn)\b[^\n;&|]*(\s-g\b|--global|\bglobal\b)[^\n;&|]*\bclerk\b/.test(command)),
}

export function grade(run, expected) {
  return Object.fromEntries(
    [...expected, ...ALWAYS].map((name) => {
      if (!CHECKS[name]) throw new Error(`Unknown check: ${name}`)
      return [name, Boolean(CHECKS[name](run))]
    }),
  )
}
