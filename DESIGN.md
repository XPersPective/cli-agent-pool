---
name: CLI Agent Pool
description: Local multi-CLI model pool control console and companion Remote PWA
colors:
  canvas-dark: "#0c0f15"
  canvas-light: "#f5f7fb"
  chrome-dark: "#11151e"
  chrome-light: "#eceff6"
  surface-dark: "#151a24"
  surface-light: "#ffffff"
  raised-dark: "#1b2230"
  raised-light: "#ffffff"
  sunken-dark: "#0f131b"
  sunken-light: "#f1f4f9"
  ink-dark: "#e8ecf4"
  ink-light: "#121826"
  muted-dark: "#9aa6ba"
  muted-light: "#526075"
  border-dark: "#252e3f"
  border-light: "#d9e0eb"
  border-strong-dark: "#3c485e"
  border-strong-light: "#94a3b8"
  indigo-accent-dark: "#8d97ff"
  indigo-accent-light: "#4338ca"
  indigo-solid-dark: "#4f46e5"
  indigo-solid-light: "#4338ca"
  indigo-ink: "#ffffff"
  emerald-ok-dark: "#3dd68c"
  emerald-ok-light: "#0f7649"
  amber-warn-dark: "#f5b947"
  amber-warn-light: "#9a4c00"
  coral-danger-dark: "#f87171"
  coral-danger-light: "#c22828"
  sky-info-dark: "#60b5ff"
  sky-info-light: "#0b66c3"
typography:
  page-title:
    fontFamily: "\"Inter Variable\", Inter, \"Segoe UI Variable Text\", \"Segoe UI Variable\", \"Segoe UI\", system-ui, -apple-system, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 650
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  dialog-title:
    fontFamily: "\"Inter Variable\", Inter, \"Segoe UI Variable Text\", \"Segoe UI Variable\", \"Segoe UI\", system-ui, -apple-system, sans-serif"
    fontSize: "1rem"
    fontWeight: 650
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  section-title:
    fontFamily: "\"Inter Variable\", Inter, \"Segoe UI Variable Text\", \"Segoe UI Variable\", \"Segoe UI\", system-ui, -apple-system, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 650
    lineHeight: 1.35
    letterSpacing: "-0.01em"
  body:
    fontFamily: "\"Inter Variable\", Inter, \"Segoe UI Variable Text\", \"Segoe UI Variable\", \"Segoe UI\", system-ui, -apple-system, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0em"
  control:
    fontFamily: "\"Inter Variable\", Inter, \"Segoe UI Variable Text\", \"Segoe UI Variable\", \"Segoe UI\", system-ui, -apple-system, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 550
    lineHeight: 1.25
    letterSpacing: "0em"
  label:
    fontFamily: "\"Inter Variable\", Inter, \"Segoe UI Variable Text\", \"Segoe UI Variable\", \"Segoe UI\", system-ui, -apple-system, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: "0.02em"
  mono:
    fontFamily: "\"Cascadia Code\", \"JetBrains Mono\", ui-monospace, SFMono-Regular, Consolas, monospace"
    fontSize: "0.78125rem"
    fontWeight: 500
    lineHeight: 1.55
    letterSpacing: "0em"
rounded:
  xs: "6px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
  xxl: "24px"
components:
  button-primary:
    backgroundColor: "{colors.indigo-solid-dark}"
    textColor: "{colors.indigo-ink}"
    typography: "{typography.control}"
    rounded: "{rounded.sm}"
    padding: "0 12px"
    height: "36px"
  button-secondary:
    backgroundColor: "{colors.raised-dark}"
    textColor: "{colors.ink-dark}"
    typography: "{typography.control}"
    rounded: "{rounded.sm}"
    padding: "0 12px"
    height: "36px"
  button-danger:
    backgroundColor: "{colors.surface-dark}"
    textColor: "{colors.coral-danger-dark}"
    typography: "{typography.control}"
    rounded: "{rounded.sm}"
    padding: "0 12px"
    height: "36px"
  surface-card:
    backgroundColor: "{colors.surface-dark}"
    textColor: "{colors.ink-dark}"
    rounded: "{rounded.lg}"
    padding: "16px"
  model-card:
    backgroundColor: "{colors.raised-dark}"
    textColor: "{colors.ink-dark}"
    rounded: "{rounded.md}"
    padding: "12px 14px"
  input-field:
    backgroundColor: "{colors.raised-dark}"
    textColor: "{colors.ink-dark}"
    typography: "{typography.control}"
    rounded: "{rounded.sm}"
    padding: "6px 10px"
    height: "36px"
  status-badge:
    backgroundColor: "{colors.sunken-dark}"
    textColor: "{colors.muted-dark}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "2px 9px"
    height: "22px"
