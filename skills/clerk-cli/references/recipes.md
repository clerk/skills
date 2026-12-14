# Clerk CLI - Recipes

Copy-pasteable patterns for common tasks. Treat these as starting points; confirm exact paths and parameters with `clerk api ls <keyword>` and `clerk <command> --help`, since the Clerk API evolves.

## Discovery first

```sh
clerk api ls                  # everything Backend API exposes
clerk api ls users            # filter by keyword
clerk api ls --platform       # Platform API (account-level)
clerk api ls /users           # body fields for exact /users matches
clerk api ls /platform/applications --platform
```

Copy the catalog route literally, including placeholders (quote paths such as `'/users/{user_id}'`). The filter can still list related endpoints; only an exact path gets the selected content type and top-level fields (item fields for arrays). Read them before building a `-d` payload instead of learning the fields from a failed call.

The bundled catalog is cached locally for 1 hour. There is no force-refresh flag - once the TTL expires the next `clerk api ls` re-fetches automatically; on fetch failure the CLI falls back to the stale cache and prints a warning.

## Users

```sh
# List users (preferred; curated flags). --limit defaults to 100 (max 250).
# JSON output is `{ data: [...], hasMore }` so callers can paginate without /users/count.
clerk users list
clerk users list --limit 50 --offset 0 --order-by -created_at

# Count users (no curated subcommand; use the raw API)
clerk api /users/count

# Fetch a user (no curated subcommand; use the raw API)
clerk api /users/user_abc123

# Search by email
clerk users list --email-address alice@example.com

# Open a user's profile in the dashboard
clerk users open user_abc123
clerk users open user_abc123 --print     # print the URL instead of opening

# Create a user (preferred; curated flags)
clerk users create \
  --email alice@example.com \
  --password 'SuperSecret123!' \
  --first-name Alice \
  --last-name Doe \
  --yes

# Equivalent raw BAPI call. Use only when curated flags don't cover a field.
clerk api /users -d '{
  "email_address": ["alice@example.com"],
  "password": "SuperSecret123!",
  "first_name": "Alice",
  "last_name": "Doe"
}'

# Update (PATCH merges)
clerk api /users/user_abc123 -X PATCH -d '{"first_name":"Alicia"}'

# Ban / unban
clerk api /users/user_abc123/ban -X POST
clerk api /users/user_abc123/unban -X POST

# Lock / unlock
clerk api /users/user_abc123/lock -X POST
clerk api /users/user_abc123/unlock -X POST

# Delete (PREVIEW FIRST)
clerk api /users/user_abc123 -X DELETE --dry-run
clerk api /users/user_abc123 -X DELETE --yes
```

### Test users (development only)

For test accounts you need to sign into without real email or SMS delivery, Clerk provides two magic patterns that both verify with the fixed OTP `424242`. Use them on development instances; production rejects them.

**By email.** Any address with the `+clerk_test` subaddress is recognized as a test email. The domain portion is arbitrary.

```sh
# Create a test user with a test email (dev instance)
# `skip_password_checks` isn't a curated flag, so pass the body via `-d`.
clerk users create -d '{
  "email_address": ["demo+clerk_test@example.com"],
  "password": "TestPass123!",
  "skip_password_checks": true
}' --yes
```

**By phone.** Any US fictional phone number in the `+1 (XXX) 555-0100` through `+1 (XXX) 555-0199` range is recognized as a test phone. Pass the E.164 form.

```sh
# Create a test user with a test phone (dev instance)
clerk users create -d '{
  "phone_number": ["+12015550100"],
  "password": "TestPass123!",
  "skip_password_checks": true
}' --yes
```

When signing in as either user in a browser or Playwright, enter `424242` at the OTP prompt.

