---
name: clerk-chrome-extension-patterns
description: 'Chrome Extension auth with @clerk/chrome-extension -- popup/sidepanel setup, syncHost for OAuth/SAML via web app, createClerkClient for service workers and headless extensions, stable CRX ID. Covers WXT + React, plus plain TypeScript, Plasmo, plain Vite, and Vue/Svelte/Solid popups. Triggers on: Chrome extension auth, WXT clerk, Plasmo clerk, Plasmo clerk migration, vanilla JS or plain TypeScript extension, esbuild extension, Vite extension, Vue/Svelte/Solid extension, popup sign-in, syncHost, background service worker token, createClerkClient, headless extension.'
license: MIT
allowed-tools: WebFetch
compatibility: For WXT, requires WXT_CLERK_PUBLISHABLE_KEY and WXT_CLERK_FRONTEND_API (WXT exposes only WXT_- or VITE_-prefixed env vars to extension code).
metadata:
  author: clerk
  version: 3.0.0
  references:
    - references/sync-host.md
    - references/create-clerk-client.md
    - references/content-scripts.md
    - references/headless-extension.md
    - references/other-setups.md
---

# Chrome Extension Patterns

## CRITICAL RULES

1. OAuth (Google, GitHub, etc.) and SAML are NOT supported in popups or side panels -- use `syncHost` to delegate auth to your web app
2. Email links (magic links) don't work in popups -- the popup closes when the user clicks outside, resetting sign-in state
3. Side panels don't auto-refresh auth state -- users must close and reopen the side panel after signing in via the web app
4. Service workers have NO access to Clerk React hooks -- use `createClerkClient({ background: true })`. Content scripts use message passing to the background worker (rule 7)
5. Extension URLs use `chrome-extension://` not `http://` -- build redirect URLs with `browser.runtime.getURL('/popup.html')`
6. Without a `key` in the manifest, the CRX ID comes from the extension's folder and changes when you move it or switch computers -- pin it with `key` before adding the ID to allowed origins (see Stable CRX ID)
7. Content scripts cannot use Clerk directly due to origin restrictions -- Clerk enforces strict allowed origins
8. In DEVELOPMENT instances, turn OFF **Challenge suspicious sign-ups** and **Require Device Intelligence checks**. Development treats the extension as a browser, and it can't complete either check, so sign-up returns 403 `action_blocked`. Leave both ON in production, where `<ClerkProvider>` and `createClerkClient({ background: true })` use the Native API and neither protection applies. If you cloned production from development, turn both back on. The Native API is public, so attackers can use it to bypass challenge-based protections -- see [Native API considerations](https://clerk.com/docs/guides/protect/getting-started#native-api-considerations)
9. WXT imports background, content, and unlisted scripts in Node.js at build time -- all runtime code (listeners, env checks, DOM access) goes inside `defineBackground()` / `defineContentScript({ main })` / `defineUnlistedScript()`
10. Use the function form `manifest: () => ({ ... })` in `wxt.config.ts` whenever the manifest reads `import.meta.env` -- WXT loads `.env` files after evaluating the config

## Authentication Options

| Method                       | Popup  | Side Panel | syncHost (with web app) |
| ---------------------------- | ------ | ---------- | ----------------------- |
| Email + OTP                  | Yes    | Yes        | Yes                     |
| Email + Link                 | No     | No         | Yes                     |
| Email + Password             | Yes    | Yes        | Yes                     |
| Username + Password          | Yes    | Yes        | Yes                     |
| SMS + OTP                    | Yes    | Yes        | Yes                     |
| OAuth (Google, GitHub, etc.) | **NO** | **NO**     | **YES**                 |
| SAML                         | **NO** | **NO**     | **YES**                 |
| Passkeys                     | Yes    | Yes        | Yes                     |
| Google One Tap               | No     | No         | Yes                     |
| Web3                         | No     | No         | Yes                     |

## Quick Start (WXT)

