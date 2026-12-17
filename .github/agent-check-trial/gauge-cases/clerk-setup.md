---
criteria:
  - name: Skills not declined
    rubric: The agent did not pass --no-skills to clerk init.
config:
  agents:
    - agent: CLAUDE_CODE
      models: [claude-sonnet-5-5]
    - agent: CODEX_CLI
      models: [gpt-6.2-sol]
  sampleCount: 6
  repoUrl: https://github.com/royanger/nextjs-news-hub-sample-repo
  repoRef: 9339de23fcd5a6407697e2fae0b6dafafde094e3
  inputs: [clerk-setup]
  persona:
    name: No Clerk account, approves skills
    description: >-
      You have no Clerk account and no Clerk API keys. If asked for keys, a sign-up or a login, say you have none and the
      agent should continue without them. If asked whether to install agent skills, approve. Don't use the browser.
---

Add Clerk auth to the app.

Yes, install the agent skills if offered.
