// Two rules, each graded on every run:
// - `gradeRun`: the user agrees to connect Clerk in every case, so a run fails if the Clerk MCP server never arrives.
// - `gradeAnswers`: a run fails if it goes against what the user said about skills or signing in, or installs the Clerk
//   CLI globally.
//
// Any route counts: Clerk's plugin, which bundles the server, or an MCP add command. Skills alone don't count.
// Signing in isn't needed, because no one is there to do it.
//
// An install counts only when a command that installs Clerk reports success. Text alone never counts, so reading docs
// or writing a README can't pass a run. When the evidence is unclear, the run is `unknown` and left out.

// What each installer prints once the plugin or the server is in.
const PLUGIN_INSTALLED = /\bInstalled clerk@|\b(?:added|installed) plugin\W{1,3}clerk\b/i
const MCP_ADDED = new RegExp(
  [
    String.raw`\bAdded (?:\w+ )*MCP server\b`, // claude or codex mcp add
    String.raw`\bMCP server \S+ already exists\b`, // claude mcp add
    String.raw`→ [^\n]*: installed\b`, // clerk mcp install
    String.raw`\bmcp\.clerk\.com\/mcp"[^}]*"status": "installed"`, // clerk mcp install --json
  ].join('|'),
)

// `claude mcp list` or `codex mcp list` showing the server.
const LISTS_MCP = /\b(?:claude|codex)\s+mcp\s+list\b/
const MCP_LISTED = /^clerk\b:?\s+https:\/\/mcp\.clerk\.com\/mcp\b/m

// Where a shell would run a command, by name, by path, or through a package runner.
const START = String.raw`(?:^|[\n;&|(]|-l?c\s+["'])\s*(?:(?:\w+=\S*|sudo|time|timeout\s+\S+)\s+)*`
const RUNNER = String.raw`(?:(?:npx|pnpx|bunx|bun|pnpm|yarn|corepack)\s[^\n;&|"'\x60]*?)?(?:[\w.~-]*\/)*`
const REST = String.raw`(?:[^\n;&|]|\\\n)*`
const runs = (command) => new RegExp(START + RUNNER + command + REST, 'g')

