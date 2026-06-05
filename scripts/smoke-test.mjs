#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const fixtureRoot = path.join(root, 'tests/fixtures/basic-next-app');
const outBase = path.join(root, '.tmp/smoke/code-atlas');
const generator = path.join(
  root,
  'src/code-atlas-pro/scripts/generate-code-atlas.mjs',
);

fs.rmSync(path.dirname(outBase), { recursive: true, force: true });
execFileSync(process.execPath, [generator, '--root', fixtureRoot, '--out', outBase], {
  stdio: 'inherit',
});

const jsonPath = `${outBase}.json`;
const markdownPath = `${outBase}.md`;
const sqlitePath = `${outBase}.sqlite`;
const htmlPath = `${outBase}.html`;
const atlas = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
const markdown = fs.readFileSync(markdownPath, 'utf8');
const html = fs.readFileSync(htmlPath, 'utf8');

assert(atlas.generator === 'code-atlas-pro', 'generator should be code-atlas-pro');
assert(Array.isArray(atlas.chapters), 'chapters should be present');
assert(markdown.includes('Routes And Pages'), 'markdown should include routes chapter');
assert(findEntry(atlas.chapters, 'route:app-home-projects'), 'home projects route should be indexed');
assert(findEntry(atlas.chapters, 'domain:lib-server-billing'), 'billing domain should be indexed');
assert(findEntry(atlas.chapters, 'db-schema:supabase-schemas-01-app'), 'schema file should be indexed');
assert(fs.existsSync(sqlitePath), 'sqlite output should exist');
assert(html.includes('Code Atlas Navigator'), 'html should include navigator title');
assert(html.includes('Search ref, route, file, symbol, anchor'), 'html should include search input');
assert(html.includes('Copy for Codex'), 'html should include copy button');
assert(html.includes('R.1.2.1'), 'html should include a route ref');
assert(html.includes('projects-page'), 'html should include data-test anchor');
assert(sqliteScalar(sqlitePath, "select count(*) from sqlite_master where type='table' and name in ('atlas_meta','entries','entry_files','entry_anchors','entry_aliases','entry_edges')") === 6, 'sqlite should include required tables');
assert(sqliteScalar(sqlitePath, 'select count(*) from entries') > 0, 'sqlite entries should not be empty');
assert(sqliteScalar(sqlitePath, 'select count(*) from entry_files') > 0, 'sqlite files should not be empty');
assert(sqliteScalar(sqlitePath, 'select count(*) from entry_anchors') > 0, 'sqlite anchors should not be empty');
assert(sqliteScalar(sqlitePath, "select count(*) from entry_anchors where anchor='projects-page' and anchor_kind='data-test'") === 1, 'sqlite should index data-test anchors');
assert(sqliteScalar(sqlitePath, "select count(*) from entry_anchors where anchor='GET' and anchor_kind='http-method'") === 1, 'sqlite should index route handler methods');
assert(sqliteScalar(sqlitePath, "select count(*) from entry_anchors where anchor='public.projects' and anchor_kind='sql-table'") === 1, 'sqlite should index SQL table names');

console.log('[smoke] ok');

function findEntry(entries, id) {
  for (const entry of entries ?? []) {
    if (entry.id === id) {
      return entry;
    }

    const child = findEntry(entry.children, id);

    if (child) {
      return child;
    }
  }

  return null;
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function sqliteScalar(databasePath, sql) {
  const output = execFileSync('sqlite3', [databasePath, sql], {
    encoding: 'utf8',
  }).trim();

  return Number(output);
}
