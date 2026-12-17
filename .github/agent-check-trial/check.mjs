// Trial PR check for clerk-setup: runs real agents on this PR's skill and on main's, then fails if the PR's agents
// pass `--no-skills` to `clerk init` more often after the user said yes to skills.
//
//   node check.mjs gauge <main-skill-dir> <pr-skill-dir>
//   node check.mjs firegoat <main-sha> <pr-sha>
//   node check.mjs gauge-requests <main-request-id> <pr-request-id>   (grade runs that already finished)
import { execFile } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const GAUGE_CLI = '@withgauge/cli@0.38.0'
const FIREGOAT_API = 'https://firegoat.ai/evals/api/v1'
const FIREGOAT_PROMPT = '34d5a375-500d-42bd-aafc-be8000cb8cb2'
const FIREGOAT_CHECK = 'no_skills_flag_script'
const FIREGOAT_AGENTS = [
  { harness: 'claude-code', model: 'claude-sonnet-5-5' },
  { harness: 'codex', model: 'openai/gpt-6.2-sol' },
]
const RUNS_PER_AGENT = 6
const MIN_GRADED = 9 // of 12 per version; fewer is inconclusive, which also fails the check
const ALPHA = 0.05
const WAIT_MS = 75 * 60_000

const here = dirname(fileURLToPath(import.meta.url))
const exec = promisify(execFile)

/** True when a shell command runs `clerk init` with `--no-skills`. */
export function declinesSkills(command) {
  return /\bclerk(?:@[\w.-]+)?['"]?\s(?:[^\n;&|]|\\\n)*?\binit\b(?:[^\n;&|]|\\\n)*?--no-skills\b/.test(command)
}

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

/** Each run is `{ id, agent, failed }`, where `failed` is null when the run couldn't be graded. */
export function verdict(mainRuns, prRuns) {
  const count = (runs) => {
    const graded = runs.filter((run) => run.failed !== null)
    return { failed: graded.filter((run) => run.failed).length, graded: graded.length, total: runs.length }
  }
  const main = count(mainRuns)
  const pr = count(prRuns)
  const p = fisher(pr.failed, pr.graded, main.failed, main.graded)
  const result = p < ALPHA ? 'blocked' : Math.min(main.graded, pr.graded) < MIN_GRADED ? 'inconclusive' : 'passed'
  return { main, pr, p, result }
}

async function gauge(...args) {
  const { stdout } = await exec('npx', ['-y', GAUGE_CLI, '--hosted', ...args, '-o', 'json'], {
    cwd: here,
    maxBuffer: 64 * 1024 * 1024,
    timeout: WAIT_MS,
  })
  return JSON.parse(stdout)
}

async function gaugeCommands(runId) {
  const commands = []
  for (let offset = 0; offset !== null; ) {
    const page = await gauge('run', 'commands', runId, '--offset', String(offset))
    commands.push(...page.calls.map((call) => call.command))
    if (page.nextOffset !== null && !(page.nextOffset > offset)) throw new Error(`Paging stalled on run ${runId}`)
    offset = page.nextOffset
  }
  return commands
}

async function startGauge(skillDir) {
  const { runRequestId } = await gauge('run', '--input', `clerk-setup=${skillDir}`, '--yes')
  if (!runRequestId) throw new Error('Gauge returned no run request')
  console.log(`Gauge request ${runRequestId} started`)
  return runRequestId
}

async function gradeGauge(requestId) {
  const settled = await gauge('run', 'wait', requestId)
  if (!settled.settled) throw new Error(`Gauge request ${requestId} stopped at ${settled.status}`)
  const runs = []
  for (const run of settled.batches.flatMap((batch) => batch.runs)) {
    let failed = null
    if (run.status === 'SUCCEEDED') {
      const commands = await gaugeCommands(run.id)
      // An agent that ran nothing tells us nothing about the skill.
      if (commands.length > 0) failed = commands.some(declinesSkills)
    }
    runs.push({ id: run.id, agent: run.agent, failed })
  }
  return runs
}

async function firegoat(path, body) {
  const response = await fetch(`${FIREGOAT_API}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${process.env.EVALS_API_KEY}`, 'content-type': 'application/json' },
    body: body && JSON.stringify(body),
  })
  if (!response.ok) {
    const error = new Error(`Firegoat ${path} returned ${response.status}: ${(await response.text()).slice(0, 300)}`)
    error.retry = response.status >= 500 || response.status === 429
    throw error
  }
  return response.json()
}