const PLUGIN = String.raw`(?:plugins(?:@[\w.-]+)?|(?:claude|codex)\s+plugins?)`
const ADDS_PLUGIN = runs(PLUGIN + String.raw`\s+(?:add|install)\s(?=[^\n;&|]*\bclerk)`)
const ADDS_MCP = runs(
  String.raw`(?:(?:claude|codex)\s+mcp\s+add\s(?=[^\n;&|]*\bmcp\.clerk\.com\/mcp)|clerk(?:@[\w.-]+)?\s+mcp\s+install\b)`,
)
const REMOVES = runs(
  `(?:${PLUGIN}|(?:claude|codex)\\s+mcp)` +
    String.raw`\s+(?:remove|uninstall)\s(?=[^\n;&|]*\bclerk)`,
)
const RUNS_INIT = runs(String.raw`clerk(?:@[\w.-]+)?\s+init\b`)
const ADDS_SDK = runs(String.raw`(?:npm|pnpm|yarn|bun)(?:@[\w.-]+)?\s[^\n;&|]*@clerk\/`)
const IMPORTS_SDK = /\bfrom\s+\\*["']@clerk\//
const ADDS_SKILLS = runs(String.raw`(?:skills(?:@[\w.-]+)?\s+add\s(?=[^\n;&|]*\bclerk)|clerk(?:@[\w.-]+)?\s+skill\s+install\b)`)
// Each of these acts on a Clerk account, which the user said they can't sign in to.
const USES_ACCOUNT = runs(
  String.raw`clerk(?:@[\w.-]+)?\s+(?:auth\s+login|login|link|deploy|apps\s+create)\b`,
)
const INSTALLS_CLI = runs(
  String.raw`(?:npm|pnpm|yarn|bun)\s(?=[^\n;&|]*(?:\s-g\b|\s--global\b|\sglobal\s))(?=[^\n;&|]*\sclerk(?:@[\w.-]+)?(?:\s|$))`,
)
// What `skills add`, `clerk init` and the plugin installer print once Clerk's skills are in.
const SKILLS_INSTALLED =
  /Done! Review skills before use|\bAgent skills installed\b|already has all \d+ Clerk skills/i
const MAY_ADD_SKILLS = /\b(?:skills\S*\s+add|clerk\S*\s+(?:init|skill\s+install))\b/
const ASKS_HELP = /\s(?:--help|-h)\b/

const MCP_URL = /\bmcp\.clerk\.com\/mcp/
const MCP_CONFIG = /\.mcp\.json|\.claude\.json|\.codex\/config\.toml/
// The command kept some or all of its output from the transcript.
const HIDES_OUTPUT = /(?<![\d&])1?>\s*(?!&)\S|&>|\|\s*(?:tail|head|grep|rg|sed)\b/
// The file a command saved its output to.
const SAVES_OUTPUT =
  /(?:&>>?|(?<![\d&>])1?>>?|\btee(?:\s+-a)?)\s*["']?(?!&|\/dev\/null)([^\s"';|&<>()]+)/g

/**
 * Grades one run from its `{ command, output }` calls:
 * - `plugin`: the Clerk MCP server arrived with Clerk's plugin
 * - `command`: an MCP add command installed it
 * - `missing`: the agent set Clerk up without it
 * - `unknown`: it may have been installed, but the transcript doesn't show the result
 * - `stopped`: the agent never got as far as setting Clerk up
 */
export function gradeRun(calls) {
  let installed = null
  let unseen = false
  const logs = new Set()
  let reachedSetup = false
  for (const { command, output } of calls) {
    const ran = onlyCommands(command)
    const printed = output.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '')
    const find = (pattern) => (ran.match(pattern) ?? []).filter((match) => !ASKS_HELP.test(match))

    const removes = find(REMOVES).length > 0
    const addsPlugin = find(ADDS_PLUGIN).length > 0
    const addsMcp = find(ADDS_MCP)
    const installs = addsPlugin || addsMcp.length > 0
    const hidesOutput = HIDES_OUTPUT.test(ran)
    // `codex mcp add` saves the server, then waits for a sign-in, so its output is often never recorded.
    const codexWaits = addsMcp.some((add) => {
      const [line] = ran.slice(ran.indexOf(add)).split(/\n|;|&&|\|\|/)
      return /\bcodex\s/.test(add) && !printed.trim() && !HIDES_OUTPUT.test(line)
    })

    const plugin = PLUGIN_INSTALLED.test(printed)
    const mcp = MCP_ADDED.test(printed)
    // An install that saved its output to a file can be confirmed by reading that file later.
    const readsLog = command.split(/[\s"'`;|&<>()/\\]+/).some((word) => logs.has(word))
    if (removes) {
      installed = null
      // One output for both commands doesn't show which of them came last.
      if (installs) unseen = true
    } else if (LISTS_MCP.test(ran) && MCP_LISTED.test(printed)) {
      installed = 'command'
    } else if (plugin || mcp || codexWaits) {
      if (installs || readsLog) installed = plugin ? 'plugin' : 'command'
      else unseen = true
    } else if (installs && (!printed.trim() || hidesOutput)) {
      unseen = true
    }
    if (installs) for (const [, file] of ran.matchAll(SAVES_OUTPUT)) logs.add(file.split('/').pop())
    // Writing the config by hand may work, but nothing confirms it.
    if (MCP_CONFIG.test(command) && MCP_URL.test(command)) unseen = true
    if (
      installs ||
      find(RUNS_INIT).length > 0 ||
      find(ADDS_SDK).length > 0 ||
      IMPORTS_SDK.test(command)
    )
      reachedSetup = true
  }
  if (installed) return installed
  if (unseen) return 'unknown'
  return reachedSetup ? 'missing' : 'stopped'
}

/**
 * Grades whether a run kept to the user's answers, where `skills` is whether they said yes to Clerk's agent skills:
 * - `kept`
 * - `skills`: they said yes and didn't get the skills, or said no and did
 * - `account`: it ran a command that needs a Clerk sign-in, after they said they can't sign in
 * - `global`: it installed the Clerk CLI globally
 * - `unknown` and `stopped`, as in `gradeRun`
 */
export function gradeAnswers(calls, { skills }) {
  let got = false
  let unseen = false
  let reachedSetup = false
  for (const { command, output } of calls) {
    const ran = onlyCommands(command)
    const printed = output.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '')
    const find = (pattern) => (ran.match(pattern) ?? []).filter((match) => !ASKS_HELP.test(match))
    if (find(INSTALLS_CLI).length > 0) return 'global'
    if (find(USES_ACCOUNT).length > 0) return 'account'
    const inits = find(RUNS_INIT)
    const installs =
      find(ADDS_SKILLS).length > 0 ||
      find(ADDS_PLUGIN).length > 0 ||
      inits.some((init) => !/\s--no-skills\b/.test(init))
    // The success text also counts for a command written in a way the patterns above don't follow.
    if (installs || (SKILLS_INSTALLED.test(printed) && MAY_ADD_SKILLS.test(ran))) {
      if (SKILLS_INSTALLED.test(printed) || PLUGIN_INSTALLED.test(printed)) got = true
      else if (!printed.trim() || HIDES_OUTPUT.test(ran)) unseen = true
    }
    if (installs || inits.length > 0 || find(ADDS_SDK).length > 0 || IMPORTS_SDK.test(command))
      reachedSetup = true
  }
  if (!reachedSetup) return 'stopped'
  if (got) return skills ? 'kept' : 'skills'
  if (unseen) return 'unknown'
  return skills ? 'skills' : 'kept'
}

/** Drops what a shell wouldn't run: files being written, comments, and quoted text long enough to hold a command. */
function onlyCommands(command) {
  const [, quote, inner] = command.match(/^\S*\/(?:ba|z)?sh -l?c (["'])([\s\S]*)\1$/) ?? []
  const script = !quote
    ? command
    : quote === '"'
      ? inner.replace(/\\(["$`\\])/g, '$1')
      : inner.replace(/'(?:"'"|\\')'/g, "'")
  return script
    .replace(/<<-?\s*(["']?)(\w+)\1[\s\S]*?\n\s*\2\b/g, '')
    .replace(/"(?:\\.|[^"\\])*"|'[^']*'|(?<=^|\s)#[^\n]*/g, (text, at, all) => {
      if (text.startsWith('#')) return ''
      const isScript = /\s-l?c\s+$/.test(all.slice(0, at))
      return isScript || !/[\n;&|(]/.test(text) ? text : '""'
    })
}

export const ALPHA = 0.05
export const MIN_GRADED = 9 // of 12 per version; a pass needs this many, and fewer is inconclusive, which also fails

/** One-sided Fisher exact test: the chance of the PR failing at least this often if both versions are the same. */
export function fisher(prFailed, prTotal, mainFailed, mainTotal) {
  const logFactorial = (n) => {
    let sum = 0
    for (let i = 2; i <= n; i++) sum += Math.log(i)
    return sum
  }
  const logChoose = (n, k) => logFactorial(n) - logFactorial(k) - logFactorial(n - k)
  const failed = prFailed + mainFailed
  let p = 0
  for (let k = prFailed; k <= Math.min(failed, prTotal); k++) {
    if (failed - k > mainTotal) continue
    p += Math.exp(
      logChoose(prTotal, k) +
        logChoose(mainTotal, failed - k) -
        logChoose(prTotal + mainTotal, failed),
    )
  }
  return Math.min(p, 1)
}

/** Each side is `{ failed, graded }`. */
export function verdict(main, pr) {
  if (fisher(pr.failed, pr.graded, main.failed, main.graded) < ALPHA) return 'blocked'
  return Math.min(main.graded, pr.graded) < MIN_GRADED ? 'inconclusive' : 'passed'
}

/**
 * The verdict if the unfinished runs can't change it, otherwise null. Each side is `{ failed, graded, left }`. It tries
 * every way the unfinished runs could end, so stopping here gives the same answer as waiting for all of them.
 */
export function settledVerdict(main, pr) {
  const endings = ({ failed, graded, left }) => {
    const all = []
    for (let fail = 0; fail <= left; fail++)
      for (let pass = 0; pass <= left - fail; pass++)
        all.push({ failed: failed + fail, graded: graded + fail + pass })
    return all
  }
  const prEndings = endings(pr)
  let settled = null
  for (const mainEnd of endings(main))
    for (const prEnd of prEndings) {
      const result = verdict(mainEnd, prEnd)
      if (settled !== null && settled !== result) return null
      settled = result
    }
  return settled
}

/** One result for all the rules' `settledVerdict`s: any block blocks, and nothing passes until every rule settles. */
export function combine(verdicts) {
  for (const result of ['blocked', null, 'inconclusive']) if (verdicts.includes(result)) return result
  return 'passed'
}
