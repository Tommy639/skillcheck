import fs from 'node:fs';
import path from 'node:path';
import { parseFrontmatter } from './frontmatter.mjs';
import { estimateTokens, lineOfMatch } from './util.mjs';

const SKIP_DIRS = new Set([
  'node_modules', '.git', '.hg', '.svn', '.next', '.nuxt', '.cache',
  'dist', 'build', 'coverage', 'vendor', '__pycache__', '.venv', 'venv',
]);

export function findSkillDirs(inputs, options = {}) {
  const maxDepth = options.maxDepth == null ? 5 : options.maxDepth;
  const found = new Set();
  for (const input of inputs) {
    const abs = path.resolve(input);
    let stat = null;
    try {
      stat = fs.statSync(abs);
    } catch {
      continue;
    }
    if (stat.isFile()) {
      if (path.basename(abs).toLowerCase() === 'skill.md') found.add(path.dirname(abs));
      continue;
    }
    if (!stat.isDirectory()) continue;
    if (fs.existsSync(path.join(abs, 'SKILL.md'))) {
      found.add(abs);
      continue;
    }
    walk(abs, found, 0, maxDepth);
  }
  return [...found].sort();
}

function walk(dir, found, depth, maxDepth) {
  if (depth > maxDepth) return;
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  if (entries.some((entry) => entry.isFile() && entry.name === 'SKILL.md')) {
    found.add(dir);
    return;
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name)) continue;
    walk(path.join(dir, entry.name), found, depth + 1, maxDepth);
  }
}

export function loadSkill(dir) {
  const absolute = path.resolve(dir);
  const file = path.join(absolute, 'SKILL.md');
  const raw = fs.readFileSync(file, 'utf8');
  const parsed = parseFrontmatter(raw);
  const meta = parsed.data || {};
  const body = String(parsed.body || '').replace(/\r\n/g, '\n');
  const name = typeof meta.name === 'string' ? meta.name.trim() : '';
  const description = meta.description == null
    ? ''
    : typeof meta.description === 'string'
      ? meta.description.trim()
      : String(meta.description);
  const resources = listResources(absolute);
  return {
    dir: absolute,
    file,
    raw,
    meta,
    name,
    description,
    body,
    parsed,
    bodyTokens: estimateTokens(body),
    descriptionTokens: estimateTokens(description),
    resources,
    descriptionLine: lineOfMatch(raw, /^description\s*:/m),
  };
}

function listResources(root) {
  const out = [];
  for (const folder of ['references', 'scripts', 'assets']) {
    const start = path.join(root, folder);
    if (!fs.existsSync(start)) continue;
    walkFiles(root, start, out);
  }
  return out.sort();
}

function walkFiles(root, dir, out) {
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(root, full, out);
    else if (entry.isFile()) out.push(path.relative(root, full).split(path.sep).join('/'));
  }
}
