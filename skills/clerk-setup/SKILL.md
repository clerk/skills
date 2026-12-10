---
name: clerk-setup
description: Set up Clerk authentication in any project with the Clerk plugin, the Clerk MCP server, and official framework quickstarts. Use when adding Clerk, initializing Clerk, scaffolding a new app with Clerk, or migrating an existing authentication system to Clerk.
license: MIT
allowed-tools: WebFetch
compatibility: Requires Node.js 20.9.0 or later for current Clerk SDKs. The Clerk MCP server requires a Clerk account.
metadata:
  author: clerk
  version: 3.0.0
---

# Set up Clerk

The Clerk MCP server is the preferred way for agents to work with Clerk. Use it for anything in the user's Clerk account, such as creating an application, getting its keys, changing settings, or going to production. It returns secret keys only for applications it creates, so for an existing application, have the user copy the secret key from the [API keys page](https://dashboard.clerk.com/~/api-keys) into the project's environment file.

Check for Clerk's MCP server and Skills first. The Clerk plugin bundles the [Clerk MCP server](https://mcp.clerk.com/mcp) with Clerk's skills.

## Before you start

Show the user this checklist and wait for a yes:

```
Here's what I'll do to get you set up with Clerk.

1. Add the Clerk plugin for the coding agents on this machine, if Clerk's MCP server isn't installed yet.
2. Set up Clerk in this project, or scaffold a new app if this directory is empty.
3. Start your app with Clerk installed.

Shall I proceed?
```

## Install the Clerk plugin

Check this agent's MCP servers and installed plugins, or ask the user to check. If Clerk's MCP server and Skills are installed in this agent, skip installation. If the MCP server needs sign-in, run this agent's login command below, or guide authentication in its MCP settings.

If they're absent, the user's yes to the checklist approves adding the Clerk plugin. Show Clerk's native plugin or connector card when this agent has a suggestion tool. Pass Clerk's ID directly; a name search can miss it:

- **ChatGPT and Codex:** `plugin_asdk_app_6ae4e34683b08191933207035aa0d3ac`
- **Claude:** connector `48a3eb31-a881-4d52-b179-1af31624356a`

Wait for the user to finish the card and verify what it installed. If you have no card tool, or it rejects the ID, run this agent's commands after the user agrees to the checklist.

Claude Code:

```bash
claude mcp add --transport http clerk https://mcp.clerk.com/mcp
claude mcp login clerk
```

Codex:

```bash
codex plugin marketplace add clerk/skills
codex plugin add clerk@clerk
codex mcp login clerk
```

Other agents:

```bash
npx -y plugins add clerk/skills --yes
```

The `npx` command installs the Clerk plugin into every detected coding agent. The agent may need a reload or restart to load the MCP server. Sign-in may follow in a browser or the agent's MCP settings.

If this agent doesn't have the Clerk MCP tools yet, finish the code changes first, then ask the user to restart this agent and sign in. Until then, on supported frameworks (Next.js, React Router, Astro, Nuxt, and TanStack Start), accountless setup writes temporary development keys so the app runs. Unsupported frameworks need real API keys. After the restart, create the application and its keys with the MCP server.

The user can also add Clerk from the [Claude directory](https://claude.com/marketplace/connectors/clerk) or the [Codex plugin directory](https://chatgpt.com/codex/plugins/plugin_asdk_app_6ae4e34683b08191933207035aa0d3ac). For an agent these commands don't support, the user can add the [Clerk MCP server](https://mcp.clerk.com/mcp) as a remote MCP server.

## Existing projects

If the project uses another auth provider, get the user's approval before changing or removing it, and plan the move with the [migration guide](https://clerk.com/docs/guides/development/migrating/overview).

If the project already uses Clerk, keep its Clerk application and SDK version, and add only what's missing.

## Add Clerk

Follow the quickstart for the project's framework. In an empty directory, ask which framework to use, defaulting to Next.js.

- [Next.js](https://clerk.com/docs/nextjs/getting-started/quickstart.md?manual=1)
- [React](https://clerk.com/docs/react/getting-started/quickstart.md?manual=1)
- [React Router](https://clerk.com/docs/react-router/getting-started/quickstart.md?manual=1)
- [Nuxt](https://clerk.com/docs/nuxt/getting-started/quickstart.md?manual=1)
- [TanStack Start](https://clerk.com/docs/tanstack-react-start/getting-started/quickstart.md?manual=1)
- [Astro](https://clerk.com/docs/astro/getting-started/quickstart.md?manual=1)
- [Vue](https://clerk.com/docs/vue/getting-started/quickstart.md?manual=1)
- [JavaScript or Vite](https://clerk.com/docs/js-frontend/getting-started/quickstart.md?manual=1)
- [Expo](https://clerk.com/docs/expo/getting-started/quickstart.md?manual=1)
- [Express](https://clerk.com/docs/expressjs/getting-started/quickstart.md?manual=1)
- [Fastify](https://clerk.com/docs/fastify/getting-started/quickstart.md?manual=1)
- [iOS](https://clerk.com/docs/ios/getting-started/quickstart.md?manual=1)
- [Android](https://clerk.com/docs/android/getting-started/quickstart.md?manual=1)
- [Chrome extension](https://clerk.com/docs/chrome-extension/getting-started/quickstart.md?manual=1)

For anything else, use [Clerk's llms.txt](https://clerk.com/llms.txt).

In a web app, add sign-in, sign-up, and user controls to the existing layout or navigation. Then start the app and check that they render.

Never expose `CLERK_SECRET_KEY` in client code, and don't read or print existing environment files.

## After setup

Have the user sign up as the first user. Then ask how people should sign in (email, phone, username, or social providers), and offer [Organizations](https://clerk.com/docs/guides/organizations/overview) for teams.
