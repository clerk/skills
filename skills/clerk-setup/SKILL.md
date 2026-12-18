---
name: clerk-setup
description: Add Clerk authentication to an app, scaffold a new project with Clerk, or migrate existing authentication.
license: MIT
allowed-tools: WebFetch
metadata:
  author: clerk
  version: 3.0.0
---

# Set up Clerk

## 1. Connect Clerk MCP first

If Clerk MCP tools exist (load deferred tools if needed), call `list_applications`. If signed in, go to Step 2.

Otherwise, offer to connect Clerk before editing files:

- **Claude:** call `suggest_connectors` with `48a3eb31-a881-4d52-b179-1af31624356a`.
- **Codex / ChatGPT:** call `suggest_plugins` with `plugin_asdk_app_6ae4e34683b08191933207035aa0d3ac`.
- **Antigravity:** show `<plugin-card catalog-id="antigravity-plugins-partners/plugin/clerk"></plugin-card>`.

Reply in 1–2 short sentences (no plan or bullets), ask whether to connect Clerk or continue without it, and wait before editing files.

If no card tool exists (CLI/other), ask to install Clerk and run the command once approved (never tell the user to run it or run login):

- **Claude Code CLI:** `claude mcp add --transport http clerk https://mcp.clerk.com/mcp` (sign in: `/mcp` → Authenticate)
- **Codex CLI:** `codex mcp add clerk --url https://mcp.clerk.com/mcp` (sign in: `codex mcp login clerk`)
- **Antigravity CLI:** `agy mcp add clerk https://mcp.clerk.com/mcp` (sign in: `/mcp` → Authenticate)
- **Other agents:** `npx -y plugins add clerk/skills --yes` or `https://mcp.clerk.com/mcp`

If MCP isn't live or the user skips, go to Step 2 and ask again in Step 3.

## 2. Integrate Clerk

- **Existing auth / Clerk:** If another auth provider exists, pause with a migration plan ([migration guide](https://clerk.com/docs/guides/development/migrating/overview)). If Clerk is installed, keep its app, SDK generation, and keys—never call `create_application` without asking.
- **Setup:** Follow `https://clerk.com/docs/<framework>/getting-started/quickstart.md?manual=1` (or [llms.txt](https://clerk.com/llms.txt)) for code and sign-in/sign-up UI. Handle keys in Step 3—don't mention Clerk Dashboard in chat, `.env.example`, or `README.md`. If you run clerk init, add --no-skills unless the user agreed to skills.

## 3. Configure keys and verify

- **With Clerk MCP:** For a new app, call `create_application` with a 2048-bit RSA `recipient_public_key`, decrypt `encrypted_secret_key` (RSA-OAEP SHA-256 via Node `crypto`, not macOS `openssl`) into the env file, and delete the private key. For an existing app, call `list_applications`, let the user choose, write the publishable key, and ask for the secret key. Verify the build.
- **Without Clerk MCP:** Even if they skipped Step 1, end with a direct question asking to connect Clerk MCP now for API keys (don't close with "when you're ready" or tell the user to run the command). Once approved, show the card or run Step 1's command, then give the sign-in step. Only if they decline again, ask for keys in the env file.

Never expose `CLERK_SECRET_KEY` in client code or print secret keys.
