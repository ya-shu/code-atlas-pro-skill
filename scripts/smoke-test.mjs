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
const atlas = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
const markdown = fs.readFileSync(markdownPath, 'utf8');

assert(atlas.generator === 'code-atlas-pro', 'generator should be code-atlas-pro');
assert(Array.isArray(atlas.chapters), 'chapters should be present');
assert(markdown.includes('Routes And Pages'), 'markdown should include routes chapter');
assert(findEntry(atlas.chapters, 'route:app-home-projects'), 'home projects route should be indexed');
assert(findEntry(atlas.chapters, 'domain:lib-server-billing'), 'billing domain should be indexed');
assert(findEntry(atlas.chapters, 'db-schema:supabase-schemas-01-app'), 'schema file should be indexed');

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
