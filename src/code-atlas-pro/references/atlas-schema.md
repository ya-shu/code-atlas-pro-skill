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