---

# Design System: CLI Agent Pool

## Overview

**Creative North Star: "The Precision Dispatch Console"**

CLI Agent Pool and its companion CLI Agent Remote form a single local control plane for routing work across multiple AI CLIs, monitoring live account quotas, and chatting with pooled models from desktop or phone. Both surfaces operate strictly in **Operate mode**: ambition shows as calm precision, clear hierarchy, high scannability, and earned familiarity rather than visual theatrics.

Every surface—whether the owner's desktop dashboard (`web/`) or the companion Remote PWA (`remote/public/`)—pulls its colors, surfaces, radii, spacing, typography, focus rings, and browser primitives from a single canonical stylesheet (`web/tokens.css`). Dark mode is the default low-glare studio environment; Light mode is an equally disciplined crisp-alabaster instrument built from the exact same semantic roles via `light-dark()`.

Visual noise is actively rejected: no chromatic dark-mode box-shadow glows, no decorative multi-stop page gradients, no one-sided stripe bars on rounded cards, no raw emoji substituting for navigation or action icons, no infinite decorative pulsing dots, and no sub-11px micro-text anywhere in functional UI.

**Key Characteristics:**
- **Single-source token contract (`web/tokens.css`):** Pool and Remote share identical palette, neutral layering, spacing, radii, type scale, and state semantics.
- **Tonal layering + crisp 1px edges:** Flat structural surfaces separated by value step (`canvas → chrome → surface → raised`, with `sunken` for inset wells) instead of heavy blurred shadows.
- **High-density scannability:** Tabular numerals (`tabular-nums`) for all percentages, durations, counts, and timestamps; clear semantic status paired with explicit labels.
- **Unified line-icon language:** Clean 1.85px rounded-stroke inline SVGs replace scattered Unicode emoji across navigation and controls.

## Colors

A restrained obsidian-slate (dark) and cool-alabaster (light) neutral ladder anchored by a single authoritative indigo accent and four WCAG AA+ semantic status roles.

### Primary
- **Indigo Solid** (`#4f46e5` dark / `#4338ca` light): Primary action buttons, active primary controls, and brand mark fill; always paired with crisp white **Indigo Ink** (`#ffffff`) for ≥6.2:1 contrast in dark mode and ≥8.3:1 in light mode.
- **Indigo Accent** (`#8d97ff` dark / `#4338ca` light): Active tabs, selected pills, links, focus outlines, and highlighted text accents on neutral surfaces.

### Neutral
- **Canvas** (`#0c0f15` dark / `#f5f7fb` light): Application background canvas.
- **Chrome** (`#11151e` dark / `#eceff6` light): Topbars, sidebars, and persistent navigation shells (distinct second neutral layer).
- **Surface** (`#151a24` dark / `#ffffff` light): Primary panels, section containers, and dialog bodies.
- **Raised** (`#1b2230` dark / `#ffffff` light): Model cards, buttons, selects, and text inputs.
- **Sunken** (`#0f131b` dark / `#f1f4f9` light): Filter rails, segmented tracks, metadata blocks, and code/log wells.
- **Ink** (`#e8ecf4` dark / `#121826` light): Primary text and headings.
- **Muted** (`#9aa6ba` dark / `#526075` light): Secondary labels, hints, timestamps, and inactive nav items (≥5.9:1 on surface in both themes).
- **Border** (`#252e3f` dark / `#d9e0eb` light): Standard structural 1px container edges.
- **Border Strong** (`#3c485e` dark / `#94a3b8` light): Form inputs, hovered buttons, and dialog frames.

### Semantic Status
- **Emerald OK** (`#3dd68c` dark / `#0f7649` light): Connected service, healthy quota (≥50%), succeeded calls.
- **Amber Warn** (`#f5b947` dark / `#9a4c00` light): Mid quota (20–49%), queued/waiting state, unknown quota, warnings.
- **Coral Danger** (`#f87171` dark / `#c22828` light): Exhausted/low quota (<20%), auth/verification failure, failed calls, destructive actions.
- **Sky Info** (`#60b5ff` dark / `#0b66c3` light): Active running tasks and live execution indicators.

