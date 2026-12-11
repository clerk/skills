---
name: clerk
description: Clerk authentication router. Use when user asks about Clerk CLI operations, adding authentication, setting up Clerk, custom sign-in flows, Swift or native iOS auth, native Android auth, Next.js patterns, React patterns, Vue patterns, Nuxt patterns, Astro patterns, TanStack Start patterns, Expo patterns, React Router patterns, Chrome Extension patterns, organizations, billing, subscriptions, payments, pricing, plans, seat-based pricing, feature entitlements, syncing users, migrating or importing users from another auth provider, protecting or instrumenting an MCP server, testing, impersonating a user, testing webhooks locally, reading Application Logs to debug a sign-in or sign-up, or registering and checking your own MCP server with `clerk agents mcp`. Automatically routes to the specific skill based on their task.
license: MIT
metadata:
  version: 2.1.0
---

# Clerk Skills Router

The Clerk plugin bundles these skills and the Clerk MCP server. For a new Clerk setup, use `clerk-setup`, which checks for the plugin and offers to install it before setting up the project.

Use the Clerk MCP server for work in the user's Clerk account: creating the application and getting its keys, changing sign-in options, enabling Organizations or Billing, registering native apps, and taking the app to production. Read the current setting with `get_instance_config` before changing it with `patch_instance_config`, and preview the change with `dry_run`. Fall back to the Clerk CLI or the Clerk Dashboard only when the MCP server isn't connected or has no tool for the step.

## Version Detection

Check `package.json` to determine the Clerk SDK version. This determines which patterns to use:

| Package                                | Core 2 (LTS until Jan 2027) | Current  |
| -------------------------------------- | --------------------------- | -------- |
| `@clerk/nextjs`                        | v5–v6                       | v7+      |
| `@clerk/react` or `@clerk/clerk-react` | v5–v6                       | v7+      |
| `@clerk/expo` or `@clerk/clerk-expo`   | v1–v2                       | v3+      |
| `@clerk/react-router`                  | v1–v2                       | v3+      |
| `@clerk/tanstack-react-start`          | < v0.26.0                   | v0.26.0+ |

**Default to current** if the version is unclear or the project is new. Core 2 packages use `@clerk/clerk-react` and `@clerk/clerk-expo` (with `clerk-` prefix); current packages use `@clerk/react` and `@clerk/expo`.

All skills are written for the current SDK. When something differs in Core 2, it's noted inline with `> **Core 2 ONLY (skip if current SDK):**` callouts. The exception is `clerk-custom-ui`, which has separate `core-2/` and `core-3/` directories for custom flow hooks since those APIs are entirely different between versions.

**Networkless verification (`jwtKey` / `CLERK_JWT_KEY`):** signing key size differs per instance, and newer instances use 3072-bit keys. A key is pinned by a `jwtKey` option in code, or by an environment variable ending in `CLERK_JWT_KEY` (such as `NUXT_CLERK_JWT_KEY` for Nuxt). `@clerk/nextjs` reads no key from the environment and only uses one passed as `jwtKey`. The first `@clerk/backend` versions whose `jwtKey` path accepts them are 3.36.0 (current) and 2.35.0 (Core 2). Older versions fail every token on those instances with `token-invalid-signature`. What matters is the `@clerk/backend` version resolved in the lockfile (`npm ls @clerk/backend` or `pnpm why @clerk/backend`). It is usually a transitive dependency, so updating it within the framework SDK's semver range is enough. These framework releases are the first to require it (`@clerk/backend` 3.x / 2.x): `@clerk/nextjs` 7.11.0 / 6.39.11, `@clerk/express` 2.1.103 / 1.7.87, `@clerk/fastify` 3.1.113 / 2.6.39, `@clerk/react-router` 3.7.15 / 2.4.21, `@clerk/tanstack-react-start` 1.7.26 / 0.29.19, `@clerk/astro` 4.1.37 / 2.17.20, `@clerk/nuxt` 3.1.37 / 1.13.37, `@clerk/hono` 1.0.0 (3.x only), `@clerk/remix` 4.13.54 (2.x only). For a 2.x line, install the exact version, since `@latest` either jumps a major or (for `@clerk/remix`) resolves below the release. `@clerk/backend` 1.x has no such release: move to a framework release on 2.x or 3.x, or remove the `jwtKey` option and any `*CLERK_JWT_KEY` variable so the SDK verifies with the secret key. That works on every version but fetches the JWKS over the network.

---

## By Task

**Adding Clerk to your project** → Use `clerk-setup`

- Framework detection and quickstart
- Environment setup and API keys through the Clerk MCP server, or temporary development keys when the developer has no Clerk account yet
- Planning a switch from another auth provider
- Native iOS and macOS apps in Xcode, through the iOS setup prompt
- Native Android apps with Gradle, through the Android setup prompt

**Migrating users into Clerk** → Use `clerk-migrate`

- Exporting users from Auth0, Supabase, Firebase, Auth.js, Better Auth, WorkOS, or Clerk
- Checking and importing them with `clerk migrate import`, and undoing a run with `clerk migrate undo`
- Writing a source for a platform with no built-in
- Development → production instance migrations

**Operating Clerk from the CLI** → Use `clerk-cli`

