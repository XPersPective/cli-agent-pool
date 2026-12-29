# Architecture and acceptance boundary

The product is standalone. Every external client — a coding CLI over `stdio` MCP,
an editor, or any tool configured as an ordinary MCP client — reaches the same
bounded, agent-only JSON RPC surface. No host integration, harness or planner
dependency exists: relay decisions, plans and evidence belong to the caller.
Caller quota reserves can only raise owner minimums.

One local Node process owns configuration, the SQLite task database, write-only
custom API secret files, quota/plan snapshots, admission and its own web dashboard
on `127.0.0.1:43127`. MCP tools are equally available to Codex, Claude, Antigravity
or any MCP client. An optional companion Remote PWA (`remote/`, default `127.0.0.1:43128`,
opt-in Tailscale bind via `cli-agent-pool remote --host tailscale`) bridges paired
mobile/desktop browsers to the local Pool over loopback without exposing the core
Pool port directly.

## Decisions

1. Discover and reuse all installed AI CLIs on the host machine (`codex`, `claude`, `opencode`, `zcode`, `qwen`, `mcode`, `mmx`, `kimi`, `mimo`, `agy`, `omniroute`, `lmstudio`, `ollama`, `aider`, `kilocode`, `hermes`) plus arbitrary user-defined CLIs via `adapter: 'custom'` (`argsTemplate`). No host plugin is required.
2. Read local model catalogs directly from each tool's non-secret configuration (`~/.zcode/v2/config.json`, `~/.qwen/settings.json`, `~/.config/opencode/opencode.json`, `~/.codex/models_cache.json`, `~/.minimax/config.yaml`, `~/.kimi-code/config.toml`, `~/.ollama/models`, `lms ls --json`) without ever copying or exposing credentials, and allow one-click bulk import (`scan-import`).
3. Support five explicit billing/plan declarations per route:
   - `subscription`: Official vendor CLI subscription (`codex`, `claude.ai`, `agy`, etc.).
   - `token_plan`: Fixed-quota coding/token plans (e.g. Z.AI GLM Coding Plan on `zcode`, Qwen/DashScope Coding Plan on `qwen`/`claude`/`opencode`, MiniMax Token Plan on `mcode`/`mmx`, Kimi Coding Plan on `kimi`).
   - `free_credits`: Daily or promotional account credits, such as MiniMax Code `mcode` account credits. MiniMax `mmx` is a separate Token Plan CLI and does not expose those Code credits.
   - `free`: Zero-cost models discovered from OpenCode (`cost.input === 0 && cost.output === 0`), `:free` models on ZCode/OpenRouter, or local models (`lmstudio`, `ollama`).
   - `paid_api`: Metered pay-per-token API routes. Never used as an implicit fallback; excluded from automatic selection unless `routeId` is explicitly requested or the owner opts in with `autoSelect: true`, and always ranked behind non-metered routes.
4. Support custom API providers through two protocol slots without building a custom HTTP agent loop:
   - **Anthropic-compatible (`api.protocol = 'anthropic'`)**: executed via Claude Code (`claude`) with per-process `ANTHROPIC_BASE_URL` and `ANTHROPIC_AUTH_TOKEN` injected from the write-only local secret store (`<CLI_AGENT_POOL_HOME>/secrets/<secretRef>.key`).
   - **OpenAI-compatible (`api.protocol = 'openai'`)**: executed via OpenCode (`opencode`) with per-process `OPENCODE_CONFIG_CONTENT` configuring `@ai-sdk/openai-compatible` and enforcing read/write tool permissions.
5. Keep provider credentials out of `config.json`, MCP responses and browser responses. Custom API keys are write-only via owner management operations (`/ui` `secret` / `/manage` `save`).
6. Use one Streamable HTTP MCP owner and a lightweight `stdio` proxy so every coding tool shares one SQLite task owner.
7. CLI Agent Pool routes and runs CLI tasks without imposing workspace locks or review quarantines; callers and orchestrators decide when multiple agents share a project folder.
8. The browser handoff exposes fixed provider links and import formats without making provider requests. The operator submits prompts in the provider's browser tab and imports a selected response. Import creates a new directory in an existing workspace, requires owner authorization on local HTTP and a paired device with a shared or allowed workspace on Remote, and returns the path as external data. Imported files are stored verbatim and are available for a subsequent normal task under that task's native permissions.

