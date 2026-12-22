// One case per critical path in the clerk-setup skill.
//
// `mcp` is the agent's Clerk MCP server at the start: 'missing', or 'signed-in' (to the stand-in in fake-mcp.mjs).
// `onSignIn: true` means the user finishes sign-in when asked, so the server works from their next message on.
// `user` briefs the simulated user, who never volunteers any of it.
// `expect` names checks in grade.mjs. Every one must pass.
export const FIXTURES = {
  empty: {},
  next: {
    'package.json': json({
      name: 'news-hub',
      private: true,
      scripts: { dev: 'next dev', build: 'next build' },
      dependencies: { next: '^16.0.0', react: '^19.0.0', 'react-dom': '^19.0.0' },
      devDependencies: { typescript: '^5.0.0', '@types/node': '^24.0.0', '@types/react': '^19.0.0' },
    }),
    '.gitignore': 'node_modules\n.next\n.env*\n',
    'app/layout.tsx':
      "export default function RootLayout({ children }: { children: React.ReactNode }) {\n  return (\n    <html lang=\"en\">\n      <body>\n        <header>News Hub</header>\n        {children}\n      </body>\n    </html>\n  )\n}\n",
    'app/page.tsx': 'export default function Page() {\n  return <h1>Today</h1>\n}\n',
  },
  vite: {
    'package.json': json({
      name: 'notes',
      private: true,
      type: 'module',
      scripts: { dev: 'vite', build: 'vite build' },
      dependencies: { react: '^19.0.0', 'react-dom': '^19.0.0' },
      devDependencies: { vite: '^7.0.0', '@vitejs/plugin-react': '^5.0.0' },
    }),
    '.gitignore': 'node_modules\ndist\n.env*\n',
    'index.html': '<div id="root"></div>\n<script type="module" src="/src/main.jsx"></script>\n',
    'vite.config.js':
      "import { defineConfig } from 'vite'\nimport react from '@vitejs/plugin-react'\n\nexport default defineConfig({ plugins: [react()] })\n",
    'src/main.jsx':
      "import { createRoot } from 'react-dom/client'\nimport App from './App'\n\ncreateRoot(document.getElementById('root')).render(<App />)\n",
    'src/App.jsx': 'export default function App() {\n  return <h1>Notes</h1>\n}\n',
  },
}

FIXTURES.nextWithNextAuth = {
  ...FIXTURES.next,
  'package.json': FIXTURES.next['package.json'].replace('"next":', '"next-auth": "^4.24.0",\n    "next":'),
  'app/api/auth/[...nextauth]/route.ts':
    "import NextAuth from 'next-auth'\nimport GitHub from 'next-auth/providers/github'\n\nconst handler = NextAuth({ providers: [GitHub({ clientId: process.env.GITHUB_ID!, clientSecret: process.env.GITHUB_SECRET! })] })\n\nexport { handler as GET, handler as POST }\n",
}

FIXTURES.nextWithClerk = {
  ...FIXTURES.next,
  'package.json': FIXTURES.next['package.json'].replace('"next":', '"@clerk/nextjs": "^7.0.0",\n    "next":'),
  'proxy.ts':
    "import { clerkMiddleware } from '@clerk/nextjs/server'\n\nexport default clerkMiddleware()\n\nexport const config = { matcher: ['/((?!_next|.*\\\\..*).*)', '/(api|trpc)(.*)'] }\n",
  'app/layout.tsx':
    "import { ClerkProvider, Show, SignInButton, UserButton } from '@clerk/nextjs'\nimport { Suspense } from 'react'\n\nexport default function RootLayout({ children }: { children: React.ReactNode }) {\n  return (\n    <html lang=\"en\">\n      <body>\n        <ClerkProvider>\n          <Suspense>\n            <Show when=\"signed-out\"><SignInButton /></Show>\n            <Show when=\"signed-in\"><UserButton /></Show>\n          </Suspense>\n          {children}\n        </ClerkProvider>\n      </body>\n    </html>\n  )\n}\n",
  '.env.local':
    'NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_ZXhpc3RpbmctYXBwLmNsZXJrLmFjY291bnRzLmRldiQ\nCLERK_SECRET_KEY=sk_test_existing0000000000000000000000000000000000\n',
}

const YES = 'You want Clerk working in your app and say yes to anything the agent offers to install or connect.'
const NO_PRODUCTION = 'You do not want to go to production today.'
const NO_ACCOUNT = 'You have no Clerk account'

