# Changelog

## 0.2.0

- Added generated SQLite index output at `<out>.sqlite`.
- Added generated offline HTML Navigator output at `<out>.html`.
- Added deeper file-level anchors for route handlers, exported symbols, `data-test` attributes, and SQL tables/functions/policies/indexes.
- Added CLI output selection through `--format`, `--no-html`, and `--no-sqlite`.
- Kept JSON and Markdown outputs compatible with the initial atlas format.

## 0.1.0

- Initial public scaffold for Code Atlas Pro.
- Added the `code-atlas-pro` Codex skill under `src/code-atlas-pro`.
- Added atlas generation and AGENTS maintenance hook scripts.
- Added English and Chinese usage documentation.
- Added a minimal Next.js-style fixture and smoke test.