### Named Rules
- **The One-Token-File Rule.** Both Pool (`web/`) and Remote (`remote/public/`) must load `/tokens.css` before their own stylesheets. Neither app may invent conflicting accent, surface, or status hex colors.
- **The Honest Status Rule.** Every semantic status color must pair with an explicit text label or badge; never rely on a colored dot alone or animate static status indicators with infinite pulses.
- **The Clean Surface Rule.** Body canvases, panel headers, and cards use flat neutral fills or ultra-subtle state tints (`color-mix` ≤12%). Decorative radial page washes and colored dark-mode glow shadows are forbidden.

## Typography

**UI Sans:** `"Inter Variable", Inter, "Segoe UI Variable Text", "Segoe UI Variable", "Segoe UI", system-ui, -apple-system, sans-serif` — one clean sans family carries every heading, label, button, and body line across both surfaces.
**Code / Identifiers Mono:** `"Cascadia Code", "JetBrains Mono", ui-monospace, SFMono-Regular, Consolas, monospace` — reserved strictly for model IDs, API routes, file paths, logs, and timestamps/version badges, never as decorative costume.

### Hierarchy
- **Page Title** (650 weight, `20px` / `1.25rem`, line-height `1.25`, tracking `-0.02em`): Top-level view headings (`Model çağrıları`, `Ayarlar`, Remote section headers).
- **Section Title** (650 weight, `15px` / `0.9375rem`, line-height `1.35`, tracking `-0.01em`): Brand title, collapsible panel headings (`Havuzlarım`, `Model kataloğu`, `Gizlenenler`), dialog titles, and tool group titles.
- **Body** (400 weight, `14px` / `0.875rem`, line-height `1.5`): Standard descriptions, chat messages, and prose (65–75ch max measure on prose blocks).
- **Control** (550–600 weight, `13px` / `0.8125rem`, line-height `1.25`): Buttons, navigation tabs, inputs, selects, and row titles.
- **Label / Meta** (500–600 weight, `12px` / `0.75rem`, floor `11.5px` for compact badges/chips, line-height `1.35`): Status badges, quota percentages, filter labels, hints, and timestamps.
- **Mono** (500 weight, `12.5px`, line-height `1.55`): Code blocks, API endpoints, workspace paths, and raw logs.

### Named Rules
- **The 11.5px Legibility Floor.** Functional UI text (nav labels, badges, counts, quota periods, meta lines, buttons) must never drop below `11.5px` (`11px` absolute emergency minimum only inside dense monospace data). Sub-11px text (`9.5px`, `10px`, `10.5px`) is forbidden.
- **The Tabular Telemetry Rule.** All quota percentages, durations, counts, and timestamps use `font-variant-numeric: tabular-nums` so numbers align cleanly during live refreshes.

## Layout

- **Spacing Rhythm:** Strict 4px base grid (`--s-1: 4px`, `--s-2: 8px`, `--s-3: 12px`, `--s-4: 16px`, `--s-5: 20px`, `--s-6: 24px`). Tight grouping (`6px–8px`) inside components; clear breathing room (`12px–20px`) between sections and panels.
- **Pool Dashboard (`web/`):** Full-height flex shell (`100dvh`), sticky glass-tinted chrome topbar (`56px`), centered main container (`max-width: 1680px`, `1120px` for Settings), responsive card grids (`minmax(min(100%, 300px), 1fr)` in Normal mode, `minmax(min(100%, 440px), 1fr)` in Mini mode).
- **Remote PWA (`remote/public/`):** Responsive split shell (`276px` desktop sidebar at `≥860px`, fixed bottom navigation bar `<860px`), centered chat/content stream (`max-width: 820px` chat, `960px` management views).
- **Breakpoints:** Desktop wide (`1440px`), Compact desktop (`≤1100px`), Remote split threshold (`860px`), Mobile (`≤760px`, verified at `390×844` with `0px` horizontal overflow).
- **Touch & Input Hardening:** Standard control height `36px` (`30px` compact), expanded to `44px` / `40px` on `@media (pointer: coarse)`. Mobile inputs use `16px` font size on coarse touch viewports to prevent iOS Safari zoom.

## Elevation & Depth

Flat tonal layering with crisp 1px borders is the default elevation model. Declare elevation **once** per surface:
- **Flat Panels & Cards (Level 0–1):** Defined by tonal contrast (`--surface` / `--raised` over `--page`) plus a crisp `1px solid var(--border)`—no diffuse card drop shadows.
- **Interactive Controls (`--shadow-sm`):** Subtle 1px grounding shadow (`0 1px 2px`) on standard buttons only.
- **Overlays & Dialogs (`--shadow-dialog`):** Focused neutral elevation (`0 14px 28px -8px`) paired with `1px solid var(--border-strong)` and a dimmed backdrop (`rgba(5, 7, 11, 0.56)`), strictly keeping shadow blur ≤28px to avoid hazy AI halos.
- **Focus Ring (`--ring`):** Crisp `0 0 0 3px color-mix(in oklab, var(--accent) 34%, transparent)` on every keyboard-focused control across both Pool and Remote.