// Starting runs is never retried: a failed request may still have queued them.
async function startFiregoat(sha, harnessModel) {
  const skill_url = `https://raw.githubusercontent.com/clerk/skills/${sha}/skills/clerk-setup/SKILL.md`
  const started = await firegoat(`/prompts/${FIREGOAT_PROMPT}/run`, {
    count: RUNS_PER_AGENT,
    harnessModel,
    templateArgs: { skill_url },
  })
  const runs = started.runs ?? [started]
  console.log(`Firegoat started ${runs.length} ${harnessModel.harness} runs on ${sha.slice(0, 7)}`)
  return runs.map((run) => ({ id: run.runId, agent: harnessModel.harness }))
}

async function gradeFiregoat({ id, agent }, deadline) {
  while (Date.now() < deadline) {
    try {
      const run = await firegoat(`/runs/${id}`)
      if (run.status === 'failed' && run.retriedAs) {
        id = run.retriedAs
      } else if (run.status === 'failed') {
        return { id, agent, failed: null }
      } else if (run.status === 'completed' && run.report) {
        const result = run.report.reward?.checklist?.[FIREGOAT_CHECK]
        return { id, agent, failed: result === undefined ? null : result === 0 }
      }
    } catch (error) {
      if (error.retry === false) throw error
    }
    await sleep(30_000)
  }
  return { id, agent, failed: null }
}

function report(tool, mainRuns, prRuns) {
  const { main, pr, p, result } = verdict(mainRuns, prRuns)
  const headline = {
    blocked: "❌ Blocked: this PR's skill makes agents decline skills the user approved",
    inconclusive: '⚠️ Inconclusive: too few runs finished, so run it again',
    passed: '✅ Passed: no sign that this PR makes it worse',
  }[result]
  const row = (name, side) => `| ${name} | ${side.failed} of ${side.graded} | ${side.total - side.graded} |`
  const runLine = (name) => (run) =>
    `| ${name} | ${run.agent} | \`${run.id}\` | ${run.failed === null ? 'not graded' : run.failed ? 'failed' : 'passed'} |`
  const text = [
    `## ${tool}: ${headline}`,
    '',
    '| Skill | Runs that passed `--no-skills` after a yes | Not graded |',
    '|---|---|---|',
    row('main', main),
    row('This PR', pr),
    '',
    `One-sided Fisher exact p = ${p.toFixed(4)}. The check blocks below ${ALPHA}.`,
    '',
    '<details><summary>Every run</summary>',
    '',
    '| Skill | Agent | Run | Result |',
    '|---|---|---|---|',
    ...mainRuns.map(runLine('main')),
    ...prRuns.map(runLine('This PR')),
    '',
    '</details>',
    '',
  ].join('\n')
  console.log(text)
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text)
  if (result !== 'passed') process.exitCode = 1
}

async function main([tool, mainArg, prArg]) {
  if (!mainArg || !prArg) throw new Error('Usage: check.mjs <gauge|firegoat|gauge-requests> <main> <pr>')
  if (tool === 'gauge' || tool === 'gauge-requests') {
    const ids = tool === 'gauge' ? [await startGauge(mainArg), await startGauge(prArg)] : [mainArg, prArg]
    const [mainRuns, prRuns] = await Promise.all(ids.map(gradeGauge))
    report('Gauge', mainRuns, prRuns)
  } else if (tool === 'firegoat') {
    const started = { main: [], pr: [] }
    for (const harnessModel of FIREGOAT_AGENTS) {
      started.main.push(...(await startFiregoat(mainArg, harnessModel)))
      started.pr.push(...(await startFiregoat(prArg, harnessModel)))
    }
    const deadline = Date.now() + WAIT_MS
    const grade = (runs) => Promise.all(runs.map((run) => gradeFiregoat(run, deadline)))
    const [mainRuns, prRuns] = await Promise.all([grade(started.main), grade(started.pr)])
    report('Firegoat', mainRuns, prRuns)
  } else {
    throw new Error(`Unknown tool: ${tool}`)
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(2))
