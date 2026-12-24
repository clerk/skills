import assert from 'node:assert/strict'
import { constants, generateKeyPairSync, privateDecrypt } from 'node:crypto'
import test from 'node:test'

import { newApplication, startFakeMcp } from './fake-mcp.mjs'

const call = async (url, name, args) => {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
  })
  return (await response.json()).result
}

test('returns a new app’s secret key only encrypted, and records the call', async () => {
  const mcp = await startFakeMcp()
  try {
    const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
    const result = await call(mcp.url, 'create_application', {
      name: 'demo',
      recipient_public_key: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
    })
    const app = JSON.parse(result.content[0].text)
    const secret = privateDecrypt(
      { key: privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' },
      Buffer.from(app.instances[0].encrypted_secret_key, 'base64url'),
    ).toString()
    assert.deepEqual(mcp.state.secrets, [secret])
    assert.ok(!result.content[0].text.includes(secret))
    assert.deepEqual(mcp.state.calls.map(({ name, ok }) => [name, ok]), [['create_application', true]])
  } finally {
    await mcp.close()
  }
})

test('lists seeded apps, and fails an unconfirmed production instance', async () => {
  const app = newApplication('existing')
  const mcp = await startFakeMcp({ applications: [app] })
  try {
    const listed = await call(mcp.url, 'list_applications', {})
    assert.equal(JSON.parse(listed.content[0].text).data[0].application_id, app.application_id)
    const refused = await call(mcp.url, 'create_production_instance', {
      application_id: app.application_id,
      domain: 'example.com',
    })
    assert.equal(refused.isError, true)
    assert.equal(app.instances.length, 1)
  } finally {
    await mcp.close()
  }
})