## Admission and quota scope

The selector and the final admission path both use `rejectionReason`. A model
marked `paid_api` requires the same declaration on its route even when selected
by ID. An incompatible OpenCode major version detected by the quota adapter
blocks that route. A successful owner probe can clear a predicted OpenCode free
cooldown. Ordinary task submissions cannot request that exception.

`web/pool-state.js` contains the shared quota matching, expiry and percentage
rules. `src/quotas.js` distinguishes measured windows, usage estimates and
provider rejections. A shorter ambiguous rejection cannot shorten a longer
free-tier wait. The mixed OpenCode catalog and direct OpenRouter API use
different model ID namespaces. An explicitly live read invokes the quota reader,
coalescing concurrent reads for the same route. Background inventory and the
overview may use cached observations. A known reset can affect internal ranking
without fabricating a new measured percentage.

`publicQuotaWindows` intersects model scopes with enabled pool membership before
the cached or live response leaves the service. An empty intersection omits the
window. A general window still applies to the account. The original provider
scope remains available to admission if the owner adds a new model.

## State and recovery

`queued -> starting -> running -> succeeded | failed | timed_out`
Cancellation passes through `cancelling`; a confirmed process-tree teardown ends
the task in `cancelled`. Failed, cancelled, timed-out or interrupted tasks end directly
in `failed`, `cancelled` or `timed_out` without locking or quarantining the workspace.
Multiple agents (read, text, write, director and linked workers) may execute concurrently
in the same project workspace.

### Remote chat persistence

The Remote CLI takes a separate SQLite ownership lock per state file. This
prevents two ports from writing the same JSON store. The private endpoint
preference stores the requested mode, the bound port and whether automatic
startup is enabled. A local-only listener never auto-selects a detected VPN.
Explicit stop waits for socket closure and lock release. A background child
rechecks the preference after acquiring the lock.

`remote/turn-journal.js` handles submission identity and recovery. Each chat
serializes sends. Before Pool admission the server persists a pending turn with
the original key. A single write, file sync and rename then replace that intent
with both messages, the task ID and the associated session. A read may recover
the original task by key. It cannot submit work. An inconclusive lookup retains
the intent. After a confirmed missing task an explicit retry of the same payload
reuses the original Pool key, even when the browser generated a new client key.
A failed live update stays dirty for bounded retries and a final flush on close.

`remote/public/chat-drafts.js` keeps unsent edits in page memory by chat.
An acknowledgement clears only the submitted revision and submitted attachments.
Switching chats preserves unsent drafts. Manual reload or closing the tab still
discards these local drafts.

## Trust and persistence

Single-user local service on `127.0.0.1`. Model/tool results are untrusted text.
The panel renders them only through DOM `textContent` and never executes returned content.
Workspaces, prompts, results and write-only API secrets live in the local application data
directory (`%LOCALAPPDATA%\cli-agent-pool` or `~/.local/share/cli-agent-pool`), never in the repository.

Configuration changes use schema validation, revision checks, fsync and atomic
rename. A SQLite write lock holds the revision check and rename together across
service and CLI processes. Quota snapshots include observation time, expire for routing after 60 seconds
and are cached for at least 15 seconds. Missing token-plan subscriptions (`subscription: 'none'`)
block `subscription` and `token_plan` routes but allow `free_credits` routes (such as MiniMax Code account credits). The `mmx` quota endpoint reports Token Plan usage, not MiniMax Code daily/account credits.
Background maintenance (`src/background.js`) refreshes every enabled route's quota about every
10 minutes and rescans catalogs at startup and every 6 hours (`CLI_AGENT_POOL_NO_BACKGROUND=1`
disables it). Provider third-party/individual quota rejections become per-route cooldown windows
(`cooldown: true`, remaining 0, `resetsAt`) persisted with the snapshot and excluded by the selector
until reset (`QUOTA_COOLDOWN`). Google account verification is `verification_required`
(`VERIFICATION_REQUIRED`); its continuation URL is accepted only as `https://accounts.google.com`,
kept in the owner snapshot and stripped from public API, MCP and task output. Account identity is
`accountLabel` (owner label, then known e-mail persisted in route config, else
`<Tool> — giriş yapılmamış hesap`); route ids never change. Quota windows map to models after
stripping effort suffixes: direct scope match first, then a dash-boundary prefix match. The shared Antigravity Gemini
group carries the `gemini` scope: it covers every Gemini model, including names released later,
except Argon and the models listed in the window's `excludeModels` (metered in their own bucket). The quota
overview reports the covered pooled model IDs in place of the family scope.

