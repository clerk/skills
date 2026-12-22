# Clerk Skills styleguide

Use these rules for agent-facing setup prompts that will also be published as Clerk skills. They cover decisions that depend on meaning and therefore need human review instead of regular expressions that try to interpret prose.

## Automated validation and human review

The prompt invariant check handles rules with objective answers. It parses the canonical setup skill as Markdown and rejects:

- Global Clerk CLI installations.
- Bare or unversioned Clerk CLI commands.
- A required `clerk auth login` command before the first `clerk init` command.
- Missing or invalid framework quickstart `.md` links.
- Relative links, which resolve to the wrong place when Docs, Dashboard, or evals reuse the prompt.
- A "Connect Clerk" section that's missing, comes after `clerk init`, or doesn't wait for the user's answer.
- A missing or different command for installing Clerk's agent skills, or a `clerk init` without `--no-skills`.

The check covers command forms as written in `clerk-setup/SKILL.md`, not arbitrary shell syntax. When adding a new command form to the prompt, confirm the checker recognizes it and add a focused test if needed.

Reviewers are responsible for the meaning of the instructions. In particular, confirm that the user can decline to sign in and that accountless setup claims are limited to supported frameworks. Don't add regex checks that try to infer these meanings from ordinary English.

## Use the Clerk MCP server first

Offer to connect the Clerk MCP server before you use the Clerk CLI for account work, such as creating an application. Use the CLI for what the MCP server can't do yet, and say what that is, so the fallback is easy to remove later.

## Keep sign-in optional before initialization

A user doesn't need a Clerk account to start on a supported framework. Always offer a path without sign-in, and default to `clerk init` before `clerk auth login` on it.

The CLI has its own sign-in, separate from the MCP server's, and it's only needed for an existing Clerk application. If a prompt offers `clerk auth login` before its first `clerk init` command, put the login command in a section whose heading contains `(optional)`. The heading, not nearby body text, communicates that the step is optional. Explain why a user might choose that path, and don't run it without their approval.

> ❌

````md
## Sign in to Clerk

Sign-in is optional when the user wants to use an existing application.

```bash
npx -y clerk@latest auth login
```

## Initialize Clerk

```bash
npx -y clerk@latest init
```
````

> ✅

````md
## Sign in to Clerk (optional)

Stay signed out by default. Sign in before initialization only when the user asks to use an existing Clerk application.

```bash
npx -y clerk@latest auth login
```

## Initialize Clerk

```bash
npx -y clerk@latest init --app <application_id>
```
````

## Qualify accountless setup by framework support

Don't claim that every framework supports accountless setup. Tie accountless or temporary-development-key guidance to supported frameworks, and explain what happens on unsupported frameworks.

> ❌ Accountless setup provisions an application and writes temporary development keys.

> ✅ On supported frameworks, accountless setup provisions a claimable application and writes temporary development keys. Unsupported frameworks need real API keys.

Keep this condition close to each accountless claim. A qualification elsewhere in the prompt doesn't make a later, unconditional claim accurate.

## Word skill-only guidance so it holds when pasted

Docs quickstart cards and the Dashboard publish this prompt as plain text, pasted into agents that haven't loaded any Clerk skill. Write the commands for that agent, and put skill-only adjustments behind a condition the agent can check.

> ❌ Don't install Clerk's agent skills, because this skill already provides the setup guidance.

> ✅ Skip this if this agent already has Clerk's agent skills.

## Install agent skills only on a yes

Users have been given skills they declined, and not given skills they asked for. Ask about the skills separately from connecting Clerk, and install them with one command of their own. Don't let another command decide: `clerk init` installs them by default in an agent, so always pass `--no-skills`.

## Write links as Markdown links

Use `[descriptive text](url)` for every link. Agents reading the raw file still see the URL, and rendered Markdown shows readable text. Don't use bare URLs or URLs in parentheses after the text.

> ❌ Migration guide: https://clerk.com/docs/guides/development/migrating/overview

> ❌ Point them to Organizations (https://clerk.com/docs/guides/organizations/overview).

> ✅ See the [migration guide](https://clerk.com/docs/guides/development/migrating/overview).
