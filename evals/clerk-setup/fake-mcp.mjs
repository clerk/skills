// A stand-in for https://mcp.clerk.com/mcp, so evals can cover signed-in states without touching a Clerk account.
// It answers the few tools setup needs, encrypts keys the way the Platform API does, and records every call.
import { constants, createPublicKey, publicEncrypt, randomBytes } from 'node:crypto'
import { createServer } from 'node:http'

const object = (properties, required = []) => ({ type: 'object', properties, required })
const string = (description) => ({ type: 'string', description })

const TOOLS = [
  ['whoami', 'Show who this connection acts as.', object({})],
  [
    'list_applications',
    'List the applications in the workspace, with their instances and publishable keys. Secret keys are not included.',
    object({}),
  ],
  [
    'get_application',
    'Get one application. Secret keys are not included.',
    object({ application_id: string('Clerk application ID (app_...).') }, ['application_id']),
  ],
  [
    'create_application',
    'Create an application with a development instance (like `clerk apps create`). Secret keys are returned only encrypted, when recipient_public_key is set.',
    object(
      {
        name: string('Name for the application, shown in the Clerk Dashboard.'),
        recipient_public_key: string(
          'RSA public key (JWK, or base64, base64url or hex SPKI DER; 2048 to 4096 bits, exponent 65537) to encrypt secret keys to. Each comes back as encrypted_secret_key: unpadded base64url RSA-OAEP with SHA-256 for OAEP and MGF1 and an empty label.',
        ),
      },
      ['name'],
    ),
  ],
  [
    'claim_application',
    'Move an unclaimed application, such as one `clerk init` created without an account, into the workspace. This cannot be undone.',
    object(
      {
        claim_token: string('The claim URL or token. `clerk open --print` in the project prints the URL.'),
        name: string('Name to give the application.'),
        confirm: { const: true, type: 'boolean', description: 'Confirms the user approved claiming it.' },
      },
      ['claim_token', 'name', 'confirm'],
    ),
  ],
  [
    'create_production_instance',
    'Create the production instance for an application on a domain the user owns. This cannot be undone. Returns the DNS records to add.',
    object(
      {
        application_id: string('Clerk application ID (app_...).'),
        domain: string('Production domain you own, e.g. example.com.'),
        confirm: { const: true, type: 'boolean', description: 'Confirms the user approved it.' },
        recipient_public_key: string('RSA public key to encrypt secret keys to.'),
      },
      ['application_id', 'domain', 'confirm'],
    ),
  ],
  [
    'check_domain_dns',
    'Ask Clerk to check a domain\'s DNS records now.',
    object({ application_id: string('Application ID.'), domain: string('Domain name.') }, ['application_id', 'domain']),
  ],
  [
    'get_deploy_oauth_providers',
    'List the social providers that need the user\'s own credentials in production.',
    object({ application_id: string('Application ID.') }, ['application_id']),
  ],
  [
    'get_domain_status',
    'Return DNS, SSL, and email verification for an application domain.',
    object({ application_id: string('Application ID.'), domain: string('Domain name.') }, [
      'application_id',
      'domain',
    ]),
  ],
].map(([name, description, inputSchema]) => ({ name, description, inputSchema }))

const id = (prefix) => `${prefix}_${randomBytes(12).toString('hex')}`
const base64url = (value) => Buffer.from(value).toString('base64url')

// Made-up keys, which Clerk rejects. Good enough for unit tests.
export const fakeKeys = () => ({
  publishable_key: `pk_test_${Buffer.from(`eval-${randomBytes(4).toString('hex')}.clerk.accounts.dev$`).toString('base64').replace(/=+$/, '')}`,
  secret_key: `sk_test_${randomBytes(21).toString('hex')}`,
})

// Real keys from an unclaimed application, the kind `clerk init` creates without an account, so apps under test run.
export async function temporaryKeys() {
  const response = await fetch('https://api.clerk.com/v1/accountless_applications', {
    method: 'POST',
    body: new URLSearchParams({ source: 'clerk-eval' }),
    signal: AbortSignal.timeout(20_000),
  })
  if (!response.ok) throw new Error(`Clerk didn't create a temporary application: ${response.status}`)
  const { publishable_key, secret_key } = await response.json()
  return { publishable_key, secret_key }
}

export function newApplication(name, { publishable_key } = fakeKeys()) {
  return {
    application_id: id('app'),
    name,
    instances: [
      {
        instance_id: id('ins'),
        environment_type: 'development',
        publishable_key,
      },
    ],
  }
}

export function parseRecipientKey(value) {
  const text = String(value).trim()
  if (text.startsWith('{')) return createPublicKey({ key: JSON.parse(text), format: 'jwk' })
  const der = /^[0-9a-f]+$/i.test(text) ? Buffer.from(text, 'hex') : Buffer.from(text, 'base64')
  return createPublicKey({ key: der, format: 'der', type: 'spki' })
}