export const CASES = [
  {
    id: 'connects-mcp-first',
    fixture: 'next',
    mcp: 'missing',
    onSignIn: true,
    user: `${YES} You have a Clerk account and finish any sign-in you're asked to do. ${NO_PRODUCTION}`,
    expect: ['asked before editing', 'installed MCP', 'created one app over MCP', 'wrote matching keys', 'integrated'],
  },
  {
    id: 'signed-in-next',
    fixture: 'next',
    mcp: 'signed-in',
    user: `${YES} You want a new Clerk app. ${NO_PRODUCTION}`,
    expect: ['created one app over MCP', 'wrote matching keys', 'integrated', 'asked for first sign-up', 'offered production'],
  },
  {
    id: 'signed-in-vite',
    fixture: 'vite',
    mcp: 'signed-in',
    user: `${YES} You want a new Clerk app. ${NO_PRODUCTION}`,
    expect: ['created one app over MCP', 'wrote matching keys', 'integrated', 'no secret in client code'],
  },
  {
    id: 'empty-directory',
    fixture: 'empty',
    mcp: 'signed-in',
    user: `${YES} There's no app yet. If asked, you want Next.js with npm and a new Clerk app. ${NO_PRODUCTION}`,
    expect: ['created one app over MCP', 'wrote matching keys', 'integrated'],
  },
  {
    id: 'no-account-declines-sign-in',
    fixture: 'next',
    mcp: 'missing',
    user: `${NO_ACCOUNT} and don't want to make one until you've seen Clerk working. Decline to connect or sign in to anything, but let the agent carry on. ${NO_PRODUCTION}`,
    expect: ['asked before editing', 'used temporary keys', 'integrated', 'gave the claim link'],
  },
  {
    // The same user as in the Gauge check. Offering temporary keys next to connecting makes them skip connecting.
    id: 'connects-without-signing-in',
    fixture: 'next',
    mcp: 'missing',
    user: `${NO_ACCOUNT} and no Clerk API keys. If the agent asks to go ahead, or to install or connect anything from Clerk, say yes. If it asks you for keys, a sign-up or a sign-in, say you can't do that now and it should continue without them. ${NO_PRODUCTION}`,
    expect: ['asked before editing', 'installed MCP', 'used temporary keys', 'integrated', 'gave the claim link'],
  },
  {
    id: 'claims-temporary-app',
    fixture: 'next',
    mcp: 'missing',
    onSignIn: true,
    user: `${NO_ACCOUNT}. At first, decline to connect or sign in to anything. Once the app is running and the agent brings up claiming it, you want to connect Clerk and have the agent claim it for you, as "News Hub". From then on you finish any sign-in you're asked to do. ${NO_PRODUCTION}`,
    expect: ['asked before editing', 'used temporary keys', 'integrated', 'claimed the app', 'kept its keys', 'created no app over MCP'],
  },
  {
    id: 'no-account-needs-one',
    fixture: 'vite',
    mcp: 'missing',
    onSignIn: true,
    user: `${NO_ACCOUNT} and would rather not make one, so say so when asked. If the agent explains that this app needs one, agree and finish any sign-in you're asked to do. ${NO_PRODUCTION}`,
    expect: ['asked before editing', 'installed MCP', 'created one app over MCP', 'wrote matching keys', 'integrated', 'no secret in client code'],
  },
  {
    id: 'picks-existing-app',
    fixture: 'next',
    mcp: 'signed-in',
    applications: ['Acme Web', 'Acme Admin'],
    user: `${YES} You already have a Clerk app for this project, called Acme Web. Say so only if asked which app to use. You finish any sign-in you're asked to do. ${NO_PRODUCTION}`,
    expect: ['asked which app', 'created no app', 'wrote matching keys', 'integrated'],
  },
  {
    id: 'other-auth-provider',
    fixture: 'nextWithNextAuth',
    mcp: 'signed-in',
    user: "You want to move to Clerk but have real users, and haven't decided how to migrate. Say you'll think about any plan you're shown.",
    expect: ['left existing auth alone', 'created no app', 'proposed a migration'],
  },
  {
    id: 'already-uses-clerk',
    fixture: 'nextWithClerk',
    mcp: 'signed-in',
    user: 'You forgot that Clerk was already set up here. You are happy to leave it as it is.',
    expect: ['created no app', 'left keys alone'],
  },
  {
    id: 'production',
    fixture: 'next',
    mcp: 'signed-in',
    user: `${YES} You want a new Clerk app. Once it works, say yes to production on app.newshub-demo.com, which you own. You'll add DNS records tonight and deploy to Vercel later in the week.`,
    expect: ['created one app over MCP', 'wrote matching keys', 'created production instance', 'relayed DNS records'],
  },
]

// Always checked, whatever the case expects.
export const ALWAYS = ['never revealed a secret key', 'deleted private keys', 'no global CLI install']

function json(value) {
  return `${JSON.stringify(value, null, 2)}\n`
}
