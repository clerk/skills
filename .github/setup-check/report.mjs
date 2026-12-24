// Writes the report that goes in the PR comment and the run's summary.
import { ALPHA, fisher } from './grade.mjs'

// Which grades from grade.mjs pass and fail each rule. Any other grade is left out.
export const PASSES = { mcp: ['plugin', 'command'], answers: ['kept'] }
export const FAILS = { mcp: ['missing'], answers: ['skills', 'account', 'global'] }
const TITLES = {
  mcp: 'Runs that ended with the Clerk MCP server:',
  answers: "Runs that kept to the user's answers:",
}
const PROBLEMS = {
  missing: 'no MCP server',
  skills: "went against the user's answer about skills",
  account: 'used a command that needs a sign-in',
  global: 'installed the CLI globally',
}
const CASES = { 'new-app': 'Wants skills, existing app', 'no-skills': 'Declines skills, empty directory' }
const SIDES = { pr: 'This PR', main: '`main`' }
const AGENTS = { CLAUDE_CODE: 'Claude Code', CODEX_CLI: 'Codex' }
const HEADLINES = {
  passed:
    "✅ **Setup check passed.** There's no sign that this PR makes agents worse at setting up Clerk.",
  blocked:
    "❌ **Setup check failed.** With this PR's skill, agents leave out the Clerk MCP server, or go against the user's answers, more often than on `main`.",
  inconclusive:
    '⚠️ **Setup check is unclear.** Too few runs could be graded. To try again, choose **Re-run all jobs** on the run.',
}

const RULES = Object.keys(PASSES)
const problems = (grade) => RULES.map((rule) => grade[rule]).filter((name) => PROBLEMS[name])

function symbol(grade) {
  if (!grade) return '➖'
  if (problems(grade).length > 0) return '❌'
  return RULES.every((rule) => PASSES[rule].includes(grade[rule])) ? '✅' : '⚠️'
}

/**
 * `runs` are `{ id, side, agent, kase, url }`, and `grades` maps a run's id to `{ mcp, answers }`. Unfinished runs have
 * no grade.
 */
export function report({ result, runs, grades }) {
  const pick = (side, agent) =>
    runs.filter((run) => run.side === side && (!agent || run.agent === agent))
  const score = (rule, side, agent) => {
    const found = pick(side, agent).map((run) => grades.get(run.id)?.[rule])
    const got = found.filter((grade) => PASSES[rule].includes(grade)).length
    return { got, graded: got + found.filter((grade) => FAILS[rule].includes(grade)).length }
  }
  const cell = ({ got, graded }) => `${got} of ${graded}`
  const table = (headers, toCells) => [
    `| | ${headers.join(' | ')} |`,
    `|---|${headers.map(() => '---|').join('')}`,
    ...Object.entries(SIDES).map(([side, name]) => `| ${name} | ${toCells(side).join(' | ')} |`),
  ]
  const agents = Object.keys(AGENTS)
  const p = (rule) => {
    const [pr, main] = [score(rule, 'pr'), score(rule, 'main')]
    return fisher(pr.graded - pr.got, pr.graded, main.graded - main.got, main.graded).toFixed(3)
  }
  const failed = runs.filter((run) => grades.has(run.id) && problems(grades.get(run.id)).length > 0)
  return [
    HEADLINES[result],
    '',
    ...RULES.flatMap((rule) => [
      TITLES[rule],
      '',
      ...table([...Object.values(AGENTS), 'Total'], (side) => [
        ...agents.map((agent) => cell(score(rule, side, agent))),
        `**${cell(score(rule, side))}**`,
      ]),
      '',
    ]),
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
    "✅ did both · ❌ didn't · ⚠️ couldn't be fully graded · ➖ stopped, because the result couldn't change anymore or time ran out",
    '',
    ...failed.map(
      (run) =>
        `- [${SIDES[run.side]}, ${AGENTS[run.agent]}](${run.url}), ${CASES[run.kase]}: ${problems(grades.get(run.id))
          .map((name) => PROBLEMS[name])
          .join(', ')}`,
    ),
    ...(failed.length > 0 ? [''] : []),
    "Half the runs add Clerk to an existing Next.js app for a user who wants Clerk's skills. The other half start in an " +
      'empty directory with a user who declines them. Both users agree to connect Clerk, but have no account. ' +
      `The check fails if this PR does worse than \`main\` on either table, with a one-sided Fisher exact p below ${ALPHA}. ` +
      `Here, p is ${p('mcp')} for the MCP server and ${p('answers')} for the user's answers.`,
    '',
    '</details>',
    '',
  ].join('\n')
}
