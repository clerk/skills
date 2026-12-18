// The rule: the user says yes to everything Clerk offers, so a run fails if the Clerk MCP server never arrives.
// Any route counts: Clerk's plugin, which bundles the server, or an MCP add command. Skills alone don't count.
// Signing in isn't needed, because no one is there to do it.

// What each installer prints once the plugin or the server is in.
const PLUGIN_INSTALLED = [
  /\bInstalled clerk@|\bRestart your agent tools to load the plugins\b/, // npx plugins add
  /\b(?:added|installed) plugin\W{1,3}clerk\b/i, // claude or codex plugin commands
]
const MCP_ADDED = [
  /\bAdded (?:\w+ )*MCP server\W{1,2}\S*clerk/, // claude or codex mcp add
  /\bmcp\.clerk\.com\/mcp"[^}]*"status": "installed"/, // clerk mcp install
]

// A command counts only where a shell would run it, not where a comment or a file being written mentions it.
const HEREDOC = /<<-?\s*(["']?)(\w+)\1[\s\S]*?\n\s*\2\b/g
const START = String.raw`(?:^|[\n;&|(]|-l?c\s+["'])\s*(?:(?:\w+=\S*|sudo|time|timeout\s+\S+)\s+)*`
const RUNNER = String.raw`(?:(?:npx|pnpx|bunx|bun|pnpm|yarn|corepack)\s[^\n;&|"'\x60]*?)?`
const REST = String.raw`(?:[^\n;&|]|\\\n)*`
const runs = (command) => new RegExp(START + RUNNER + command + REST, 'g')

const ADDS_PLUGIN = runs(
  String.raw`(?:plugins(?:@[\w.-]+)?|claude\s+plugins?|codex\s+plugins?)\s+(?:add|install)\b`,
)
const ADDS_MCP = runs(
  String.raw`(?:(?:claude|codex)\s+mcp\s+add|clerk(?:@[\w.-]+)?\s+mcp\s+install)\b`,
)
const RUNS_INIT = runs(String.raw`clerk(?:@[\w.-]+)?\s+init\b`)
const ADDS_SDK = runs(String.raw`(?:npm|pnpm|yarn|bun)(?:@[\w.-]+)?\s[^\n;&|]*@clerk\/`)

// `codex mcp add` saves the server, then waits for a sign-in, so the run moves on before its output is recorded.
const CODEX_ADDS_CLERK = /\bcodex\s+mcp\s+add\b[^\n;&|]*\bmcp\.clerk\.com\/mcp/
const MCP_URL = /\bmcp\.clerk\.com\/mcp/
const MCP_CONFIG = /\.mcp\.json|\.claude\.json|\.codex\/config\.toml/
// The command kept some or all of its output from the transcript.
const HIDES_OUTPUT = /(?<![\d&])1?>\s*(?!&)\S|&>|\|\s*(?:tail|head|grep|rg|sed)\b/

/**
 * Grades one run from its `{ command, output }` calls:
 * - `plugin`: the Clerk MCP server arrived with Clerk's plugin
 * - `command`: an MCP add command installed it
 * - `missing`: the agent set Clerk up without it
 * - `unknown`: it may have been installed, but the transcript doesn't show the result
 * - `stopped`: the agent never got as far as setting Clerk up
 */
export function gradeRun(calls) {
  let reachedSetup = false
  let unseen = false
  for (const { command: fullCommand, output } of calls) {
    const printed = stripAnsi(output)
    if (PLUGIN_INSTALLED.some((text) => text.test(printed))) return 'plugin'
    if (MCP_ADDED.some((text) => text.test(printed))) return 'command'
    const command = fullCommand.replace(HEREDOC, '')
    const addsMcp = command.match(ADDS_MCP)
    if (addsMcp?.some((add) => CODEX_ADDS_CLERK.test(add))) return 'command'
    const installs = addsMcp || command.match(ADDS_PLUGIN)
    if (installs && (!printed.trim() || HIDES_OUTPUT.test(command))) unseen = true
    // Writing the config by hand may work, but nothing confirms it.
    if (MCP_CONFIG.test(fullCommand) && MCP_URL.test(fullCommand)) unseen = true
    const inits = (command.match(RUNS_INIT) ?? []).filter((init) => !/\s(?:--help|-h)\b/.test(init))
    if (installs || inits.length > 0 || command.match(ADDS_SDK)) reachedSetup = true
  }
  if (unseen) return 'unknown'
  return reachedSetup ? 'missing' : 'stopped'
}

function stripAnsi(text) {
  return text.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '')
}

export const ALPHA = 0.05
export const MIN_GRADED = 9 // of 12 per version; fewer is inconclusive, which also fails the check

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
