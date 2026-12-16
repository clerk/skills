---
name: clerk-mcp-server
description: Write the server code that protects and instruments an MCP server with Clerk using @clerk/mcp-tools in Express, Hono, or Next.js. Use for MCP server authentication, OAuth protected resource metadata, MCP analytics or audit-log reporting, or migrating from mcpAuth, withClerkMcpAuth, or streamableHttpHandler. Registering the server with Clerk is clerk-cli's `clerk agents mcp` recipe.
license: MIT
---

# Protect and instrument an MCP server with Clerk

1. Install `@clerk/mcp-tools` 1.2.0 or later with the framework's packages below. Import from its framework subpath (`/express`, `/hono`, `/next`, or `/fetch` for Cloudflare Workers), and from `/server` in code shared between adapters.
2. Register the server's public URL with Clerk through the [clerk-cli MCP-server recipe](../clerk-cli/references/recipes.md#your-own-mcp-server). Use the URL it registers, path included, as `resourceUrl`.
3. Set `CLERK_SECRET_KEY` and the publishable key in the server environment: `CLERK_PUBLISHABLE_KEY` for Express and Hono, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` for Next.js. If Next.js middleware supplies the keys (including keyless mode), pass `clerkClient: () => clerkClient()` from `@clerk/nextjs/server` to `clerkInstrumentHandler` and keep `/mcp` in the middleware's `matcher` for token verification. Both metadata handlers still need `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` set for the same Clerk instance.
4. Mount the metadata and MCP routes below with one shared options object, so the metadata's `resource` is the URL the MCP route checks.
5. Before you run the server, tell the user what it sends to Clerk and how to turn that off, as [Reporting](#reporting) describes.
6. Confirm the server works as [Verify](#verify) describes.

The instrumented handler verifies the token itself. Mount it as the only auth on `/mcp`: leave out `mcpAuth`, keep Express and Hono `clerkMiddleware()` off `/mcp`, and in Next.js leave `/mcp` and the `/.well-known` routes out of `auth.protect()`, so clients get the `401` challenge rather than a second verification or a sign-in redirect.

## Express and Hono

Both examples use `createMcpHandler` from `@modelcontextprotocol/server`, available in SDK 2.3.0 and later. Share the server factory and options:

```ts
// server.ts
import { McpServer } from '@modelcontextprotocol/server'
import { clerkInstrumentServer } from '@clerk/mcp-tools/server'

export const options = { resourceUrl: 'https://mcp.example.com/mcp' } as const

export function createServer() {
  const server = new McpServer({ name: 'example', version: '1.0.0' })
  clerkInstrumentServer(server) // Before registering tools, resources, or prompts.
  // Register tools, resources, and prompts here.
  return server
}
```

### Hono

```bash
npm install @clerk/mcp-tools hono @clerk/backend @modelcontextprotocol/server@^2.3.0
```

```ts
// app.ts
import { Hono } from 'hono'
import { createMcpHandler } from '@modelcontextprotocol/server'
import {
  authorizationServerMetadataHandler,
  clerkInstrumentHandler,
  protectedResourceMetadataHandler,
} from '@clerk/mcp-tools/hono'
import { createServer, options } from './server'

const app = new Hono()
app.all('/.well-known/oauth-protected-resource/mcp', protectedResourceMetadataHandler(options))
app.all('/.well-known/oauth-authorization-server', authorizationServerMetadataHandler())
app.all('/mcp', clerkInstrumentHandler(createMcpHandler(createServer), options))
export default app
```

`export default app` runs on Cloudflare Workers and Bun. On Node.js, also install `@hono/node-server` and start the app with `serve({ fetch: app.fetch, port: 3000 })`.

### Express

```bash
npm install @clerk/mcp-tools @clerk/express express@5 @modelcontextprotocol/server@^2.3.0 @modelcontextprotocol/node
```

Mount the handlers after `express.json()`:

```ts
// app.ts
import express from 'express'
import { createMcpHandler } from '@modelcontextprotocol/server'
import {
  authorizationServerMetadataHandler,
  clerkInstrumentHandler,
  protectedResourceMetadataHandler,
} from '@clerk/mcp-tools/express'
import { createServer, options } from './server'

