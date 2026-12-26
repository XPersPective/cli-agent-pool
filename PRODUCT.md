# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Solo developers, power users, and local AI operators who run multiple official AI CLIs (Antigravity, Codex, Claude Code, OpenCode, ZCode, Qwen, Kimi, MiniMax, MiMo, LM Studio, Ollama, custom CLIs/APIs) on one host machine and want one reliable local control plane and companion mobile/desktop chat client.

## Product Purpose

CLI Agent Pool unifies locally installed AI CLIs under a single standalone Node service (`127.0.0.1:43127`), providing:
- Owner-curated model pools (categories with per-category default effort) that strictly bound what external agents (`HTTP`, `CLI`, `MCP`) may discover and run.
- Live and cached multi-account quota monitoring (`5h`, `7d`, per-model windows, cooldowns, auth/verification states) without copying provider credentials.
- A persistent SQLite task queue with idempotency keys, conversation continuity, real-time liveness, and reliable process-tree cancellation.
- A companion Remote PWA (`remote/`, default `127.0.0.1:43128`, opt-in Tailscale HTTPS) for chatting, inspecting calls, managing pool memberships, and viewing quotas from desktop or phone.

## Positioning

Standalone, local-first, credential-free multi-CLI router and dashboard. It reuses each official CLI's own local login/store in memory without copying tokens, enforces hard owner pool and billing walls (`MODEL_NOT_IN_POOL`, `freeOnly`, explicit `paid_api`), and works with any MCP/HTTP/CLI client without requiring a host harness.

## Operating Context

- **Primary surface (Pool Dashboard — `web/`):** Operate-mode desktop-first control console (also responsive down to `390×844` mobile) for managing model pools, catalog memberships, hidden filters, active/recent calls, accounts, quotas, updates, and custom providers.
- **Companion surface (Remote PWA — `remote/public/`):** Operate-mode desktop + mobile chat and monitoring workspace (sidebar on desktop, bottom bar on phone) connected to the same local Pool service.
- **Language:** Bilingual English (`lang="en"`, default) and Turkish (`tr`) UI via shared `web/i18n.js` with exact technical identifiers (`routeId`, `modelId`, effort levels, API paths) kept verbatim.

## Capabilities and Constraints

- Zero frontend build step: vanilla ES modules, semantic HTML, modern CSS (`@layer`, `light-dark()`, `color-mix()`), native `<dialog>`, and zero external CDN dependencies (must work completely offline on `127.0.0.1`).
- Untrusted model/tool output must always render via DOM `textContent` (never `.innerHTML =` in `remote/public/app.js` or `web/app.js`).
- Pool-only authority: unassigned catalog models are visible to the owner UI for curation, while agent selection and Remote chat strictly require pooled models.
- Never copy or expose credentials, access tokens, or private account identities on unauthenticated endpoints.
- Support Dark (default), Light, and System themes across both Pool and Remote.

## Brand Commitments

- **Name:** CLI Agent Pool (companion: CLI Agent Remote).
- **Voice:** Direct, concise, operational Turkish; errors state both what failed and how to recover.
- **Visual alignment:** Pool and Remote must feel like two rooms of the exact same instrument—sharing one palette, typography, spacing rhythm, radius scale, component vocabulary, and icon discipline.

## Evidence on Hand

- Live owner dashboard (`web/index.html`, `web/style.css`, `web/app.js`, `web/pool-state.js`)
- Companion Remote PWA (`remote/public/index.html`, `remote/public/style.css`, `remote/public/app.js`, `remote/public/icon.svg`)
- Maintenance plan and verification log (`docs/maintenance-plan.md`)
- Architecture and API references (`docs/architecture.md`, `docs/agent-api.md`, `docs/errors.md`)

## Product Principles

1. **Precision over decoration:** Operational status, quotas, auth issues, and task state must scan in under two seconds.
2. **One design language across Pool and Remote:** Shared tokens (`web/tokens.css`) and consistent components prevent drift between desktop console and mobile companion.
3. **Fail-closed safety and honest state:** Never fake liveness, never hide failures behind generic spinners, and always pair semantic colors with text or structure.
4. **Actionable empty and error states:** Every empty list or failure guides the operator to the exact next click.

## Accessibility & Inclusion

- WCAG 2.1 AA contrast (`≥4.5:1` for body/labels/placeholders, `≥3:1` for large text and UI boundaries) in both Dark and Light themes.
- Strict functional text floor (`≥11.5px` standard UI text, never `<11px`).
- Full keyboard navigation (`Tab`, `Shift+Tab`, `Escape`), visible `:focus-visible` rings, focus restoration on dialog close, `forced-colors` and `prefers-contrast: more` support, and respectful `prefers-reduced-motion: reduce` behavior.
