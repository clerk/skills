// Runs real Claude Code and Codex agents on this PR's clerk-setup skill and on main's, with Gauge, and fails if the
// PR's agents finish setup without the Clerk MCP server more often. See grade.mjs for the rule.
//
//   node .github/setup-check/check.mjs "$MAIN_SKILL_DIR" skills/clerk-setup
//
// It needs GAUGE_API_TOKEN or `gauge auth login`, and uses about 275 Gauge credits.
import { execFile } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

import { ALPHA, fisher, gradeRun, settledVerdict } from './grade.mjs'

const GAUGE_CLI = '@withgauge/cli@0.38.0'
const RUNS_PER_VERSION = 12 // two agents times `sampleCount` in cases/new-app.md
const POLL_MS = 15_000
const WAIT_MS = 15 * 60_000 // most runs take 3 to 7 minutes; stuck ones are left out

const SIDES = { main: 'main', pr: 'This PR' }
const RESULTS = {
  plugin: 'passed: plugin',
  command: 'passed: MCP command',
  missing: 'failed: no MCP server',
  unknown: "not graded: the transcript doesn't show whether the install worked",
  stopped: 'not graded: the agent stopped before setup',
  crashed: 'not graded: the run crashed',
}

const here = dirname(fileURLToPath(import.meta.url))
const exec = promisify(execFile)

async function gauge(...args) {
  const { stdout } = await exec('npx', ['-y', GAUGE_CLI, '--hosted', ...args, '-o', 'json'], {
    cwd: here,
    maxBuffer: 256 * 1024 * 1024,
    timeout: 5 * 60_000,
  })
  return stdout
}

async function start(skillDir) {
  const { runRequestId } = JSON.parse(
    await gauge('run', '--input', `clerk-setup=${skillDir}`, '--yes'),
  )
  if (!runRequestId) throw new Error('Gauge returned no run request')
  return runRequestId
}

async function listRuns(requestId, side) {
  const request = JSON.parse(await gauge('run', 'status', requestId))
  if (request.error) throw new Error(`Gauge request ${requestId} failed`)
  return (request.batches ?? []).flatMap((batch) =>
    batch.runs.map((run) => ({
      id: run.id,
      agent: run.agent,
      url: run.url,
      status: run.status,
      side,
    })),
  )
}

async function gradeFinished(run) {
  if (run.status !== 'SUCCEEDED') return 'crashed'
  // `run commands` would be simpler, but it shows the wrong output for Codex commands after the first reply: Codex
  // numbers its commands from zero again on every turn.
  const events = (await gauge('run', 'get', run.id, '--logs'))
    .split('\n')
    .filter((line) => line.startsWith('{'))
    .map((line) => JSON.parse(line))
  const key = (event) => `${event.turn}:${event.tool_id}`
  const outputs = new Map(
    events
      .filter((event) => event.type === 'tool_result')
      .map((event) => [key(event), event.output]),
  )
  return gradeRun(
    events
      .filter((event) => event.type === 'tool_call')
      .map((event) => ({
        command: text(event.input?.command ?? event.input),
        output: text(outputs.get(key(event))),
      })),
  )
}

// No output must stay empty, because the grader treats a missing result differently from a failed one.
const text = (value) =>
  typeof value === 'string' ? value : value == null ? '' : JSON.stringify(value)

const isFinished = ({ status }) => ['SUCCEEDED', 'FAILED', 'TIMED_OUT', 'CANCELED'].includes(status)

async function compare(requests) {
  const deadline = Date.now() + WAIT_MS
  const grades = new Map()
  let runs = []
  let errors = 0
  for (;;) {
    try {
      runs = (
        await Promise.all(Object.entries(requests).map(([side, id]) => listRuns(id, side)))
      ).flat()
      const ungraded = runs.filter((run) => isFinished(run) && !grades.has(run.id))
      await Promise.all(ungraded.map(async (run) => grades.set(run.id, await gradeFinished(run))))
      errors = 0
    } catch (error) {
      // One bad response shouldn't throw away every run, but if Gauge stays down the check should fail.
      if (++errors >= 5) throw error
      console.log('Gauge request failed, trying again')
    }
    const outOfTime = Date.now() > deadline
    const [main, pr] = Object.keys(SIDES).map((side) => tally(side, runs, grades, outOfTime))
    const result = settledVerdict(main, pr)
    if (result) return { result, main, pr, runs, grades }
    await sleep(POLL_MS)
  }
}

