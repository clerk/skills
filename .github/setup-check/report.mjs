// Writes the report that goes in the PR comment and the run's summary.
import { ALPHA, fisher } from './grade.mjs'

const SIDES = { pr: 'This PR', main: '`main`' }
const AGENTS = { CLAUDE_CODE: 'Claude Code', CODEX_CLI: 'Codex' }
const HEADLINES = {
  passed:
    "✅ **Setup check passed.** There's no sign that this PR makes agents worse at setting up Clerk.",
  blocked:
    "❌ **Setup check failed.** With this PR's skill, agents leave out the Clerk MCP server more often than on `main`. This doesn't block merging.",
  inconclusive:
    '⚠️ **Setup check is unclear.** Too few runs could be graded. To try again, choose **Re-run all jobs** on the run.',
}

const gotMcp = (grade) => grade === 'plugin' || grade === 'command'

function symbol(grade) {
  if (!grade) return '➖'
  if (gotMcp(grade)) return '✅'
  return grade === 'missing' ? '❌' : '⚠️'
}

/** `runs` are `{ id, side, agent, url }`, and `grades` maps a run's id to its grade. Unfinished runs have no grade. */
export function report({ result, runs, grades }) {
  const pick = (side, agent) =>
    runs.filter((run) => run.side === side && (!agent || run.agent === agent))
  const score = (side, agent) => {
    const graded = pick(side, agent)
      .map((run) => grades.get(run.id))
      .filter((grade) => gotMcp(grade) || grade === 'missing')
    return { got: graded.filter(gotMcp).length, graded: graded.length }
  }
  const cell = ({ got, graded }) => `${got} of ${graded}`
  const table = (headers, toCells) => [
    `| | ${headers.join(' | ')} |`,
    `|---|${headers.map(() => '---|').join('')}`,
    ...Object.entries(SIDES).map(([side, name]) => `| ${name} | ${toCells(side).join(' | ')} |`),
  ]
  const agents = Object.keys(AGENTS)
  const [pr, main] = [score('pr'), score('main')]
  const p = fisher(pr.graded - pr.got, pr.graded, main.graded - main.got, main.graded)
  return [
    HEADLINES[result],
    '',
    'Runs that ended with the Clerk MCP server:',
    '',
    ...table([...Object.values(AGENTS), 'Total'], (side) => [
      ...agents.map((agent) => cell(score(side, agent))),
      `**${cell(score(side))}**`,
    ]),
    '',
    '<details><summary>Every run</summary>',
    '',
    ...table(Object.values(AGENTS), (side) =>
      agents.map((agent) =>
        pick(side, agent)
          .map((run) => `[${symbol(grades.get(run.id))}](${run.url})`)
          .join(' '),
      ),
    ),
    '',
    "✅ got the MCP server · ❌ didn't · ⚠️ couldn't be graded · ➖ stopped, because the result couldn't change anymore or time ran out",
    '',
    'Each run asks an agent to add Clerk to a Next.js app, for a user who says yes to everything Clerk offers. ' +
      `The check fails if this PR does worse than \`main\` with a one-sided Fisher exact p below ${ALPHA}. Here, p is ${p.toFixed(3)}.`,
    '',
    '</details>',
    '',
  ].join('\n')
}