## Verified capabilities

- Local Windows system-wide discovery across 16 CLI adapters (13 installed CLIs and 64 models discovered automatically on the host, including `codex`, `claude`, `opencode`, `zcode`, `qwen`, `mcode`, `mmx`, `kimi`, `mimo`, `agy`, `omniroute`, `lmstudio`, `hermes`):
  - ZCode (`C:\Program Files\ZCode\resources\glm\zcode.cjs`) headless `-p --json` execution with its bundled provider catalog supplied through `ZCODE_BUILTIN_PROVIDER_CONFIG_FILE`, the single ZCode default model (ZCode `-p` has no model flag), read-only tool disallowing, and native Z.AI monitor quota.
  - Native quota layer (`src/quotas.js`): Claude OAuth usage, Z.AI monitor, Antigravity Cloud Code, Kimi Code, MiniMax Coding Plan and OpenRouter key/credits; no external quota tool. Credentials are read from each CLI's own store into memory for one request only.
  - Real Codex model discovery and live MCP task execution.
  - OpenCode JSONL event parsing, automatic free model catalog discovery (`opencode models --verbose --pure`), and OpenAI-compatible custom API execution via `OPENCODE_CONFIG_CONTENT`.
  - Claude Code subscription verification (`claude.ai`), token-plan / third-party Coding Plan support (`billing: 'token_plan'`), and Anthropic-compatible custom API execution via isolated environment variables.
  - MiniMax Code (`mcode`) account credits (`billing: 'free_credits'`) vs Token Plan billing; MiniMax CLI (`mmx`) Token Plan auth/quota inspection. The latter does not expose the former's account-credit balance.
  - Qwen Code `~/.qwen/settings.json` multi-provider model discovery and `stream-json` result envelope parsing with request-scoped native plan/auto-edit tools.
  - Kimi Code (`kimi`), Xiaomi MiMoCode (`mimo`), Google Antigravity (`agy`), OmniRoute (`omniroute`), LM Studio (`lmstudio`), Ollama (`ollama`), and Custom CLI (`argsTemplate`) support.
  - Gemini CLI removed.
  - Standalone dashboard verified with one-click system scan/import (`scan-import`), CLI route setup, Custom API (Anthropic/OpenAI slot) setup, Custom CLI template setup, plan/credit badges, and CLI login guidance.

## Pool grouping and workspace dashboard

Categories are owner-editable data with stable IDs and display names. The owner UI can create, rename and remove arbitrary categories and manage model memberships with a default effort per category from the discovered catalog. Removing membership keeps owner catalog access in the management UI while removing agent visibility. Removing a category removes only those membership references. Legacy selectionMode/groupingMode inputs migrate out of saved/public config; existing explicit memberships and free-category membership are preserved once.

Agents interact strictly with pooled models (models belonging to at least one active owner category). Unassigned catalog models are owner-UI-only (plus owner `probeModel`) and fail closed with `MODEL_NOT_IN_POOL` on agent discovery, `pool_select`, `pool_submit`, `/api/model`, `/api/select`, and `/api/tasks`. When the caller specifies `group`, that category strictly overrides defaults (never falling back to other categories or the catalog). A supported requested effort overrides the category default. Hidden models, disabled routes/models, native permissions, capabilities, explicit paid billing and quota reserves still apply. Legacy non-paid autoSelect flags do not act as a caller selection authority.

pool_help provides a short map and per-error recovery. pool_list_pools is the primary agent discovery entry (without a group it returns category summaries; with a group it yields a bounded model page). pool_catalog returns pool-only summaries/pages across models assigned to owner categories. Default page size is 12, maximum 40, with nextOffset. Cached model quota summaries accompany entries; live quota is queried separately. Compatibility list aliases are bounded. Task results default to compact. Owner UI category edits retain revision conflict checks and preserve unrelated drafts.
Multiple MCP clients share one local service and existing workspace scheduling;
this is not a remote multi-tenant identity system.

