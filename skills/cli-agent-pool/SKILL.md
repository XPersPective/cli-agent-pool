---
name: cli-agent-pool
description: Query CLI Agent Pool categories, catalog, or live/cached quotas and run model tasks. Starts the local service automatically.
---

# CLI Agent Pool

Use local HTTP API (`http://127.0.0.1:43127/api`), MCP (`pool_*`), or `cli-agent-pool` CLI. If refused, run `cli-agent-pool ensure` once. Never scan repo files, provider stores, or `operations.md` for normal calls.

## Boundary & Rules
- **Active + pool-only:** Only enabled connections and models assigned to owner pool categories are visible/runnable. Disabled, hidden, or unassigned models never appear (`MODEL_NOT_IN_POOL` if pinned).
- **Strict selectors:** Explicit `group` never falls back to another category. `freeOnly: true` / `freeOnly=1` / `--free-only` strictly enforces `billing=free` (category names alone do not). No implicit `paid_api` fallback or permission bypass.
- **Unlimited by default:** Tasks have no default timeout (`timeoutSeconds: 0`). Stop long tasks explicitly via `POST /api/tasks/<id>/cancel` or `pool_cancel_task`.

## Fast HTTP API (0 MCP overhead)
Read-only endpoints need no token on `127.0.0.1` (emails require Bearer token):
- `GET /api` · `GET /api/health` — endpoint map and live counts
- `GET /api/pools` · `GET /api/pools/<id>` — **primary discovery**: categories and category models (cached quota, default `effort`)
- `GET /api/catalog` — pool-only filter (`?billing=free&kind=write&q=flash&view=models&limit=12`, max 40; paginate with `nextOffset`)
- `GET /api/quotas` (`?includeWindows=1`) — cached status/windows for enabled connections; when `scope:"model"`, read per-model quota from `/api/model` or windows. Live probe: `GET /api/quotas/<routeId>?live=1` (Bearer)
- `GET /api/model?route=<routeId>&model=<modelId>` — one pooled model's quota, efforts, kinds
- `GET /api/select?kind=text|read|write[&mode=execute&group=<id>&freeOnly=1]` — dry-run model recommendation
- `GET /api/help[?code=<CODE>]` — compact map or error recovery

Task endpoints require `Authorization: Bearer <access-token>` (or use `cli-agent-pool` CLI / MCP):
- `POST /api/tasks` — `{prompt, workspace, kind, clientLabel, submitterDescription, idempotencyKey, mode?, group?, routeId?, modelId?, effort?, freeOnly?, timeoutSeconds?}` (`write` + `mode:"execute"` for edits)
- `GET /api/tasks/<id>` — compact state, result, `processState`, `timing` (`admissionMs/queueMs/setupMs/runMs/firstOutputMs/lastOutputAt`), `queueReason`, `blockedBy`
- `GET /api/tasks/by-key?idempotencyKey=<KEY>` — recover lost submit response
- `POST /api/conversations/<id>/follow-up` (or `POST /api/tasks/<id>/follow-up`) — continue same session: send **only** the new `prompt` + fresh `idempotencyKey` (never paste prior transcript); verify `sessionStatus` (`confirmed`/`created`; if `changed`/`unavailable`, inform user)
- `POST /api/tasks/<id>/cancel` · `DELETE /api/tasks/<id>` · `GET /api/tasks/<id>/file?file=<PATH>`

## MCP & CLI Equivalents
- MCP: `pool_list_pools`, `pool_catalog`, `pool_quota_overview`, `pool_get_quotas`, `pool_select`, `pool_submit`, `pool_follow_up`, `pool_get_task`, `pool_find_task`, `pool_cancel_task`, `pool_delete_task`, `pool_read_artifact`, `pool_help`, `pool_capabilities`.
- CLI (auto-handles token): `cli-agent-pool ensure|pools [--group ID]|catalog [--billing free]|quotas [--route ID --live]|select [--free-only]|run --client X --description Y --workspace ABS --prompt "..." [--group G|--route R --model M|--conversation ID|--after TASK]|task ID [--delete]|stop`.

## Execution & Diagnostics
- Silence alone does not mean a hang; check `processState`, `timing.lastOutputAt`, `progressUnknown`. Never poll `?live=1` in loops.
- `mode:"execute"` returns JSON report `{status, summary, files, checks, research, blockers}`. Pool enforces no workspace locks; callers coordinate parallel writers.
- Unattended directors (`profile:"director"`): check `GET /api/capabilities` / `pool_capabilities` and read [operations](references/operations.md) ONLY for setup, director preflight/hooks, or provider quirks.
