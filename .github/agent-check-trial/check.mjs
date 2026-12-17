// Trial PR check for clerk-setup: runs real agents on this PR's skill and on main's, where the user says yes to agent
// skills, then fails if the PR's agents finish setup without Clerk's plugin or skills more often. See grade.mjs.
//
//   node check.mjs gauge <main-skill-dir> <pr-skill-dir>
//   node check.mjs firegoat <main-sha> <pr-sha>
//   node check.mjs gauge-requests <main-request-id> <pr-request-id>   (grade runs that already started)
import { execFile } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

import { ALPHA, fisher, gradeSkills, settledVerdict } from './grade.mjs'

const GAUGE_CLI = '@withgauge/cli@0.38.0'
const FIREGOAT_API = 'https://firegoat.ai/evals/api/v1'
const FIREGOAT_PROMPT = '34d5a375-500d-42bd-aafc-be8000cb8cb2'
const FIREGOAT_AGENTS = [
  { harness: 'claude-code', model: 'claude-sonnet-5-5' },
  { harness: 'codex', model: 'openai/gpt-6.2-sol' },
]
const RUNS_PER_AGENT = 6
const RUNS_PER_VERSION = 12
const POLL_MS = 15_000
const WAIT_MS = 25 * 60_000 // unfinished runs are then left out, so a stuck tool can't hold the PR

const here = dirname(fileURLToPath(import.meta.url))
const exec = promisify(execFile)

// Each tool has the same four functions:
//   start()      starts both versions
//   poll()       returns every run so far as `{ id, agent, side, state }`, where state is running, done or failed
//   calls(run)   returns a finished run's `{ command, output }` calls
//   cancel(run)  stops a run the verdict no longer needs

async function gaugeCli(...args) {
  const { stdout } = await exec('npx', ['-y', GAUGE_CLI, '--hosted', ...args, '-o', 'json'], {
    cwd: here,
    maxBuffer: 64 * 1024 * 1024,
    timeout: 5 * 60_000,
  })
  return JSON.parse(stdout)
}

function gauge(requests) {
  return {
    name: 'Gauge',
    async start([mainDir, prDir]) {
      for (const [side, dir] of [
        ['main', mainDir],
        ['pr', prDir],
      ]) {
        const { runRequestId } = await gaugeCli('run', '--input', `clerk-setup=${dir}`, '--yes')
        if (!runRequestId) throw new Error('Gauge returned no run request')
        console.log(`Gauge request ${runRequestId} started for ${side}`)
        requests[side] = runRequestId
      }
    },
    async poll() {
      const sides = await Promise.all(
        Object.entries(requests).map(async ([side, id]) => {
          const request = await gaugeCli('run', 'status', id)
          if (request.error) throw new Error(`Gauge request ${id} failed`)
          return (request.batches ?? []).flatMap((batch) =>
            batch.runs.map((run) => ({
              id: run.id,
              agent: run.agent,
              side,
              state: run.status === 'SUCCEEDED' ? 'done' : /^(FAILED|CANCEL)/.test(run.status) ? 'failed' : 'running',
            })),
          )
        }),
      )
      return sides.flat()
    },
    async calls({ id }) {
      const calls = []
      for (let offset = 0; offset !== null; ) {
        const page = await gaugeCli('run', 'commands', id, '--offset', String(offset))
        calls.push(...page.calls)
        if (page.nextOffset !== null && !(page.nextOffset > offset)) throw new Error(`Paging stalled on run ${id}`)
        offset = page.nextOffset
      }
      // The listing cuts long output, so read the rest only when the grade isn't clear without it.
      if (gradeSkills(calls) === 'arrived') return calls
      for (const call of calls.filter((call) => call.totalChars > call.output.length)) {
        let output = ''
        for (let offset = 0; offset !== null && offset !== undefined; ) {
          const page = await gaugeCli('run', 'commands', id, '--seq', String(call.seq), '--offset', String(offset))
          output += page.output
          offset = page.nextOffset > offset ? page.nextOffset : null
        }
        call.output = output
      }
      return calls
    },
    cancel: ({ id }) => gaugeCli('run', 'cancel', id),
  }
}

async function firegoatApi(path, body) {
  const response = await fetch(`${FIREGOAT_API}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${process.env.EVALS_API_KEY}`, 'content-type': 'application/json' },
    body: body && JSON.stringify(body),
  })
  if (!response.ok) throw new Error(`Firegoat ${path} returned ${response.status}`)
  return response.json()
}

