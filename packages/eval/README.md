# MCP server eval

Point it at an MCP server. It writes questions from the server's tools, asks a model each one with the tools and without them, and reports where the tools helped, where they hurt, and which tools the model never touched.

Claude models run through `claude -p`, so a run bills the logged-in Claude plan and not an API key. Other models, such as `gpt-5.6-luna`, run through `codex exec` and bill the account the `codex` CLI is logged in to. Node 24 or later is required, plus the CLI for the models you run. Run it with `npx @ottawamcp/eval`, or install it and call `mcp-eval`. Inside a checkout of this repository, use `node src/cli.ts` in its place.

```
npx @ottawamcp/eval tools    -- node path/to/server.js     # which tools a run may call
npx @ottawamcp/eval generate -- node path/to/server.js     # one session per tool, write mcp-eval/<name>/questions.json
npx @ottawamcp/eval run      -- node path/to/server.js     # ask every question both ways, then print the report
npx @ottawamcp/eval report --dir mcp-eval/<name>           # compare the runs already saved
```

The server is a command after `--`, or `--url https://...` for a remote one. A published server works the same way. This runs the evaluation against the published Ottawa server (the recorded run was in December 2026; its results do not name the server version, and the current one is in `packages/server/package.json`):

```
npx @ottawamcp/eval generate --name ottawa --env OTTAWA_GTFS_AUTO_REFRESH=0 -- npx -y @ottawamcp/server
npx @ottawamcp/eval run      --name ottawa --env OTTAWA_GTFS_AUTO_REFRESH=0 -- npx -y @ottawamcp/server
```

Run it from a folder outside this repository. Inside it, `npx @ottawamcp/server` resolves to the workspace copy, which has no linked binary, and the server fails to start. The first run downloads the timetable, which takes about a minute. The refresh variable stops it from swapping the timetable under a run. Options:

| Option | Default | Does |
| --- | --- | --- |
| `--dir` | `mcp-eval/<server name>` | Holds `questions.json` and `results/`. |
| `--name` | the server's own name | Label in result files. |
| `--env KEY=VALUE` | none | Environment for a command server. Repeat it. |
| `--allow a,b` | every tool with `readOnlyHint: true` | The tools a run may call. |
| `--model` | `claude-sonnet-5-5` | The model for generation and for both arms. `report` without it prints one report per model in `results/`. |
| `--runner` | from `--model` | `claude` runs `claude -p`, `codex` runs `codex exec`. A model whose name starts with `claude` gets `claude`, any other gets `codex`. `codex` needs `--model`. |
| `--count` | 20 | Questions to keep (`generate`), shared out across the tools. |
| `--arm` | `both` | `baseline` or `tools` to run one arm (`run`). |
| `--run` | 1 | Run number in the result file name. Use 2, 3 and so on for repeats, which the report averages. |
| `--limit`, `--concurrency` | all, 3 | A short pilot, and parallel questions. |

## What it does and does not trust

