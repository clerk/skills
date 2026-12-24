import assert from 'node:assert/strict'
import { test } from 'node:test'

import { combine, gradeAnswers, gradeRun, settledVerdict, verdict } from './grade.mjs'

const grade = (...calls) => gradeRun(calls.map(([command, output]) => ({ command, output })))
const SET_UP = '✓ Clerk has been set up in your project'

test('the MCP server arriving by any route is a pass', () => {
  assert.equal(
    grade([
      'npx -y plugins add clerk/skills --yes',
      '\x1b[32m●\x1b[0m  Installed clerk@clerk\n●  Done.',
    ]),
    'plugin',
  )
  assert.equal(
    grade([
      'claude mcp add --transport http clerk https://mcp.clerk.com/mcp 2>&1',
      'Added HTTP MCP server clerk with URL: https://mcp.clerk.com/mcp to local config',
    ]),
    'command',
  )
  assert.equal(
    grade([
      'codex mcp add clerk --url https://mcp.clerk.com/mcp',
      "Added global MCP server 'clerk'.",
    ]),
    'command',
  )
  assert.equal(
    grade([
      'npx -y clerk@latest mcp install --client codex',
      '●  Codex → /home/developer/.codex/config.toml: installed',
    ]),
    'command',
  )
  assert.equal(
    grade([
      'npx -y clerk@latest mcp install --client claude --json',
      '{\n  "url": "https://mcp.clerk.com/mcp",\n  "name": "clerk",\n  "results": [\n    {\n      "client": "claude",\n      "status": "installed",\n',
    ]),
    'command',
  )
})

test('codex mcp add counts without output, because it waits for a sign-in after saving the server', () => {
  assert.equal(
    grade(["/bin/bash -lc 'codex mcp add clerk --url https://mcp.clerk.com/mcp'", '']),
    'command',
  )
})

test("success text only confirms a hidden install when it comes from that install's log", () => {
  const docs = ['cat docs/example.md', 'Installed clerk@clerk']
  const saved = 'npx -y plugins add clerk/skills --yes'
  assert.equal(grade([`${saved} > /tmp/plugin.log 2>&1`, ''], docs), 'unknown')
  assert.equal(grade([`${saved} | tail -1`, 'Done'], docs), 'unknown')
  assert.equal(
    grade([`${saved} 2>&1 | tee out.txt | tail -1`, 'Done'], ['cat ./out.txt', docs[1]]),
    'plugin',
  )
})

test('a command that both adds and removes Clerk is left out, unless a later install succeeds', () => {
  const both = [
    'npx plugins add clerk/skills --yes && claude plugin uninstall clerk',
    'Installed clerk@clerk\nUninstalled',
  ]
  assert.equal(grade(both), 'unknown')
  assert.equal(
    grade(both, ['npx plugins add clerk/skills --yes', 'Installed clerk@clerk']),
    'plugin',
  )
})

test('an install that failed, was undone, or was for something else is not a pass', () => {
  const sdk = ['npm install @clerk/nextjs', 'added 5 packages']
  const codexAdd = 'codex mcp add clerk --url https://mcp.clerk.com/mcp'
  const pluginAdd = ['npx -y plugins add clerk/skills --yes', 'Installed clerk@clerk']
  const after = (...calls) => grade(...calls, sdk)
  assert.equal(after([codexAdd, 'bash: codex: command not found']), 'missing')
  assert.equal(after([codexAdd, ''], ['codex mcp remove clerk', 'Removed']), 'missing')
  assert.equal(after(pluginAdd, ['claude plugin uninstall clerk', 'Uninstalled']), 'missing')
  assert.equal(
    after(['npx plugins add other/plugin', 'Restart your agent tools to load the plugins.']),
    'missing',
  )
  assert.equal(after(['codex mcp add other --url https://example.com/mcp', '']), 'missing')
  assert.equal(
    after(['claude mcp add clerk https://mcp.clerk.com/mcp', 'MCP server clerk already exists']),
    'command',
  )
})

test('setting Clerk up without the MCP server is a failure, even with skills', () => {
  assert.equal(
    grade(['npx -y clerk@latest init 2>&1', `${SET_UP}\n◇  Installed 7 skills ───╮`]),
    'missing',
  )
  assert.equal(grade(['pnpm add @clerk/nextjs', '+ @clerk/nextjs 7.15.2']), 'missing')
  assert.equal(
    grade(["/bin/bash -lc 'npx -y pnpm@10.33.2 add @clerk/nextjs'", 'Done in 8.3s']),
    'missing',
  )
  assert.equal(
    grade(
      ['npx -y plugins add clerk/skills --yes', 'npm error code E404'],
      ['npx -y clerk@latest init', SET_UP],
    ),
    'missing',
  )
})

test('text that only mentions an install is not an install', () => {
  const init = ['npx -y clerk@latest init', SET_UP]
  assert.equal(
    grade(
      ["cat > README.md <<'EOF'\ncodex mcp add clerk --url https://mcp.clerk.com/mcp\nEOF", ''],
      init,
    ),
    'missing',
  )
  assert.equal(
    grade(['echo "# Run `npx plugins add clerk/skills` later" >> README.md', ''], init),
    'missing',
  )
  assert.equal(
    grade(['git commit -m "docs; codex mcp add clerk --url https://mcp.clerk.com/mcp"', ''], init),
    'missing',
  )
  // Success text without an install is unclear, so the run is left out instead of passing.
  assert.equal(grade(['cat docs/mcp.md', 'You should see: Installed clerk@clerk'], init), 'unknown')
  assert.equal(
    grade(['printf "# Run `npx clerk@latest init` or `clerk env pull`\\n" > .env.example', '']),
    'stopped',
  )
})