- Auth, linking, `doctor`, and environment pulls
- User, org, session, app, and instance management
- Impersonating a user (`clerk impersonate`) and local webhook testing (`clerk webhooks listen`)
- Feature toggles (`clerk enable orgs`, `clerk enable billing`)
- Backend, Platform, and Frontend API calls through `clerk api`
- Deploy handoff and deploy status verification
- Reading Application Logs (`clerk logs`) to debug sign-ins, sign-ups, and user changes
- Registering your own MCP server with Clerk and checking its setup (`clerk agents mcp configure`, `clerk agents mcp check`)

**Custom sign-in/sign-up UI** → Use `clerk-custom-ui`

- Custom authentication flows with `useSignIn` / `useSignUp` hooks
- Appearance and styling (themes, colors, layout)
- `<Show>` component for conditional rendering

**Advanced Next.js patterns** → Use `clerk-nextjs-patterns`

- Server vs Client auth APIs
- Middleware strategies
- Server Actions, caching
- API route protection

**React patterns** → Use `clerk-react-patterns`

- Hooks (`useAuth`, `useUser`, `useClerk`)
- Protected routes, auth guards
- Router integration

**React Router patterns** → Use `clerk-react-router-patterns`

- Loaders & actions with auth
- Route protection
- SSR auth

**Vue patterns** → Use `clerk-vue-patterns`

- Composables (`useAuth`, `useUser`, `useClerk`)
- Vue Router guards
- Pinia auth store integration

**Nuxt patterns** → Use `clerk-nuxt-patterns`

- Server middleware auth
- SSR auth with composables
- Server API routes

**Astro patterns** → Use `clerk-astro-patterns`

- SSR auth pages
- Island components with React
- Middleware & API routes

**TanStack Start patterns** → Use `clerk-tanstack-patterns`

- Server functions with auth
- Route protection via loaders
- Vite plugin and request middleware setup

**Expo / React Native auth** → Use `clerk-expo`

- Prebuilt native components (AuthView, UserButton)
- Custom flows: email, password, SMS/phone OTP, MFA
- OAuth/SSO and native Google/Apple sign-in
- Expo Router protected routes, token storage, push notifications

**Chrome Extension patterns** → Use `clerk-chrome-extension-patterns`

- Background scripts auth
- Popup auth flows
- Content scripts with sync host

**B2B / Organizations** → Use `clerk-orgs`

- Multi-tenant apps
- Organization slugs in URLs
- Roles, permissions, RBAC
- Member management

**Billing & Subscriptions** → Use `clerk-billing`

- `<PricingTable />` component
- Plan and feature gating with `has()`
- Seat-based B2B billing with organizations
- Subscription lifecycle webhooks
- Free trials, invoicing

**Webhooks** → Use `clerk-webhooks`

- Real-time events
- Data syncing
- Notifications & integrations

**E2E Testing** → Use `clerk-testing`

- Playwright/Cypress setup
- Auth flow testing
- Test utilities

**Swift / native iOS auth** → Use `clerk-swift`

- Sign-in UI in native iOS and macOS Swift and SwiftUI projects
- ClerkKitUI prebuilt views and custom ClerkKit flows
- Source-driven patterns from `clerk-ios`
- If Clerk isn't set up yet, set it up first through `clerk-setup`

**Android / native mobile auth** → Use `clerk-android`

- Native Android Kotlin and Jetpack Compose projects
- `clerk-android-api` and `clerk-android-ui` implementation guidance
- Source-driven patterns from `clerk-android`
- If Clerk isn't set up yet, set it up first through `clerk-setup`
- Do not use for Expo or React Native projects

**Your own MCP server** → register and check it with `clerk-cli`, write its code with `clerk-mcp-server`

- OAuth authentication and protected resource metadata with `@clerk/mcp-tools`
- Express, Hono, and Next.js server integration and MCP analytics reporting

**Backend REST API** → Use `clerk-backend-api`

- Browse API tags and endpoints
- Inspect endpoint schemas
- Execute API requests with scope enforcement

## Quick Navigation

If you know your task, you can directly access:

- `/clerk-setup` - Framework setup
- `/clerk-cli` - CLI operations and Clerk resource management
- `/clerk-mcp-server` - Protecting and instrumenting an MCP server
- `/clerk-migrate` - Migrating users in from another auth provider
- `/clerk-custom-ui` - Custom flows & appearance
- `/clerk-nextjs-patterns` - Next.js patterns
- `/clerk-react-patterns` - React patterns
- `/clerk-react-router-patterns` - React Router patterns
- `/clerk-vue-patterns` - Vue patterns
- `/clerk-nuxt-patterns` - Nuxt patterns
- `/clerk-astro-patterns` - Astro patterns
- `/clerk-tanstack-patterns` - TanStack Start patterns
- `/clerk-expo` - Expo / React Native
- `/clerk-chrome-extension-patterns` - Chrome Extension patterns
- `/clerk-orgs` - Organizations
- `/clerk-billing` - Billing & subscriptions
- `/clerk-webhooks` - Webhooks
- `/clerk-testing` - Testing
- `/clerk-swift` - Swift/native iOS and macOS UI
- `/clerk-android` - Native Android
- `/clerk-backend-api` - Backend REST API

Or describe what you need and I'll recommend the right one.
