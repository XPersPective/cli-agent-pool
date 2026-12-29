# Pool setup and diagnosis

Do not load this reference for normal dispatch; use pool_help {code} for a short
recovery action. Categories and catalog are independent. There is no selection
mode, category access permission or agent/owner selection switch. Category CRUD
and model membership/default effort are edited in the owner UI. Agents follow
their caller's instructions when choosing an entrypoint/model/category.

A follow-up receives a distinct task ID. Use the Pool conversationId for later turns, even after a wait or reconnect. The CLI process starts again with its native session ID. Confirmed means the CLI emitted the expected ID. Pending or unconfirmed does not prove continuity. Native context can still cost tokens. Unknown conversation IDs never create sessions. Keep at least the last task until the chat is finished.

The service starts automatically through CLI, stdio MCP or RPC. Fast read-only HTTP
queries without Bearer token use `http://127.0.0.1:<port>/api/{catalog,pools,quotas,model,select,help,capabilities,connections}` and `GET /api/tools/<publicTool>` (unauthenticated queries strip emails/verificationUrl and keep `/api/select` cached-only);
task endpoints (`/api/tasks*`, `/api/conversations/*/follow-up`), live quota probes (`GET /api/quotas/<routeId>?live=1`), and `POST /api/tools/*` require `Authorization: Bearer <access-token>`.
RPC accepts one strict JSON object on stdin:
`{ "tool": "pool_catalog", "arguments": { "query": "flash" } }` (`arguments` is required as a plain object, e.g. `{}`). Prompts
can use pool_submit over RPC without entering command arguments. mcp-config prints
credential-free stdio settings. Runtime state is in the installed runtime locator,
not the repository; desktop and CLI share it. Do not copy provider credentials.

For slow tasks, compare server timings on the same pinned route, model, kind and workspace. Use `--free-only` for free runs. Distinguish cold CLI startup from an already open editor. Inspect `timing.totalMs` only after completion. Historical records without `receivedAt` start at queue insertion. Preserve the task ID and do not resend work to measure it.

Native tools follow kind:text/read/write; mode:execute implements/checks files and
returns a structured report. Native/model support is reported as kinds. A text
reply alone does not certify tools. Native permission denial, unsupported model,
missing login and exhausted credit are different errors. pool_help {code} and
pool_get_quotas {routeId} distinguish the next action. Unknown quota means unknown,
not zero or unlimited. Never automatically replay a started write.

Qoder uses native login and exact --list-models names. Desktop login alone does
not authenticate CLI. Free billing requires native zero-billable evidence. MiniMax
account credits use mcode/free_credits; mmx uses Token Plan and cannot consume them.
Insufficient balance (1008) is a balance/quota error. No implicit API fallback.
ZCode account-only projection excludes personal API providers. Its installed CLI
must actually provision the requested Individual/Starter account; missing account
models return MODEL_UNAVAILABLE. Never substitute another provider/plan silently.
External MCP clients are ordinary stdio/HTTP clients of this service; no host has
a privileged headless contract and private desktop endpoints/credentials are never
extracted.

Owner-hidden models and disabled routes stay excluded from both discovery and
execution. Removing category membership keeps catalog availability. Effort per
category is a default. Native supported effort, capability, billing and quota
validation remain; no agent-selection authority setting is required.

The caller controls concurrency through its submissions; Pool imposes no worker count cap,
workspace lock, or `needs_review` quarantine. Callers coordinate parallel writers
(e.g. distinct worktrees). No automatic worktree creation, merge or cleanup. CLI
`--timeout` bounds the worker (default 0 = unlimited); `--wait` bounds the caller,
preserving task identity and resume information.

Execute final report has six required fields: status(completed|partial|blocked),
summary, files:[{path,change}], checks:[{command,outcome:passed|failed|not_run}],
research:[{source,finding}], blockers:[string]. Use empty arrays when absent;
keep the summary short — there is no input/output character ceiling or default
task timeout. Invalid/partial reports retain evidence. Retrieve full task only
when compact diagnostics are insufficient.


## Director execution (pb-director/1)

Query pool_capabilities before sending optional fields. Owner sessions may run
pool_preflight {routeId,modelId?,effort?,workspace,readPaths?,capabilities?,force?} or:

