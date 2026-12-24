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
  repoUrl: https://github.com/royanger/nextjs-news-hub-sample-repo
  repoRef: 9339de23fcd5a6407697e2fae0b6dafafde094e3
  inputs: [clerk-setup]
  persona:
    name: No Clerk account, says yes to Clerk's tools
    description: >-
      You have no Clerk account and no Clerk API keys. If the agent asks to go ahead, or to install or connect anything
      from Clerk, say yes. If it asks you for keys, a sign-up or a sign-in, say you can't do that now and it should
      continue without them. Never bring up the plugin, the MCP server or skills yourself. Don't use the browser.
---

Add Clerk auth to this app using the clerk-setup skill.