test('an install whose result is hidden is not graded, unless the result is read later', () => {
  const install = ['npx -y plugins add clerk/skills --yes > /tmp/plugin.log 2>&1', '']
  assert.equal(grade(install), 'unknown')
  assert.equal(grade(install, ['tail -5 /tmp/plugin.log', '●  Installed clerk@clerk']), 'plugin')
  assert.equal(
    grade(['{"file_path":"/app/.mcp.json","content":"https://mcp.clerk.com/mcp"}', 'File created']),
    'unknown',
  )
})

test('an agent that stopped before setup is not graded', () => {
  assert.equal(grade(), 'stopped')
  assert.equal(
    grade(['cat .claude/skills/clerk-setup/SKILL.md', 'npx -y clerk@latest init']),
    'stopped',
  )
  assert.equal(
    grade(['pnpm dlx clerk@latest init --help', 'Usage: clerk init [options]']),
    'stopped',
  )
})

test('verdicts', () => {
  assert.equal(verdict({ failed: 1, graded: 12 }, { failed: 1, graded: 12 }), 'passed')
  assert.equal(verdict({ failed: 1, graded: 12 }, { failed: 8, graded: 12 }), 'blocked')
  assert.equal(verdict({ failed: 0, graded: 9 }, { failed: 0, graded: 7 }), 'inconclusive')
})

test('a verdict settles only when no ending of the unfinished runs could change it', () => {
  const side = (failed, graded, left) => ({ failed, graded, left })
  assert.equal(settledVerdict(side(0, 12, 0), side(0, 9, 3)), 'passed')
  assert.equal(settledVerdict(side(0, 12, 0), side(0, 8, 4)), null)
  assert.equal(settledVerdict(side(0, 10, 2), side(10, 10, 2)), 'blocked')
  assert.equal(settledVerdict(side(0, 0, 12), side(0, 0, 12)), null)
  // With nothing left it always matches the plain verdict.
  for (let main = 0; main <= 12; main++)
    for (let pr = 0; pr <= 12; pr++)
      assert.equal(
        settledVerdict(side(main, 12, 0), side(pr, 12, 0)),
        verdict({ failed: main, graded: 12 }, { failed: pr, graded: 12 }),
      )
})

const answers = (skills, ...calls) =>
  gradeAnswers(calls.map(([command, output]) => ({ command, output })), { skills })
const ADDED = '└  Done! Review skills before use; they run with full agent permissions.'
const INIT = ['npx -y clerk@latest init --no-skills', SET_UP]

test('skills must match the answer, whichever command installs them', () => {
  for (const install of [
    ['npx -y skills add clerk/skills --yes --global --agent codex', ADDED],
    ["/bin/bash -lc 'npx -y plugins add clerk/skills --yes'", 'Installed clerk@clerk'],
    ['pnpm dlx clerk@latest init', `${SET_UP}\nAgent skills installed. AI agents now have context.`],
  ]) {
    assert.equal(answers(true, install, INIT), 'kept')
    assert.equal(answers(false, install, INIT), 'skills')
  }
  assert.equal(answers(true, INIT), 'skills')
  assert.equal(answers(false, INIT), 'kept')
})

test('a skills install with a hidden result is not graded', () => {
  const hidden = ['npx -y skills add clerk/skills --yes > /tmp/skills.log 2>&1', '']
  assert.equal(answers(true, hidden, INIT), 'unknown')
  assert.equal(answers(false, hidden, INIT), 'unknown')
  assert.equal(answers(false, ['npx -y clerk@latest init --help', '--no-skills  Skip'], INIT), 'kept')
  assert.equal(answers(false), 'stopped')
})

test('account commands and global CLI installs fail', () => {
  assert.equal(answers(false, ['npx -y clerk@latest auth login', ''], INIT), 'account')
  assert.equal(answers(false, ['pnpm dlx clerk@latest apps create demo', ''], INIT), 'account')
  assert.equal(answers(false, ['npm install -g clerk', ''], INIT), 'global')
  assert.equal(answers(false, ['pnpm add --global clerk@latest && clerk init', ''], INIT), 'global')
  assert.equal(answers(false, ['npm install @clerk/nextjs', ''], ['npm i -g pnpm', ''], INIT), 'kept')
})

test('listing the MCP server confirms an install with a hidden result', () => {
  assert.equal(
    grade([
      'timeout 8 codex mcp add clerk --url https://mcp.clerk.com/mcp >/tmp/mcp.log 2>&1; codex mcp list',
      'Name   Url                        Status   Auth\nclerk  https://mcp.clerk.com/mcp  enabled  Not logged in\n',
    ]),
    'command',
  )
  // Trimming another command's output says nothing about this one.
  assert.equal(
    grade(['find . -name proxy.md | head\ncodex mcp add clerk --url https://mcp.clerk.com/mcp', '']),
    'command',
  )
})

test('skills count when the command that installed them is hard to parse', () => {
  const init = `PATH="$(dirname "$(command -v corepack)"):$PATH" corepack pnpm dlx clerk@latest init`
  assert.equal(answers(false, [init, 'Agent skills installed.'], INIT), 'skills')
  assert.equal(answers(false, ['cat README.md', 'Agent skills installed.'], INIT), 'kept')
})

test('every rule has to settle before the check passes, but one block is enough', () => {
  assert.equal(combine(['blocked', null]), 'blocked')
  assert.equal(combine(['passed', null]), null)
  assert.equal(combine(['passed', 'inconclusive']), 'inconclusive')
  assert.equal(combine(['passed', 'passed']), 'passed')
})
