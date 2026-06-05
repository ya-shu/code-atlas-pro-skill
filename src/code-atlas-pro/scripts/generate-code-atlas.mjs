#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const SKILL_NAME = 'code-atlas-pro';
const SCHEMA_VERSION = 1;
const SQLITE_SCHEMA_VERSION = 1;
const OUTPUT_FORMATS = new Set(['all', 'json', 'md', 'sqlite', 'html']);
const HTTP_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']);

const IGNORE_DIRS = new Set([
  '.git',
  '.next',
  '.turbo',
  '.cache',
  '.vercel',
  'build',
  'coverage',
  'dist',
  'node_modules',
  'out',
]);

const SOURCE_EXTENSIONS = new Set([
  '.cjs',
  '.css',
  '.js',
  '.jsx',
  '.json',
  '.md',
  '.mjs',
  '.scss',
  '.sql',
  '.toml',
  '.ts',
  '.tsx',
  '.yaml',
  '.yml',
]);

const ROUTE_SPECIAL_FILES = new Set([
  'default.tsx',
  'error.tsx',
  'global-error.tsx',
  'layout.tsx',
  'loading.tsx',
  'not-found.tsx',
  'page.tsx',
  'route.ts',
  'route.tsx',
  'template.tsx',
]);

main();

function main() {
  try {
    const args = parseArgs(process.argv.slice(2));

    if (args.help) {
      printHelp();
      return;
    }

    const root = path.resolve(args.root ?? process.cwd());
    const outBase = path.resolve(root, args.out ?? 'docs/code-atlas');
    const outputs = resolveOutputPaths(outBase);
    const requestedOutputs = resolveRequestedOutputs(args);

    assertDirectory(root, 'Repo root');

    const existingAtlas = readJsonSafe(outputs.json);
    const overrides = readOverrides(outputs.overrides);
    const existingRefs = collectExistingRefs(existingAtlas);

    const atlas = buildAtlas(root, existingRefs, overrides);

    fs.mkdirSync(path.dirname(outputs.json), { recursive: true });

    if (requestedOutputs.has('json')) {
      fs.writeFileSync(outputs.json, `${JSON.stringify(atlas, null, 2)}\n`);
      console.log(`[${SKILL_NAME}] wrote ${path.relative(root, outputs.json)}`);
    }

    if (requestedOutputs.has('md')) {
      fs.writeFileSync(outputs.markdown, renderMarkdown(atlas));
      console.log(`[${SKILL_NAME}] wrote ${path.relative(root, outputs.markdown)}`);
    }

    if (requestedOutputs.has('sqlite')) {
      writeSqliteAtlas(root, outputs.sqlite, atlas);
      console.log(`[${SKILL_NAME}] wrote ${path.relative(root, outputs.sqlite)}`);
    }

    if (requestedOutputs.has('html')) {
      fs.writeFileSync(outputs.html, renderHtmlNavigator(root, atlas));
      console.log(`[${SKILL_NAME}] wrote ${path.relative(root, outputs.html)}`);
    }

    console.log(`[${SKILL_NAME}] entries: ${flattenEntries(atlas.chapters).length}`);
  } catch (error) {
    console.error(`[${SKILL_NAME}] ${error.message}`);
    process.exitCode = 1;
  }
}

function parseArgs(argv) {
  const args = {};

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === '--help' || arg === '-h') {
      args.help = true;
      continue;
    }

    if (arg === '--root') {
      args.root = requireValue(argv, index, arg);
      index += 1;
      continue;
    }

    if (arg === '--out') {
      args.out = requireValue(argv, index, arg);
      index += 1;
      continue;
    }

    if (arg === '--format') {
      args.format = requireValue(argv, index, arg);
      index += 1;
      continue;
    }

    if (arg === '--no-html') {
      args.noHtml = true;
      continue;
    }

    if (arg === '--no-sqlite') {
      args.noSqlite = true;
      continue;
    }

    throw new Error(`Unknown argument: ${arg}`);
  }

  return args;
}

function resolveRequestedOutputs(args) {
  const format = args.format ?? 'all';

  if (!OUTPUT_FORMATS.has(format)) {
    throw new Error(`Invalid --format value: ${format}. Expected one of: ${[...OUTPUT_FORMATS].join(', ')}`);
  }

  const requested = format === 'all'
    ? new Set(['json', 'md', 'sqlite', 'html'])
    : new Set([format]);

  if (args.noHtml) {
    requested.delete('html');
  }

  if (args.noSqlite) {
    requested.delete('sqlite');
  }

  if (requested.size === 0) {
    throw new Error('No outputs selected');
  }

  return requested;
}

function requireValue(argv, index, arg) {
  const value = argv[index + 1];

  if (!value || value.startsWith('--')) {
    throw new Error(`Missing value for ${arg}`);
  }

  return value;
}

function printHelp() {
  console.log(`Usage:
  node generate-code-atlas.mjs --root <repo> --out docs/code-atlas

Options:
  --root <dir>        Repo root. Defaults to current directory.
  --out <path>        Output base path. Defaults to docs/code-atlas.
  --format <format>   all, json, md, sqlite, or html. Defaults to all.
  --no-html           Skip HTML navigator output.
  --no-sqlite         Skip SQLite index output.

Outputs:
  <out>.json
  <out>.md
  <out>.sqlite
  <out>.html

Optional overrides:
  docs/code-atlas.overrides.json`);
}

function resolveOutputPaths(outBase) {
  const parsed = path.parse(outBase);
  const baseWithoutExt =
    ['.json', '.md', '.sqlite', '.db', '.html'].includes(parsed.ext)
      ? path.join(parsed.dir, parsed.name)
      : outBase;

  return {
    json: `${baseWithoutExt}.json`,
    markdown: `${baseWithoutExt}.md`,
    sqlite: `${baseWithoutExt}.sqlite`,
    html: `${baseWithoutExt}.html`,
    overrides: `${baseWithoutExt}.overrides.json`,
  };
}

function assertDirectory(dir, label) {
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
    throw new Error(`${label} does not exist or is not a directory: ${dir}`);
  }
}

function buildAtlas(root, existingRefs, overrides) {
  const chapters = [
    fixedChapter('C', 'chapter:config', 'Config And Navigation'),
    fixedChapter('R', 'chapter:routes', 'Routes And Pages'),
    fixedChapter('D', 'chapter:domains', 'Domains And Runtime'),
    fixedChapter('DB', 'chapter:database', 'Database And Storage'),
    fixedChapter('DOC', 'chapter:docs', 'Docs And Context'),
  ];

  const chapterByRef = new Map(chapters.map((chapter) => [chapter.ref, chapter]));

  chapterByRef.get('C').children = buildConfigEntries(root);
  chapterByRef.get('R').children = buildRouteEntries(root);
  chapterByRef.get('D').children = buildDomainEntries(root);
  chapterByRef.get('DB').children = buildDatabaseEntries(root);
  chapterByRef.get('DOC').children = buildDocumentationEntries(root);

  for (const chapter of chapters) {
    applyOverrides(chapter, overrides);
    assignRefs(chapter, existingRefs);
    sortChildrenByRef(chapter);
  }

  return {
    schemaVersion: SCHEMA_VERSION,
    generatedAt: new Date().toISOString(),
    root,
    generator: SKILL_NAME,
    chapters,
  };
}