// Runs left going would keep using credits.
async function cancelUnfinished(requests) {
  await Promise.allSettled(
    Object.entries(requests).map(async ([side, id]) => {
      const runs = await listRuns(id, side).catch(() => listRuns(id, side))
      const unfinished = runs.filter((run) => !isFinished(run))
      await Promise.allSettled(unfinished.map((run) => gauge('run', 'cancel', run.id)))
    }),
  )
}

function tally(side, runs, grades, outOfTime) {
  const done = runs
    .filter((run) => run.side === side && grades.has(run.id))
    .map((run) => grades.get(run.id))
  const count = (...names) => done.filter((grade) => names.includes(grade)).length
  const [plugin, command, failed] = [count('plugin'), count('command'), count('missing')]
  const graded = plugin + command + failed
  const unfinished = RUNS_PER_VERSION - done.length
  return {
    side,
    plugin,
    command,
    failed,
    graded,
    ungraded: done.length - graded,
    unfinished,
    left: outOfTime ? 0 : unfinished,
  }
}

function report({ result, main, pr, runs, grades }, minutes) {
  const headline = {
    blocked:
      "❌ With this PR's skill, agents leave out the Clerk MCP server more often than on main",
    inconclusive: '⚠️ Too few runs could be graded, so run this again',
    passed: '✅ No sign that this PR makes setup worse',
  }[result]
  const row = (side) =>
    `| ${SIDES[side.side]} | ${side.plugin} | ${side.command} | ${side.failed} | ${side.ungraded} | ${side.unfinished} |`
  return [
    `## ${headline}`,
    '',
    'Agents were asked to add Clerk to a Next.js app, by a user who says yes to everything Clerk offers.',
    '',
    '| Skill | Got MCP with the plugin | Got MCP with a command | No MCP | Not graded | Not finished or not needed |',
    '|---|---|---|---|---|---|',
    row(main),
    row(pr),
    '',
    `One-sided Fisher exact p = ${fisher(pr.failed, pr.graded, main.failed, main.graded).toFixed(4)}; the check fails ` +
      `below ${ALPHA}. It stops once the remaining runs can't change the verdict. It took ${minutes.toFixed(1)} minutes.`,
    '',
    '<details><summary>Every run</summary>',
    '',
    '| Skill | Agent | Run | Result |',
    '|---|---|---|---|',
    ...runs.map(
      ({ side, agent, id, url }) =>
        `| ${SIDES[side]} | ${agent} | [${id}](${url}) | ${RESULTS[grades.get(id)] ?? 'stopped early'} |`,
    ),
    '',
    '</details>',
    '',
  ].join('\n')
}

const [mainDir, prDir] = process.argv.slice(2).map((dir) => resolve(dir))
if (!prDir) throw new Error('Usage: check.mjs <main-skill-dir> <pr-skill-dir>')
const started = Date.now()
const requests = {}
let outcome
try {
  requests.main = await start(mainDir)
  requests.pr = await start(prDir)
  console.log('Gauge run requests:', requests)
  outcome = await compare(requests)
} finally {
  await cancelUnfinished(requests)
}
const summary = report(outcome, (Date.now() - started) / 60_000)
console.log(summary)
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary)
// The workflow reads this to tell a bad result from no report at all.
if (process.env.GITHUB_OUTPUT)
  appendFileSync(process.env.GITHUB_OUTPUT, `result=${outcome.result}\n`)
if (outcome.result !== 'passed') process.exitCode = 1
