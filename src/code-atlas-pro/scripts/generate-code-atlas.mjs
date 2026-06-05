#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const SKILL_NAME = 'code-atlas-pro';
const SCHEMA_VERSION = 1;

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

    assertDirectory(root, 'Repo root');

    const existingAtlas = readJsonSafe(outputs.json);
    const overrides = readOverrides(outputs.overrides);
    const existingRefs = collectExistingRefs(existingAtlas);

    const atlas = buildAtlas(root, existingRefs, overrides);

    fs.mkdirSync(path.dirname(outputs.json), { recursive: true });
    fs.writeFileSync(outputs.json, `${JSON.stringify(atlas, null, 2)}\n`);
    fs.writeFileSync(outputs.markdown, renderMarkdown(atlas));

    console.log(`[${SKILL_NAME}] wrote ${path.relative(root, outputs.json)}`);
    console.log(`[${SKILL_NAME}] wrote ${path.relative(root, outputs.markdown)}`);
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

    throw new Error(`Unknown argument: ${arg}`);
  }

  return args;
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
  --root <dir>   Repo root. Defaults to current directory.
  --out <path>   Output base path. Defaults to docs/code-atlas.

Outputs:
  <out>.json
  <out>.md

Optional overrides:
  docs/code-atlas.overrides.json`);
}

function resolveOutputPaths(outBase) {
  const parsed = path.parse(outBase);
  const baseWithoutExt =
    parsed.ext === '.json' || parsed.ext === '.md'
      ? path.join(parsed.dir, parsed.name)
      : outBase;

  return {
    json: `${baseWithoutExt}.json`,
    markdown: `${baseWithoutExt}.md`,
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