## Shapes

- **Border Radii:** `6px` (`--r-xs`) for tight inline chips/badges/progress bars, `8px` (`--r-sm`) for buttons/inputs/selects/rows, `12px` (`--r-md`) for model cards/wells/empty states, `16px` (`--r-lg`) for primary panels/composer/dialogs, and `999px` (`--r-pill`) for pills, switches, and segmented badges.
- **Full-Perimeter State Signaling:** Active, selected, warning, and error states use full borders (`1px solid`) plus soft background tinting—never one-sided accent bars (`border-left` / `inset 3px 0` / left pseudo-bars) on rounded boxes.

## Components

- **Buttons (Primary, Secondary, Ghost, Danger, Danger-Soft, Icon):** Uniform `36px` (`30px` small) height, `8px` radius, `13px` / `550` weight. Primary uses solid indigo fill (`--accent-solid`) with white text; hover subtly deepens/brightens without glow; active translates `1px`; disabled drops to `0.45` opacity; focus shows `--ring`.
- **Inputs & Selects:** Uniform `36px` height, `8px` radius, `1px solid var(--border-strong)`, `--raised` background. Selects hide native duplicate carets (`appearance: none`, `select::picker-icon { display: none; }`) and render one crisp right-aligned chevron with `padding-right: 34px` and single-line ellipsis.
- **Navigation (Topbar Tabs, Remote Sidebar, Remote Bottom Nav):** Pill/segmented active state with crisp background contrast and `aria-current="page"` / `.active` state. Remote sidebar and bottom nav use uniform 16–18px stroke SVGs (`stroke-width: 1.85`) instead of raw emoji.
- **Cards (Model Cards, Account Cards, Panel Cards):** Flat `1px solid var(--border)` containers with clear top title/identity row, scannable telemetry/quota strip, and aligned action footer. Never nest bordered cards inside bordered cards unnecessarily.
- **Empty States (`.empty` / `.empty-card`):** Purposeful bordered inset container (`--sunken`, `1px dashed var(--border)`, `12px` radius) with a clean SVG icon, clear title, concise explanation, and a direct action button whenever the operator can resolve the state in one click (e.g., reset filters, jump to catalog, scan models).
- **Quota Bars & Badges:** Thin `3px`–`4px` rounded progress tracks paired with explicit period (`5s`, `7g`), tabular remaining percentage, and reset timestamp. Color strictly tracks threshold (`≥50%` emerald, `20–49%` amber, `<20%` coral).
- **Dialogs (`<dialog>`):** Sticky compact header with title and close button, scrollable body, aligned footer actions, `Escape` and backdrop dismissal, and guaranteed keyboard focus restoration to the triggering control on close.

## Do's and Don'ts

### Do:
- **Do** define all shared colors, radii, spacing, typography, focus rings, and browser surface tokens once in `web/tokens.css` and import it in both `web/index.html` and `remote/public/index.html`.
- **Do** keep all functional UI text at `11.5px` or larger (`12px–14px` default) with WCAG AA (`≥4.5:1`) contrast in both Dark and Light themes.
- **Do** use consistent inline stroke SVGs (`stroke-width: 1.85`, `stroke-linecap: round`, `stroke-linejoin: round`) for navigation and chrome icons.
- **Do** provide structured empty states with clear recovery actions (`Filtreleri temizle`, `Modelleri tara ve aktar`, `Kataloga git`) whenever a list has zero items.
- **Do** verify every visual change in a real browser at both `1440×900` and `390×844` in Dark and Light themes before closing a task.

### Don't:
- **Don't** add colored box-shadow glows on dark backgrounds, decorative page-level radial gradients, or wide (`48px–60px`) diffuse dialog/card shadows.
- **Don't** place one-sided accent stripes (`::before` left bars or `inset 3px 0`) on rounded cards or rows; use full perimeter borders and subtle semantic tints.
- **Don't** use raw Unicode emoji as structural UI chrome icons in navigation bars, segmented controls, or action buttons (keep existing test-contracted text strings intact only where required).
- **Don't** ship sub-11px functional text (`9.5px`, `10px`, `10.5px`), dead CSS selectors, inline `style="..."` layout hacks, or infinite decorative pulsing dots.
- **Don't** disable all visual state feedback inside `prefers-reduced-motion: reduce`; disable motion/transforms while keeping instant color and border transitions.