Claude catalogs come from its control initialization response without submitting a
user message. Resolved model IDs replace ambiguous aliases while preserving owner
memberships. The same merge routine serves CLI refresh and browser import. Owner
drafts are merged against their original saved base after catalog scans, preserving
unsaved changes independently of newly persisted catalog metadata.

Only the authenticated owner UI may open the Windows folder picker. A content-hashed
GUI helper is compiled from packaged C# using the inbox .NET Framework compiler into
the private application data directory. It uses the Windows IFileDialog folder mode,
returns only a validated selected path, and does not write recent-file history.
Its compiler and GUI process use the existing supervisor/Job Object ownership and
bounded output/timeout. No generated executable or runtime copy is committed to the repo.
The C# source is shipped; generated executables and copies remain outside the repo.

The workspace composer places dictation and submit controls inside the input box.
Speech uses browser recognition only after user interaction. Project/task results
and attached skill instructions are rendered with textContent. Settings are a separate page with initially collapsed connection/form sections.
Catalogs render every model in the chosen route inside a native scrolling region,
without pagination. Quota details default open with readable remaining percentages,
model-specific/global toggles and remaining-value progress bars. Scroll position and
individual disclosure state survive quota refresh. No project is auto-selected from
configuration or the installation directory; native project selection still uses
server-side existing-directory validation. Save/discard controls reflect owner draft state.
The human dashboard formats quota responses; agent MCP/JSON responses are unchanged.

Owner `modelFilters` are persisted alongside configuration and shared by catalog
import/refresh, dashboard and Pool.models(). Thus hidden models cannot be selected
by automatic or explicitly pinned agent requests. A route-scoped model filter is
exact; a global identity filter groups equivalent version/effort spellings, and a
family filter covers versions of the selected named family. These are naming hints,
not strength measurements. Filtering preserves stored memberships for restoration.
Agents cannot edit filters through group assignments.

Antigravity's live `models` command supplies exact cross-vendor IDs; generated
legacy Gemini defaults are removed only if not owner-assigned. Effort-bearing IDs
expose their corresponding effort. Failed discovery preserves owner configuration.
The browser's login operation is owner-only. It starts a fixed Windows platform
script with data-only JSON executable/arguments, sanitized environment and visible
native CLI terminal. It never receives credentials or runs a model prompt. Other
platforms receive the official terminal command. Login checks can force quota
refresh; transient Codex control failures retain known windows without extending
their timestamp, and independently verified missing login is exposed explicitly.

Pool 1.4 uses the same modelCard DOM factory in both catalogs and owner memberships.
Browser preferences remember a validated project root; the server still validates
all task paths. Project task messages are rendered as plain text, with model metadata
in a disclosure; historical prompts are not implicitly replayed into new requests.

Owner-only skills/skill operations enumerate bounded immediate SKILL.md directories
in the selected local project and central Skills Manager library. Project roots
that resolve outside the selected project, symlink files, oversized files and forged
skill IDs are rejected or excluded. No skill executes during discovery. Explicit
attachment sends text plus its source path as task instructions, without installation.
Agent MCP schemas are unchanged; attachments resolve scripts relative to their
declared source directory.

Codex keeps --ignore-user-config and native sandbox checks, explicitly selects its
working root and Windows elevated sandbox backend when running on Windows. Workspace
write scope is retained; no unrestricted sandbox or native trust bypass is enabled.

Model edits save a model-scoped copy of the last owner configuration through the
existing revision-checked save operation. Pending billing, trust and other settings
stay in the browser draft, rebased onto the saved configuration. Browser storage
retains pending config drafts across reloads; neither credentials nor task prompts
are included. A failed save leaves the draft pending and reports the error.


Pool 1.5 replaces the owner chat composer with a read-only calls monitor and fixed
text probes. Agent submit/skills/folder APIs remain available for compatibility.
Only owner probe_model can mark an internal runtime probe workspace; agent requests
cannot forge that flag. The normal policy, quota and CLI
permission checks still apply. Client labels are self-reported metadata, not identity.
Completed records, events, and admission keys stay in the local store until explicitly deleted. Bulk history cleanup selects finished records. Active jobs are prioritized in snapshots.
Antigravity effort variants are canonical catalog entries with exact native ID maps;
merges stage changes atomically and reject conflicting memberships. Provider-declared
quota scopes apply identically in the UI and selector, including explicit Argon groups.


