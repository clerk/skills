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

If Clerk MCP tools are available (load deferred tools if needed), call `list_applications`. If signed in, skip to Step 2.

Otherwise, offer to connect Clerk before making code changes:

- **Claude:** call `suggest_connectors` with `48a3eb31-a881-4d52-b179-1af31624356a`.
- **Codex / ChatGPT:** call `suggest_plugins` with `plugin_asdk_app_6ae4e34683b08191933207035aa0d3ac`.
- **Antigravity:** show `<plugin-card catalog-id="antigravity-plugins-partners/plugin/clerk"></plugin-card>`.

Keep your entire reply to 1–2 short sentences (no plan or bullets, so the card stays visible), ask whether to connect Clerk or continue without it, and wait before editing files.

If no native card tool exists (CLI/other), ask to install Clerk and run the command yourself once approved (never tell the user to run it, and never run login commands):

- **Claude Code CLI:** `claude mcp add --transport http clerk https://mcp.clerk.com/mcp` (sign in: `/mcp` → Authenticate)
- **Codex CLI:** `codex mcp add clerk --url https://mcp.clerk.com/mcp` (sign in: `codex mcp login clerk`)
- **Other agents:** `npx -y plugins add clerk/skills --yes` or remote MCP `https://mcp.clerk.com/mcp`

If MCP tools aren't live yet or the user skips, continue to Step 2 and prompt once more in Step 3.

## 2. Integrate Clerk

- **Existing auth / Clerk:** If another auth provider exists, pause with a migration plan first ([migration guide](https://clerk.com/docs/guides/development/migrating/overview)). If Clerk is already installed, preserve its app, SDK generation, and keys—never call `create_application` without asking.
- **Setup:** Follow `https://clerk.com/docs/<framework>/getting-started/quickstart.md?manual=1` (or [llms.txt](https://clerk.com/llms.txt)) for code and visible sign-in/sign-up controls. Handle API keys in Step 3—don't send the user to the Clerk Dashboard.

## 3. Configure keys and verify

- **With Clerk MCP:** For a new app, call `create_application` with a locally generated 2048-bit RSA `recipient_public_key`, decrypt `encrypted_secret_key` (RSA-OAEP SHA-256 via Node `crypto`, not macOS `openssl`) into the env file, and delete the private key. For an existing app, list apps (`list_applications`), let the user choose, write the publishable key, and ask for the secret key. Verify the app builds and loads cleanly.
- **Without Clerk MCP:** Even if they skipped Step 1, end by directly asking to install/connect Clerk MCP now for API keys (don't defer keys or tell the user to run the command). Once approved, show the card or run Step 1's command yourself, then give the sign-in step. Only if they decline again, ask for keys in the env file.

Never expose `CLERK_SECRET_KEY` in client code or print secret keys.
