import assert from 'node:assert/strict'
import test from 'node:test'

import { report } from './report.mjs'

const AGENTS = { claude: 'CLAUDE_CODE', codex: 'CODEX_CLI' }
// Each grade is one run, for the MCP rule or for both. null is a run that never finished.
const build = (result, grades) => {
  const runs = Object.entries(grades).flatMap(([key, list]) => {
    const [side, agent] = key.split(' ')
    return list.map((grade, i) => ({
      id: `${key} ${i}`,
      side,
      agent: AGENTS[agent],
      kase: 'new-app',
      url: `https://gauge.test/${side}-${agent}-${i}`,
      grade: typeof grade === 'string' ? { mcp: grade, answers: 'kept' } : grade,
    }))
  })
  const graded = runs.filter((run) => run.grade).map((run) => [run.id, run.grade])
  return report({ result, runs, grades: new Map(graded) })
}

test('the table counts graded runs only, whichever way the MCP server arrived', () => {
  const text = build('passed', {
    'pr claude': ['plugin', 'command', 'missing', 'crashed'],
    'pr codex': ['plugin', 'unknown', null],
    'main claude': ['missing', 'missing'],
    'main codex': ['stopped', 'plugin'],
  })
  assert.match(text, /^✅ /)
  assert.match(text, /\| This PR \| 2 of 3 \| 1 of 1 \| \*\*3 of 4\*\* \|/)
  assert.match(text, /\| `main` \| 0 of 2 \| 1 of 1 \| \*\*1 of 3\*\* \|/)
  assert.match(text, /\[✅\]\(https:\/\/gauge\.test\/pr-codex-0\) \[⚠️\]\(\S+\) \[➖\]\(/)
})

test('the headline shows a bad or unclear result', () => {
  assert.match(build('blocked', { 'pr codex': ['missing'] }), /^❌ /)
  assert.match(build('inconclusive', { 'pr codex': ['crashed'] }), /^⚠️ /)
})

test('runs that went against the answers have their own table, and say what went wrong', () => {
  const text = build('blocked', {
    'pr claude': [{ mcp: 'plugin', answers: 'skills' }, 'plugin'],
    'pr codex': [{ mcp: 'missing', answers: 'global' }, { mcp: 'command', answers: 'unknown' }],
  })
  assert.match(text, /\| This PR \| 2 of 2 \| 1 of 2 \| \*\*3 of 4\*\* \|/)
  assert.match(text, /\| This PR \| 1 of 2 \| 0 of 1 \| \*\*1 of 3\*\* \|/)
  assert.match(text, /pr-claude-0\), .*: went against the user's answer about skills\n/)
  assert.match(text, /pr-codex-0\), .*: no MCP server, installed the CLI globally\n/)
})