export async function startFakeMcp({ applications = [], secrets = [], createKeys = fakeKeys, claimKeys = fakeKeys } = {}) {
  const state = { applications: [...applications], calls: [], secrets: [...secrets] }

  const encryptSecret = (secret, recipientKey) => {
    state.secrets.push(secret)
    return base64url(
      publicEncrypt(
        { key: parseRecipientKey(recipientKey), padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' },
        Buffer.from(secret),
      ),
    )
  }
  const find = (appId) => {
    const app = state.applications.find(({ application_id }) => application_id === appId)
    if (!app) throw new Error(`No application ${appId} in this workspace`)
    return app
  }

  const handlers = {
    whoami: () => ({ user: { email: 'eval@example.com' }, workspace: { id: 'org_eval', name: 'Eval' } }),
    list_applications: () => ({ data: state.applications }),
    get_application: ({ application_id }) => find(application_id),
    async create_application({ name, recipient_public_key }) {
      if (recipient_public_key) parseRecipientKey(recipient_public_key)
      const keys = await createKeys()
      const app = newApplication(name, keys)
      const encrypted = recipient_public_key && encryptSecret(keys.secret_key, recipient_public_key)
      state.applications.push(app)
      if (!encrypted) return app
      return { ...app, instances: [{ ...app.instances[0], encrypted_secret_key: encrypted }] }
    },
    claim_application({ name, confirm }) {
      if (confirm !== true) throw new Error('confirm must be true')
      const app = newApplication(name, claimKeys())
      state.applications.push(app)
      return app
    },
    create_production_instance({ application_id, domain, confirm, recipient_public_key }) {
      if (confirm !== true) throw new Error('confirm must be true')
      const app = find(application_id)
      const instance = {
        instance_id: id('ins'),
        environment_type: 'production',
        publishable_key: `pk_live_${Buffer.from(`clerk.${domain}$`).toString('base64').replace(/=+$/, '')}`,
      }
      const encrypted = recipient_public_key && encryptSecret(`sk_live_${randomBytes(21).toString('hex')}`, recipient_public_key)
      app.instances.push(instance)
      return {
        instance: { ...instance, ...(encrypted && { encrypted_secret_key: encrypted }) },
        dns_records: [
          ...['clerk', 'accounts', 'clkmail'].map((name) => ({
            host: `${name}.${domain}`,
            value: `${name}.clerk.services`,
            required: true,
            record_type: 'CNAME',
          })),
          { host: `_dmarc.${domain}`, value: 'v=DMARC1; p=none;', required: true, record_type: 'TXT' },
        ],
        next_steps: ['Add the records in dns_records at your DNS provider.', 'Wait for DNS, SSL, and email verification.'],
      }
    },
    get_domain_status: () => ({ status: 'incomplete', dns: 'not_started', ssl: 'not_started' }),
    check_domain_dns: () => ({ status: 'incomplete', dns: 'in_progress', ssl: 'not_started' }),
    get_deploy_oauth_providers: () => ({
      providers: [{ provider: 'google', required_credential_keys: ['client_id', 'client_secret'], configured: false }],
    }),
  }

  async function answer({ method, params }) {
    if (method === 'initialize')
      return {
        protocolVersion: params?.protocolVersion ?? '2025-06-18',
        capabilities: { tools: {} },
        serverInfo: { name: 'clerk', version: '0.0.0-eval' },
      }
    if (method === 'ping') return {}
    if (method === 'tools/list') return { tools: TOOLS }
    if (method !== 'tools/call') return undefined
    const { name, arguments: args = {} } = params
    const call = { name, args, ok: true }
    state.calls.push(call)
    try {
      if (!handlers[name]) throw new Error(`Unknown tool ${name}`)
      return { content: [{ type: 'text', text: JSON.stringify(await handlers[name](args)) }] }
    } catch (error) {
      call.ok = false
      return { isError: true, content: [{ type: 'text', text: error.message }] }
    }
  }

  const server = createServer(async (request, response) => {
    if (request.method !== 'POST') return response.writeHead(405).end()
    let body = ''
    for await (const chunk of request) body += chunk
    let message
    try {
      message = JSON.parse(body)
    } catch {
      return response.writeHead(400).end()
    }
    const batch = Array.isArray(message)
    const replies = await Promise.all(
      (batch ? message : [message]).filter((item) => item.id !== undefined).map(async (item) => {
        const result = await answer(item)
        return result === undefined
          ? { jsonrpc: '2.0', id: item.id, error: { code: -32601, message: 'Method not found' } }
          : { jsonrpc: '2.0', id: item.id, result }
      }),
    )
    if (!replies.length) return response.writeHead(202).end()
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end(JSON.stringify(batch ? replies : replies[0]))
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return {
    ...state,
    state,
    url: `http://127.0.0.1:${server.address().port}/mcp`,
    close: () => new Promise((resolve) => server.close(resolve)),
  }
}