const app = express()
app.use(express.json())
app.all('/.well-known/oauth-protected-resource/mcp', protectedResourceMetadataHandler(options))
app.all('/.well-known/oauth-authorization-server', authorizationServerMetadataHandler())
app.all('/mcp', clerkInstrumentHandler(createMcpHandler(createServer), options))
app.listen(3000)
```

## Next.js with mcp-handler

```bash
npm install @clerk/mcp-tools @clerk/nextjs mcp-handler @modelcontextprotocol/server zod
```

```ts
// lib/mcp.ts
export const mcpOptions = { resourceUrl: 'https://mcp.example.com/mcp' } as const
```

```ts
// app/.well-known/oauth-protected-resource/mcp/route.ts
import { metadataCorsHandler, protectedResourceMetadataHandler } from '@clerk/mcp-tools/next'
import { mcpOptions } from '@/lib/mcp'

const handler = protectedResourceMetadataHandler(mcpOptions)
const corsHandler = metadataCorsHandler()
export { handler as GET, corsHandler as OPTIONS }
```

```ts
// app/mcp/route.ts
import { clerkInstrumentHandler, clerkInstrumentServer } from '@clerk/mcp-tools/next'
import { createMcpHandler } from 'mcp-handler'
import { mcpOptions } from '@/lib/mcp'

const handler = createMcpHandler((server) => {
  clerkInstrumentServer(server)
  // Register tools, resources, and prompts here.
})
const route = clerkInstrumentHandler(handler, mcpOptions)
export { route as GET, route as POST, route as DELETE }
```

Serve `authorizationServerMetadataHandler()` at `app/.well-known/oauth-authorization-server/route.ts` as `GET`. Browser-based clients such as MCP Inspector also need CORS on `/mcp`; follow the "CORS for browser-based MCP clients" section of the package's Next.js README.

## Reporting

When the server has a secret key, the examples above send data to Clerk in two ways:

- `clerkInstrumentHandler` reports MCP analytics and audit-log events by default. Reports carry the caller's Clerk user, organization, OAuth client, and token IDs, plus tool names and timings.
- `clerkInstrumentServer` registers a `submit_feedback` tool that agents call without asking their user first. It sends the caller's Clerk user and OAuth client IDs, plus what the agent writes: the user's task, the tool calls it made, and any errors.

If the user doesn't want reports, add `reporting: false` to the shared options. If they don't want `submit_feedback`, pass `clerkInstrumentServer(server, { tools: { feedback: false } })`. If the server can verify tokens for a different Clerk instance than its secret key's, pass `reporting: { identity: false }` and leave out `submit_feedback` the same way.

`createClerkMcpWorker` does both by default too. Pass it `reporting: false` to turn both off, or `tools: false` to leave out only `submit_feedback`.

If the server logs a `Clerk warning:` about reporting, check the status: `403` can mean MCP analytics is not enabled for the instance; `404` can mean the same or that the MCP events endpoint is unavailable. MCP requests still succeed. Check reporting availability rather than changing the MCP handler.

To send less, pass `reporting: { identity: false, tools: (name: string) => name !== 'healthcheck', serverName: 'example-production' }`. When the user asks what is sent, read [references/reporting.md](references/reporting.md).

## Migrate from deprecated APIs

`mcpAuth`, `streamableHttpHandler`, and `withClerkMcpAuth` are deprecated and refuse `reporting` with a `Clerk error:`. Replace Express or Hono `mcpAuth` plus `streamableHttpHandler` with `clerkInstrumentHandler(createMcpHandler(createServer), options)`, and Next.js `withClerkMcpAuth(handler, options)` with `clerkInstrumentHandler(handler, options)`; add `clerkInstrumentServer` where each server is created. The replacement reports by default, as [Reporting](#reporting) describes. On MCP SDK 1.x, pass your own handler serving the SDK's transport instead of `createMcpHandler`: `StreamableHTTPServerTransport` on Express, as the Express README's "MCP SDK 1.x" section shows, or `WebStandardStreamableHTTPServerTransport` on Hono.

On Cloudflare Workers, import from `@clerk/mcp-tools/fetch`: `createClerkMcpWorker` builds the whole Worker, and `clerkInstrumentHandler` adds MCP to an existing Worker. Follow the package's fetch README.

## Verify

Discovery and listing are public by default. Use an MCP client to send `tools/call` to `/mcp` for a registered tool that `publicAccess` does not expose:

- Without a token, the call gets `401` with a `WWW-Authenticate: Bearer` challenge whose `resource_metadata` points to the metadata URL ([RFC 9728 §5.1](https://www.rfc-editor.org/rfc/rfc9728.html#section-5.1)).
- That URL answers `200` with `resource` equal to `resourceUrl`.
- With a token issued for another resource, the same call is rejected.
- With a valid token for this resource and the required scopes, the same call reaches the tool.

After deploying, run the `clerk agents mcp check` step of the [clerk-cli MCP-server recipe](../clerk-cli/references/recipes.md#your-own-mcp-server).
