#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SKILL_NAME = 'code-atlas-pro';
const HOOK_START = '<!-- code-atlas-pro-hook:start -->';
const HOOK_END = '<!-- code-atlas-pro-hook:end -->';

main();

function main() {
  try {
    const args = parseArgs(process.argv.slice(2));

    if (args.help) {
      printHelp();
      return;
    }

    const root = path.resolve(args.root ?? process.cwd());
    const agentsPath = path.resolve(root, args.agents ?? 'AGENTS.md');

    if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
      throw new Error(`Repo root does not exist or is not a directory: ${root}`);
    }

    if (args.remove) {
      removeHook(agentsPath);
      console.log(`[${SKILL_NAME}] removed AGENTS hook from ${path.relative(root, agentsPath)}`);
      return;
    }

    const out = args.out ?? 'docs/code-atlas';
    const hook = buildHook({ out });
    installHook(agentsPath, hook);
    console.log(`[${SKILL_NAME}] installed AGENTS hook in ${path.relative(root, agentsPath)}`);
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

    if (arg === '--remove') {
      args.remove = true;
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

    if (arg === '--agents') {
      args.agents = requireValue(argv, index, arg);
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
  node install-agents-hook.mjs --root <repo> --out docs/code-atlas
  node install-agents-hook.mjs --root <repo> --remove

Options:
  --root <dir>       Repo root. Defaults to current directory.
  --out <path>       Atlas output base path. Defaults to docs/code-atlas.
  --agents <path>    AGENTS file path relative to root. Defaults to AGENTS.md.
  --remove           Remove the managed hook section.`);
}

function buildHook({ out }) {
  const generatorPath = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    'generate-code-atlas.mjs',
  );
  const command = `node ${shellQuote(generatorPath)} --root . --out ${shellQuote(out)}`;

  return [
    HOOK_START,
    '## Code Atlas Maintenance',
    '',
    'When making code, route, component, config, server-domain, feature-package, Supabase, or architecture-documentation changes, refresh the repo code atlas before the final response:',
    '',
    '```bash',
    command,
    '```',
    '',
    '- Keep the generated atlas files with the same change when their content changes.',
    '- Treat `docs/code-atlas.json` as the machine lookup source and `docs/code-atlas.md` as the human browsing source.',
    '- If the user referred to an atlas ref, mention whether that ref still resolves; if it drifted, provide the new ref.',
    '- If the user explicitly asks to skip atlas maintenance, say that the atlas was not refreshed.',
    '',
    HOOK_END,
    '',
  ].join('\n');
}

function installHook(agentsPath, hook) {
  const existing = fs.existsSync(agentsPath)
    ? fs.readFileSync(agentsPath, 'utf8')
    : '# Agent Notes\n';

  const updated = replaceOrAppend(existing, hook);
  fs.mkdirSync(path.dirname(agentsPath), { recursive: true });
  fs.writeFileSync(agentsPath, ensureSingleTrailingNewline(updated));
}

function removeHook(agentsPath) {
  if (!fs.existsSync(agentsPath)) {
    return;
  }

  const existing = fs.readFileSync(agentsPath, 'utf8');
  const updated = removeManagedSection(existing);
  fs.writeFileSync(agentsPath, ensureSingleTrailingNewline(updated));
}

function replaceOrAppend(existing, hook) {
  const sectionPattern = managedSectionPattern();

  if (sectionPattern.test(existing)) {
    return existing.replace(sectionPattern, hook.trimEnd());
  }

  return `${existing.trimEnd()}\n\n${hook.trimEnd()}\n`;
}

function removeManagedSection(existing) {
  return existing.replace(managedSectionPattern(), '').trimEnd();
}

function managedSectionPattern() {
  return new RegExp(
    `${escapeRegExp(HOOK_START)}[\\s\\S]*?${escapeRegExp(HOOK_END)}\\n?`,
    'm',
  );
}

function shellQuote(value) {
  if (/^[A-Za-z0-9_./:-]+$/.test(value)) {
    return value;
  }

  return `'${value.replaceAll("'", "'\\''")}'`;
}

function ensureSingleTrailingNewline(value) {
  return `${value.trimEnd()}\n`;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
