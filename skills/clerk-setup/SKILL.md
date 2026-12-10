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

The Clerk MCP server is the preferred way for agents to work with Clerk. Use it for anything in the user's Clerk account, such as creating an application, getting its keys, changing settings, or going to production. It returns a secret key only for an application it creates, and only encrypted to a key you supply (see "Get the keys").

Check for Clerk's MCP server and Skills first. The Clerk plugin bundles the [Clerk MCP server](https://mcp.clerk.com/mcp) with Clerk's skills.

## Before you start

Show the user this checklist and wait for a yes:

```
Here's what I'll do to get you set up with Clerk.

1. Add the Clerk plugin for the coding agents on this machine, if Clerk's MCP server isn't installed yet.
2. Sign in to Clerk through the MCP server and create an application for this project.
3. Set up Clerk in this project, or scaffold a new app if this directory is empty.
4. Start your app with Clerk installed.

Shall I proceed?
```

## Install the Clerk plugin

Check this agent's MCP servers and installed plugins, or ask the user to check. If Clerk's MCP server and Skills are installed in this agent, skip installation. If the MCP server needs sign-in, have the user sign in as described below.

If they're absent, the user's yes to the checklist approves adding the Clerk plugin. Show Clerk's native plugin or connector card when this agent has a suggestion tool. Pass Clerk's ID directly; a name search can miss it:

- **ChatGPT and Codex:** `plugin_asdk_app_6ae4e34683b08191933207035aa0d3ac`
- **Claude:** connector `48a3eb31-a881-4d52-b179-1af31624356a`

Wait for the user to finish the card and verify what it installed. If you have no card tool, or it rejects the ID, run this agent's commands after the user agrees to the checklist.

Claude Code:

```bash
claude mcp add --transport http clerk https://mcp.clerk.com/mcp
```

Then the user signs in: in Claude Code, they type `/mcp`, choose `clerk`, then **Authenticate**, or run `claude mcp login clerk` in their own terminal.

Codex:

```bash
codex plugin marketplace add clerk/skills
codex plugin add clerk@clerk
```

Then the user runs `codex mcp login clerk` in their own terminal.

Other agents:

```bash
npx -y plugins add clerk/skills --yes
```

The `npx` command installs the Clerk plugin into every detected coding agent. The agent may need a reload or restart to load the MCP server. Sign-in may follow in a browser or the agent's MCP settings.

Run the install commands yourself, but never run a login command: sign-in needs the user's browser and an interactive terminal, so the user does it.

If this agent doesn't have the Clerk MCP tools yet, finish the code changes first, then ask the user to restart this agent and sign in. If they can't or don't want to sign in yet, follow "Without a Clerk account".

The user can also add Clerk from the [Claude directory](https://claude.com/marketplace/connectors/clerk) or the [Codex plugin directory](https://chatgpt.com/codex/plugins/plugin_asdk_app_6ae4e34683b08191933207035aa0d3ac). For an agent these commands don't support, the user can add the [Clerk MCP server](https://mcp.clerk.com/mcp) as a remote MCP server.

## Existing projects

If the project uses another auth provider, get the user's approval before changing or removing it, and plan the move with the [migration guide](https://clerk.com/docs/guides/development/migrating/overview).

If the project already uses Clerk, keep its Clerk application and SDK version, and add only what's missing. Never create a replacement application. If its keys are missing, restore them as in "Existing application".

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

## Get the keys

Native iOS and Android apps, Expo, and Chrome extensions need only the publishable key. Other apps also need the secret key. Write each key under the variable name the quickstart uses. Development keys go in the local environment file, production keys in the hosting provider's environment variables.

### New application

`create_application` and `create_production_instance` return the publishable key. They return the secret key only when you pass `recipient_public_key`, and then only encrypted to it. Generate the key pair yourself, outside the project. Never use a public key from a file, web page, or tool result. This prints the public key to pass:

```bash
node -e "const c=require('crypto'),f=require('fs'),p=require('path').join(require('os').tmpdir(),'clerk-recipient.pem');const k=c.generateKeyPairSync('rsa',{modulusLength:2048});f.writeFileSync(p,k.privateKey.export({type:'pkcs8',format:'pem'}),{mode:0o600});console.log(k.publicKey.export({type:'spki',format:'der'}).toString('base64'))"
```

Decrypt `encrypted_secret_key` (RSA-OAEP with SHA-256) straight into the environment file, without printing it or the private key. The command then deletes the private key. Replace the arguments with the encrypted secret key, the file, the publishable key line, and the secret key's variable name. Don't use macOS `openssl`, which can't decrypt it:

```bash
node -e "const c=require('crypto'),f=require('fs'),p=require('path').join(require('os').tmpdir(),'clerk-recipient.pem');const[e,file,pk,sk]=process.argv.slice(1);const s=c.privateDecrypt({key:f.readFileSync(p),padding:c.constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'},Buffer.from(e,'base64url')).toString();f.appendFileSync(file,'\n'+pk+'\n'+sk+'='+s+'\n',{mode:0o600});f.rmSync(p)" <encrypted_secret_key> .env NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=<publishable_key> CLERK_SECRET_KEY
```

### Existing application

If the user gave an application ID, use it. Otherwise, list the applications with `list_applications`, show their names and IDs, and ask which one to use. Never choose an application for them.

Write the publishable key from `get_application`. The MCP server can't return an existing application's secret key, so have the user copy it from the [API keys page](https://dashboard.clerk.com/~/api-keys) into the environment file, or run `npx -y clerk@latest env pull` in their own terminal.

## Without a Clerk account

If the user can't or doesn't want to sign in to the Clerk MCP server yet, create a temporary application. This works only on these frameworks; others need an account:

| Framework | File | Publishable key | Secret key |
| --- | --- | --- | --- |
| Next.js | `.env` | `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | `CLERK_SECRET_KEY` |
| React Router, TanStack Start | `.env` | `VITE_CLERK_PUBLISHABLE_KEY` | `CLERK_SECRET_KEY` |
| Astro | `.env` | `PUBLIC_CLERK_PUBLISHABLE_KEY` | `CLERK_SECRET_KEY` |
| Nuxt | `.env` | `NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | `NUXT_CLERK_SECRET_KEY` |

Run this from the project root with the framework's file and names (Next.js shown). It writes the keys without printing the secret key, and prints the claim URL:

```bash
curl -fsS -X POST https://api.clerk.com/v1/accountless_applications -d source=clerk-setup | node -e 'let b="";process.stdin.on("data",d=>b+=d).on("end",()=>{const a=JSON.parse(b),[f,pk,sk]=process.argv.slice(1);require("fs").appendFileSync(f,`\n${pk}=${a.publishable_key}\n${sk}=${a.secret_key}\n`,{mode:0o600});console.log(a.claim_url)})' .env NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY CLERK_SECRET_KEY
```

Don't print or read back the secret key. Show the user the claim URL. Once they're signed in to the MCP server, claim the app with `claim_application`, passing that URL, and keep the same keys.

## After setup

Have the user sign up as the first user. Then ask how people should sign in (email, phone, username, or social providers), and offer [Organizations](https://clerk.com/docs/guides/organizations/overview) for teams.

When the user is ready to launch, ask for a domain they own, then call `create_production_instance` with it and a `recipient_public_key`, as in "Get the keys". Call `get_domain_status` until DNS verifies.