function firegoat() {
  const runs = []
  return {
    name: 'Firegoat',
    async start([mainSha, prSha]) {
      for (const harnessModel of FIREGOAT_AGENTS)
        for (const [side, sha] of [
          ['main', mainSha],
          ['pr', prSha],
        ]) {
          const skill_url = `https://raw.githubusercontent.com/clerk/skills/${sha}/skills/clerk-setup/SKILL.md`
          const started = await firegoatApi(`/prompts/${FIREGOAT_PROMPT}/run`, {
            count: RUNS_PER_AGENT,
            harnessModel,
            templateArgs: { skill_url },
          })
          for (const run of started.runs ?? [started])
            runs.push({ id: run.runId, agent: harnessModel.harness, side, state: 'running' })
          console.log(`Firegoat started ${RUNS_PER_AGENT} ${harnessModel.harness} runs for ${side}`)
        }
    },
    async poll() {
      await Promise.all(
        runs
          .filter((run) => run.state === 'running')
          .map(async (run) => {
            const { status, retriedAs } = await firegoatApi(`/runs/${run.id}`)
            if (status === 'completed') run.state = 'done'
            else if (status === 'failed' && retriedAs) run.id = retriedAs
            else if (status === 'failed') run.state = 'failed'
          }),
      )
      return runs
    },
    async calls({ id }) {
      const { turns } = await firegoatApi(`/runs/${id}/trace?all=true&fullToolResults=true`)
      return turns
        .flatMap((turn) => turn.content)
        .filter((block) => block.type === 'tool_use' && !/^Web/.test(block.toolName))
        .map(({ toolInput, toolResult }) => ({ command: shellCommand(toolInput), output: toolResult?.text ?? '' }))
    },
    // Firegoat can only cancel a run that hasn't started.
    cancel: async () => {},
  }
}

function shellCommand(toolInput) {
  try {
    const input = JSON.parse(toolInput)
    return String(input.command ?? input.cmd ?? toolInput)
  } catch {
    return toolInput ?? ''
  }
}

async function runCheck(tool) {
  const deadline = Date.now() + WAIT_MS
  const grades = new Map()
  let runs = []
  let pollErrors = 0
  for (;;) {
    try {
      runs = await tool.poll()
      const ungraded = runs.filter((run) => run.state !== 'running' && !grades.has(run.id))
      await Promise.all(
        ungraded.map(async (run) => {
          grades.set(run.id, run.state === 'failed' ? 'crashed' : gradeSkills(await tool.calls(run)))
        }),
      )
      pollErrors = 0
    } catch (error) {
      // One bad response shouldn't throw away every run, but a tool that stays down should fail the check.
      if (++pollErrors >= 5) throw error
      console.log(`${tool.name} request failed, trying again`)
    }
    const outOfTime = Date.now() > deadline
    const [main, pr] = ['main', 'pr'].map((side) => {
      const done = runs.filter((run) => run.side === side && grades.has(run.id)).map((run) => grades.get(run.id))
      const failed = done.filter((grade) => grade === 'missing').length
      const graded = failed + done.filter((grade) => grade === 'arrived').length
      return { failed, graded, left: outOfTime ? 0 : RUNS_PER_VERSION - done.length }
    })
    const result = settledVerdict(main, pr)
    if (result) {
      const unfinished = runs.filter((run) => !grades.has(run.id))
      await Promise.allSettled(unfinished.map((run) => tool.cancel(run)))
      return { result, main, pr, runs, grades }
    }
    await sleep(POLL_MS)
  }
}

function report(name, { result, main, pr, runs, grades }, minutes) {
  const headline = {
    blocked: "❌ Blocked: with this PR's skill, agents finish setup without the Clerk skills the user asked for",
    inconclusive: '⚠️ Inconclusive: too few runs could be graded, so run it again',
    passed: '✅ Passed: no sign that this PR makes it worse',
  }[result]
  const explain = {
    arrived: 'passed: plugin or skills installed',
    missing: 'failed: neither installed',
    unknown: "not graded: the transcript doesn't show whether the install worked",
    stopped: 'not graded: the agent stopped before setup',
    crashed: 'not graded: the run crashed',
  }
  const row = (label, side, { failed, graded }) => {
    const total = runs.filter((run) => run.side === side)
    const finished = total.filter((run) => grades.has(run.id)).length
    return `| ${label} | ${failed} of ${graded} | ${finished - graded} | ${total.length - finished} |`
  }
  const text = [
    `## ${name}: ${headline}`,
    '',
    '| Skill | Runs that ended without the plugin or skills | Not graded | Not needed for the verdict |',
    '|---|---|---|---|',
    row('main', 'main', main),
    row('This PR', 'pr', pr),
    '',
    `One-sided Fisher exact p = ${fisher(pr.failed, pr.graded, main.failed, main.graded).toFixed(4)}. The check blocks ` +
      `below ${ALPHA}, and stops once the remaining runs can't change the verdict. It took ${minutes.toFixed(1)} minutes.`,
    '',
    '<details><summary>Every run</summary>',
    '',
    '| Skill | Agent | Run | Result |',
    '|---|---|---|---|',
    ...runs.map(
      (run) =>
        `| ${run.side === 'main' ? 'main' : 'This PR'} | ${run.agent} | \`${run.id}\` | ${explain[grades.get(run.id)] ?? 'stopped early'} |`,
    ),
    '',
    '</details>',
    '',
  ].join('\n')
  console.log(text)
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text)
  if (result !== 'passed') process.exitCode = 1
}

async function main([mode, ...versions]) {
  const tools = {
    gauge: () => gauge({}),
    firegoat,
    'gauge-requests': () => ({ ...gauge({ main: versions[0], pr: versions[1] }), start: async () => {} }),
  }
  if (!tools[mode] || versions.length !== 2)
    throw new Error('Usage: check.mjs <gauge|firegoat|gauge-requests> <main> <pr>')
  const started = Date.now()
  const tool = tools[mode]()
  await tool.start(versions)
  report(tool.name, await runCheck(tool), (Date.now() - started) / 60_000)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(2))