[WXT](https://wxt.dev) is a Vite-based extension framework. It generates `manifest.json` from `wxt.config.ts` and opens Chrome with the extension installed during `npm run dev`.

```bash
mkdir my-extension
cd my-extension
npx wxt@latest init . --template react --pm npm
npm install
npm install @clerk/chrome-extension
rm entrypoints/content.ts entrypoints/popup/App.css assets/react.svg public/wxt.svg
```

- `wxt init .` requires an empty directory.
- Delete `entrypoints/content.ts`: the template's content script runs on `*://*.google.com/*` and adds a permission warning.
- pnpm 11 stops the install with `ERR_PNPM_IGNORED_BUILDS` for `browser-tabs-lock` and `core-js`. Neither needs its build script: `pnpm approve-builds '!browser-tabs-lock' '!core-js'`.
- Use `@clerk/chrome-extension` 3.1.105 or later. Earlier releases fetch Protect scripts remotely, which the Chrome Web Store rejects.

Enable **Native API** in Clerk Dashboard under Native applications, in both your development and production instances. Required for all extension integrations. Production usually starts with it off. If you cloned your development instance, the clone keeps it on only if development has iOS or Android apps registered. Until it's on, requests fail with `native_api_disabled`.

In the development instance, turn off **Challenge suspicious sign-ups** (or legacy **Bot sign-up protection**) and **Require Device Intelligence checks** on the Dashboard's **Protections** page. Leave them on in production (see rule 8).

`.env.development` (WXT loads it for `npm run dev`; `.env.production` for `npm run build` / `npm run zip`):

```
WXT_CLERK_PUBLISHABLE_KEY=pk_test_...
WXT_CLERK_FRONTEND_API=https://your-app.clerk.accounts.dev
```

`entrypoints/popup/App.tsx` (the template's `main.tsx` already mounts it):

```tsx
import {
  ClerkProvider,
  Show,
  SignInButton,
  SignUpButton,
  UserButton,
} from '@clerk/chrome-extension'

const PUBLISHABLE_KEY = import.meta.env.WXT_CLERK_PUBLISHABLE_KEY
const POPUP_URL = browser.runtime.getURL('/popup.html')

if (!PUBLISHABLE_KEY) {
  throw new Error('Missing WXT_CLERK_PUBLISHABLE_KEY')
}

export default function App() {
  return (
    <ClerkProvider
      publishableKey={PUBLISHABLE_KEY}
      afterSignOutUrl={POPUP_URL}
      signInFallbackRedirectUrl={POPUP_URL}
      signUpFallbackRedirectUrl={POPUP_URL}
      appearance={{
        elements: {
          socialButtonsRoot: { display: 'none' },
          dividerRow: { display: 'none' },
        },
      }}
    >
      <Show when="signed-out">
        <SignInButton mode="modal" />
        <SignUpButton mode="modal" />
      </Show>
      <Show when="signed-in">
        <UserButton />
      </Show>
    </ClerkProvider>
  )
}
```

`wxt.config.ts`:

```ts
import { defineConfig } from 'wxt'

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: () => ({
    key: import.meta.env.WXT_CRX_PUBLIC_KEY,
    permissions: ['cookies', 'storage'],
    host_permissions: ['http://localhost/*', `${import.meta.env.WXT_CLERK_FRONTEND_API}/*`],
  }),
  hooks: {
    'build:before': (wxt) => {
      if (!import.meta.env.WXT_CLERK_PUBLISHABLE_KEY || !import.meta.env.WXT_CLERK_FRONTEND_API) {
        throw new Error(
          `Add WXT_CLERK_PUBLISHABLE_KEY and WXT_CLERK_FRONTEND_API to your .env.${wxt.config.mode} file`,
        )
      }
    },
  },
})
```

- The `appearance` prop hides the social buttons, which can't finish in a popup. OAuth and SAML go through `syncHost`.
- The `build:before` hook stops `wxt build` / `wxt zip` when the env file is missing, instead of shipping `undefined/*` in `host_permissions`. Keep it out of the `manifest` function: `wxt prepare` calls that in production mode on install.
- Use `mode="modal"` for `SignInButton` -- navigating to a separate page breaks the popup flow.
- Give the popup room for Clerk's modal (e.g., `body { width: 800px; height: 600px; }` in `entrypoints/popup/style.css`).
- The popup's `<title>` in `entrypoints/popup/index.html` becomes the toolbar tooltip (`action.default_title`).
- WXT auto-imports `browser`, `defineBackground`, and `defineContentScript`. In Chrome, `browser` is the `chrome` object.
- Before you build for production, remove `http://localhost/*` from `host_permissions`.
- Before the first upload, set `version` in `package.json` to a release version such as `1.0.0`. Chrome doesn't allow an all-zero version like the template's `0.0.0`.
- Set the manifest's `name` and `description`, or WXT uses the template's placeholders (`wxt-react-starter`, `manifest.json description`).

## Not Using WXT + React?

The SDK works with any bundler. CRITICAL RULES 1-8 above still apply. Rules 9 and 10 are specific to WXT. The env var names, the manifest location, and (without React) the entry point change:

- **No React** (plain TypeScript, Vue, Svelte, Solid): use `createClerkClient()` from `@clerk/chrome-extension/client`, then mount components with `clerk.mountSignIn(el)` or open the modal with `clerk.openSignIn()`. `<ClerkProvider>` needs React. This popup client has its own session: it ignores `syncHost`, the background worker doesn't see its sign-in, and in production it doesn't use the Native API. For `syncHost` or a session shared with the worker, use a React popup.
- **Plasmo, plain Vite, esbuild**: same SDK, different env prefixes and manifest files.

Full guide, with a per-tool table and links to the docs and example repos: `references/other-setups.md`

## syncHost -- Sync Auth with Web App

Use this when you need OAuth, SAML, or want the extension to reflect sign-in from your web app.

**How it works**: The extension reads the Clerk session cookie from the sync host (in production, your Frontend API host, such as `https://clerk.your-domain.com`) via `host_permissions`.

**Step 1 -- Environment variables:**

`.env.development`:

```
WXT_CLERK_PUBLISHABLE_KEY=pk_test_...
WXT_CLERK_FRONTEND_API=https://your-app.clerk.accounts.dev
WXT_CLERK_SYNC_HOST=http://localhost
```

`.env.production`:

```
WXT_CLERK_PUBLISHABLE_KEY=pk_live_...
WXT_CLERK_FRONTEND_API=https://clerk.your-domain.com
WXT_CLERK_SYNC_HOST=https://clerk.your-domain.com
```

**Step 2 -- Add `syncHost` prop:**

This snippet assumes the popup uses React Router ([Add React Router](https://clerk.com/docs/guides/development/add-react-router)); `navigate` comes from `useNavigate()`. See `references/sync-host.md` for the full layout.

```tsx
const SYNC_HOST = import.meta.env.WXT_CLERK_SYNC_HOST

<ClerkProvider
  publishableKey={PUBLISHABLE_KEY}
  syncHost={SYNC_HOST}
  afterSignOutUrl="/"
  signInUrl="/sign-in"
  signUpUrl="/sign-up"
  routerPush={(to) => navigate(to)}
  routerReplace={(to) => navigate(to, { replace: true })}
>
```

`signInUrl` and `signUpUrl` keep the "Sign in" / "Sign up" footer links inside the popup's routes instead of the Account Portal.

Keep the Quick Start's `appearance` prop on `<ClerkProvider>` so the popup hides the social buttons; users finish OAuth on the web app.

Pass `syncHost` to `createClerkClient({ background: true })` in the background worker too. Without it, the worker only reads the token the popup stored, so a web app sign-in doesn't reach it until the popup opens.

**Step 3 -- Configure `host_permissions` in `wxt.config.ts`:**

```ts
manifest: () => ({
  key: import.meta.env.WXT_CRX_PUBLIC_KEY,
  permissions: ['cookies', 'storage'],
  host_permissions: [
    `${import.meta.env.WXT_CLERK_SYNC_HOST}/*`,
    `${import.meta.env.WXT_CLERK_FRONTEND_API}/*`,
  ],
}),
```

Add `!import.meta.env.WXT_CLERK_SYNC_HOST` to the Quick Start's `build:before` check, so a build without it fails instead of shipping `undefined/*`.

**Step 4 -- Add extension ID to web app's allowed origins via Clerk API:**

```bash
curl -X PATCH https://api.clerk.com/v1/instance \
  -H "Authorization: Bearer YOUR_SECRET_KEY" \
  -H "Content-type: application/json" \
  -d '{"allowed_origins": ["chrome-extension://YOUR_EXTENSION_ID"]}'
```

This replaces the whole list, so include any origins you've already added.

**In development, open the web app before signing in to the extension.** The extension uses the dev browser cookie Clerk sets on `localhost` when the web app loads. See the "Unable to authenticate this browser" row in Common Pitfalls.

Full guide: `references/sync-host.md`

## createClerkClient() for Vanilla JS / Service Workers

Import from `@clerk/chrome-extension/client` (not `@clerk/chrome-extension`).

**Background service worker** (`entrypoints/background.ts`):

```typescript
import { createClerkClient } from '@clerk/chrome-extension/client'

export default defineBackground(() => {
  const publishableKey = import.meta.env.WXT_CLERK_PUBLISHABLE_KEY

  async function getToken(): Promise<string | null> {
    const clerk = await createClerkClient({
      publishableKey,
      background: true,
    })
    if (!clerk.session) return null
    return await clerk.session.getToken()
  }

  browser.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.type !== 'GET_TOKEN') return
    getToken()
      .then((token) => sendResponse({ token }))
      .catch((error) => {
        console.error('[Background] Error:', error)
        sendResponse({ token: null })
      })
    return true
  })
})
```

The `background: true` flag keeps sessions fresh even when popup/sidepanel is closed. Without it, tokens expire after 60 seconds.

**Popup with vanilla JS, no framework**: the full guide has an example that matches the [JavaScript quickstart](https://clerk.com/docs/getting-started/quickstart/chrome-extension-js). This client has its own session (see **No React** above).

Full guide: `references/create-clerk-client.md`

## Headless Extension (no popup, no side panel)

For extensions that run entirely in the background and sync with a web app.

Uses `syncHost` + `createClerkClient` with `background: true` to read auth state from the sync host's cookies.

```typescript
import { createClerkClient } from '@clerk/chrome-extension/client'

export default defineBackground(() => {
  const publishableKey = import.meta.env.WXT_CLERK_PUBLISHABLE_KEY
  const syncHost = import.meta.env.WXT_CLERK_SYNC_HOST

  async function getAuthenticatedUser() {
    const clerk = await createClerkClient({
      publishableKey,
      syncHost,
      background: true,
    })
    return clerk.user
  }
})
```

Requires `host_permissions` for the sync host domain in `wxt.config.ts`.

Full guide: `references/headless-extension.md`

## Content Scripts

Content scripts run in an isolated JavaScript world injected into web pages. **Clerk cannot be used directly** -- origin restrictions prevent it.

Use message passing to request auth state from the background service worker:

```typescript
// entrypoints/content.ts
export default defineContentScript({
  matches: ['https://specific-site.com/*'],
  async main() {
    const response = await browser.runtime.sendMessage({ type: 'GET_TOKEN' })
    const token: string | null = response?.token ?? null
    if (!token) return
    // use token for authenticated API calls
  },
})
```

Full guide: `references/content-scripts.md`

## Stable CRX ID

Without a `key` in the manifest, Chrome derives the CRX ID from the folder the extension loads from. The ID changes if you move the folder or use another computer, which breaks allowed origins.

Generate a key with `openssl` for development (on Windows, use Git Bash):

```bash
# Private key -- store securely, add *.pem to .gitignore
openssl genrsa 2048 | openssl pkcs8 -topk8 -nocrypt -out key.pem

# Public key (for the manifest)
openssl rsa -in key.pem -pubout -outform DER | openssl base64 -A

# CRX ID (what Chrome will show)
openssl rsa -in key.pem -pubout -outform DER | shasum -a 256 | head -c32 | tr 0-9a-f a-p
```

For the Chrome Web Store, use the store's key instead. [Chrome's documented order](https://developer.chrome.com/docs/extensions/reference/manifest/key): run `npm run zip` without `WXT_CRX_PUBLIC_KEY` in `.env.chrome`, upload the zip with **Add new item** in the Chrome Developer Dashboard (don't submit it), copy the key from **Package** > **View public key** into `.env.chrome` (one line, no BEGIN/END markers), then add the store's item ID to `allowed_origins`. For an item already in the store, skip the upload.

**`.env.chrome`** (WXT loads it for every Chrome build, dev and production):

```
WXT_CRX_PUBLIC_KEY=<public key>
```

**`wxt.config.ts`:**

```ts
manifest: () => ({
  key: import.meta.env.WXT_CRX_PUBLIC_KEY,
  permissions: ['cookies', 'storage'],
  host_permissions: ['http://localhost/*', `${import.meta.env.WXT_CLERK_FRONTEND_API}/*`],
}),
```

Add `chrome-extension://YOUR_STABLE_CRX_ID` to the instance's allowed origins with the API call in syncHost Step 4.

## Session Persistence

`<ClerkProvider>` and `createClerkClient({ background: true })` persist the Clerk client token in `chrome.storage.local` by default, so sessions survive popup closes with no setup. To use a different store, pass `storageCache`, an object with `createKey(...keys)`, `get(key)`, `set(key, value)`, and `remove(key)`. Without `background: true`, `createClerkClient()` ignores it.

Don't store auth in `localStorage`. The background service worker can't read it.

## Migrating from Plasmo

| Plasmo | WXT |
| --- | --- |
| `PLASMO_PUBLIC_CLERK_PUBLISHABLE_KEY` via `process.env` | `WXT_CLERK_PUBLISHABLE_KEY` via `import.meta.env` |
| `CLERK_FRONTEND_API` | `WXT_CLERK_FRONTEND_API` |
| `PLASMO_PUBLIC_CLERK_SYNC_HOST` | `WXT_CLERK_SYNC_HOST` |
| `tokenCache` prop on `<ClerkProvider>` | Remove it -- the SDK keeps the session in `chrome.storage.local` |
| `plasmo dev` / `plasmo build`, `plasmo` dependency | `wxt` / `wxt build`, `wxt` dependency, `"postinstall": "wxt prepare"`, `tsconfig.json` extending `./.wxt/tsconfig.json` |
| `.env.development` only | Also `.env.production` for `wxt build` / `wxt zip` |
| `package.json` `"manifest"` with `$VAR` | `wxt.config.ts` `manifest: () => ({ ... })` with `` `${import.meta.env.WXT_…}` `` |
| `src/popup.tsx`, `src/background/index.ts`, `src/tabs/*` | `entrypoints/popup/`, `entrypoints/background.ts` (`defineBackground`), `entrypoints/<name>/index.html` |
| `chrome.*` | `browser.*` |
| `CRX_PUBLIC_KEY` in `.env.chrome` | `WXT_CRX_PUBLIC_KEY` in `.env.chrome` -- reuse the same public key to keep the same CRX ID |

## Common Pitfalls

| Symptom | Cause | Fix |
| --- | --- | --- |
| Redirect loop on sign-in | Missing CRX URL in ClerkProvider props | Set `afterSignOutUrl`, `signInFallbackRedirectUrl` |
| OAuth button not working | OAuth not supported in popup | Use `syncHost` to delegate to web app |
| Auth state stale after web app sign-in | `syncHost` not configured | Add `syncHost` prop + `host_permissions` |
| Side panel shows signed-out after web sign-in | Known limitation | User must close and reopen the side panel |
| Sign-in, sign-up, or profile page opens blank in a routed popup | A leftover step in the URL hash, which a memory router doesn't clear | Clear it in each route's `loader` -- see `references/sync-host.md` |
| "Unable to authenticate this browser for your development instance" (syncHost, dev) | The `__clerk_db_jwt` cookie on `localhost` doesn't exist until the web app loads, and any Clerk app on any `localhost` port can overwrite it | Open the web app (e.g., `http://localhost:5173`) in the same browser and retry. If it persists, delete the `__clerk*`/`__client*` cookies for `http://localhost` in DevTools, reload the web app, retry |
| Background can't get token after 60s | Session expired, no background refresh | Use `createClerkClient({ background: true })` |
| Content script can't access Clerk | Isolated world + origin restrictions | Use message passing to background service worker |
| Auth breaks after moving the extension folder or switching computers | No `key`, so the CRX ID changed | Configure stable key via `.env.chrome` + `key` in `wxt.config.ts` |
| `import.meta.env.WXT_…` is undefined | Missing `WXT_` prefix, or wrong file (`.env.development` for dev, `.env.production` for build/zip) | Rename or move the variable; restart `npm run dev` |
| `host_permissions` contains `undefined/*` | Built without `.env.production`, or `manifest` uses the object form | Add production env vars; use `manifest: () => ({ ... })` |
| Build fails with a `browser`/`window`/`document` error | Runtime code outside `defineBackground()` / `defineContentScript({ main })` | Move it inside |
| `wxt init` says "directory is not empty" | `wxt init .` needs an empty directory | Run it in a new, empty directory |
| Extension asks for access to Google sites | Template `entrypoints/content.ts` still present | Delete it |
| Sign-up returns 403 `action_blocked` in development | Development treats the extension as a browser, and it can't show the CAPTCHA or run Device Intelligence checks | Turn off **Challenge suspicious sign-ups** / **Bot sign-up protection** and **Require Device Intelligence checks** on the development instance's Protections page. Leave them on in production |
| `native_api_disabled` errors (often in production) | Native API is off for that instance | Enable it under **Native applications** |

## Plan Requirements

| Feature | Plan (per clerk.com/pricing) |
| --- | --- |
| Email + password, username + password, email codes | Free |
| SMS codes | Pro (per-SMS fees) |
| Passkeys | Pro |
| syncHost | Free (custom domains are on all plans) |
| OAuth through syncHost | Free (up to 3 social connections), Pro for unlimited |
| SAML through syncHost | Pro (1 SSO connection per app included, then volume pricing) |
| Bot protection, Device Intelligence | Free -- turn off in development, leave on in production |

## See Also

- `clerk-setup` - Initial Clerk install
- `clerk-custom-ui` - Custom flows & appearance