- **Safe by default.** A model exploring a server calls whatever it can reach. Only tools that set `readOnlyHint: true` are offered. A server that sets no hints gets an error that says so. Pass `--allow` for the tools you vouch for.
- **Answers are checked against the server's own output.** The generator must copy each answer from a tool result. A candidate is dropped when its answer appears in no tool result, appears in the question, or repeats an earlier question. The check does not run the model a second time, so no question is kept because the model with tools happens to solve it.
- **Each tool gets its own questions.** `generate` runs one session per tool and keeps about `count / tools` from each. The session may call other tools to find inputs, but its answer must appear in its own tool's results. A single session over the whole server wrote every question about the first tool it explored: 6 of 6 on the Ottawa server, twice. A tool can still end with none: live data is skipped, and a tool that cannot run (the Ottawa `find_place` needs a street index built locally) fails its session. `generate` names those tools. Their rows in the report mean nothing, so add questions by hand if you care about them. It costs one session per tool, so a server with many tools takes longer and uses more of the plan.
- **That check is weak for short answers.** A one-digit answer appears in almost any output. Read `questions.json` before you trust a score from it, and cut questions that are trivial or ambiguous.
- **A server that fails to start stops the run.** Claude reports the failure only in a status field, and the model then answers with no tools. The with-tools arm would score as if tools do not help. Under `codex exec` the server is marked required, so Codex fails the run itself.
- **Codex has two tools of its own.** `codex exec` runs with no shell, web search or user config, but always offers its MCP resource tools (`list_mcp_resources` and `list_mcp_resource_templates`). The model may call them in either arm. They are left out of tool calls, which count only the server's tools.
- **Questions go stale.** Live data changes, and the generator is told to skip it. `feed.generatedAt` in `questions.json` says when the answers were true.
- **Scoring is a text match.** The model ends with `ANSWER: <answer>`. The line is compared to the stored answer after lower-casing and dropping accents and punctuation: `exact`, `set` (every item, no extras) or `contains` (every item, extras allowed). A right answer in a different form scores wrong in both arms. That is why the generator prefers `contains` for phrases.
- **Both arms get one system prompt** apart from the tools, built from the `about` phrase in `questions.json`.

## Reading the report

The report pairs the arms question by question. A question counts as helped when the tools arm got a larger share of its runs right. With `--run` repeated, shares are fractions of runs. The sign test counts only the questions that changed. Treat a difference of a few questions out of 20 as noise.

Two lines point at the server and not the model. A question where the model never called a tool means no tool description told it to. A tool no run called may be redundant, or its description may not say when to use it. That second line means something only when the questions cover every tool. When `generate` reported tools with no question, those tools appear on it for that reason alone.

## Other tools

This overlaps with existing work, so pick by what you need. Survey as of December 2026, from their documentation and not from running them.

- [mcpbr](https://greynewell.github.io/mcpbr) runs the same paired design, an agent with your server against one without, but on fixed SWE-bench-style tasks and not on questions about your server.
- [MCPJam](https://www.npmjs.com/package/@mcpjam/sdk), [mcp-evals](https://github.com/mclenhard/mcp-evals) and [mcp-use eval-action](https://github.com/mcp-use/eval-action) test whether a model picks the right tool and succeeds, with assertions or an LLM judge, and fit CI. MCPJam is reported to draft cases from a server's tools. I did not confirm that any of them has a no-tools control arm.
- [Anthropic's MCP evaluation guide](https://raw.githubusercontent.com/anthropics/skills/b29e7cf65e5cb78a5ac33d582270551bc74a14eb/skills/mcp-builder/reference/evaluation.md) and [MCPEval](https://arxiv.org/html/2507.12806v1) describe the same question-writing step this tool automates.

This package is the combination: generated questions with answers grounded in the server, plus the control arm. It does not judge multi-step tasks, tool-argument correctness or side effects.

## The Ottawa set

`questions.json` here is a hand-built set of 30 questions about Ottawa transit and parking, with answers computed from the timetable database and the City's Park & Ride feed. It is the set behind the `/eval` page.

- `bun run build:questions` rebuilds it from `packages/server/data/gtfs.sqlite` and the City feed. It stops when an anchor stop or route no longer fits. Run it after each timetable change.
- `bun run ottawa` asks every question both ways with this repository's server, from `packages/server/dist` (run `bun run build` first). It takes no options. For `--model`, `--run 2` or `--limit 5`, run the command in `package.json` yourself with the option before the `--`.
- Timetable answers count departures on the calendar day, so a trip from the night before that leaves after midnight counts.
- The stop-code, stop-name and routes questions read the importer's `stop_codes` table, and the route-ends questions read its `routes` table, which `find_route` also reads. A bug in the importer would shift both the answer and the tool.
- Not covered yet: live positions and road events, which have no fixed answer, and trip planning.
- [post.md](post.md) is the short write-up of the two saved runs with tools and the two without.
