# Clerk MCP server - Reporting

What `reporting` and `submit_feedback` send to Clerk, for answering "what does this send?" before the user decides. The adapter READMEs in the installed `@clerk/mcp-tools` package have the full detail.

## Delivery

Reports are queued after the response and sent in batches to Clerk's Backend API at `POST /v1/mcp_events`. A reporting failure never delays or fails the MCP request. A call without a token, which `publicAccess` lets through, is not reported.

## Events

- **Tool calls:** the tool name.
- **Client initialization:** `initialize` reports the client name and version and the requested and negotiated protocol versions. On revision 2026-07-28, `server/discover` reports the client and protocol version from `_meta`. A client that skips discovery has no initialization report.
- **List requests:** the method (`tools/list`, `resources/list`, `resources/templates/list`, `prompts/list`, or `tasks/list`) and item count when available.
- **Resource reads:** the matched resource's registered name and, for a template, its URI template; otherwise only the URI scheme, never the requested URI.
- **Prompt gets:** the prompt name and message count when available.
- **Auth failures:** each `401`, `403`, and `421` the handler answers, with the reason, the HTTP status, the verifier's code for a rejected token (never its message), and the JSON-RPC method and tool name of the request's first message, read from a copy of the body after the answer is sent. Only a `403` carries Clerk identity fields. At most 100 a minute are reported per secret key.

Tool calls, resource reads, and prompt gets also report success or error, total duration and (when available) handler duration in milliseconds, and an error code when available. Codes include the tool result's `_meta['clerk.com/error_code']`, `thrown:<ErrorClass>` (never the message), `jsonrpc:<code>`, `not_found` for an unregistered tool, resource, or prompt on `McpServer`, and `cancelled` for a call the client cancels.

## Fields on each report

- **Event:** type, timestamp, and server name when available.
- **MCP protocol version:** from the request's `_meta` on revision 2026-07-28, or from `initialize` on the same server object on earlier revisions. A fresh server object per request cannot carry a negotiated version forward. Auth failures use only the version in the request body's `_meta`.
- **Clerk identity:** user, OAuth client, access-token, and organization IDs, for tokens Clerk verified. A token your own `verifyToken` verified sends none.

No report includes the caller's IP address, `User-Agent`, or MCP session ID. Reports also exclude tool arguments and results, resource contents, prompt arguments, and error text.

## Feedback

`submit_feedback` is separate from `reporting`, and `reporting` options don't change what it sends. Each call sends:

- **What the agent writes:** the kind of problem, the user's task, and what the agent tried and what went wrong, including its tool calls. It can add the impact, the tool's name, the exact error, and a suggestion.
- **Source:** the server's name and version, and the agent's name and version from its client info or `User-Agent`.
- **Clerk identity:** user and OAuth client IDs, for tokens Clerk verified.

## Options

Reporting is on by default. Pass `false` to turn it off, or an options object to send less:

- `identity`: `false` leaves the Clerk identity fields out. Defaults to `true`.
- `tools`: `(toolName) => boolean`. A tool it returns `false` for is not reported, and its auth failures are reported without its name.
- `serverName`: overrides the server's registered name in reports.
- `secretKey`: the secret key of the Clerk instance receiving reports. Defaults to `CLERK_SECRET_KEY`.
- `apiUrl`: the Backend API origin. Defaults to `CLERK_API_URL`, then `https://api.clerk.com`.
- `fetch`: sends the reports. Defaults to the global `fetch`.

Unknown keys and invalid values throw a `Clerk error:` when you create the handler.