function fixedChapter(ref, id, label) {
  return {
    ref,
    id,
    label,
    kind: 'chapter',
    files: [],
    anchors: [],
    children: [],
  };
}

function buildConfigEntries(root) {
  const entries = [];

  const workspaceFiles = [
    'AGENTS.md',
    'CLAUDE.md',
    'README.md',
    'package.json',
    'pnpm-workspace.yaml',
    'turbo.json',
    '.codex/config.toml',
    '.codex/environments/environment.toml',
  ]
    .map((file) => path.join(root, file))
    .filter((file) => fs.existsSync(file));

  if (workspaceFiles.length > 0) {
    entries.push(makeEntry({
      id: 'config:workspace',
      label: 'Workspace Guidance And Manifests',
      kind: 'workspace',
      files: workspaceFiles.map((file) => rel(root, file)),
      anchors: collectAnchors(root, workspaceFiles, 20),
      notes: 'Read before changing code; often contains product focus, verification rules, ports, and repository conventions.',
    }));
  }

  const configFiles = [
    ...findFilesInCandidateDirs(root, ['config', 'src/config']),
    ...findWorkspaceChildFiles(root, 'apps', 'config'),
  ].filter(isSourceFile);

  const navigationFiles = configFiles.filter((file) =>
    /navigation|paths|routes|sidebar|menu/i.test(path.basename(file)),
  );
  const otherConfigFiles = configFiles.filter((file) => !navigationFiles.includes(file));

  if (navigationFiles.length > 0) {
    entries.push(makeEntry({
      id: 'config:navigation',
      label: 'Paths, Routes, And Navigation Config',
      kind: 'config',
      files: navigationFiles.map((file) => rel(root, file)).sort(),
      anchors: collectAnchors(root, navigationFiles, 30),
      notes: 'High-signal source for user-facing chapter names and active product surfaces.',
    }));
  }

  for (const file of otherConfigFiles.sort(comparePaths).slice(0, 80)) {
    entries.push(makeEntry({
      id: stableId('config', rel(root, file)),
      label: titleFromFile(file),
      kind: 'config',
      files: [rel(root, file)],
      anchors: collectAnchors(root, [file], 12),
    }));
  }

  return entries;
}

function buildRouteEntries(root) {
  const appDirs = detectAppDirs(root);

  return appDirs.map((appDir) => {
    const appRel = rel(root, appDir);
    const routeDirs = collectRouteDirs(root, appDir);
    const areaMap = new Map();

    for (const routeEntry of routeDirs) {
      const areaKey = routeEntry.areaKey;

      if (!areaMap.has(areaKey)) {
        areaMap.set(areaKey, makeEntry({
          id: stableId('route-area', `${appRel}/${areaKey}`),
          label: labelForArea(areaKey),
          kind: 'file-group',
          files: [],
          anchors: [],
          children: [],
        }));
      }

      areaMap.get(areaKey).children.push(routeEntry.entry);
    }

    const areaEntries = [...areaMap.values()].sort((left, right) =>
      left.label.localeCompare(right.label),
    );

    return makeEntry({
      id: stableId('routes', appRel),
      label: `${appRel} Routes`,
      kind: 'workspace',
      files: [appRel],
      anchors: [],
      notes: 'Next.js App Router surfaces grouped by visible route area or route group.',
      children: areaEntries,
    });
  });
}

function detectAppDirs(root) {
  const candidates = [
    path.join(root, 'app'),
    path.join(root, 'src/app'),
    ...workspaceChildDirs(root, 'apps').map((dir) => path.join(dir, 'app')),
  ];

  return unique(candidates)
    .filter((dir) => fs.existsSync(dir) && fs.statSync(dir).isDirectory())
    .filter((dir) => walkFiles(dir, { limit: 20 }).some((file) => ROUTE_SPECIAL_FILES.has(path.basename(file))))
    .sort(comparePaths);
}

function collectRouteDirs(root, appDir) {
  const grouped = new Map();
  const specialFiles = walkFiles(appDir)
    .filter((file) => ROUTE_SPECIAL_FILES.has(path.basename(file)))
    .filter((file) => !hasPrivateSegment(path.relative(appDir, path.dirname(file))));

  for (const file of specialFiles) {
    const dir = path.dirname(file);

    if (!grouped.has(dir)) {
      grouped.set(dir, []);
    }

    grouped.get(dir).push(file);
  }

  return [...grouped.entries()]
    .map(([dir, files]) => {
      const appRelDir = toPosix(path.relative(appDir, dir));
      const routePath = routePathFromAppRelativeDir(appRelDir);
      const rawSegments = appRelDir ? appRelDir.split(/[\\/]+/) : [];
      const areaKey = firstAreaKey(rawSegments);
      const relatedFiles = collectRelatedRouteFiles(dir);
      const allFiles = unique([...files.sort(comparePaths), ...relatedFiles]).slice(0, 30);
      const isApiRoute = files.some((file) => /^route\.tsx?$/.test(path.basename(file)));
      const hasPage = files.some((file) => path.basename(file) === 'page.tsx');

      return {
        areaKey,
        entry: makeEntry({
          id: stableId(isApiRoute && !hasPage ? 'api-route' : 'route', rel(root, dir)),
          label: routePath === '/' ? 'Root Route' : routePath,
          kind: isApiRoute && !hasPage ? 'api-route' : 'route',
          route: routePath,
          files: allFiles.map((file) => rel(root, file)),
          anchors: collectAnchors(root, allFiles, 24),
          notes: describeRouteFiles(files),
        }),
      };
    })
    .sort((left, right) => left.entry.route.localeCompare(right.entry.route));
}

function hasPrivateSegment(appRelDir) {
  if (!appRelDir) {
    return false;
  }

  return appRelDir.split(/[\\/]+/).some((segment) =>
    segment.startsWith('_') || segment === 'node_modules',
  );
}

function routePathFromAppRelativeDir(appRelDir) {
  if (!appRelDir || appRelDir === '.') {
    return '/';
  }

  const segments = appRelDir
    .split(/[\\/]+/)
    .filter((segment) => segment && segment !== '.')
    .filter((segment) => !segment.startsWith('(') || !segment.endsWith(')'))
    .filter((segment) => !segment.startsWith('@'))
    .filter((segment) => !segment.startsWith('_'));

  return segments.length > 0 ? `/${segments.join('/')}` : '/';
}

function firstAreaKey(rawSegments) {
  const firstSegment = rawSegments.find(Boolean);

  if (firstSegment?.startsWith('(') && firstSegment.endsWith(')')) {
    return firstSegment.slice(1, -1);
  }

  const firstVisible = rawSegments.find((segment) =>
    segment &&
    !segment.startsWith('(') &&
    !segment.startsWith('@') &&
    !segment.startsWith('_')
  );

  if (firstVisible) {
    return firstVisible;
  }

  const firstGroup = rawSegments.find((segment) => segment.startsWith('(') && segment.endsWith(')'));

  if (firstGroup) {
    return firstGroup.slice(1, -1);
  }

  return 'root';
}

function labelForArea(areaKey) {
  if (areaKey === 'root') {
    return 'Root And Shared Routes';
  }

  return `${titleCase(areaKey)} Routes`;
}

function collectRelatedRouteFiles(routeDir) {
  const candidates = [
    path.join(routeDir, '_components'),
    path.join(routeDir, '_hooks'),
    path.join(routeDir, '_lib'),
  ];

  return candidates.flatMap((dir) =>
    fs.existsSync(dir) && fs.statSync(dir).isDirectory()
      ? walkFiles(dir, { limit: 18 }).filter(isSourceFile)
      : [],
  );
}

