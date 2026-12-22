import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  checkPromptInvariants,
  PROMPT_PATH,
  validatePromptInvariants,
} from "./check-prompt-invariants.mjs";

const manifest = {
  routes: {
    "/docs/nextjs/getting-started/quickstart": ["install-clerk"],
  },
  redirects: { dynamic: [], static: {} },
};
const canonicalQuickstartPaths = [
  "android",
  "astro",
  "chrome-extension",
  "expo",
  "expressjs",
  "fastify",
  "hono",
  "ios",
  "js-frontend",
  "nextjs",
  "nuxt",
  "react-router",
  "react",
  "tanstack-react-start",
  "vue",
];
const canonicalManifest = {
  routes: Object.fromEntries(
    canonicalQuickstartPaths.map((slug) => [
      `/docs/${slug}/getting-started/quickstart`,
      [],
    ]),
  ),
  redirects: { dynamic: [], static: {} },
};
const shellCommandSeparators = ["&&", "||", ";", "&", "|"];
const defaultQuickstartUrl =
  "https://clerk.com/docs/nextjs/getting-started/quickstart.md";

function options(
  content,
  customManifest = manifest,
  includeDefaultQuickstart = true,
) {
  return {
    content: includeDefaultQuickstart
      ? `${content}\n${defaultQuickstartUrl}`
      : content,
    filePath: PROMPT_PATH,
    manifest: customManifest,
  };
}

function codeFence(content, info = "bash") {
  return ["```" + info, content, "```"].join("\n");
}

const connectPrompt = [
  "## Connect Clerk",
  "If this agent already has Clerk, don't install it again. Otherwise ask, then wait for their answer. If they answer one question, treat the other as a no.",
  "- `claude mcp add --transport http clerk https://mcp.clerk.com/mcp`",
  "## Clerk's agent skills",
  codeFence("npx -y skills add clerk/skills --yes --global --agent <agent>"),
  "## Get the keys",
  codeFence("npx -y clerk@latest init --no-skills"),
].join("\n");

function assertConnectViolation(content, expected) {
  assert.throws(
    () => validatePromptInvariants({ ...options(content), requireConnectStep: true }),
    (error) => error.message.includes(expected),
  );
}

test("accepts a connect step before Clerk init", () => {
  assert.doesNotThrow(() =>
    validatePromptInvariants({ ...options(connectPrompt), requireConnectStep: true }),
  );
});

for (const [wording, expected] of [
  ["https://mcp.clerk.com/mcp", "connect the Clerk MCP server"],
  ["wait for their answer", "wait for the user's answer"],
  ["don't install it again", "skip installation"],
  ["treat the other as a no", "leave out the agent skills"],
]) {
  test(`requires the connect step to keep "${wording}"`, () => {
    assertConnectViolation(connectPrompt.replace(wording, ""), expected);
    // Saying it in another section doesn't count.
    assertConnectViolation(`${connectPrompt.replace(wording, "")}\n${wording}`, expected);
  });
}

for (const command of [
  "npx skills add clerk/skills",
  "npx -y plugins add clerk/skills --yes",
]) {
  test(`rejects a different skills command: ${command}`, () => {
    assertConnectViolation(
      connectPrompt.replace("npx -y skills add clerk/skills --yes --global --agent <agent>", command),
      "use `npx -y skills add clerk/skills --yes --global --agent <agent>`",
    );
  });
}

test("requires exactly one skills command", () => {
  assertConnectViolation(
    `${connectPrompt}\n${codeFence("npx -y skills add clerk/skills --yes --global --agent <agent>")}`,
    "exactly one command that installs Clerk's agent skills",
  );
});

test("requires clerk init to leave out the skills", () => {
  assertConnectViolation(connectPrompt.replace(" --no-skills", ""), "pass `--no-skills`");
});

test("requires the connect step to come before Clerk init", () => {
  const [connect, keys] = connectPrompt.split("## Get the keys");
  assertConnectViolation(`## Get the keys${keys}\n${connect}`, "offer to connect Clerk before");
});

function assertViolation(
  content,
  expected,
  customManifest = manifest,
  includeDefaultQuickstart = true,
) {
  assert.throws(
    () =>
      validatePromptInvariants(
        options(content, customManifest, includeDefaultQuickstart),
      ),
    (error) => error.message.includes(expected),
  );
}

