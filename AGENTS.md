# Clerk Skills

AI agent skills for Clerk authentication, packaged as one plugin for every agent harness, plus internal maintenance skills under `.agents/skills/`.

## Structure

The repo root is the plugin root.

```
skills/                            # one folder per skill, flat
plugin.json                        # Agent Plugins 1.0.0 manifest
mcp.json                           # Agent Plugins MCP config ("type": "streamable-http")
.mcp.json                          # Claude Code and older Codex MCP config ("type": "http")
.claude-plugin/plugin.json
.cursor-plugin/plugin.json
.codex-plugin/plugin.json          # also carries the OpenAI listing metadata
.antigravity-plugin/plugin.json    # Antigravity manifest; takes precedence over plugin.json there
mcp_config.json                    # Antigravity MCP config ("serverUrl", no "type")
```

`skills/` is flat because plugin loaders only look one level down. A category folder hides every skill inside it.

Internal maintenance skills live in `.agents/skills/`. Mirror each one into `.claude/skills/` with a symlink to the same directory.

## Plugin Registry

`.claude-plugin/marketplace.json`, `.cursor-plugin/marketplace.json`, `.agents/plugins/marketplace.json` - marketplace catalogs, each listing the one `clerk` plugin at `./`.

The manifests overlap on purpose: no single file is valid for every loader. `scripts/check-plugin.mjs` keeps them consistent and runs in CI with `pnpm run check`.

`.claude-plugin/plugin.json` has no `version` on purpose. Claude Code keeps users on their cached copy while `version` is unchanged; without it, every commit is an update.

## Contributing

Read `STYLEGUIDE.md` before editing agent-facing setup instructions. It separates semantic review rules from the mechanical prompt invariants enforced in CI.

1. Each skill needs `SKILL.md` with YAML frontmatter (`name`, `description`, `license`)
2. Place it in `skills/<skill-name>/`. The folder name must match the frontmatter `name`
3. Skill names use `clerk-` prefix (e.g. `clerk-nextjs-patterns`)
4. Plugin names are permanent. Renaming or removing one needs a `renames` entry in `.claude-plugin/marketplace.json`
5. Keep `SKILL.md` at or below 500 lines and its body at or below 5,000 estimated tokens. Run `pnpm run check:skill-length` and move detail into `references/`. CI estimates tokens from body bytes after collapsing whitespace; model token counts may differ
6. Format skill Markdown with Oxfmt via `pnpm run format:skills`; `pnpm run check:format` verifies it in CI

## CI checks

The `Test` and `Check` workflows in `.github/workflows/` run npm scripts backed by `scripts/`. Run `pnpm test` to test the checkers and `pnpm run check` to validate the skills.

The `Setup check` workflow tests PRs that change `skills/clerk-setup/`, except its `evals/`. Gauge has Claude Code and Codex set up Clerk with the PR's skill and with the one on `main`: in an existing Next.js app for a user who wants Clerk's agent skills, and in an empty directory for a user who declines them. Both users agree to connect Clerk, but can't sign in. It comments the report on the PR, skips drafts and forks, and has two checks:

- `Setup report is in` passes once the report is in, whatever the result. It fails if Gauge couldn't produce one, so re-run it.
- `Agents still install Clerk MCP` fails if the PR's agents do significantly worse at either of two things, or if too few runs could be graded: ending with the Clerk MCP server, and keeping to the user's answers. A run goes against the answers if the skills don't match what the user said, or it runs a command that needs a Clerk sign-in, or it installs the Clerk CLI globally. To try again, choose **Re-run all jobs**.

Before spending Gauge credits, run the local evals in `evals/clerk-setup/`. They give Claude Code or Codex a temporary app, a stand-in Clerk MCP server, and a simulated user, then grade what the agent did:

```bash
node evals/clerk-setup/run.mjs --agent codex --case signed-in-next
```

Leave out `--case` to run every case. The cases are in `cases.mjs`, and the options and one-time sign-in steps are at the top of `run.mjs`.

To run the Gauge check before pushing, sign in to Gauge with `npx @withgauge/cli auth login`. Then compare your changes with a copy of the skill from `main`:

```bash
MAIN_SKILL_DIR="$(mktemp -d)"
git archive origin/main:skills/clerk-setup | tar -x -C "$MAIN_SKILL_DIR"
node .github/setup-check/check.mjs "$MAIN_SKILL_DIR" skills/clerk-setup
```
