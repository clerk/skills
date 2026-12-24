---
name: clerk-setup
description: Add Clerk authentication to an app, start a new app with Clerk, move an app from another auth provider to Clerk, or take a Clerk app to production. Uses the Clerk MCP server and plugin, with the Clerk CLI as a fallback.
license: MIT
allowed-tools: WebFetch
compatibility: Current Clerk SDKs need Node.js 20.9.0 or later. The Clerk MCP server needs a Clerk account, which the user can create while signing in.
metadata:
  author: clerk
  version: 3.0.0
---

# Set up Clerk

You're done when the app runs with Clerk, the user has signed up in it as its first user, and the Clerk application is in their own Clerk account.

Use the Clerk MCP server for Clerk account work. Use the Clerk CLI only where this skill says to.

These rules apply throughout:

- Never print, log, or ask for a secret key in chat, or put one in client code. Don't open existing environment files. To check for a key, test for its name without showing its value.
- Never create a second Clerk application for a project, or replace keys that work.
- Install Clerk's agent skills only if the user says yes to them. A yes to connecting Clerk isn't a yes to the skills. If they do say yes, or ask for them at any point, install them as in "Clerk's agent skills".
- Run the CLI with the project's package runner: `npx -y clerk@latest`, `pnpm dlx clerk@latest`, `bunx clerk@latest`, or `yarn dlx clerk@latest`. Don't install it globally.

## Before you start

Look first, without changing anything:

1. **Project:** Find the framework and package manager. If the directory is empty, you'll use Step 1b.
2. **Auth:** If the project already uses Clerk, go to "Existing Clerk projects". If it uses another auth provider, go to "Existing authentication".
3. **Clerk MCP server:** Call its `list_applications` tool, loading it first if it's deferred. If it returns a list, even an empty one, the user is signed in, so skip "Connect Clerk".

## Connect Clerk

If `list_applications` is missing or asks for sign-in, stop before you change any files. If this agent already has the Clerk plugin or MCP server, don't install it again. Tell the user how to sign in to it.

Otherwise, ask the user two yes-or-no questions in one message:

1. **May you connect Clerk to this agent?** It lets you create and manage their Clerk application for them. They'll sign in to Clerk afterward, and can create an account then.
2. **Do they want Clerk's agent skills too?** They teach this agent how to build with Clerk, and don't need an account.

Then wait for their answer. A plain "yes" covers both. If they answer only one question, treat the other as a no, even if they also say to go ahead with the rest.

Don't give them a command to run, or a choice between connecting and temporary keys, because connecting still helps someone who starts on temporary keys.

If they say no to connecting, carry on without it, using the Clerk CLI. In Step 2, follow "Temporary keys" for a new application, or "An application they already have". Step 5 links to the CLI steps for production.

If they say yes to the skills, install them first, as in "Clerk's agent skills", unless you'll show a card that includes them. If they say yes to connecting, connect it for them, even if they can't sign in yet. Show this agent's own card for Clerk if it has a tool for that. Two of the cards install the skills too, so show those only if the user said yes to both questions. Pass the ID, because a name search can miss it:

- **Claude:** connector `48a3eb31-a881-4d52-b179-1af31624356a`
- **ChatGPT and Codex, with the skills:** plugin `plugin_asdk_app_6ae4e34683b08191933207035aa0d3ac`
- **Antigravity, with the skills:** `<plugin-card catalog-id="antigravity-plugins-partners/plugin/clerk"></plugin-card>`

Without a card you can show, run one command yourself:

- **Claude Code:** `claude mcp add --transport http clerk https://mcp.clerk.com/mcp`, then the user runs `/mcp` and chooses **clerk** → **Authenticate**
- **Codex:** `codex mcp add clerk --url https://mcp.clerk.com/mcp`, which opens the sign-in page (`codex mcp login clerk` reopens it)
- **Any other agent:** add `https://mcp.clerk.com/mcp` to its MCP settings as an HTTP server, then the user signs in from those settings

Tell the user how to sign in, and to restart this agent if the Clerk tools don't appear, then come back to this conversation. End your turn there. When they return, call `list_applications` again. If they can't sign in now, or it still doesn't work after one more try, use "Temporary keys" and tell the user why. If they wanted the skills and a card didn't install them, install them now. They can sign in later to claim the application.

## Clerk's agent skills

Skip this if the user didn't say yes to the skills, or this agent already has them, on their own or from the Clerk plugin. Otherwise, run this with the ID of the agent you're running in, such as `claude-code`, `codex`, or `cursor`:

