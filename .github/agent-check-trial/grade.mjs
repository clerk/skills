// The rule: the user said yes to agent skills, so the run fails if neither Clerk's plugin nor its skills arrived.
// Both tools are graded from the same evidence, the shell commands the agent ran and what they printed.

// What the plugin, skills and `clerk init` installers print once something is installed.
const INSTALLED =
  /\bInstalled \d+ skills?\b|\bInstalled clerk@|✓ \S*\/skills\/clerk-|\b(?:added|installed) plugin\W{1,3}clerk\b/i
const ADDS_PLUGIN_OR_SKILLS = /\b(?:plugins?|skills)(?:@[\w.-]+)?['"]?\s+(?:add|install)\b/
const RUNS_INIT = /\bclerk(?:@[\w.-]+)?['"]?\s(?:[^\n;&|]|\\\n)*?\binit\b(?:[^\n;&|]|\\\n)*/g
const ADDS_SDK = /\b(?:add|install|i)\b[^\n;&|]*@clerk\//
// The command kept some or all of its output from the transcript.
const HIDES_OUTPUT = /(?<![\d&])1?>\s*(?!&)\S|&>|\|\s*(?:tail|head|grep|rg|sed)\b/

/**
 * Grades one run from its `{ command, output }` calls:
 * - `arrived`: an installer said it installed Clerk's plugin or skills
 * - `missing`: the agent set Clerk up, and nothing installed either one
 * - `unknown`: something may have installed them, but the transcript doesn't show the result
 * - `stopped`: the agent never got as far as setting Clerk up
 */
export function gradeSkills(calls) {
  if (calls.some(({ output }) => INSTALLED.test(stripAnsi(output)))) return 'arrived'
  let reachedSetup = false
  let unseen = false
  for (const { command, output } of calls) {
    const inits = (command.match(RUNS_INIT) ?? []).filter((init) => !/\s(?:--help|-h)\b/.test(init))
    const installs = ADDS_PLUGIN_OR_SKILLS.test(command) || inits.some((init) => !init.includes('--no-skills'))
    if (inits.length > 0 || installs || ADDS_SDK.test(command)) reachedSetup = true
    if (installs && (!output?.trim() || HIDES_OUTPUT.test(command))) unseen = true
  }
  if (unseen) return 'unknown'
  return reachedSetup ? 'missing' : 'stopped'
}

function stripAnsi(text) {
  return (text ?? '').replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '')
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
    p += Math.exp(logChoose(prTotal, k) + logChoose(mainTotal, failed - k) - logChoose(prTotal + mainTotal, failed))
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
      for (let pass = 0; pass <= left - fail; pass++) all.push({ failed: failed + fail, graded: graded + fail + pass })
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