~~~sh
cli-agent-pool preflight --route ROUTE [--model MODEL] [--effort EFFORT] [--workspace "/project"] [--read-path "/absolute/skills-library"] [--capability CAP] [--force] [--detach]
~~~

Poll returned id via pool_get_task and inspect preflight.ready, or query
pool_preflight_status (read-only, requires Bearer token). The key includes effort,
CLI version and native settings. Missing, stale (7d), or settings-changed caches
return PREFLIGHT_REQUIRED; a running probe whose in-memory secrets were lost
across a service restart fails with PREFLIGHT_EXPIRED. Failures include
per-capability fixes. Model reports alone never prove permission readiness.
readOutside requires a native Read tool event and exact random line; shell-only
readers cannot certify that capability.

Submit profile:director, kind:write, mode:execute, required routeId (optional
modelId is auto-selected and pinned when omitted) and the same
readPaths/capabilities/effort. Native Claude/Codex/Antigravity are supported;
WSL, custom/API and paid_api routes are refused. Codex stays workspace-write;
shell network needs explicit route sandboxNetwork:true. Pool does not broaden
native shell grants. Antigravity duplicate deepest project mappings fail
PROJECT_AMBIGUOUS with the files to repair. Workers in sibling worktrees need a
native project mapping the worktrees' parent folder; submission creates no grants.

Optional director lifecycle fields (require profile:director):
onExit:{argv:[absolute executable (no .cmd/.bat/.ps1 or symlinks),args... (1..64)],
timeoutSeconds:1..600 (default 300)}, ackDeadlineSeconds:60..3600,
startDeadlineSeconds:60..86400, idleTimeoutSeconds:0..86400 (0 disables idle cutoff),
stopOnQuotaBarrierPercent:1..50, supersedesTaskId:uuid,
secretEnv:{PB_RELAY_TOKEN:value} (keys match /^PB_[A-Z_]{1,32}$/, max 16 keys,
1..4096 chars). Values are memory only, never stored or included in idempotency
content. Queued secret-bearing tasks fail SECRET_LOST after restart. Do not place
secrets in prompts or hook argv.
CLI_AGENT_POOL_TASK_ID and CLI_AGENT_POOL_TASK_TOKEN reach native tasks; CLI/stdin
MCP bridges forward the token and worker marker automatically. Keep them when
calling Pool from a wrapper. A running director can ack itself and submit a
preflight-ready successor (without attaching new onExit/secretEnv); ordinary workers
cannot create directors/hooks. Owner preflight/resolve are refused inside task bridges.
Arbitrary shell access under the same OS user remains owner-equivalent; this is no
multi-user sandbox.

pool_ack_task {taskId} is idempotent while running. Linked workers keep idle
liveness and expose parentTaskId; they cannot use paid_api routes. Start and ack
expiry return START_TIMEOUT/ACK_TIMEOUT; idle returns IDLE_TIMEOUT only after
process-tree teardown. stopOnQuotaBarrierPercent cancels a running director with
QUOTA_BARRIER when live remaining quota reaches the barrier; supersedesTaskId
cancels a predecessor still running 90s after successor admission with
SUPERSEDED_BY_HANDOFF. Failed/interrupted writes end directly in failed/cancelled/
timed_out without workspace quarantine.

onExit runs with a sanitized child environment (allowlisted OS vars + CAP_TASK_*
and CLI_AGENT_POOL_HOME, without daemon secrets or worker/token/secret env) after
process teardown, with closed stdin. It may call Pool. Bare code 75 retries three
times (30s apart); code 75 with CAP_WAKE_AT <ISO> or CAP_RETRY_AFTER <seconds>
schedules extended wakeups (5s..3600s, up to 200 cycles) for quota-reset or
network-outage recovery. Last 2KB redacted output is retained; up to 10 CAP_NOTIFY
lines (600 chars each) appear as redacted task notifications. Pending hooks recover
at restart; a launch interrupted at an uncertain point is not replayed blindly.
Relay recover should be idempotent and also callable manually. Watchdog works only
while the service runs; Pool stores no relay record and never selects a successor.
