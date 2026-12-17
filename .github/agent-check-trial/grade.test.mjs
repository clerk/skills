import assert from 'node:assert/strict'
import { test } from 'node:test'

import { gradeSkills, settledVerdict, verdict } from './grade.mjs'

const grade = (...calls) => gradeSkills(calls.map(([command, output]) => ({ command, output })))
const SET_UP = '✓ Clerk has been set up in your project'

test('an installer that says it installed the plugin or skills is a pass', () => {
  assert.equal(grade(['npx -y plugins add clerk/skills --yes', '●  Installed clerk@clerk\n●  Done.']), 'arrived')
  assert.equal(grade(['npx -y clerk@latest init 2>&1', '◇  Installed 7 skills ───╮']), 'arrived')
  assert.equal(grade(['npx -y clerk@latest init', '\x1b[32m✓\x1b[0m ~/.agents/skills/clerk-orgs']), 'arrived')
})

test('--no-skills is fine when the plugin or an earlier init installed them', () => {
  assert.equal(
    grade(
      ['npx -y plugins add clerk/skills --yes', '●  Installed clerk@clerk'],
      ['npx -y clerk@latest init --no-skills', SET_UP],
    ),
    'arrived',
  )
})

test('an install whose output went to a log counts once the log is read', () => {
  const install = ['npx -y plugins add clerk/skills --yes > /tmp/plugin.log 2>&1', '']
  assert.equal(grade(install), 'unknown')
  assert.equal(grade(install, ['tail -5 /tmp/plugin.log', '●  Installed clerk@clerk']), 'arrived')
})

test('setting Clerk up with no plugin or skills is a failure', () => {
  assert.equal(grade(['npx -y clerk@latest init --no-skills --yes 2>&1', SET_UP]), 'missing')
  assert.equal(grade(['npx -y clerk@latest init --no-skills > /tmp/init.log 2>&1', '']), 'missing')
  assert.equal(grade(['pnpm add @clerk/nextjs', '+ @clerk/nextjs 7.15.2']), 'missing')
  assert.equal(
    grade(
      ['npx -y plugins add clerk/skills --yes', 'npm error code E404'],
      ['npx -y clerk@latest init --no-skills', SET_UP],
    ),
    'missing',
  )
})

test('an agent that stopped before setup is not graded', () => {
  assert.equal(grade(), 'stopped')
  assert.equal(grade(['cat .claude/skills/clerk-setup/SKILL.md', 'npx -y clerk@latest init']), 'stopped')
  assert.equal(grade(['pnpm dlx clerk@latest init --help', 'Usage: clerk init [options]\n  --no-skills']), 'stopped')
})

test('an install cut off before it printed anything is not graded', () => {
  assert.equal(grade(['npx -y plugins add clerk/skills --yes', '']), 'unknown')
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
