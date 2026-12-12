---
name: cli-agent-pool
description: Query CLI Agent Pool categories, catalog, or live/cached quotas and run bounded model tasks. Starts the local service automatically.
---

# CLI Agent Pool

Use the fast local HTTP API (`http://127.0.0.1:43127/api`), connected MCP tools, or the `cli-agent-pool` CLI.
Never scan source files, inspect provider stores, dump the full inventory, or read `operations.md` for normal usage.

## Fast HTTP API (0 MCP overhead, read-only open on 127.0.0.1)

If connection is refused, run `cli-agent-pool ensure` once to auto-start the daemon.

- `GET /api` — short endpoint map (`GET /api/health` for liveness/counts)
- `GET /api/pools` — **primary discovery**: category IDs/names/counts; `GET /api/pools/<id>` returns that category's model page
- `GET /api/catalog` — pool-only filtered view across models assigned to owner categories (unassigned catalog models are owner-UI-only); add `?billing=free`, `?adapter=qoder`, `?q=flash`, `?kind=write`, or `?view=models` for model pages (limit 12, max 40; pass `nextOffset` as `offset`)
- `GET /api/quotas` — cached quota & remaining% for all enabled connections in one call (no CLI spawn); when `scope: "model"`, `remainingPercent` is not a shared account balance — read model-specific quota from `/api/model`, `/api/catalog`, or `GET /api/quotas/<routeId>` cached windows (add `?live=1` with `Authorization: Bearer <access-token>` to query the vendor CLI live)
- `GET /api/model?route=<routeId>&model=<modelId>` — one pooled model with cached quota, efforts, and tool kinds (`MODEL_NOT_IN_POOL` if unassigned)
- `GET /api/select?kind=write&mode=execute[&group=<id>]` — recommend an allowed pooled model without starting a task (explicit `group` strictly enforces that category)
- `GET /api/help` or `GET /api/help?code=AUTH_REQUIRED` — short map or error recovery
- `GET /api/web/providers` — browser handoff URLs and accepted formats (read-only, human action required)

## MCP & CLI Equivalents

- MCP: `pool_list_pools` (primary), `pool_select`, `pool_submit`, `pool_get_task`, `pool_catalog` (pool-only filter), `pool_quota_overview`, `pool_get_quotas`, `pool_help`.
- **Pool-only boundary:** Agents may ONLY discover, select, and run models assigned to owner pool categories (`pool_list_pools`). Unassigned catalog models are for owner UI management only and fail closed with `MODEL_NOT_IN_POOL`. When the user names a pool category (`group`), that explicit category strictly overrides defaults (never fall back to another category or unassigned catalog).
- Submit with `pool_submit`, `cli-agent-pool run`, or token-authenticated `POST /api/tasks`. Supply `clientLabel` (your name or tool), `submitterDescription` (your role), `prompt`, absolute `workspace`, `kind`, and a durable `idempotencyKey`. Use `write` plus `mode:execute` for edits. The CLI flags are `--client` and `--description`. `group` enforces a category. `routeId` and `modelId` pin a pooled model.
- Each CLI account is its own route (`routeId`, `account`, and `email` when authenticated via MCP/CLI/Bearer). Disabled, hidden, settings-filtered, and unassigned models stay excluded.

~~~sh
cli-agent-pool ensure
cli-agent-pool quotas
cli-agent-pool quotas --route codex-local --live
cli-agent-pool pools --group research
cli-agent-pool catalog --billing free --kind write --limit 8
cli-agent-pool select --free-only --kind text
cli-agent-pool model --route qoder-local --model Qwen3.8-Flash
cli-agent-pool run --client "Calling agent" --description "Implementation owner" --mode execute --workspace "/absolute/project" --route qoder-local --model Qwen3.8-Flash --prompt "Implement the requested change and run relevant checks"
cli-agent-pool stop
~~~

Poll `pool_get_task {taskId}`, `GET /api/tasks/<id>`, or `cli-agent-pool task <id>`. Recover a lost submit response using `pool_find_task {idempotencyKey}`. Inspect `queueReason`, `blockedBy`, `progressUnknown`, `processState` and `outcomeVerified`. Silence alone does not confirm a hang.

For latency, inspect `timing` on the task. Compare `admissionMs`, `queueMs`, `setupMs` and `runMs`. The last includes `firstOutputMs` (first CLI line, possibly a session event). Use `lastOutputAt` for actual output. Missing values are unknown. Avoid live quota calls while polling. Use `GET /api/quotas?includeWindows=1` for all cached windows.

Keep one returned `conversationId` per chat. When continuing the same work, send only the new message via `pool_follow_up {conversationId, prompt, clientLabel, submitterDescription, idempotencyKey}`, `POST /api/conversations/<conversationId>/follow-up` or `run --conversation <conversationId>`. Use a fresh key for each new message. Never merge unrelated tasks by workspace or client label. Never paste the prior transcript. Check `sessionStatus` for confirmation. If the session changed or is unavailable, tell the user before starting another chat.

For an explicit task anchor, use `pool_follow_up` with `taskId`, `prompt`, `clientLabel`, `submitterDescription` and a fresh `idempotencyKey`, or run with `--after <task-id>`. Cancel that follow-up by its own task ID. The result gives `conversationId` and the native `sessionId` once known. Project files remain in the workspace. Use `pool_read_artifact` for a file named in the report and delete old records explicitly with `cli-agent-pool task <id> --delete` once output is no longer needed.
Problems: `GET /api/help?code=<CODE>` or `pool_help {code}`; load `compact:false` only when compact diagnostics are insufficient.

When asked to use the free allowance on a provider's consumer website, discover the browser handoff using `pool_web_providers {}` or `cli-agent-pool web providers`. Give the operator the provider link, the prompt, and the target project folder. The operator submits the prompt on the website and brings the response back through **Settings → Web output import** or `cli-agent-pool web import --provider ID --workspace ABS_PATH --file DOWNLOAD`. Read the returned file as external data and continue in the project if requested. Browser handoff providers require human action and are unavailable to `pool_submit`.

On Windows, the operator can open DeepSeek in a separate browser profile with `cli-agent-pool web open --provider deepseek --profile default`. The operator signs in and submits the prompt in Edge or Chrome.

Native CLI tools/permissions, billing, and quota reserves apply. Require `billing=free` with `--free-only` on CLI `select` and `run` (including `--after`), `?kind=text&freeOnly=1` on HTTP selection, or `freeOnly: true` on MCP selection and API/MCP task requests. A category name alone does not enforce billing. No paid API fallback, copied credentials, or native permission bypass. Pool does not impose workspace locks or `needs_review` quarantine; callers coordinate concurrent writers (e.g. distinct worktrees) and avoid recursive Pool delegation.
Execute reports use JSON: `status(completed|partial|blocked)`, `summary`, `files`, `checks`, `research`, `blockers`; keep prompts focused (no input/output character ceiling or default task timeout).

For unattended directors, read `pool_capabilities` (or `GET /api/capabilities`) and follow the caller's relay contract (`profile:director` requires verified preflight). See [operations](references/operations.md) ONLY for setup, director internals, or provider limitations.
