---
name: code-atlas-pro
description: Generate, update, use, and keep synchronized repo-local code atlas maps for AI coding agents. Use when the user asks for a codebase map, project structure, route/domain/schema index, stable refs like R2.5 or DB1.4, precise change targeting, atlas maintenance hooks, or locating code by human-readable references.
---

# Code Atlas Pro

## Purpose

Create and maintain a repo-local map that lets users and AI coding agents refer to code with stable, human-readable refs such as `R.2.5.12`, `D.1.8`, or `DB.1.43`.

Treat `id`, files, routes, symbols, and anchors as the source of truth. Human refs are convenient labels that can drift when code moves.

## Quick Start

Generate or refresh the atlas from a target repo:

```bash
node /path/to/code-atlas-pro/scripts/generate-code-atlas.mjs --root . --out docs/code-atlas
```

SQLite output requires the `sqlite3` CLI. Use `--no-sqlite` when it is unavailable.

This writes:

- `docs/code-atlas.json` for machine lookup.
- `docs/code-atlas.md` for human browsing.
- `docs/code-atlas.sqlite` for local querying, deep nodes, localized descriptions, and richer file/anchor indexes.
- `docs/code-atlas.html` for offline click-through navigation, English/Chinese switching, and copyable Codex prompts.

For validation outside the repo:

```bash
node /path/to/code-atlas-pro/scripts/generate-code-atlas.mjs --root /path/to/repo --out /tmp/code-atlas-test/code-atlas
```

Install or refresh the AGENTS.md maintenance hook:

```bash
node /path/to/code-atlas-pro/scripts/install-agents-hook.mjs --root . --out docs/code-atlas
```

Output selection:

```bash
node /path/to/code-atlas-pro/scripts/generate-code-atlas.mjs --root . --out docs/code-atlas --format all
node /path/to/code-atlas-pro/scripts/generate-code-atlas.mjs --root . --out docs/code-atlas --format json
node /path/to/code-atlas-pro/scripts/generate-code-atlas.mjs --root . --out docs/code-atlas --no-html --no-sqlite
```

## Generate Or Update

1. Identify the target repo root.
2. Read local guidance first: `AGENTS.md`, `README.md`, package manifests, and existing `docs/code-atlas.json` when present.
3. Run the generator. Preserve existing refs when the same stable IDs are found.
4. Inspect `docs/code-atlas.md` for the main product surfaces. If important areas are missing, read navigation/config/domain files and use `docs/code-atlas.overrides.json` for manual labels, aliases, or notes.
5. Report where the atlas was written and give 3-5 useful refs.

Read `references/atlas-schema.md` only when exact JSON fields, override shape, or drift behavior matters.

## Use SQLite Or HTML Atlas

Use `docs/code-atlas.html` when the user wants to browse like a table of contents. It provides a static tree from chapter to entry to file to page/block/element/function nodes and anchors, supports English/Chinese switching, and has Copy buttons that produce Codex-ready locator prompts.

Use `docs/code-atlas.sqlite` when the user asks for precise lookup, search, or deeper inspection across files, anchors, UI elements, functions, and schema objects. Query `nodes`, `node_localizations`, and `nodes_fts` with `sqlite3` instead of reparsing Markdown. Treat SQLite as generated output, not the source of truth.

Keep `docs/code-atlas.json` as the compatibility and machine exchange format, and `docs/code-atlas.md` as the compact human summary.

## Use Existing Atlas

When the user says something like "expand R.2.5", "modify DB.1.43", or "locate the team project route":

1. Open `docs/code-atlas.json` first. If it is missing, generate it unless the user asked not to.
2. Resolve the requested `ref`, stable `id`, label, alias, route, or file path.
3. Read the concrete files before editing. Do not edit from the atlas alone.
4. If a ref is stale, fall back in this order: stable `id`, listed files, anchors, labels/aliases, then repository search.
5. After structural changes, refresh the atlas so future refs remain useful.

When reporting work, mention both the atlas ref and concrete files touched.

## What To Index

Prefer product and capability structure over raw file-tree structure:

- Routes and visible pages: App Router `page.tsx`, `route.ts`, layouts, route groups, and route-local components.
- Navigation and paths: `paths.config.*`, `*-navigation.config.*`, sidebar/menu configs.
- Product domains: server services, runtime registries, feature packages, shared runtime code, and tool handlers.
- Data layer: Supabase schemas, migrations, RLS/policy files, generated database types, and database tests.
- Docs: architecture notes, product docs, change timelines, and context docs.
- UI anchors: exported symbols, `data-test` attributes, routes, slugs, and stable config keys.
- SQLite/HTML deep nodes: route pages, React blocks, JSX elements, buttons/inputs/links/tables/dialogs, functions, service methods, loaders, server actions, route handlers, Supabase table/RPC references, and SQL table/function/policy/index/type names.
- Localized descriptions: deterministic English and Chinese labels/descriptions with English fallback. Use `docs/code-atlas.overrides.json` for important product-specific wording.

For Next.js/Makerkit repos, treat app routes, navigation configs, `apps/web/lib/server/*`, `packages/features/*`, and Supabase schemas as high-signal chapters.

## Ref Families

- `C`: config, navigation, and workspace metadata.
- `R`: routes, pages, layouts, route handlers, and local page components.
- `D`: domains, services, feature packages, runtime registries, and shared server code.
- `DB`: database schemas, migrations, policies, tests, and generated types.
- `DOC`: architecture docs, change timelines, and context docs.

## Quality Bar

- Keep the atlas useful rather than exhaustive.
- Use labels that match product language when available.
- Include enough files and anchors to locate code without screenshots.
- Prefer symbols, `data-test`, route paths, service names, and schema objects over line numbers.
- Rebuild after adding or removing pages, major components, domains, schemas, runtime handlers, or architecture docs.
- If the AGENTS hook is installed, keep generated atlas files synchronized with structural changes unless the user explicitly asks to skip atlas maintenance.
