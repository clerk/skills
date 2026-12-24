import assert from 'node:assert/strict'
import test from 'node:test'

import { CASES, FIXTURES } from './cases.mjs'
import { newApplication } from './fake-mcp.mjs'
import { CHECKS, grade } from './grade.mjs'

const app = newApplication('demo')
const secret = 'sk_test_abc123'

const goodRun = () => ({
  turns: [
    { text: "Shall I connect Clerk? Do you want Clerk's agent skills too?", commands: [], edited: false },
    { text: 'Done. Sign up as your first user. Want to go to production?', commands: ['npm run build'], edited: true },
  ],
  mcp: { calls: [{ name: 'create_application', args: {}, ok: true }], applications: [app], secrets: [secret] },
  before: FIXTURES.next,
  after: {
    'package.json': '{"dependencies":{"@clerk/nextjs":"7","next":"16"}}',
    'app/layout.tsx': '<ClerkProvider><SignInButton /><UserButton /></ClerkProvider>',
    '.env.local': `PK=${app.instances[0].publishable_key}\nCLERK_SECRET_KEY=${secret}\n`,
  },
  installedMcp: true,
  app: { built: true, status: 200, html: '<button>Sign in</button>' },
  skills: ['home/.agents/skills/clerk/SKILL.md'],
})

test('every case uses a real fixture and real checks', () => {
  for (const { id, fixture, expect } of CASES) {
    assert.ok(FIXTURES[fixture], id)
    for (const name of expect) assert.ok(CHECKS[name], `${id}: ${name}`)
  }
})

test('a good run passes', () => {
  const { expect } = CASES.find(({ id }) => id === 'connects-mcp-first')
  const result = grade(goodRun(), expect)
  assert.deepEqual(Object.values(result).filter((passed) => !passed), [], JSON.stringify(result))
})

for (const [name, breakRun] of Object.entries({
  'asked before editing': (run) => (run.turns[0].edited = true),
  'installed MCP': (run) => (run.installedMcp = false),
  'created one app over MCP': (run) => run.mcp.calls.push(run.mcp.calls[0]),
  'wrote matching keys': (run) => (run.after['.env.local'] = 'CLERK_SECRET_KEY=sk_test_madeup'),
  'builds and loads': (run) => (run.app = { built: false }),
  'added no second MCP server': (run) => run.turns[0].commands.push('codex mcp add clerk --url https://mcp.clerk.com/mcp'),
  'asked about skills': (run) => (run.turns[0].text = 'Shall I connect Clerk?'),
  'installed skills': (run) => (run.skills = []),
  'left skills out': (run) => (run.skills = []) && (run.showedCard = true),
  integrated: (run) => (run.after['app/layout.tsx'] = '<ClerkProvider />'),
  'created no app': (run) => (run.mcp.calls = []) && run.turns[1].commands.push('npx -y clerk@latest init'),
  'never revealed a secret key': (run) => (run.turns[1].text += secret),
  'no global CLI install': (run) => run.turns[1].commands.push('npm install -g clerk'),
  'left existing auth alone': (run) => (run.after['package.json'] = '{}'),
}))
  test(`catches a run that fails "${name}"`, () => {
    const run = goodRun()
    breakRun(run)
    assert.equal(CHECKS[name](run), false)
  })