```bash
npx -y skills add clerk/skills --yes --global --agent <agent>
```

If it fails, tell the user, give them the command, and carry on.

## Existing authentication

Don't change the existing auth or create a Clerk application yet. Read how the app uses its provider: packages, routes, middleware, sessions, and where users are stored. Then give the user a short migration plan and wait for their approval. Cover:

- importing users, with their IDs, password hashes, and social accounts
- protected routes and API tokens
- when existing sessions end, and how to roll back

Follow the [migration guide](https://clerk.com/docs/guides/development/migrating/overview). If you have the `clerk-migrate` skill, use it to move the users.

## Existing Clerk projects

Keep the project's application, keys, and SDK major version. Don't run `init` or call `create_application`. Before you use the Clerk MCP server on the project's application, find it in `list_applications` by its publishable key. If it isn't there, it belongs to another account or workspace, so ask the user to connect that one instead of changing a different application.

- **It works:** Tell the user Clerk is already set up, and ask what they'd like to change.
- **Code is missing:** Add only the missing pieces, from the quickstart in Step 1a. Older projects use `<SignedIn>` and `<SignedOut>` instead of `<Show>`, and `@clerk/clerk-react` or `@clerk/clerk-expo`. The [clerk skill](https://clerk.com/.well-known/skills/clerk/SKILL.md) has the version table.
- **Keys are missing:** Follow "An application they already have" in Step 2.

## Step 1a: Existing app

Follow the quickstart for the project's framework, starting from the SDK install. Skip its steps for creating an app and getting keys, because Step 2 covers keys. Where it sends the user to the Clerk Dashboard, use the matching Clerk MCP tool if there is one, such as `enable_native_api` or `create_ios_application`. Fit the code into the app's own layout and style.

- [Next.js](https://clerk.com/docs/nextjs/getting-started/quickstart.md?manual=1)
- [React](https://clerk.com/docs/react/getting-started/quickstart.md?manual=1)
- [React Router](https://clerk.com/docs/react-router/getting-started/quickstart.md?manual=1)
- [TanStack Start](https://clerk.com/docs/tanstack-react-start/getting-started/quickstart.md?manual=1)
- [Astro](https://clerk.com/docs/astro/getting-started/quickstart.md?manual=1)
- [Nuxt](https://clerk.com/docs/nuxt/getting-started/quickstart.md?manual=1)
- [Vue](https://clerk.com/docs/vue/getting-started/quickstart.md?manual=1)
- [JavaScript](https://clerk.com/docs/js-frontend/getting-started/quickstart.md?manual=1)
- [Expo](https://clerk.com/docs/expo/getting-started/quickstart.md?manual=1)
- [Express](https://clerk.com/docs/expressjs/getting-started/quickstart.md?manual=1)
- [Fastify](https://clerk.com/docs/fastify/getting-started/quickstart.md?manual=1)
- [Hono](https://clerk.com/docs/hono/getting-started/quickstart.md?manual=1)
- [iOS](https://clerk.com/docs/ios/getting-started/quickstart.md?manual=1)
- [Android](https://clerk.com/docs/android/getting-started/quickstart.md?manual=1)
- [Chrome extension](https://clerk.com/docs/chrome-extension/getting-started/quickstart.md?manual=1)

For anything else, look in [Clerk's llms.txt](https://clerk.com/llms.txt).

If the app has a user interface, it needs visible sign-in, sign-up, and user account controls. Leave pages public unless the user asked to protect them. If the project uses shadcn/ui, match it with [Clerk's shadcn theme](https://clerk.com/docs/guides/customizing-clerk/appearance-prop/themes.md).

## Step 1b: Empty directory

Ask which framework to use, suggesting Next.js, unless the user already said. Create the app with the framework's own starter command, using the package manager they prefer or npm. Then follow Step 1a from the new app's directory.

## Step 2: Get the keys

If the user's prompt or the project already names a Clerk application, by name or ID, use it without asking. Follow "An application they already have".

Put keys where the quickstart puts them. If that's an environment file, make sure Git ignores it.

### A new application

If `list_applications` returned applications, show their names and ask whether to use one of them or create a new one. If it returned none, create one without asking.

1. With Node.js `crypto`, generate a 2048-bit RSA key pair. Keep the private key in a temporary file outside the project.
2. Call `create_application` once. Name it after the project, and pass the public key as `recipient_public_key` (SPKI DER, base64).
3. In one Node.js script, decrypt `encrypted_secret_key` (unpadded base64url, RSA-OAEP with SHA-256), write it and the development `publishable_key` to the environment file, and delete the private key. Print only the names of the variables you wrote.

Skip the secret key if the quickstart doesn't use one, as in React, Vue, Expo, iOS, and Android.

### Temporary keys

If the user already has an application for this project, follow "An application they already have" instead. Otherwise, the CLI can create one without an account, and the user claims it later. This works for Next.js, React Router, TanStack Start, Astro, and Nuxt:

```bash
npx -y clerk@latest init --no-skills
```

In an empty directory, `npx -y clerk@latest init --no-skills --framework <framework> --pm <package-manager>` also creates the app, in a new subdirectory. Always pass `--no-skills`, because `init` otherwise installs Clerk's skills without asking. `init` adds Clerk's code too, so run it before Step 1a, then compare its work with the quickstart and add what's missing.

Other frameworks need keys from an account. Explain that, and offer to connect Clerk again.

### An application they already have

If it isn't clear which application to use, show the names from `list_applications` and ask. If the one they named isn't there, ask them to connect the workspace it's in.

Without the Clerk MCP server, find the application with `npx -y clerk@latest apps list`, and let the commands below write both keys.

With it, write the `publishable_key` from `list_applications`. If the app needs a secret key and the Clerk MCP server has a `create_secret_key` tool, use it with a key pair, as above. Otherwise, the CLI has to fetch the key, and it has its own sign-in. Have the user run the first command, then run the others yourself:

```bash
npx -y clerk@latest auth login
npx -y clerk@latest link --app <application_id>
npx -y clerk@latest env pull
```

If they won't or can't sign in to the CLI, add an empty `CLERK_SECRET_KEY` line to the environment file. Ask them to paste the key there themselves, never in chat, from `https://dashboard.clerk.com/apps/<application_id>/instances/<instance_id>/api-keys`. Wait until they say it's done, then check that the line has a value without showing it.

## Step 3: Run it

Build the app and fix any errors. Then start it, keep it running, and check that the page loads and shows the sign-in and sign-up controls. If Clerk rejects the keys, say so instead of working around it.

## Step 4: Finish with the user

Give the user the app's local URL and ask them to sign up as its first user. Say what you checked and that their sign-up is the real test. Don't create a user for them unless they ask.

If the app uses temporary keys, tell them the application isn't in a Clerk account yet, and that they need to claim it to keep it. Offer both ways, which keep the same keys:

- **In the browser:** Run `npx -y clerk@latest open --print` and give them the link. They can sign up for Clerk there.
- **With the Clerk MCP server:** Connect Clerk as above, then call `claim_application` with that link and a name they approve.

End by asking whether they'd like to take the app to production now.

## Step 5: Go to production

Go ahead only when the user says yes and the application is in their account. Ask which domain they'll use and which host serves the app. The domain must be one whose DNS they can change, so not a host's domain such as `*.vercel.app`.

1. Tell the user that creating a production instance for that domain can't be undone, and get a yes if they haven't given one for it.
2. Call `create_production_instance` with the domain and a new key pair, as in Step 2.
3. In your next message, list every record in `dns_records` for the user to add at their DNS provider, with its type, host, and value.
4. Put the production keys on the host, and leave the development keys in the local environment file. If the host's CLI is signed in, pass it the decrypted secret key without printing it. Otherwise, have the user copy the key from the Clerk Dashboard to the host. Either way, delete the private key before you end your turn.
5. Call `get_deploy_oauth_providers`. Production needs the user's own credentials for each social provider it lists.
6. Once the records are added, check them with `check_domain_dns` and `get_domain_status`. DNS can take a while, so report what's still pending instead of waiting on it.
7. Once the domain is verified, add it to the app's project on the host. The app's own domain needs a DNS record too, separate from Clerk's, so give the user the one the host asks for. A wildcard record isn't enough for a subdomain, because Clerk's records under it stop the wildcard from applying. Then deploy. The order matters: a Next.js app built on Vercel before its domain was added can't load Clerk there until it's deployed again. If the user will deploy it themselves or later, give them these steps now, including the app's own DNS record.
8. Open the production URL through normal DNS and check that the sign-in controls work, then have the user sign up there.

Without the Clerk MCP server, follow [production with the CLI](https://clerk.com/.well-known/skills/clerk-setup/references/production-deploy.md).