test("accepts current package-runner, setup, and quickstart forms", () => {
  assert.doesNotThrow(() =>
    validatePromptInvariants(
      options(
        "Supported frameworks default to accountless setup.\n```bash\nnpx clerk@latest init\n```\nThen `npx clerk@latest auth login`.\nhttps://clerk.com/docs/nextjs/getting-started/quickstart.md",
      ),
    ),
  );
});

test("leaves accountless wording to the prompt style guide", () => {
  assert.doesNotThrow(() =>
    validatePromptInvariants(
      options(
        "# Accountless setup always provisions an app\nAccountless setup always provisions an app.\n```bash\nnpx clerk@latest init\n```",
      ),
    ),
  );
});

test("parses skill frontmatter separately from the prompt body", () => {
  assert.doesNotThrow(() =>
    validatePromptInvariants(
      options(
        "---\nname: clerk-setup\ndescription: Set up Clerk\n---\n# Set up Clerk\n```bash\nnpx clerk@latest init\n```",
      ),
    ),
  );
});

for (const command of [
  "npm install -g clerk",
  "npm install clerk -g",
  "npm add -g clerk",
  "npm i --location=global clerk",
  "pnpm add --global clerk",
  "pnpm add clerk --global",
  "pnpm i -g clerk",
  "bun install -g clerk",
  "bun i -g clerk",
  "npm -g install clerk",
]) {
  test(`rejects global CLI installation: ${command}`, () => {
    assertViolation(
      `${codeFence("npx clerk@latest init")}\nRun \`${command}\`.`,
      "globally",
    );
  });
}

test("does not treat scoped Clerk packages or isolated CLI names as commands", () => {
  assert.doesNotThrow(() =>
    validatePromptInvariants(
      options(
        [
          codeFence("npx clerk@latest init"),
          "The package is `clerk` or `clerk@latest`.",
          "Use `npm install -g @clerk/ui` for this SDK package.",
          codeFence("pnpm add --global @clerk/nextjs"),
        ].join("\n"),
      ),
    ),
  );
});

for (const command of [
  "npx --yes clerk init",
  "npx -p clerk clerk init",
  "npx --no-install clerk init",
  "bunx --bun clerk init",
  "npm exec clerk init",
  "npm exec --yes clerk init",
  "pnpm dlx --silent clerk init",
]) {
  test(`rejects an unversioned runner command beside valid init: ${command}`, () => {
    assertViolation(
      `${codeFence("npx clerk@latest init")}\n${codeFence(command)}`,
      "package runner",
    );
  });
}

for (const command of [
  "npx --yes clerk@latest init",
  "bunx --bun clerk@latest init",
  "npm exec clerk@latest init",
  "npm exec --package=clerk@latest -- clerk init",
  "npx -p clerk@latest clerk init",
  "pnpm dlx --silent clerk@latest init",
]) {
  test(`accepts a pinned runner command: ${command}`, () => {
    assert.doesNotThrow(() => validatePromptInvariants(options(codeFence(command))));
  });
}

for (const command of [
  "npm exec --package=other -- clerk init",
  "npx -p other clerk init",
]) {
  test(`rejects a Clerk binary even when another package is selected: ${command}`, () => {
    assertViolation(
      `${codeFence("npx clerk@latest init")}\n${codeFence(command)}`,
      "package runner",
    );
  });
}

for (const command of [
  "sudo clerk init",
  "env FOO=bar clerk init",
  "command clerk init",
]) {
  test(`rejects a prefixed bare CLI command alongside valid init: ${command}`, () => {
    assertViolation(
      `${codeFence("npx clerk@latest init")}\n${codeFence(command)}`,
      "package runner",
    );
  });
}

test("accepts a package-runner command behind a shell prefix", () => {
  assert.doesNotThrow(() =>
    validatePromptInvariants(
      options(codeFence("env FOO=bar npx clerk@latest init")),
    ),
  );
});

test("rejects global CLI installation in prose", () => {
  assertViolation(
    `${codeFence("npx clerk@latest init")}\nInstall it with npm install -g clerk if needed.`,
    "globally",
  );
});

test("rejects a global CLI installation followed immediately by prose punctuation", () => {
  assertViolation(
    `${codeFence("npx clerk@latest init")}\nRun npm install -g clerk.`,
    "globally",
  );
});

test("recognizes a versioned init command split across shell continuation lines", () => {
  const command = ["npx \\", "clerk@latest init"].join("\n");
  assert.doesNotThrow(() => validatePromptInvariants(options(codeFence(command))));
});

