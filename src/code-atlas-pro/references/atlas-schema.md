# Code Atlas Pro Schema

Read this when exact field names or override behavior matters.

## Output Files

`docs/code-atlas.json`:

```json
{
  "schemaVersion": 1,
  "generatedAt": "2026-06-05T00:00:00.000Z",
  "root": "/path/to/repo",
  "generator": "code-atlas-pro",
  "chapters": [
    {
      "ref": "R",
      "id": "chapter:routes",
      "label": "Routes",
      "kind": "chapter",
      "children": []
    }
  ]
}
```

`docs/code-atlas.md` is the human-facing table of the same entries.

`docs/code-atlas.sqlite` is a generated query index. It is useful for exact lookup, search, and file/anchor level navigation, but it is not the only source of truth.

`docs/code-atlas.html` is a generated static navigator. It embeds atlas data and can be opened directly in a browser.

## Entry Fields

- `ref`: Human reference such as `R3.2`.
- `id`: Stable lookup key. Prefer this over `ref` when resolving drift.
- `label`: Human-readable name.
- `kind`: `chapter`, `workspace`, `route`, `api-route`, `config`, `domain`, `feature-package`, `database`, `documentation`, or `file-group`.
- `route`: Next.js route path when known.
- `files`: Relative repo paths.
- `anchors`: Symbols, `data-test` values, slugs, or config keys.
- `notes`: Short operational context.
- `children`: Nested entries.
- `aliases`: Optional alternative names.

## Override File

Create `docs/code-atlas.overrides.json` only when automatic labels or notes are not good enough.

```json
{
  "entries": {
    "route:apps-web-app-home-account-projects": {
      "label": "Team Projects",
      "aliases": ["项目列表", "团队项目"],
      "notes": "Primary short-drama project list surface."
    }
  }
}
```

Supported override fields:

- `label`
- `notes`
- `aliases`
- `anchors`
- `files`

`anchors` and `files` are appended, then de-duplicated.

## SQLite Schema

SQLite output uses schema version `1`.

```sql
create table atlas_meta (
  key text primary key,
  value text not null
);

create table entries (
  id text primary key,
  ref text not null,
  parent_id text references entries(id),
  label text not null,
  kind text not null,
  route text,
  notes text,
  rank integer not null
);

create table entry_files (
  entry_id text not null references entries(id) on delete cascade,
  path text not null,
  role text not null,
  start_line integer,
  end_line integer,
  primary key (entry_id, path, role)
);

create table entry_anchors (
  entry_id text not null references entries(id) on delete cascade,
  anchor text not null,
  anchor_kind text not null,
  file_path text,
  line integer
);

create table entry_aliases (
  entry_id text not null references entries(id) on delete cascade,
  alias text not null,
  primary key (entry_id, alias)
);

create table entry_edges (
  from_entry_id text not null references entries(id) on delete cascade,
  to_entry_id text not null references entries(id) on delete cascade,
  edge_kind text not null,
  primary key (from_entry_id, to_entry_id, edge_kind)
);
```

The generator also creates an `entries_fts` FTS5 table for local search when SQLite supports FTS5.

Anchor kinds include:

- `exported-function`
- `exported-const`
- `exported-class`
- `component`
- `class`
- `http-method`
- `data-test`
- `data-testid`
- `sql-table`
- `sql-function`
- `sql-policy`
- `sql-index`
- `sql-type`
- `atlas-anchor`

File roles include:

- `route-special`
- `component`
- `server`
- `schema`
- `sql`
- `doc`
- `config`
- `source`

## HTML Navigator

The HTML navigator is static and embeds generated atlas data at build time. It does not open the SQLite database in the browser.

Expected UI capabilities:

- Tree navigation from chapter to entry to file to symbol/anchor.
- Search over refs, labels, routes, files, aliases, and anchors.
- Detail panel for the selected node.
- Copy button that emits a Codex-ready prompt.

## Drift Handling

Existing refs are preserved when the same `id` appears in a later run. If a file is moved, a new `id` may be generated; resolve drift by searching old labels, anchors, and nearby files.

## AGENTS Hook

The hook installer writes a managed section to `AGENTS.md`:

```md
<!-- code-atlas-pro-hook:start -->
## Code Atlas Maintenance
...
<!-- code-atlas-pro-hook:end -->
```

The hook is instruction-only. It is not a Git hook and does not run automatically by itself. It works because agents read `AGENTS.md` before editing and follow the maintenance instruction.