These patterns only apply to development instances. In production, Device Trust blocks sign-in regardless of suffix or number, and using real-looking test addresses is highly discouraged. Test addresses and numbers do not count against the dev-instance monthly caps (20 SMS, 100 emails). See [Clerk's test emails and phones reference](https://clerk.com/docs/guides/development/testing/test-emails-and-phones) for the full contract.

## Organizations

```sh
# List
clerk api /organizations
clerk api '/organizations?limit=20&query=acme'

# Fetch
clerk api /organizations/org_abc123

# Create
clerk api /organizations -d '{"name":"Acme","created_by":"user_abc123"}'

# Update
clerk api /organizations/org_abc123 -X PATCH -d '{"name":"Acme Inc."}'

# Members
clerk api /organizations/org_abc123/memberships
clerk api /organizations/org_abc123/memberships -d '{"user_id":"user_xyz","role":"org:member"}'
clerk api /organizations/org_abc123/memberships/user_xyz -X PATCH -d '{"role":"org:admin"}'
clerk api /organizations/org_abc123/memberships/user_xyz -X DELETE --dry-run

# Invitations
clerk api /organizations/org_abc123/invitations -d '{"email_address":"new@acme.com","role":"org:member"}'
```

If organization endpoints return `organization_not_enabled_in_instance`, enable the feature first with the dedicated toggle:

```sh
# Inspect org settings
clerk api /instance/organization_settings

# Preview, then enable organizations for this instance
clerk enable orgs --dry-run
clerk enable orgs --yes
```

For org settings the toggle flags don't cover, fall back to `clerk config patch --json '{"organization_settings":{...}}'`. Deeper org workflows (roles, memberships, components) live in the `clerk-orgs` skill.

## Sessions

```sh
# List active sessions for a user
clerk api '/sessions?user_id=user_abc123&status=active'

# Revoke a session
clerk api /sessions/sess_abc123/revoke -X POST
```

## Impersonation (sign in as a user)

Impersonation goes through `clerk impersonate` (alias `imp`): it creates an actor token stamped `cli:<your-email>` so every impersonation session is traceable. Requires `clerk auth login`.

```sh
# Print the sign-in URL for a user (agent-safe: no browser, no prompt)
clerk imp user_abc123 --print

# Resolve by exact email instead of user ID
clerk imp alice@example.com --print

# Short-lived token, no confirmation prompt
clerk imp user_abc123 --yes --expires-in 900

# Revoke a pending actor token (the id is printed at creation - capture it then)
clerk imp revoke act_abc123
```

To mint a one-time **sign-in token** instead - for building custom token sign-in flows, signing in _as_ the user with no actor audit trail - use the raw API:

```sh
clerk api /sign_in_tokens -d '{"user_id":"user_abc123"}'
```

## Invitations (top-level, not org-scoped)

```sh
clerk api /invitations
clerk api /invitations -d '{"email_address":"new@example.com","redirect_url":"https://example.com/welcome"}'
clerk api /invitations/inv_abc123/revoke -X POST
```

## JWT templates

```sh
clerk api /jwt_templates
clerk api /jwt_templates/jtmp_abc123
clerk api /jwt_templates -d '{
  "name": "supabase",
  "claims": {"aud": "authenticated", "role": "authenticated"},
  "lifetime": 60
}'
```

## Webhooks (local testing)

`listen` talks only to the Svix relay and `verify` is pure local HMAC - neither needs auth or a linked project.

```sh
# 1. Mint a token and open a pinned tunnel that forwards deliveries to your handler.
#    The command prints a relay inbox URL (https://webhooks.clerk.com/in/c_.../).
clerk webhooks listen --token "$(clerk webhooks token)" --forward-to http://localhost:3000/api/webhooks

# 2. Add that relay URL as a webhook endpoint in the Clerk Dashboard.
#    Real events now stream to your terminal and forward to your local handler.
#    svix-* headers are preserved, so verifyWebhook() in your handler still
#    verifies against that endpoint's signing secret.

# 3. Capture events for replay/verification (agent mode emits NDJSON automatically)
clerk webhooks listen --forward-to http://localhost:3000/api/webhooks --json > events.ndjson

# 4. Verify a saved delivery offline against the endpoint's signing secret
clerk webhooks verify --secret whsec_... --delivery @event.json
```

Pin the token (`--token`) whenever you want the inbox URL to survive across machines and restarts - otherwise the relay URL can change and the Dashboard endpoint needs re-pointing.

## Application Logs

`clerk logs` reads the instance's [Application Logs](https://clerk.com/docs/guides/dashboard/logs/application-logs): sign-ins, sign-ups, user and session changes, and the other events Clerk records. Reach for it before guessing from code when a user can't sign in, a sign-up stalls, or something changed and nobody knows why. Any instance secret key can read its logs; target another app or production with `--app <id> --instance prod`.

Logs go back only as far as the plan's log retention. When a search reaches that limit, `cursor.retention_limit_reached` is `true` and `cursor.retention_days` says how far back results go, so an empty result there doesn't prove the event never happened.

### Discover event types and payload fields

Event type names and payload paths vary by instance (`sms.*` and `email.*` types appear only once enabled). Don't guess them; read them once and save the result:

```sh
# Every event type with its payload fields, in one call
clerk logs schema --json > /tmp/log-types.json
jq -r '.data[] | "\(.event_type)\t\(.description)"' /tmp/log-types.json

# The payload fields of one type, a wildcard, or a family
clerk logs schema sign_in.completed --json
clerk logs schema 'sign_in.*' --json      # only the fields every sign_in type shares
```

Each `fields[]` entry has a `path`, a `type`, `optional`, and an `enum` list for enum-backed fields. Those paths are what `--payload-filter` and `--fields` take.

### Why did a user's sign-in fail?

```sh
# 1. Find the user's recent sign-in flows. --identifier is an exact email, phone,
#    username, or web3 wallet; use --user user_... instead when you have the ID.
clerk logs --grouped --group-type sign_in --identifier alice@example.com --since 7d --json > /tmp/sign-ins.json
jq '.data[] | select(.object == "log_group") | {group_id, status, started_at, event_count, has_more_events}' /tmp/sign-ins.json

# 2. Read every event of the flow that went wrong, oldest first
clerk logs get sia_abc123 --json > /tmp/sign-in.json
jq '.data[] | {type, event_time, actor, subject, payload}' /tmp/sign-in.json
```

The event types in step 2 tell the story of the attempt; look up the fields of any type you don't recognize with `clerk logs schema <type>`. For a sign-up, use `--group-type sign_up` and the `sua_...` ID. Without `--grouped`, `clerk logs --identifier alice@example.com --since 7d` lists the same events flat, newest first, including those outside any flow. If nothing comes back, widen `--since`, check that you're on the right instance (`--instance prod`), and check `cursor.retention_limit_reached`.

### Find failed or unfinished flows

```sh
# Flows that concluded as failed in the last hour
clerk logs --grouped --status failed --since 1h --json > /tmp/failed.json
jq '.data[] | {group_id, group_type, status, subject}' /tmp/failed.json

# All recent flows, including ones that never concluded
clerk logs --grouped --since 1h --json > /tmp/flows.json
jq '.data[] | select(.object == "log_group" and .status == null) | {group_id, group_type, subject, event_count}' /tmp/flows.json
```

`--status` only matches a flow that concluded. A user who gave up midway leaves a flow with `status: null`, which neither `--status completed` nor `--status failed` returns, so when `--status failed` finds nothing, list the flows without `--status` and look at the ones with no status. `--group-type` and `--status` are repeatable, and both drop the logs that belong to no flow. With `--grouped`, `--limit` counts flows (up to 100), and the time range picks flows by when they started.

### Filter on a payload field

```sh
# 1. Find the payload path
clerk logs schema user.created --json | jq -r '.fields[].path'

# 2. Filter on it. --payload-filter is repeatable and needs --type.
clerk logs --type user.created --payload-filter user_id=user_abc123 --since 1h --json
clerk logs --type sms.failed --payload-filter phone_number=+15555550100 --since 1d --json

# Return only some payload fields per log (also needs --type)
clerk logs --type user.created --fields email_address,username --since 1d --json
```

The API checks that the path exists for the type; a path it rejects fails with an error that lists the allowed paths. By default a log must match every filter; `--match any` keeps logs that match at least one of the string and payload filters.

### Read the rest of a flow

A `--grouped` item carries only a flow's first events. When it has `has_more_events: true`, continue from its `events_cursor`, passing the same event filters you used for the list, since the cursor doesn't carry them:

```sh
jq -r '.data[] | select(.has_more_events) | "\(.group_id) \(.events_cursor)"' /tmp/flows.json
clerk logs get sia_abc123 --cursor <events_cursor> --json
```

`clerk logs get` pages forward with `cursor.next` the same way, until it is `null`.

### Page through a long search

```sh
clerk logs --type 'sign_in.*' --since 7d --limit 500 --json > /tmp/logs-0.json
jq -r '.cursor.next' /tmp/logs-0.json                 # null when there are no more
clerk logs --type 'sign_in.*' --since 7d --limit 500 --cursor <cursor.next> --json > /tmp/logs-1.json
```

Pass the same filters and time range with each `--cursor`. A grouped cursor and a flat cursor aren't interchangeable.

### Watch new logs as they happen

```sh
# Long-running: start it in the background, reproduce the problem, then read the file.
# Output is NDJSON, one log object per line, with no { data, cursor } envelope.
# stderr keeps the retry warnings, so you can tell whether the follow is still healthy.
clerk logs --follow --type 'sign_in.*' --json > /tmp/live.ndjson 2> /tmp/live.err &
FOLLOW_PID=$!
# ...reproduce the problem, then:
jq -c '{type, event_time, subject}' /tmp/live.ndjson
kill $FOLLOW_PID
```

`--follow` first prints the newest `--limit` logs (honoring `--since`/`--from` and every filter), then polls every `--interval` (default `2s`) and prints new logs oldest first. It's for live debugging, not export: a log that reaches the API more than 10 seconds after a newer one was printed may be missed (after a quiet stretch, more than 5 minutes late), so an event missing from the stream doesn't prove it never happened; re-check with a `clerk logs` search over the same range, and use [log drains](https://clerk.com/docs/guides/dashboard/logs/application-logs#export-logs) to export or sync logs. Stop a background follow with `kill`; in a terminal, Ctrl-C exits `130`. It can't be combined with `--to`, `--cursor`, or `--grouped`.

## Instance configuration

Prefer the dedicated `config` commands over raw `api` calls - they handle confirmation, dry-run, and formatting.

```sh
# Pull the current dev config
clerk config pull
clerk config pull --output config.dev.json

# Pull production
clerk config pull --instance prod --output config.prod.json

# Look at the schema to know what's available
clerk config schema --keys session sign_in social

# PATCH: surgical updates
clerk config patch --json '{"session":{"lifetime":3600}}' --dry-run
clerk config patch --json '{"session":{"lifetime":3600}}' --yes

# PUT: replace everything (destructive - always --dry-run first)
clerk config put --file config.prod.json --dry-run
clerk config put --file config.prod.json --instance prod --yes
```

## Environment variables

```sh
# Pull dev keys into .env.local (auto-detects framework and key names)
clerk env pull

# Target a specific file
clerk env pull --file .env
```

`env pull` merges into the existing file: existing Clerk keys are updated in place; new ones are appended under a `# Clerk` header; everything else is preserved.

To copy production keys to the host, follow [Copy the production keys to the host](agent-mode.md#copy-the-production-keys-to-the-host). Don't pull them into a local env file: that writes over the development keys.

## Applications (Platform API)

```sh
# List your apps
clerk apps list
clerk apps list --json

# Fetch one (raw API)
clerk api /v1/platform/applications/app_abc123 --platform
```

## Your own MCP server

`clerk agents mcp` makes Clerk the OAuth authorization server of an MCP server you build. It is unrelated to `clerk mcp`, which connects AI editors to Clerk's hosted MCP server. It needs a claimed app. The `setup_prompt` it returns names the `@clerk/mcp-tools` exports to use for the server's framework, or how to verify tokens with `@clerk/backend` on other servers. Follow it as written instead of picking exports yourself; they change between `@clerk/mcp-tools` releases. When implementing the returned `setup_prompt` with `@clerk/mcp-tools`, use [clerk-mcp-server](../../clerk-mcp-server/SKILL.md) for framework-specific handler and verification examples.

Confirm the target app and instance before registering. Get the user's approval before running `configure` on production: it can register or mark an OAuth resource and change instance-wide OAuth settings. `check` is read-only.

```sh
# 1. Register the server's public https URL on the development instance.
clerk agents mcp configure https://mcp.example.com/mcp --instance dev

# 2. Implement the returned setup_prompt and test the handler before deploying.

# 3. Verify the registration and metadata. Exits 1 with mcp_check_failed after printing when any check fails.
clerk agents mcp check https://mcp.example.com/mcp --instance dev
```

What `configure` changes:

- It registers the URL as an OAuth resource marked as an MCP server, or marks a legacy Dashboard registration of that URL. Rerunning it on a registered URL changes nothing; `configuration.status` is `created`, `marked`, or `unchanged`.
- If there is no other marked or legacy MCP server, `configure` first enables the audience claim (`aud_claim_enabled`) and client ID metadata documents (`client_id_metadata_documents_advertised`) if needed. Marking the sole legacy registration qualifies. A later server leaves OAuth settings alone; any setting that still blocks MCP clients is listed in `blockers` and has to be changed in the Dashboard.
- It never changes dynamic client registration, PKCE, or consent. The OAuth settings are patched before the resource is registered or marked; if that write fails, the settings change may already have landed. Inspect the same instance's OAuth settings before reporting or retrying.

The output names the `issuer`, the `audience` (the URL as registered), and the `protected_resource_metadata_url` the server must answer. Implement the CLI's returned `setup_prompt` using its issuer, audience, and metadata URL. Test that an unauthenticated MCP request gets `401` with a Bearer `resource_metadata` challenge, a wrong-audience token is rejected, and a valid token for this resource reaches the handler. Deploy, then run `check` to verify the registration, settings, and metadata; it does not exercise the handler.

What `check` verifies, without changing anything:

| Check | Passes when |
| --- | --- |
| `resource_registered` | The URL is an OAuth resource marked as an MCP server. A legacy Dashboard registration fails, and the message says to run `configure` on it. |
| `aud_claim_enabled` | Access tokens carry an audience claim. |
| `client_registration` | MCP clients can register: client ID metadata documents or dynamic client registration is on. |
| `protected_resource_metadata` | An unauthenticated `GET` of the metadata URL answers `200` with a JSON object whose `resource` is identical to the registered URL and whose `authorization_servers` lists the issuer. |

Pass the URL unless you want the sole marked server, or the sole legacy registration when none is marked. `check` may send one unauthenticated metadata `GET`; it sends no MCP request. Each failing check adds a deduplicated entry to `next_steps`. Error codes and the JSON shape are in [agent-mode.md](agent-mode.md#register-and-check-your-own-mcp-server).

## Scripting patterns

### Save large responses to a file before reading them

`users list`, `apps list`, `config pull`, and most `clerk api` GETs can return responses ranging from kilobytes to megabytes. Reading the full payload into an LLM-driven session burns context for no benefit. Persist the response, then query just the slice you need:

```sh
# Persist once, query as many times as you need.
clerk users list --json --limit 250 > /tmp/users.json

jq '.data | length'                   /tmp/users.json   # count rows on the page
jq '.hasMore'                         /tmp/users.json   # any more pages?
jq '.data[0] | keys'                  /tmp/users.json   # learn the shape of one record
jq '.data[] | {id, email_addresses}'  /tmp/users.json   # project to relevant fields only
```

If `jq` is not on `PATH`, fall back to Python or Node, which most environments have:

```sh
python3 -c 'import json; d=json.load(open("/tmp/users.json")); print(len(d["data"]), d["hasMore"])'
node    -e 'const d=require("/tmp/users.json"); console.log(d.data.length, d.hasMore)'
```

Only `cat`/`head` the file when you genuinely need the raw structure for one-off debugging.

### Pipe to `jq`

For small responses (or one-shot lookups), inline piping to `jq` is fine:

```sh
# Get a list of user IDs from the current page (the page envelope is `{ data, hasMore }`)
clerk users list --json | jq -r '.data[] | .id'

# Count banned users on the current page
clerk users list --json | jq '[.data[] | select(.banned)] | length'

# Walk every page until hasMore is false. Save each page to its own file so you
# can inspect them independently without re-fetching.
offset=0
while :; do
  page="/tmp/users-${offset}.json"
  clerk users list --json --limit 250 --offset "$offset" > "$page"
  jq -r '.data[] | .id' "$page"
  [ "$(jq -r '.hasMore' "$page")" = "true" ] || break
  offset=$((offset + 250))
done
```

### Read body from stdin

```sh
echo '{"first_name":"Bob"}' | clerk api /users/user_abc123 -X PATCH
jq -n '{email_address:["c@d.co"]}' | clerk api /users
```

### Loop safely

```sh
# Always --dry-run first across the whole set. `users list` paginates;
# bump --limit (max 250) and walk pages with --offset until .hasMore is false.
for id in $(clerk users list --json --limit 250 | jq -r '.data[] | .id'); do
  clerk api /users/$id -X PATCH -d '{"public_metadata":{"migrated":true}}' --dry-run
done
# Re-run without --dry-run once the previews look right
```

### Target multiple instances

```sh
# Copy config from dev to staging for review
clerk config pull --instance dev --output /tmp/dev-config.json
clerk config patch --instance ins_staging --file /tmp/dev-config.json --dry-run
```

## When in doubt

```sh
clerk api ls <keyword>        # find the right endpoint
clerk <command> --help        # authoritative flag list
clerk doctor --json           # health check
```