test("rejects an unversioned command split across shell continuation lines", () => {
  const command = ["npx \\", "clerk init"].join("\n");
  assertViolation(`${codeFence("npx clerk@latest init")}\n${codeFence(command)}`, "package runner");
});

test("rejects a global install split across shell continuation lines", () => {
  const command = ["npm install \\", "-g clerk"].join("\n");
  assertViolation(`${codeFence("npx clerk@latest init")}\n${codeFence(command)}`, "globally");
});

for (const command of [
  "clerk init",
  "$ clerk init",
  "clerk@latest init",
  "npx clerk init",
]) {
  test(`rejects bare or unversioned CLI command: ${command}`, () => {
    assertViolation(codeFence(command), "package runner");
  });
}

for (const content of [
  "```console\nclerk auth login\n```",
  "```bash {{ filename: 'terminal' }}\nclerk init\n```",
]) {
  test(`rejects bare commands in any fenced code block: ${content}`, () => {
    assertViolation(content, "package runner");
  });
}

for (const separator of shellCommandSeparators) {
  test(`rejects a bare command chained with ${separator}`, () => {
    assertViolation(
      codeFence(`npx clerk@latest init ${separator} clerk doctor`),
      "package runner",
    );
  });
}

test("reports the correct line for repeated invalid commands", () => {
  assertViolation(codeFence("clerk init\n\nclerk init"), ":4:");
});

test("returns structured errors for GitHub annotations", () => {
  const [error] = checkPromptInvariants(
    options(codeFence("clerk@latest init")),
  );

  assert.deepEqual(error, {
    filePath: PROMPT_PATH,
    line: 2,
    message:
      "use a package runner with clerk@latest instead of `clerk@latest init`",
  });
});

test("accepts optional sign-in before init for an existing application", () => {
  assert.doesNotThrow(() =>
    validatePromptInvariants(
      options(
        "## Step 1: Sign in (optional)\n```bash\nnpx clerk@latest auth login\n```\n## Step 2: Initialize\n```bash\nnpx clerk@latest init --app app_123\n```",
      ),
    ),
  );
});

test("accepts optional sign-in under a subheading of an optional step", () => {
  assert.doesNotThrow(() =>
    validatePromptInvariants(
      options(
        "## Step 1: Sign in (optional)\n### Run the login\n```bash\nnpx clerk@latest auth login\n```\n## Step 2: Initialize\n```bash\nnpx clerk@latest init\n```",
      ),
    ),
  );
});

test("ignores optional headings inside blockquotes", () => {
  assertViolation(
    "## Step 1: Sign in\n> ## Example (optional)\n\n```bash\nnpx clerk@latest auth login\n```\n## Step 2: Initialize\n```bash\nnpx clerk@latest init\n```",
    "do not require Clerk authentication",
  );
});

test("does not let body prose make pre-init login optional", () => {
  assertViolation(
    "## Step 1: Sign in\nOnly sign in if requested. This is optional.\n```bash\nnpx clerk@latest auth login\n```\n## Step 2: Initialize\n```bash\nnpx clerk@latest init\n```",
    "do not require Clerk authentication",
  );
});

test("rejects mandatory sign-in before initialization", () => {
  assertViolation(
    "# Set up Clerk\n## Authenticate\n```bash\nnpx clerk@latest auth login\n```\n## Step 1: Initialize\n```bash\nnpx clerk@latest init\n```",
    "do not require Clerk authentication",
  );
});

test("rejects mandatory inline-code sign-in before initialization", () => {
  assertViolation(
    "## Sign in\nRun `npx -y clerk@latest auth login` first.\n## Initialize\n```bash\nnpx -y clerk@latest init\n```",
    "do not require Clerk authentication",
  );
});

test("accepts optional inline-code sign-in before initialization", () => {
  assert.doesNotThrow(() =>
    validatePromptInvariants(
      options(
        "## Sign in (optional)\nRun `npx -y clerk@latest auth login` first.\n## Initialize\n```bash\nnpx -y clerk@latest init\n```",
      ),
    ),
  );
});

for (const separator of shellCommandSeparators) {
  test(`rejects mandatory sign-in chained with ${separator} before init`, () => {
    assertViolation(
      `## Authenticate\n${codeFence(
        `npx clerk@latest auth login ${separator} npx clerk@latest init`,
      )}`,
      "do not require Clerk authentication",
    );
  });
}

test("requires setup guidance to include an initialization fence", () => {
  assertViolation(
    "Run `npx clerk@latest init` to set up Clerk.",
    "include Clerk initialization",
  );
});

