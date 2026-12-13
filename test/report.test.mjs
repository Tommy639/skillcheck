import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadSkill } from '../src/discover.mjs';
import { checkSkill } from '../src/score.mjs';
import { renderJson, renderMarkdown, renderSarif, badgeSvg, renderPretty } from '../src/report.mjs';

function result() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'skillcheck-report-'));
  fs.writeFileSync(path.join(dir, 'SKILL.md'), [
    '---',
    'name: demo-skill',
    'description: Helps with code.',
    '---',
    '',
    '# Demo',
    '',
    'Run it.',
  ].join('\n'));
  const skill = loadSkill(dir);
  const checked = checkSkill(skill, [skill]);
  checked.label = 'demo-skill';
  return { dir, checked };
}

test('json report is parseable and carries the summary', () => {
  const { dir, checked } = result();
  const report = JSON.parse(renderJson([checked]));
  assert.equal(report.tool, 'skillcheck');
  assert.equal(report.results[0].score, checked.score);
  assert.equal(report.summary.skills, 1);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('markdown report has a table and a section per skill', () => {
  const { dir, checked } = result();
  const md = renderMarkdown([checked]);
  assert.match(md, /# skillcheck report/);
  assert.match(md, /demo-skill/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('sarif output follows the 2.1.0 shape', () => {
  const { dir, checked } = result();
  const sarif = JSON.parse(renderSarif([checked]));
  assert.equal(sarif.version, '2.1.0');
  assert.equal(sarif.runs[0].tool.driver.name, 'skillcheck');
  assert.ok(Array.isArray(sarif.runs[0].results));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('badge is valid-looking svg with the score', () => {
  const svg = badgeSvg(42);
  assert.match(svg, /^<svg /);
  assert.match(svg, /42\/100/);
  assert.match(svg, /<rect/);
});

test('pretty output mentions the score and the rule', () => {
  const { dir, checked } = result();
  const text = renderPretty([checked], { color: false });
  assert.match(text, /score|demo-skill/);
  assert.match(text, /trigger\/cues/);
  fs.rmSync(dir, { recursive: true, force: true });
});