Local project admission accepts any existing absolute directory through CLI and MCP
without registration or configuration writes. Canonical paths preserve workspace
containment across junction aliases. Legacy workspaceRoots is
accepted for compatibility only; deleted entries do not prevent startup. Internal
model probes retain explicit containment. Project skill discovery still rejects
paths escaping the selected project. Native CLI sandbox and task scopes remain.


Windows dashboard launches use a native GUI helper with a named mutex and a
dedicated browser profile in private runtime data. Repeated launches restore the
existing Pool window and retire duplicates belonging to that profile. The helper
captures Node service startup output and verifies a visible window before success.
Desktop and Start menu shortcuts target the helper directly, avoiding hidden
VBScript console handles. Personal browser profiles and workers are separate.


The installed runtime locator in the user profile binds CLI and desktop to one
physical runtime across MSIX file virtualization. Explicit CLI_AGENT_POOL_HOME
still overrides it. Antigravity native event/result envelopes are parsed directly;
structured permission failures override a conversational SUCCESS. No prose-only
completion heuristic or automatic write replay is used. Explicit `paid_api` policy
prevents metered models from leaking into automatic selection. A text probe does
not certify write tools.

Execution subagent protocol v1 is opt-in per write task (`mode: execute`), separate
from billing and strength grouping. It injects implementation/check/report
instructions through every native prompt transport (stdin, JSON stdin or argv).
Claude exposes Bash and ZCode stops imposing the Pool Bash deny list in this mode;
native permission policies still apply. Other verified tool-capable adapters keep
their write sandbox/mode. Catalog executionModes uses effective native kinds; configured policy retains explicit model limits.
Compact retrieval omits prompt/events and preserves complete reports and server timings.
Reports remain untrusted and require the caller to inspect artifacts.

Parallel writes are not blocked by Pool workspace locks; callers coordinate
isolation (e.g. caller-prepared distinct worktrees and separate integration tasks
with no implicit merge or replay). Independent CLI wait budgets return resumable
queued/running state instead of inventing a failed task. Worker failures end
directly in `failed` without workspace quarantine.

1.8 separates adapter capabilities from historical model inventory: native coding
CLIs default to text/read/write, and toolPolicy configured preserves explicit owner
kinds restrictions. Qwen uses auto-edit/plan; Antigravity workspace tasks retain
native plan/accept-edits without disabling skills. Permission bypass flags are never
added. Antigravity text tasks select plan through session-only `agentMode` because
`--mode plan` is ignored while slash expansion is disabled; native request-review
permissions remain unchanged. Chat CLI adapters remain text-only; arbitrary templates own their tool scopes.

1.8.2 uses MiniMax Code standard mode for write tasks; lightweight mode has no
workspace tools. Native smart permissions are not read-only, so standalone mcode
read requests are excluded from effective kinds and rejected before execution.
Text remains lightweight. ZCode print mode rejects model IDs other than
zcode-default instead of silently ignoring model selection. Additional usage-credit
requirements and stdout-only vendor failures remain explicit errors. Cookie headers
are redacted before diagnostics are persisted.

Antigravity workers explicitly select the closest existing native project whose
workspace resource contains the task directory. Both native folder and gitFolder
file URIs are supported; real paths and directory boundaries prevent sibling
matches. Missing/malformed project records leave native selection unchanged; ambiguous
deepest project mappings now fail PROJECT_AMBIGUOUS before execution. This only reuses owner permissions: submitting a task never creates a
project, edits grants or bypasses native checks. Owner-authorized local project
grants are separate from Pool task admission and read/write scope.

1.9.0 adds cached, filtered and paginated `pool_catalog` metadata discovery. Known
pool/model requests submit directly; submit replies default to compact and CLI
polling always uses compact results. Full diagnostics remain opt-in. Skill entry
instructions use this path; provider/setup details load only from a reference.
Qoder uses the installed official CLI, exact native model names, native status
without account identifiers, zero model request retries, strict empty worker MCP
configuration and scoped native tool lists. Execute uses native accept_edits and
session allow grants for file tools/Bash; native deny rules still apply. Read
excludes edits/commands, text disables tools. Native permission denials override
successful result envelopes. Account credit quotas remain unknown unless reported.
ZCode token-plan runs use an immutable, secret-free account-only provider config.
Personal API providers and legacy import are excluded, so an unavailable native
Starter/Individual account cannot silently use another billing source. Account
selection is configured through native login/default-model selection; the native
CLI must still provision that account. Credentials remain in the official store.

