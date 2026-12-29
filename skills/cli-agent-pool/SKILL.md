---
name: cli-agent-pool
description: Query CLI Agent Pool categories, catalog, or live/cached quotas and run model tasks. Starts the local service automatically.
---

# CLI Agent Pool

Use local HTTP API (`http://127.0.0.1:43127/api`), MCP (`pool_*`), or `cli-agent-pool` CLI. If refused, run `cli-agent-pool ensure` once. Never scan repo files, provider stores, or `operations.md` for normal calls.

## Boundary & Rules
- **Active + pool-only:** Only enabled connections and models assigned to owner pool categories are visible/runnable. Unassigned enabled catalog models return `MODEL_NOT_IN_POOL` if pinned; disabled, hidden, or unknown models return `MODEL_NOT_FOUND` on `/api/model` or `NO_ROUTE` on select/submit.
- **Strict selectors:** Explicit `group` never falls back to another category. `freeOnly: true` / `freeOnly=1` / `--free-only` strictly enforces `billing=free` (category names alone do not). No implicit `paid_api` fallback or permission bypass.
- **Unlimited by default:** Tasks have no default timeout (`timeoutSeconds: 0`). Cancel one task via `POST /api/tasks/<id>/cancel`, `pool_cancel_task`, or `cli-agent-pool task <ID> --cancel` (never `cli-agent-pool stop`, which is owner-only daemon shutdown).

## Fast HTTP API (0 MCP overhead)
Read-only endpoints on `127.0.0.1` need no token (without Bearer token, emails and `verificationUrl` are stripped and `GET /api/select` runs cached-only):
- `GET /api` · `GET /api/health` · `GET /api/capabilities` · `GET /api/connections` — map, live counts, contract features, enabled connections
- `GET /api/pools` · `GET /api/pools/<id>` (`?kind=&limit=&offset=`) — **primary discovery**: categories and category models (cached quota, default `effort`)
- `GET /api/catalog` — pool-only summary (`?billing=free&kind=write&adapter=&route=&q=flash&view=models&limit=12`, max 40; paginate with `nextOffset` -> `offset`)
- `GET /api/quotas` (`?includeWindows=1` or `GET /api/quotas/<routeId>`) — cached status/windows for enabled connections; when `scope:"model"`, read per-model quota from `/api/model` or windows. Live probe requires Bearer token: `GET /api/quotas/<routeId>?live=1`
- `GET /api/model?route=<routeId>&model=<modelId>` — one pooled model's quota, efforts, kinds
- `GET /api/select?kind=text|read|write[&mode=response|execute&group=<id>&route=<id>&model=<id>&effort=<e>&freeOnly=1&minRemainingPercent=<n>]` — dry-run model recommendation (defaults `kind=read` on HTTP)
- `GET /api/help[?code=<CODE>]` (or `/api/help/<CODE>`) — compact map or error recovery; `GET /api/tools/<publicTool>` for read-only tools

Task & tool-write endpoints require `Authorization: Bearer <access-token>` (or use `cli-agent-pool` CLI / MCP):
- `POST /api/tasks` — `{prompt, workspace, kind, clientLabel, submitterDescription, idempotencyKey, mode?, group?, routeId?, modelId?, effort?, freeOnly?, timeoutSeconds?, conversationId?, afterTaskId?, minRemainingPercent?, compact?}` (`write` + `mode:"execute"` for edits; `clientLabel`/`submitterDescription` required for new keys)
- `GET /api/tasks` (`?limit=&offset=&activeFirst=1`) · `GET /api/tasks/<id>` (`?compact=0&after=<n>`) — compact by default (`report` replaces raw `result` on valid execute reports); exposes `processState`, `timing` (`admissionMs/queueMs/setupMs/runMs/firstOutputMs/lastOutputAt`), `queueReason`, `blockedBy`
- `GET /api/tasks/by-key?idempotencyKey=<KEY>` — recover lost submit response
- `POST /api/conversations/<id>/follow-up` (or `POST /api/tasks/<id>/follow-up`) — continue same session: `{prompt, clientLabel, submitterDescription, idempotencyKey, freeOnly?, timeoutSeconds?}` — send **only** the new `prompt` (never paste prior transcript) + fresh `idempotencyKey`; verify `sessionStatus` (`confirmed`/`created`; if `changed`/`unavailable`, inform user)
- `POST /api/tasks/<id>/cancel` · `DELETE /api/tasks/<id>` · `GET /api/tasks/<id>/file?file=<PATH>` · `POST /api/tools/<tool>`

## MCP & CLI Equivalents
- MCP: `pool_list_pools`, `pool_catalog`, `pool_quota_overview`, `pool_get_quotas`, `pool_select`, `pool_submit`, `pool_follow_up`, `pool_get_task`, `pool_list_tasks`, `pool_find_task`, `pool_cancel_task`, `pool_delete_task`, `pool_read_artifact`, `pool_list_connections`, `pool_resources`, `pool_help`, `pool_capabilities`.
- CLI (auto-handles token): `cli-agent-pool ensure|status|pools [--group ID]|catalog [--billing free --view models]|quotas [--route ID --live]|model --route R --model M|select [--kind K --mode M --free-only]|help-code --code CODE|run --client X --description Y [--workspace ABS] --prompt "..." [--kind K --mode M --group G|--route R --model M --effort E --free-only --timeout SEC --wait SEC --detach --key KEY|--conversation ID|--after TASK]|task ID [--cancel|--delete]|task --key KEY` (`--workspace` defaults to cwd; `--conversation` and `--after` are mutually exclusive).

## Execution & Diagnostics
- Silence alone does not mean a hang; check `processState`, `timing.lastOutputAt`, `progressUnknown`. Never poll `?live=1` in loops.
- `mode:"execute"` returns JSON `report` `{status, summary, files, checks, research, blockers}`. Pool enforces no workspace locks; callers coordinate parallel writers.
- Unattended directors (`profile:"director"`): check `GET /api/capabilities` / `pool_capabilities` and read [operations](references/operations.md) ONLY for setup, director preflight/hooks, RPC, or provider quirks.