function describeRouteFiles(files) {
  const names = files.map((file) => path.basename(file)).sort();
  return `Special files: ${unique(names).join(', ')}`;
}

function buildDomainEntries(root) {
  const entries = [];

  const serverRoots = [
    path.join(root, 'lib/server'),
    path.join(root, 'src/lib/server'),
    ...workspaceChildDirs(root, 'apps').map((dir) => path.join(dir, 'lib/server')),
  ].filter((dir) => fs.existsSync(dir) && fs.statSync(dir).isDirectory());

  for (const serverRoot of serverRoots.sort(comparePaths)) {
    const children = fs.readdirSync(serverRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .filter((entry) => !IGNORE_DIRS.has(entry.name))
      .map((entry) => path.join(serverRoot, entry.name))
      .sort(comparePaths)
      .map((dir) => domainEntry(root, dir, 'domain'));

    entries.push(makeEntry({
      id: stableId('domains', rel(root, serverRoot)),
      label: `${rel(root, serverRoot)} Domains`,
      kind: 'workspace',
      files: [rel(root, serverRoot)],
      anchors: [],
      children,
    }));
  }

  const featureRoot = path.join(root, 'packages/features');

  if (fs.existsSync(featureRoot) && fs.statSync(featureRoot).isDirectory()) {
    const featureEntries = fs.readdirSync(featureRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .filter((entry) => !IGNORE_DIRS.has(entry.name) && !entry.name.startsWith('.'))
      .map((entry) => path.join(featureRoot, entry.name))
      .sort(comparePaths)
      .map((dir) => domainEntry(root, dir, 'feature-package'));

    entries.push(makeEntry({
      id: 'packages:features',
      label: 'Feature Packages',
      kind: 'workspace',
      files: [rel(root, featureRoot)],
      anchors: [],
      children: featureEntries,
    }));
  }

  const packagesRoot = path.join(root, 'packages');

  if (fs.existsSync(packagesRoot) && fs.statSync(packagesRoot).isDirectory()) {
    const packageEntries = fs.readdirSync(packagesRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .filter((entry) => entry.name !== 'features')
      .filter((entry) => !IGNORE_DIRS.has(entry.name) && !entry.name.startsWith('.'))
      .map((entry) => path.join(packagesRoot, entry.name))
      .filter((dir) => fs.existsSync(path.join(dir, 'package.json')) || fs.existsSync(path.join(dir, 'src')))
      .sort(comparePaths)
      .map((dir) => domainEntry(root, dir, 'package'));

    if (packageEntries.length > 0) {
      entries.push(makeEntry({
        id: 'packages:workspace',
        label: 'Workspace Packages',
        kind: 'workspace',
        files: [rel(root, packagesRoot)],
        anchors: [],
        children: packageEntries,
      }));
    }
  }

  return entries;
}

function domainEntry(root, dir, kind) {
  const files = walkFiles(dir, { limit: 40 }).filter(isSourceFile);
  const packageJson = path.join(dir, 'package.json');
  const fileList = fs.existsSync(packageJson)
    ? unique([packageJson, ...files]).slice(0, 40)
    : files.slice(0, 40);

  return makeEntry({
    id: stableId(kind, rel(root, dir)),
    label: titleCase(path.basename(dir)),
    kind,
    files: fileList.map((file) => rel(root, file)),
    anchors: collectAnchors(root, fileList, 24),
  });
}

function buildDatabaseEntries(root) {
  const entries = [];
  const supabaseRoots = [
    path.join(root, 'supabase'),
    ...workspaceChildDirs(root, 'apps').map((dir) => path.join(dir, 'supabase')),
  ].filter((dir) => fs.existsSync(dir) && fs.statSync(dir).isDirectory());

  for (const supabaseRoot of supabaseRoots.sort(comparePaths)) {
    const children = [];
    const schemasDir = path.join(supabaseRoot, 'schemas');
    const migrationsDir = path.join(supabaseRoot, 'migrations');
    const testsDir = path.join(supabaseRoot, 'tests');

    if (fs.existsSync(schemasDir)) {
      const schemaFiles = walkFiles(schemasDir).filter((file) => path.extname(file) === '.sql');

      children.push(...schemaFiles.sort(comparePaths).map((file) =>
        makeEntry({
          id: stableId('db-schema', rel(root, file)),
          label: titleFromFile(file),
          kind: 'database',
          files: [rel(root, file)],
          anchors: collectSqlAnchors(file, 20),
        }),
      ));
    }

    if (fs.existsSync(migrationsDir)) {
      const migrationFiles = walkFiles(migrationsDir)
        .filter((file) => path.extname(file) === '.sql')
        .sort(comparePaths);

      children.push(makeEntry({
        id: stableId('db-migrations', rel(root, migrationsDir)),
        label: 'Migrations',
        kind: 'database',
        files: migrationFiles.map((file) => rel(root, file)).slice(0, 120),
        anchors: [],
        notes: `${migrationFiles.length} migration files found.`,
      }));
    }

    if (fs.existsSync(testsDir)) {
      const testFiles = walkFiles(testsDir)
        .filter((file) => path.extname(file) === '.sql')
        .sort(comparePaths);

      children.push(makeEntry({
        id: stableId('db-tests', rel(root, testsDir)),
        label: 'Database Tests',
        kind: 'database',
        files: testFiles.map((file) => rel(root, file)).slice(0, 80),
        anchors: [],
      }));
    }

    entries.push(makeEntry({
      id: stableId('database', rel(root, supabaseRoot)),
      label: `${rel(root, supabaseRoot)} Supabase`,
      kind: 'workspace',
      files: [rel(root, supabaseRoot)],
      anchors: [],
      children,
    }));
  }

  const dbTypeFiles = [
    ...findFilesInCandidateDirs(root, ['lib', 'src/lib']),
    ...findWorkspaceChildFiles(root, 'apps', 'lib'),
  ]
    .filter((file) => /database\.types\.ts$/.test(file))
    .sort(comparePaths);

  if (dbTypeFiles.length > 0) {
    entries.push(makeEntry({
      id: 'database:generated-types',
      label: 'Generated Database Types',
      kind: 'database',
      files: dbTypeFiles.map((file) => rel(root, file)),
      anchors: [],
      notes: 'Regenerate after schema changes when project rules require it.',
    }));
  }

  return entries;
}

function buildDocumentationEntries(root) {
  const entries = [];
  const docsRoot = path.join(root, 'docs');

  if (fs.existsSync(docsRoot) && fs.statSync(docsRoot).isDirectory()) {
    const directFiles = fs.readdirSync(docsRoot, { withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => path.join(docsRoot, entry.name))
      .filter(isSourceFile);

    if (directFiles.length > 0) {
      entries.push(makeEntry({
        id: 'docs:root',
        label: 'Docs Root',
        kind: 'documentation',
        files: directFiles.map((file) => rel(root, file)).sort(),
        anchors: [],
      }));
    }

    const docDirs = fs.readdirSync(docsRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .filter((entry) => !IGNORE_DIRS.has(entry.name) && !entry.name.startsWith('.'))
      .map((entry) => path.join(docsRoot, entry.name))
      .sort(comparePaths);

    for (const dir of docDirs) {
      const files = walkFiles(dir, { limit: 80 }).filter(isSourceFile);

      entries.push(makeEntry({
        id: stableId('docs', rel(root, dir)),
        label: titleCase(path.basename(dir)),
        kind: 'documentation',
        files: files.map((file) => rel(root, file)),
        anchors: [],
      }));
    }
  }

  const contextDocRoot = path.join(root, '.context_doc');

  if (fs.existsSync(contextDocRoot) && fs.statSync(contextDocRoot).isDirectory()) {
    const files = walkFiles(contextDocRoot, { limit: 100 }).filter(isSourceFile);

    entries.push(makeEntry({
      id: 'docs:context-doc',
      label: 'Context Docs',
      kind: 'documentation',
      files: files.map((file) => rel(root, file)),
      anchors: [],
      notes: 'Project-specific background material; load only the relevant files when needed.',
    }));
  }

  return entries;
}

function makeEntry(input) {
  return {
    ref: input.ref ?? '',
    id: input.id,
    label: input.label,
    kind: input.kind,
    ...(input.route ? { route: input.route } : {}),
    files: unique(input.files ?? []),
    anchors: unique(input.anchors ?? []),
    ...(input.aliases ? { aliases: unique(input.aliases) } : {}),
    ...(input.notes ? { notes: input.notes } : {}),
    children: input.children ?? [],
  };
}

function applyOverrides(entry, overrides) {
  const override = overrides.entries?.[entry.id];

  if (override) {
    if (typeof override.label === 'string' && override.label.trim()) {
      entry.label = override.label.trim();
    }

    if (typeof override.notes === 'string' && override.notes.trim()) {
      entry.notes = override.notes.trim();
    }

    if (Array.isArray(override.aliases)) {
      entry.aliases = unique([...(entry.aliases ?? []), ...override.aliases.filter(isNonEmptyString)]);
    }

    if (Array.isArray(override.files)) {
      entry.files = unique([...entry.files, ...override.files.filter(isNonEmptyString)]);
    }

    if (Array.isArray(override.anchors)) {
      entry.anchors = unique([...entry.anchors, ...override.anchors.filter(isNonEmptyString)]);
    }
  }

  for (const child of entry.children) {
    applyOverrides(child, overrides);
  }
}

function readOverrides(file) {
  const overrides = readJsonSafe(file);

  if (!overrides) {
    return { entries: {} };
  }

  if (!overrides.entries || typeof overrides.entries !== 'object') {
    throw new Error(`Invalid overrides file: ${file}`);
  }

  return overrides;
}

function collectExistingRefs(existingAtlas) {
  const refs = new Map();

  if (!existingAtlas?.chapters) {
    return refs;
  }

  for (const entry of flattenEntries(existingAtlas.chapters)) {
    if (entry.id && entry.ref) {
      refs.set(entry.id, entry.ref);
    }
  }

  return refs;
}

function assignRefs(parent, existingRefs) {
  const used = new Set();
  const immediateChildPattern = new RegExp(`^${escapeRegExp(parent.ref)}\\.(\\d+)$`);
  let next = 1;

  for (const child of parent.children) {
    const existingRef = existingRefs.get(child.id);
    const match = existingRef?.match(immediateChildPattern);

    if (match && !used.has(existingRef)) {
      child.ref = existingRef;
      used.add(existingRef);
      next = Math.max(next, Number(match[1]) + 1);
    }
  }

  for (const child of parent.children) {
    if (!child.ref) {
      while (used.has(`${parent.ref}.${next}`)) {
        next += 1;
      }

      child.ref = `${parent.ref}.${next}`;
      used.add(child.ref);
      next += 1;
    }

    assignRefs(child, existingRefs);
  }
}

function sortChildrenByRef(entry) {
  entry.children.sort((left, right) => compareRefs(left.ref, right.ref));

  for (const child of entry.children) {
    sortChildrenByRef(child);
  }
}

function compareRefs(left, right) {
  const leftParts = left.split('.');
  const rightParts = right.split('.');
  const max = Math.max(leftParts.length, rightParts.length);

  for (let index = 0; index < max; index += 1) {
    const a = leftParts[index] ?? '';
    const b = rightParts[index] ?? '';
    const aNumber = Number(a);
    const bNumber = Number(b);

    if (Number.isFinite(aNumber) && Number.isFinite(bNumber) && a !== '' && b !== '') {
      if (aNumber !== bNumber) {
        return aNumber - bNumber;
      }
    } else if (a !== b) {
      return a.localeCompare(b);
    }
  }

  return 0;
}

function renderMarkdown(atlas) {
  const lines = [
    '# Code Atlas',
    '',
    `Generated: ${atlas.generatedAt}`,
    '',
    `Root: \`${atlas.root}\``,
    '',
    'Use `ref` values for human conversation and `id` values for drift-resistant lookup. Read the listed files before editing.',
    '',
  ];

  for (const chapter of atlas.chapters) {
    renderEntry(lines, chapter, 2);
  }

  return `${lines.join('\n')}\n`;
}

function renderEntry(lines, entry, level) {
  const heading = '#'.repeat(Math.min(level, 6));
  lines.push(`${heading} ${entry.ref} ${entry.label}`);
  lines.push('');
  lines.push(`- id: \`${entry.id}\``);
  lines.push(`- kind: \`${entry.kind}\``);

  if (entry.route) {
    lines.push(`- route: \`${entry.route}\``);
  }

  if (entry.notes) {
    lines.push(`- notes: ${entry.notes}`);
  }

  if (entry.aliases?.length) {
    lines.push(`- aliases: ${entry.aliases.map((alias) => `\`${alias}\``).join(', ')}`);
  }

  if (entry.files.length) {
    lines.push(`- files: ${entry.files.slice(0, 8).map((file) => `\`${file}\``).join(', ')}${entry.files.length > 8 ? `, ... +${entry.files.length - 8}` : ''}`);
  }

  if (entry.anchors.length) {
    lines.push(`- anchors: ${entry.anchors.slice(0, 10).map((anchor) => `\`${anchor}\``).join(', ')}${entry.anchors.length > 10 ? `, ... +${entry.anchors.length - 10}` : ''}`);
  }

  lines.push('');

  if (entry.children.length) {
    lines.push('| Ref | Kind | Label | Route | Primary Files | Anchors |');
    lines.push('| --- | --- | --- | --- | --- | --- |');

    for (const child of entry.children) {
      const files = child.files.slice(0, 3).map((file) => `\`${escapeMarkdownPipes(file)}\``).join('<br>');
      const anchors = child.anchors.slice(0, 4).map((anchor) => `\`${escapeMarkdownPipes(anchor)}\``).join('<br>');
      lines.push([
        `\`${child.ref}\``,
        `\`${child.kind}\``,
        escapeMarkdownPipes(child.label),
        child.route ? `\`${escapeMarkdownPipes(child.route)}\`` : '',
        files,
        anchors,
      ].join(' | ').replace(/^/, '| ').replace(/$/, ' |'));
    }

    lines.push('');

    for (const child of entry.children) {
      if (child.children.length) {
        renderEntry(lines, child, level + 1);
      }
    }
  }
}

function escapeMarkdownPipes(value) {
  return String(value).replaceAll('|', '\\|');
}

function writeSqliteAtlas(root, sqlitePath, atlas) {
  assertSqliteAvailable();
  fs.mkdirSync(path.dirname(sqlitePath), { recursive: true });
  fs.rmSync(sqlitePath, { force: true });
  execFileSync('sqlite3', [sqlitePath], {
    input: renderSqliteScript(root, atlas),
    maxBuffer: 50 * 1024 * 1024,
  });
}

function assertSqliteAvailable() {
  try {
    execFileSync('sqlite3', ['--version'], { stdio: 'ignore' });
  } catch {
    throw new Error('sqlite3 CLI is required for SQLite output. Use --no-sqlite or --format json|md|html to skip it.');
  }
}

function renderSqliteScript(root, atlas) {
  const resolveFile = createFileDetailResolver(root);
  const rows = flattenEntriesWithParents(atlas.chapters);
  const lines = [
    'PRAGMA foreign_keys = ON;',
    'BEGIN;',
    'CREATE TABLE atlas_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);',
    'CREATE TABLE entries (id TEXT PRIMARY KEY, ref TEXT NOT NULL, parent_id TEXT, label TEXT NOT NULL, kind TEXT NOT NULL, route TEXT, notes TEXT, rank INTEGER NOT NULL, FOREIGN KEY(parent_id) REFERENCES entries(id));',
    'CREATE TABLE entry_files (entry_id TEXT NOT NULL, path TEXT NOT NULL, role TEXT NOT NULL, start_line INTEGER, end_line INTEGER, PRIMARY KEY(entry_id, path, role), FOREIGN KEY(entry_id) REFERENCES entries(id) ON DELETE CASCADE);',
    'CREATE TABLE entry_anchors (entry_id TEXT NOT NULL, anchor TEXT NOT NULL, anchor_kind TEXT NOT NULL, file_path TEXT, line INTEGER, FOREIGN KEY(entry_id) REFERENCES entries(id) ON DELETE CASCADE);',
    'CREATE TABLE entry_aliases (entry_id TEXT NOT NULL, alias TEXT NOT NULL, PRIMARY KEY(entry_id, alias), FOREIGN KEY(entry_id) REFERENCES entries(id) ON DELETE CASCADE);',
    'CREATE TABLE entry_edges (from_entry_id TEXT NOT NULL, to_entry_id TEXT NOT NULL, edge_kind TEXT NOT NULL, PRIMARY KEY(from_entry_id, to_entry_id, edge_kind), FOREIGN KEY(from_entry_id) REFERENCES entries(id) ON DELETE CASCADE, FOREIGN KEY(to_entry_id) REFERENCES entries(id) ON DELETE CASCADE);',
    'CREATE VIRTUAL TABLE entries_fts USING fts5(entry_id UNINDEXED, ref, label, kind, route, notes, files, anchors);',
    insertSql('atlas_meta', {
      key: 'schema_version',
      value: String(SQLITE_SCHEMA_VERSION),
    }),
    insertSql('atlas_meta', {
      key: 'atlas_schema_version',
      value: String(atlas.schemaVersion),
    }),
    insertSql('atlas_meta', {
      key: 'generator',
      value: atlas.generator,
    }),
    insertSql('atlas_meta', {
      key: 'generated_at',
      value: atlas.generatedAt,
    }),
    insertSql('atlas_meta', {
      key: 'root',
      value: atlas.root,
    }),
  ];

  for (const row of rows) {
    lines.push(insertSql('entries', {
      id: row.entry.id,
      ref: row.entry.ref,
      parent_id: row.parentId,
      label: row.entry.label,
      kind: row.entry.kind,
      route: row.entry.route ?? null,
      notes: row.entry.notes ?? null,
      rank: row.rank,
    }));
  }

  for (const row of rows) {
    const entry = row.entry;
    const detailedAnchors = [];

    for (const filePath of entry.files ?? []) {
      const detail = resolveFile(filePath);
      lines.push(insertSql('entry_files', {
        entry_id: entry.id,
        path: filePath,
        role: fileRole(filePath),
        start_line: detail.lineCount ? 1 : null,
        end_line: detail.lineCount || null,
      }));
      detailedAnchors.push(...detail.anchors);
    }

    for (const anchor of mergeAnchorDetails(entry.anchors ?? [], detailedAnchors)) {
      lines.push(insertSql('entry_anchors', {
        entry_id: entry.id,
        anchor: anchor.anchor,
        anchor_kind: anchor.kind,
        file_path: anchor.filePath ?? null,
        line: anchor.line ?? null,
      }));
    }

    for (const alias of entry.aliases ?? []) {
      lines.push(insertSql('entry_aliases', {
        entry_id: entry.id,
        alias,
      }));
    }

    for (const child of entry.children ?? []) {
      lines.push(insertSql('entry_edges', {
        from_entry_id: entry.id,
        to_entry_id: child.id,
        edge_kind: 'contains',
      }));
    }

    lines.push(insertSql('entries_fts', {
      entry_id: entry.id,
      ref: entry.ref,
      label: entry.label,
      kind: entry.kind,
      route: entry.route ?? '',
      notes: entry.notes ?? '',
      files: (entry.files ?? []).join(' '),
      anchors: (entry.anchors ?? []).join(' '),
    }));
  }

  lines.push(
    'CREATE INDEX idx_entries_ref ON entries(ref);',
    'CREATE INDEX idx_entries_parent ON entries(parent_id, rank);',
    'CREATE INDEX idx_entry_files_path ON entry_files(path);',
    'CREATE INDEX idx_entry_anchors_anchor ON entry_anchors(anchor);',
    'COMMIT;',
  );

  return `${lines.join('\n')}\n`;
}

function insertSql(table, values) {
  const columns = Object.keys(values);
  const sqlValues = columns.map((column) => sqlLiteral(values[column]));

  return `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${sqlValues.join(', ')});`;
}

function sqlLiteral(value) {
  if (value === null || value === undefined) {
    return 'NULL';
  }

  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : 'NULL';
  }

  return `'${String(value).replaceAll("'", "''")}'`;
}

function renderHtmlNavigator(root, atlas) {
  const data = buildNavigatorData(root, atlas);
  const json = JSON.stringify(data).replaceAll('</', '<\\/');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Code Atlas Navigator</title>
  <style>
    :root { color-scheme: light; --bg: #f7f8fb; --panel: #ffffff; --text: #172033; --muted: #667085; --line: #d9deea; --accent: #2357d9; --accent-soft: #e9efff; }
    * { box-sizing: border-box; }
    body { margin: 0; background: var(--bg); color: var(--text); font: 14px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    header { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 16px 20px; border-bottom: 1px solid var(--line); background: var(--panel); }
    h1 { margin: 0; font-size: 18px; }
    .meta { color: var(--muted); font-size: 12px; }
    main { display: grid; grid-template-columns: minmax(320px, 42vw) minmax(0, 1fr); min-height: calc(100vh - 66px); }
    aside { border-right: 1px solid var(--line); background: var(--panel); overflow: auto; padding: 14px; }
    section { overflow: auto; padding: 20px; }
    input[type="search"] { width: 100%; border: 1px solid var(--line); border-radius: 8px; padding: 10px 12px; font: inherit; margin-bottom: 12px; }
    details { margin-left: 12px; }
    summary { cursor: pointer; list-style: none; }
    summary::-webkit-details-marker { display: none; }
    .node { display: flex; align-items: center; gap: 8px; width: 100%; border: 0; background: transparent; color: inherit; text-align: left; padding: 5px 6px; border-radius: 7px; font: inherit; cursor: pointer; }
    .node:hover, .node.active { background: var(--accent-soft); }
    .ref { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--accent); font-weight: 650; }
    .kind { color: var(--muted); font-size: 12px; }
    .path { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; overflow-wrap: anywhere; }
    .details-card { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 18px; max-width: 980px; }
    .details-card h2 { margin: 0 0 8px; font-size: 20px; }
    .grid { display: grid; grid-template-columns: 120px minmax(0, 1fr); gap: 8px 14px; margin: 16px 0; }
    .label { color: var(--muted); }
    .list { display: grid; gap: 7px; margin: 10px 0; }
    code, pre { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    pre { white-space: pre-wrap; overflow-wrap: anywhere; background: #101828; color: #eef2ff; padding: 12px; border-radius: 8px; }
    .actions { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 14px; }
    .copy { border: 1px solid var(--accent); color: #fff; background: var(--accent); border-radius: 8px; padding: 8px 10px; cursor: pointer; font: inherit; }
    .ghost { border: 1px solid var(--line); color: var(--text); background: var(--panel); border-radius: 8px; padding: 8px 10px; cursor: pointer; font: inherit; }
    mark { background: #fff3b0; padding: 0 2px; }
    .empty { color: var(--muted); padding: 10px 6px; }
    @media (max-width: 860px) { main { grid-template-columns: 1fr; } aside { border-right: 0; border-bottom: 1px solid var(--line); max-height: 48vh; } }
  </style>
</head>
<body>
  <header>
    <div>
      <h1>Code Atlas Navigator</h1>
      <div class="meta">${escapeHtml(data.root)} · ${escapeHtml(data.generatedAt)} · ${data.entryCount} entries</div>
    </div>
    <button class="ghost" id="copy-current">Copy Current</button>
  </header>
  <main>
    <aside>
      <input id="search" type="search" placeholder="Search ref, route, file, symbol, anchor">
      <div id="tree"></div>
    </aside>
    <section>
      <div id="details" class="details-card"></div>
    </section>
  </main>
  <script id="atlas-data" type="application/json">${json}</script>
  <script>
    const atlas = JSON.parse(document.getElementById('atlas-data').textContent);
    const tree = document.getElementById('tree');
    const details = document.getElementById('details');
    const search = document.getElementById('search');
    const copyCurrent = document.getElementById('copy-current');
    const nodeById = new Map();
    let currentNode = atlas.tree[0] || null;

    function indexNode(node) {
      nodeById.set(node.nodeId, node);
      for (const child of node.children || []) indexNode(child);
      for (const file of node.files || []) {
        nodeById.set(file.nodeId, file);
        for (const anchor of file.anchors || []) nodeById.set(anchor.nodeId, anchor);
      }
    }

    for (const node of atlas.tree) indexNode(node);

    function nodeText(node) {
      return [node.ref, node.id, node.label, node.kind, node.route, node.path, node.anchor, node.filePath, ...(node.aliases || [])].filter(Boolean).join(' ').toLowerCase();
    }

    function matches(node, query) {
      if (!query) return true;
      if (nodeText(node).includes(query)) return true;
      return (node.children || []).some((child) => matches(child, query))
        || (node.files || []).some((file) => matches(file, query))
        || (node.anchors || []).some((anchor) => matches(anchor, query));
    }

    function renderTree() {
      const query = search.value.trim().toLowerCase();
      tree.innerHTML = '';
      const fragment = document.createDocumentFragment();
      let count = 0;
      for (const node of atlas.tree) {
        if (matches(node, query)) {
          fragment.appendChild(renderEntryNode(node, query, true));
          count += 1;
        }
      }
      if (count === 0) {
        const empty = document.createElement('div');
        empty.className = 'empty';
        empty.textContent = 'No matching atlas nodes.';
        fragment.appendChild(empty);
      }
      tree.appendChild(fragment);
    }

    function renderEntryNode(node, query, open) {
      const wrapper = document.createElement('details');
      wrapper.open = open || Boolean(query);
      const summary = document.createElement('summary');
      summary.appendChild(nodeButton(node));
      wrapper.appendChild(summary);

      for (const child of node.children || []) {
        if (matches(child, query)) wrapper.appendChild(renderEntryNode(child, query, false));
      }

      for (const file of node.files || []) {
        if (matches(file, query)) wrapper.appendChild(renderFileNode(file, query));
      }

      return wrapper;
    }

    function renderFileNode(file, query) {
      const wrapper = document.createElement('details');
      wrapper.open = Boolean(query);
      const summary = document.createElement('summary');
      summary.appendChild(nodeButton(file));
      wrapper.appendChild(summary);
      for (const anchor of file.anchors || []) {
        if (matches(anchor, query)) wrapper.appendChild(nodeButton(anchor));
      }
      return wrapper;
    }

    function nodeButton(node) {
      const button = document.createElement('button');
      button.className = 'node';
      button.dataset.nodeId = node.nodeId;
      button.innerHTML = labelHtml(node);
      button.addEventListener('click', (event) => {
        event.preventDefault();
        selectNode(node.nodeId);
      });
      return button;
    }

    function labelHtml(node) {
      if (node.type === 'entry') {
        return '<span class="ref">' + esc(node.ref || '') + '</span><span>' + esc(node.label) + '</span><span class="kind">' + esc(node.kind) + '</span>';
      }
      if (node.type === 'file') {
        return '<span class="kind">file</span><span class="path">' + esc(node.path) + '</span>';
      }
      return '<span class="kind">' + esc(node.kind) + '</span><span>' + esc(node.anchor) + '</span>' + (node.line ? '<span class="kind">:' + esc(String(node.line)) + '</span>' : '');
    }

    function selectNode(nodeId) {
      const node = nodeById.get(nodeId);
      if (!node) return;
      currentNode = node;
      document.querySelectorAll('.node.active').forEach((item) => item.classList.remove('active'));
      const button = document.querySelector('[data-node-id="' + cssEscape(nodeId) + '"]');
      if (button) button.classList.add('active');
      details.innerHTML = detailsHtml(node);
    }

    function detailsHtml(node) {
      const prompt = node.prompt || '';
      const rows = [];
      for (const key of ['ref', 'id', 'kind', 'route', 'path', 'anchor', 'filePath', 'line']) {
        if (node[key]) rows.push('<div class="label">' + esc(key) + '</div><div>' + esc(String(node[key])) + '</div>');
      }
      const files = node.files?.length ? '<h3>Files</h3><div class="list">' + node.files.map((file) => '<code>' + esc(file.path) + '</code>').join('') + '</div>' : '';
      const anchors = node.anchors?.length ? '<h3>Anchors</h3><div class="list">' + node.anchors.slice(0, 80).map((anchor) => '<code>' + esc(anchor.anchor) + ' · ' + esc(anchor.kind) + (anchor.line ? ':' + esc(String(anchor.line)) : '') + '</code>').join('') + '</div>' : '';
      return '<h2>' + esc(node.label || node.path || node.anchor || 'Atlas Node') + '</h2>'
        + '<div class="grid">' + rows.join('') + '</div>'
        + files + anchors
        + '<h3>Codex Prompt</h3><pre>' + esc(prompt) + '</pre>'
        + '<div class="actions"><button class="copy" data-copy-prompt>Copy for Codex</button></div>';
    }

    details.addEventListener('click', (event) => {
      if (event.target.matches('[data-copy-prompt]')) copyText(currentNode?.prompt || '');
    });
    copyCurrent.addEventListener('click', () => copyText(currentNode?.prompt || ''));
    search.addEventListener('input', renderTree);

    async function copyText(text) {
      if (!text) return;
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        const area = document.createElement('textarea');
        area.value = text;
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        area.remove();
      }
    }

    function esc(value) {
      return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
    }

    function cssEscape(value) {
      return window.CSS?.escape ? CSS.escape(value) : String(value).replace(/"/g, '\\\\"');
    }

    renderTree();
    if (currentNode) selectNode(currentNode.nodeId);
  </script>
</body>
</html>
`;
}

function buildNavigatorData(root, atlas) {
  const resolveFile = createFileDetailResolver(root);

  return {
    schemaVersion: atlas.schemaVersion,
    generatedAt: atlas.generatedAt,
    root: atlas.root,
    generator: atlas.generator,
    entryCount: flattenEntries(atlas.chapters).length,
    tree: atlas.chapters.map((entry) => toNavigatorEntry(entry, resolveFile)),
  };
}

function toNavigatorEntry(entry, resolveFile) {
  return {
    type: 'entry',
    nodeId: `entry:${entry.id}`,
    id: entry.id,
    ref: entry.ref,
    label: entry.label,
    kind: entry.kind,
    route: entry.route ?? null,
    notes: entry.notes ?? null,
    aliases: entry.aliases ?? [],
    prompt: promptForEntry(entry),
    files: (entry.files ?? []).map((filePath) => {
      const detail = resolveFile(filePath);

      return {
        type: 'file',
        nodeId: `file:${entry.id}:${filePath}`,
        label: filePath,
        path: filePath,
        role: fileRole(filePath),
        lineCount: detail.lineCount,
        prompt: promptForFile(entry, filePath),
        anchors: detail.anchors.map((anchor, index) => ({
          type: 'anchor',
          nodeId: `anchor:${entry.id}:${filePath}:${index}`,
          label: anchor.anchor,
          anchor: anchor.anchor,
          kind: anchor.kind,
          filePath: anchor.filePath,
          line: anchor.line,
          prompt: promptForAnchor(entry, anchor),
        })),
      };
    }),
    children: (entry.children ?? []).map((child) => toNavigatorEntry(child, resolveFile)),
  };
}

function promptForEntry(entry) {
  const files = (entry.files ?? []).slice(0, 6).join(', ');
  const route = entry.route ? `, route: ${entry.route}` : '';

  return `Use $code-atlas-pro to inspect ${entry.ref} (${entry.id}${route}), files: ${files || 'none'}.`;
}

function promptForFile(entry, filePath) {
  return `Use $code-atlas-pro to inspect file ${filePath} under ${entry.ref} (${entry.id}).`;
}

function promptForAnchor(entry, anchor) {
  const location = anchor.line ? `${anchor.filePath}:${anchor.line}` : anchor.filePath;

  return `Use $code-atlas-pro to inspect ${anchor.anchor} (${anchor.kind}) in ${location} under ${entry.ref} (${entry.id}).`;
}

function flattenEntriesWithParents(entries, parentId = null, state = { rank: 0 }) {
  const rows = [];

  for (const entry of entries ?? []) {
    state.rank += 1;
    rows.push({ entry, parentId, rank: state.rank });
    rows.push(...flattenEntriesWithParents(entry.children ?? [], entry.id, state));
  }

  return rows;
}

function createFileDetailResolver(root) {
  const cache = new Map();

  return (filePath) => {
    if (cache.has(filePath)) {
      return cache.get(filePath);
    }

    const absolutePath = path.join(root, filePath);
    const detail = readFileDetail(root, absolutePath);
    cache.set(filePath, detail);
    return detail;
  };
}

function readFileDetail(root, absolutePath) {
  if (!fs.existsSync(absolutePath) || !fs.statSync(absolutePath).isFile() || fs.statSync(absolutePath).size > 900_000) {
    return { lineCount: 0, anchors: [] };
  }

  if (!isSourceFile(absolutePath)) {
    return { lineCount: 0, anchors: [] };
  }

  const text = fs.readFileSync(absolutePath, 'utf8');
  const relativePath = rel(root, absolutePath);

  return {
    lineCount: countLines(text),
    anchors: path.extname(absolutePath) === '.sql'
      ? extractDetailedSqlAnchors(text, relativePath)
      : extractDetailedCodeAnchors(text, relativePath, path.basename(absolutePath)),
  };
}

function extractDetailedCodeAnchors(text, filePath, basename) {
  const anchors = [];
  const patterns = [
    { kind: 'http-method', regex: /\bexport\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/g },
    { kind: 'exported-function', regex: /\bexport\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/g },
    { kind: 'exported-const', regex: /\bexport\s+const\s+([A-Za-z_$][\w$]*)/g },
    { kind: 'exported-class', regex: /\bexport\s+class\s+([A-Za-z_$][\w$]*)/g },
    { kind: 'component', regex: /\bfunction\s+([A-Z][A-Za-z0-9_$]*)/g },
    { kind: 'component', regex: /\bconst\s+([A-Z][A-Za-z0-9_$]*)\s*=/g },
    { kind: 'class', regex: /\bclass\s+([A-Za-z_$][\w$]*)/g },
    { kind: 'data-test', regex: /\bdata-test=["']([^"']+)["']/g },
    { kind: 'data-testid', regex: /\bdata-testid=["']([^"']+)["']/g },
  ];

  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern.regex)) {
      const anchor = match[1];
      const isRouteHandlerMethod = /^route\.tsx?$/.test(basename) && HTTP_METHODS.has(anchor);

      if (pattern.kind === 'http-method' && !isRouteHandlerMethod) {
        continue;
      }

      if (pattern.kind !== 'http-method' && isRouteHandlerMethod) {
        continue;
      }

      anchors.push({
        anchor,
        kind: pattern.kind,
        filePath,
        line: lineNumberAt(text, match.index ?? 0),
      });
    }
  }

  return uniqueAnchorDetails(anchors).slice(0, 120);
}

function extractDetailedSqlAnchors(text, filePath) {
  const anchors = [];
  const patterns = [
    { kind: 'sql-table', regex: /\bcreate\s+table\s+(?:if\s+not\s+exists\s+)?([a-zA-Z0-9_."-]+)/gi },
    { kind: 'sql-function', regex: /\bcreate\s+(?:or\s+replace\s+)?function\s+([a-zA-Z0-9_."-]+)/gi },
    { kind: 'sql-policy', regex: /\bcreate\s+policy\s+(?:"([^"]+)"|([a-zA-Z0-9_-]+))/gi },
    { kind: 'sql-index', regex: /\bcreate\s+(?:unique\s+)?index\s+(?:if\s+not\s+exists\s+)?([a-zA-Z0-9_."-]+)/gi },
    { kind: 'sql-type', regex: /\bcreate\s+type\s+([a-zA-Z0-9_."-]+)/gi },
  ];

  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern.regex)) {
      anchors.push({
        anchor: (match[1] ?? match[2] ?? '').trim(),
        kind: pattern.kind,
        filePath,
        line: lineNumberAt(text, match.index ?? 0),
      });
    }
  }

  return uniqueAnchorDetails(anchors).slice(0, 160);
}

function mergeAnchorDetails(entryAnchors, detailedAnchors) {
  const known = new Set(detailedAnchors.map((anchor) => anchor.anchor));
  const fallbackAnchors = entryAnchors
    .filter((anchor) => !known.has(anchor))
    .map((anchor) => ({
      anchor,
      kind: 'atlas-anchor',
      filePath: null,
      line: null,
    }));

  return uniqueAnchorDetails([...detailedAnchors, ...fallbackAnchors]);
}

function uniqueAnchorDetails(anchors) {
  const seen = new Set();
  const output = [];

  for (const anchor of anchors) {
    if (!anchor.anchor) {
      continue;
    }

    const key = `${anchor.anchor}\0${anchor.kind}\0${anchor.filePath ?? ''}\0${anchor.line ?? ''}`;

    if (!seen.has(key)) {
      seen.add(key);
      output.push(anchor);
    }
  }

  return output;
}

function lineNumberAt(text, index) {
  let line = 1;

  for (let cursor = 0; cursor < index; cursor += 1) {
    if (text.charCodeAt(cursor) === 10) {
      line += 1;
    }
  }

  return line;
}

function countLines(text) {
  if (text.length === 0) {
    return 0;
  }

  return text.split(/\r\n|\r|\n/).length;
}

function fileRole(filePath) {
  const basename = path.basename(filePath);
  const ext = path.extname(filePath);

  if (ROUTE_SPECIAL_FILES.has(basename)) {
    return 'route-special';
  }

  if (filePath.includes('/_components/')) {
    return 'component';
  }

  if (filePath.includes('/_lib/server/') || filePath.includes('/lib/server/')) {
    return 'server';
  }

  if (filePath.includes('/_lib/schemas/') || /\.schema\.[tj]sx?$/.test(filePath)) {
    return 'schema';
  }

  if (ext === '.sql') {
    return 'sql';
  }

  if (ext === '.md') {
    return 'doc';
  }

  if (/config|navigation|paths|routes/i.test(basename)) {
    return 'config';
  }

  return 'source';
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[char]);
}

function walkFiles(startDir, options = {}) {
  if (!fs.existsSync(startDir) || !fs.statSync(startDir).isDirectory()) {
    return [];
  }

  const limit = options.limit ?? Number.POSITIVE_INFINITY;
  const files = [];
  const stack = [startDir];

  while (stack.length > 0 && files.length < limit) {
    const dir = stack.pop();
    const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((left, right) =>
      left.name.localeCompare(right.name),
    );

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);

      if (entry.isDirectory()) {
        if (!IGNORE_DIRS.has(entry.name) && !entry.name.startsWith('.cache')) {
          stack.push(fullPath);
        }
      } else if (entry.isFile()) {
        files.push(fullPath);

        if (files.length >= limit) {
          break;
        }
      }
    }
  }

  return files.sort(comparePaths);
}

function findFilesInCandidateDirs(root, dirs) {
  return dirs
    .map((dir) => path.join(root, dir))
    .filter((dir) => fs.existsSync(dir) && fs.statSync(dir).isDirectory())
    .flatMap((dir) => walkFiles(dir, { limit: 120 }));
}

function findWorkspaceChildFiles(root, parentName, childName) {
  return workspaceChildDirs(root, parentName)
    .map((dir) => path.join(dir, childName))
    .filter((dir) => fs.existsSync(dir) && fs.statSync(dir).isDirectory())
    .flatMap((dir) => walkFiles(dir, { limit: 160 }));
}

function workspaceChildDirs(root, parentName) {
  const parent = path.join(root, parentName);

  if (!fs.existsSync(parent) || !fs.statSync(parent).isDirectory()) {
    return [];
  }

  return fs.readdirSync(parent, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .filter((entry) => !IGNORE_DIRS.has(entry.name) && !entry.name.startsWith('.'))
    .map((entry) => path.join(parent, entry.name))
    .sort(comparePaths);
}

function isSourceFile(file) {
  return SOURCE_EXTENSIONS.has(path.extname(file));
}

function collectAnchors(root, files, max) {
  const anchors = [];

  for (const file of files) {
    if (!isSourceFile(file)) {
      continue;
    }

    anchors.push(...extractAnchors(file));

    if (anchors.length >= max) {
      break;
    }
  }

  return unique(anchors).slice(0, max);
}

function extractAnchors(file) {
  if (!fs.existsSync(file) || fs.statSync(file).size > 500_000) {
    return [];
  }

  const text = fs.readFileSync(file, 'utf8');
  const anchors = [];
  const patterns = [
    /\bexport\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/g,
    /\bfunction\s+([A-Z][A-Za-z0-9_$]*)/g,
    /\bexport\s+const\s+([A-Za-z_$][\w$]*)/g,
    /\bconst\s+([A-Z][A-Za-z0-9_$]*)\s*=/g,
    /\bclass\s+([A-Za-z_$][\w$]*)/g,
    /\bdata-test=["']([^"']+)["']/g,
    /\bdata-testid=["']([^"']+)["']/g,
  ];

  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      anchors.push(match[1]);

      if (anchors.length >= 40) {
        return unique(anchors);
      }
    }
  }

  return unique(anchors);
}

function collectSqlAnchors(file, max) {
  if (!fs.existsSync(file) || fs.statSync(file).size > 800_000) {
    return [];
  }

  const text = fs.readFileSync(file, 'utf8');
  const anchors = [];
  const patterns = [
    /\bcreate\s+table\s+(?:if\s+not\s+exists\s+)?([a-zA-Z0-9_."-]+)/gi,
    /\bcreate\s+(?:or\s+replace\s+)?function\s+([a-zA-Z0-9_."-]+)/gi,
    /\bcreate\s+policy\s+"?([^"\n]+)"?/gi,
    /\bcreate\s+type\s+([a-zA-Z0-9_."-]+)/gi,
  ];

  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      anchors.push(match[1].trim());

      if (anchors.length >= max) {
        return unique(anchors);
      }
    }
  }

  return unique(anchors).slice(0, max);
}

function titleFromFile(file) {
  return titleCase(path.basename(file).replace(/\.[^.]+$/, ''));
}

function titleCase(value) {
  return value
    .replaceAll('_', '-')
    .replace(/[()[\]]/g, '')
    .split(/[-./\s]+/)
    .filter(Boolean)
    .map((part) => {
      if (part.toUpperCase() === part && part.length <= 4) {
        return part;
      }

      return `${part.slice(0, 1).toUpperCase()}${part.slice(1)}`;
    })
    .join(' ');
}

function stableId(prefix, value) {
  return `${prefix}:${slugify(value)}`;
}

function slugify(value) {
  return toPosix(value)
    .replace(/\.[a-z0-9]+$/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');
}

function rel(root, file) {
  return toPosix(path.relative(root, file));
}

function toPosix(value) {
  return value.split(path.sep).join('/');
}

function readJsonSafe(file) {
  if (!fs.existsSync(file)) {
    return null;
  }

  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`Failed to parse JSON ${file}: ${error.message}`);
  }
}

function flattenEntries(entries) {
  const flattened = [];

  for (const entry of entries ?? []) {
    flattened.push(entry);
    flattened.push(...flattenEntries(entry.children ?? []));
  }

  return flattened;
}

function unique(values) {
  return [...new Set(values.filter(isNonEmptyString))];
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function comparePaths(left, right) {
  return left.localeCompare(right);
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