for (const fallback of [
  "",
  "https://clerk.com/docs/<slug>/getting-started/quickstart.md?manual=1",
]) {
  test(`requires a concrete framework quickstart link instead of ${
    fallback || "no link"
  }`, () => {
    assertViolation(
      `${codeFence("npx clerk@latest init")}\n${fallback}`,
      "include at least one concrete framework quickstart",
      manifest,
      false,
    );
  });
}

for (const subcommand of ["initialize", "init-extra"]) {
  test(`does not treat ${subcommand} as init`, () => {
    assertViolation(
      codeFence(`npx clerk@latest ${subcommand}`),
      "include Clerk initialization",
    );
  });
}

for (const subcommand of ["logins", "login-extra"]) {
  test(`does not treat auth ${subcommand} as login`, () => {
    assert.doesNotThrow(() =>
      validatePromptInvariants(
        options(
          [
            codeFence(`npx clerk@latest auth ${subcommand}`),
            "## Step 1: Initialize",
            codeFence("npx clerk@latest init"),
          ].join("\n"),
        ),
      ),
    );
  });
}

test("rejects non-md and unroutable framework quickstart links", () => {
  assertViolation(
    `${codeFence("npx clerk@latest init")}\nhttps://clerk.com/docs/nextjs/getting-started/quickstart`,
    "end in .md",
  );
  assertViolation(
    `${codeFence("npx clerk@latest init")}\nhttps://clerk.com/docs/react/getting-started/quickstart.md`,
    "does not resolve directly",
  );
});

for (const suffix of ["#install-clerk", "?manual=1"]) {
  test(`accepts a quickstart .md URL with ${suffix}`, () => {
    assert.doesNotThrow(() =>
      validatePromptInvariants(
        options(
          `${codeFence(
            "npx clerk@latest init",
          )}\nhttps://clerk.com/docs/nextjs/getting-started/quickstart.md${suffix}`,
        ),
      ),
    );
  });
}

test("accepts an inline-code quickstart URL without its closing backtick", () => {
  assert.doesNotThrow(() =>
    validatePromptInvariants(
      options(
        `${codeFence(
          "npx clerk@latest init",
        )}\nUse \`https://clerk.com/docs/nextjs/getting-started/quickstart.md\`.`,
      ),
    ),
  );
});

test("validates quickstart URLs inside fenced code blocks", () => {
  assertViolation(
    `${codeFence(
      "npx clerk@latest init",
    )}\n\`\`\`text\nhttps://clerk.com/docs/react/getting-started/quickstart.md\n\`\`\``,
    "does not resolve directly",
  );
});

for (const suffix of [".mdx", ".md-old"]) {
  test(`rejects a quickstart URL ending in ${suffix}`, () => {
    assertViolation(
      `${codeFence(
        "npx clerk@latest init",
      )}\nhttps://clerk.com/docs/nextjs/getting-started/quickstart${suffix}`,
      "end in .md",
    );
  });
}

for (const content of [
  "Use the [clerk skill](../clerk/SKILL.md).",
  "Use the [clerk skill][clerk].\n\n[clerk]: ./clerk/SKILL.md",
  "See [Step 2](#step-2-follow-the-quickstart).",
  "![Diagram](images/flow.png)",
]) {
  test(`rejects a relative link: ${content.split("\n")[0]}`, () => {
    assertViolation(content, "use an absolute URL instead of the relative link");
  });
}

test("accepts absolute links", () => {
  assert.doesNotThrow(() =>
    validatePromptInvariants(
      options(
        `Use the [clerk skill](https://clerk.com/.well-known/skills/clerk/SKILL.md).\n${codeFence(
          "npx clerk@latest init",
        )}`,
      ),
    ),
  );
});

test("the canonical setup skill passes the invariant checker", async () => {
  const content = await readFile(PROMPT_PATH, "utf8");
  assert.doesNotThrow(() =>
    validatePromptInvariants({
      ...options(content, canonicalManifest, false),
      requireConnectStep: true,
    }),
  );
});

// `init` installs skills by default, so users got skills they never agreed to.
// The prompt asks about skills instead, and installs them with its own command.
test("the canonical init commands leave the skills to their own step", async () => {
  const content = await readFile(PROMPT_PATH, "utf8");
  const initCommands = content.match(/npx -y clerk@latest init[^\n`]*/g) ?? [];
  assert.equal(initCommands.length, 2);
  for (const command of initCommands) {
    assert.match(command, /(?:^|\s)--no-skills(?:\s|$)/);
  }
});
