# Code Atlas Pro

<p align="center">
  <img src="https://img.shields.io/badge/status-alpha-blue?style=for-the-badge" alt="Alpha">
  <img src="https://img.shields.io/badge/node-%3E%3D20.10-green?style=for-the-badge&logo=node.js&logoColor=white" alt="Node.js >= 20.10">
  <img src="https://img.shields.io/badge/license-MIT-purple?style=for-the-badge" alt="MIT License">
</p>

**Repo-local, ref-addressable codebase maps for AI coding agents.**

Code Atlas Pro turns a real repository into a durable map that humans and agents can talk about with stable references like `R.2.5.12`, `D.1.8`, and `DB.1.43`.

> Looking for Chinese docs? See [README.zh-CN.md](README.zh-CN.md).

## What's New In v0.2.0

- Generated SQLite index at `<out>.sqlite`.
- Offline HTML Navigator at `<out>.html`.
- File-level details for exported symbols, route handler methods, `data-test` anchors, and SQL objects.
- Copy buttons that produce Codex-ready locator prompts.
- JSON and Markdown outputs remain compatible.

## Why This Exists

AI coding agents are good at reading files, but large repositories still need shared coordinates. A request like "update the team projects page" becomes much sharper when both user and agent can point to:

```text
R.2.5.12 -> /home/[account]/projects
D.1.8    -> Drama server domain
DB.1.43  -> Drama production schema
```

The atlas is not a raw file tree. It groups a repository by product surfaces, routes, domains, packages, database schemas, and docs so agents can move through the codebase with less drift.

## Features

- **Stable refs** for route, domain, database, config, and docs chapters.
- **Next.js App Router indexing** for `page.tsx`, `route.ts`, layouts, route groups, and local components.
- **Domain discovery** for `lib/server/*`, `packages/features/*`, runtime registries, and shared packages.
- **Supabase-aware database mapping** for schemas, migrations, policies, tests, and generated types.
- **Human + machine output** through `docs/code-atlas.md` and `docs/code-atlas.json`.
- **SQLite query index** through `docs/code-atlas.sqlite`.
- **Offline HTML Navigator** through `docs/code-atlas.html`.
- **Override support** for labels, aliases, notes, files, and anchors.
- **AGENTS.md maintenance hook** so future agents know when to refresh the atlas.

## Repository Layout

```text
code-atlas-pro-skill/
├── skill.json
├── src/code-atlas-pro/
│   ├── SKILL.md
│   ├── agents/openai.yaml
│   ├── scripts/
│   │   ├── generate-code-atlas.mjs
│   │   └── install-agents-hook.mjs
│   └── references/
│       └── atlas-schema.md
├── examples/
├── tests/
└── README.zh-CN.md
```

The installable skill lives in `src/code-atlas-pro`. The root repository is for packaging, docs, examples, and long-term maintenance.

## Install For Local Codex Use

Clone this repository to a stable location:

```bash
git clone https://github.com/ya-shu/code-atlas-pro-skill.git ~/Code/skills/code-atlas-pro-skill
```

Symlink the actual skill folder into your Codex skills directory:

```bash
ln -s ~/Code/skills/code-atlas-pro-skill/src/code-atlas-pro \
  ~/.codex/skills/code-atlas-pro
```

After that, `git pull` in this repository updates the skill your local Codex uses.

## Generate An Atlas

SQLite output requires the `sqlite3` CLI. If it is not available, use `--no-sqlite` or `--format json|md|html`.

From any target repository:

```bash
node ~/Code/skills/code-atlas-pro-skill/src/code-atlas-pro/scripts/generate-code-atlas.mjs \
  --root . \
  --out docs/code-atlas
```

This writes:

- `docs/code-atlas.md` for humans.
- `docs/code-atlas.json` for agents and tools.
- `docs/code-atlas.sqlite` for local queries.
- `docs/code-atlas.html` for click-through browsing.

Output selection:

```bash
# Default: JSON, Markdown, SQLite, and HTML
node ~/Code/skills/code-atlas-pro-skill/src/code-atlas-pro/scripts/generate-code-atlas.mjs \
  --root . \
  --out docs/code-atlas

# JSON only
node ~/Code/skills/code-atlas-pro-skill/src/code-atlas-pro/scripts/generate-code-atlas.mjs \
  --root . \
  --out docs/code-atlas \
  --format json

# Compatibility mode: JSON + Markdown only
node ~/Code/skills/code-atlas-pro-skill/src/code-atlas-pro/scripts/generate-code-atlas.mjs \
  --root . \
  --out docs/code-atlas \
  --no-html \
  --no-sqlite
```

## Browse With HTML Navigator

Open `docs/code-atlas.html` directly in your browser. It is a static file with no server dependency.

The navigator lets you:

- Expand `C/R/D/DB/DOC` chapters like a table of contents.
- Drill down from entry to file to symbol or anchor.
- Search refs, labels, routes, file paths, and anchors.
- Copy a Codex-ready locator prompt with one click.

Example copied prompt:

```text
Use $code-atlas-pro to inspect R.2.5.12 (route:apps-web-app-home-account-projects, route: /home/[account]/projects), files: apps/web/app/home/[account]/projects/page.tsx, ...
```

## Query The SQLite Index

SQLite is generated output, not the only source of truth. The source of truth remains the repository source files, scanner logic, and optional `docs/code-atlas.overrides.json`.

Useful queries:

```bash
sqlite3 docs/code-atlas.sqlite \
  "select ref,label,route from entries where route like '%projects%';"

sqlite3 docs/code-atlas.sqlite \
  "select entry_id,anchor,anchor_kind,file_path,line from entry_anchors where anchor like '%project%';"

sqlite3 docs/code-atlas.sqlite \
  "select path,role,start_line,end_line from entry_files where entry_id='route:apps-web-app-home-account-projects';"
```

Example prompts:

```text
Use $code-atlas-pro to generate a structure map for this repo.
Use $code-atlas-pro to expand R.2.5.
Use $code-atlas-pro to locate the team project query path.
Use $code-atlas-pro to refresh the atlas after this route change.
```

## Install The Maintenance Hook

Add a managed Code Atlas Pro section to `AGENTS.md`:

```bash
node ~/Code/skills/code-atlas-pro-skill/src/code-atlas-pro/scripts/install-agents-hook.mjs \
  --root . \
  --out docs/code-atlas
```

Remove it later:

```bash
node ~/Code/skills/code-atlas-pro-skill/src/code-atlas-pro/scripts/install-agents-hook.mjs \
  --root . \
  --remove
```

## Overrides

Create `docs/code-atlas.overrides.json` when automatic labels or notes need product context:

```json
{
  "entries": {
    "route:apps-web-app-home-account-projects": {
      "label": "Team Projects",
      "aliases": ["project list", "团队项目"],
      "notes": "Primary project list surface."
    }
  }
}
```

## Development

Run the smoke test:

```bash
npm run test:smoke
```

Generate the fixture atlas manually:

```bash
npm run atlas:fixture
```

## Versioning

- `0.x`: active iteration; refs and schema may still evolve.
- `1.0`: stable `C/R/D/DB/DOC` ref families and JSON schema.
- Patch: scanner bug fixes.
- Minor: new detectors or better atlas sections.
- Major: breaking JSON schema or ref semantics.

## License

MIT
