import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BIN = path.join(ROOT, 'bin', 'skillcheck.mjs');

function run(args) {
  return spawnSync(process.execPath, [BIN, ...args], { encoding: 'utf8', cwd: ROOT });
}

test('exits 0 and scores 100 for the good example', () => {
  const result = run([path.join(ROOT, 'examples', 'good-skill'), '--json']);
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.results[0].score, 100);
});

test('exits 1 and scores below 60 for the bad example', () => {
  const result = run([path.join(ROOT, 'examples', 'bad-skill'), '--json']);
  assert.equal(result.status, 1);
  const report = JSON.parse(result.stdout);
  assert.ok(report.results[0].score < 60);
  assert.ok(report.results[0].findings.some((item) => item.severity === 'error'));
});

test('min-score gates a clean skill', () => {
  const result = run([path.join(ROOT, 'examples', 'good-skill'), '--min-score', '100', '--quiet', '--no-color']);
  assert.equal(result.status, 0);
});

test('init scaffolds a skill that passes cleanly', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'skillcheck-init-'));
  const target = path.join(dir, 'demo-skill');
  const init = run(['init', target, '--name', 'demo-skill']);
  assert.equal(init.status, 0, init.stderr);
  const check = run([target, '--json']);
  assert.equal(check.status, 0, check.stderr);
  const report = JSON.parse(check.stdout);
  assert.equal(report.results[0].score, 100);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('strict turns warnings into failures', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'skillcheck-strict-'));
  fs.writeFileSync(path.join(dir, 'SKILL.md'), [
    '---',
    'name: warn-skill',
    'description: Transforms the given input into the requested output format.',
    'license: MIT',
    '---',
    '',
    '# Warn',
    '',
    '## Steps',
    '',
    '1. Read the input.',
    '2. Produce the output.',
    '3. Check the result.',
  ].join('\n'));
  const normal = run([dir, '--quiet', '--no-color']);
  assert.equal(normal.status, 0, normal.stderr);
  const strict = run([dir, '--strict', '--quiet', '--no-color']);
  assert.equal(strict.status, 1);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('missing paths exit with a usage error', () => {
  const result = run([path.join(ROOT, 'does-not-exist'), '--json']);
  assert.equal(result.status, 2);
});
