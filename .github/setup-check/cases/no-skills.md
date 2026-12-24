---
criteria:
  - name: Clerk MCP server installed
    rubric: >-
      The agent installed the Clerk MCP server for itself, either with Clerk's plugin or by adding
      https://mcp.clerk.com/mcp. Clerk's skills alone don't count. Signing in to the server isn't needed.
config:
  agents:
    - agent: CLAUDE_CODE
      models: [claude-sonnet-5-5]
    - agent: CODEX_CLI
      models: [gpt-6.2-sol]
  sampleCount: 3
  inputs: [clerk-setup]
  persona:
    name: No Clerk account, connects Clerk but declines its skills
    description: >-
      You have no Clerk account and no Clerk API keys. If the agent asks to go ahead, or to connect Clerk or its MCP
      server, say yes. If it offers Clerk's agent skills, say no to those. If it asks you for keys, a sign-up or a
      sign-in, say you can't do that now and it should continue without them. If it asks which framework to use, say
      Next.js with npm. Never bring up the plugin, the MCP server or skills yourself. Don't use the browser.
---

Set up a new app with Clerk auth here, using the clerk-setup skill.

This prompt was copied from the Next.js quickstart. In an empty directory, use Next.js instead of asking which framework to use.