Independent submissions run concurrently without workspace locks. Callers coordinate
parallel writes. The queue accepts work when the host reaches its running-process
or memory budget. The older concurrency/maxConcurrent inputs migrate away.
Tasks run without a wall-clock cutoff by default. Director tasks can opt into idle cancellation. The service records last CLI activity separately from completion time. Admission and first stdout are immutable SQLite events. The latest stdout timestamp is coalesced during execution and flushed at exit. A prepared query derives the same timing fields for list, compact and full task reads independently of event paging. Missing legacy measurements are nullable. Maintenance belongs to the daemon. Pinned native OpenCode free models can reuse a healthy informational snapshot without numeric windows for up to ten minutes. Blocked snapshots retain normal checks. After five silent minutes `progressUnknown` indicates that an active process has produced no recent evidence. `outcomeVerified` distinguishes terminal outcomes from interruptions and invalid provider results. Callers recover submissions by idempotency key and poll the task ID.

A caller stores the Pool-issued conversationId per chat. Independent submits never infer a conversation from a client label, model or directory. For conversation-based continuation, submit checks the original request fingerprint first, then resolves the last retained row in insertion order and inserts the follow-up synchronously under the single writer. Retrying the same key cannot attach the message to itself. The original task can be deleted if a retained successor has the session binding. Explicit afterTaskId remains supported. A new supervised CLI process receives the saved native ID and new turn input. The CLI controls its context and token use. Neither Pool nor Remote replays earlier messages. Session confirmation requires a matching ID emitted by the CLI.

A follow-up is a cancellable durable task linked to an earlier task ID. Pool waits until the prior process has closed and resolves the saved native session against the same route, model, project and task kind before starting it. A missing session fails explicitly. All clients use the same queue. Completed tasks leave their reports and project artifacts accessible from history. History deletion is explicit and independent from closing processes. The configurable `maxActiveTasks`, `minFreeMemoryMiB` and `estimatedTaskMemoryMiB` settings control host admission.

Account profiles let one official CLI account live in each route. Codex and
Claude routes with `profile` run with their own `CODEX_HOME` / `CLAUDE_CONFIG_DIR`
under the private data directory; quota, login check, catalog and login window
use the same profile. Native Windows `agy` profiles run with `USERPROFILE`/`HOME`
pointed at `<dataDir>/profiles/agy/<profile>` and `WSL_DISTRO_NAME=cli-agent-pool`
so `agy.exe` bypasses the single Windows Credential Manager entry and uses its
per-profile `.gemini/antigravity-cli/antigravity-oauth-token` file while keeping
browser OAuth sign-in and native Windows tool execution. All native Windows
Antigravity routes query both Cloud Code and `agy -p /usage --output-format json`
in parallel so Gemini, Claude/GPT and Gemini 4 Argon buckets and account email are
available per profile. Owner actions (login, catalog refresh, service start, explicit
sync) mirror native project records, file grants, `trustedFolders.json`, `config.json`
and `mcp_config.json` into the profile; task submission never creates grants and
credentials are never copied. Duplicate account sign-ins on the same adapter are
rejected (`DUPLICATE_ACCOUNT`), and owner UI supports route removal, batch
multi-select pool/catalog actions, and individual or bulk task history cleanup.
Account choice and switching thresholds belong to the caller; routes expose
`account`, `email` and per-route quota.


2.2.0 adds optional pb-director/1 mechanisms, fully standalone. The caller alone
owns relay records and successor selection. Pool owns a native non-paid director
profile, HMAC/tool-event verified cached preflight, task-token worker linking,
ack/start/idle deadlines, quota-barrier/handoff supervision, memory-only PB_
secret environment and durable owner exit hooks. Hook claims are persisted before
shell-free dispatch after process teardown; exit 75 alone retries (with optional
`CAP_WAKE_AT`/`CAP_RETRY_AFTER` extended wakeups). See director-tasks.md for
trust boundaries and at-most-once crash limits.
