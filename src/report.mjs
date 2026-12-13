import path from 'node:path';
import { CATEGORIES, RULES } from './rules.mjs';
import { summarize } from './score.mjs';
import { plural, TICK } from './util.mjs';

const CODES = {
  reset: 0, bold: 1, dim: 2, red: 31, green: 32, yellow: 33, blue: 34, magenta: 35, cyan: 36,
};

const RANK = { info: 1, warn: 2, error: 3 };

function paint(enabled, style, text) {
  if (!enabled) return text;
  const code = CODES[style];
  if (code == null) return text;
  return '\u001b[' + code + 'm' + text + '\u001b[0m';
}

function scoreColor(score) {
  if (score >= 90) return 'green';
  if (score >= 70) return 'yellow';
  return 'red';
}

function symbol(severity) {
  if (severity === 'error') return '\u2716';
  if (severity === 'warn') return '\u25b2';
  return '\u2139';
}

function labelFor(result) {
  if (result.label) return result.label;
  const relative = path.relative(process.cwd(), result.skill.dir) || '.';
  return relative;
}

export function renderPretty(results, options = {}) {
  const color = options.color === true;
  const quiet = options.quiet === true;
  const summary = summarize(results);
  const lines = [];

  lines.push(paint(color, 'bold', 'skillcheck') + paint(color, 'dim', ' v0.1.0'));
  lines.push(paint(color, 'dim', plural(summary.skills, 'skill', 'skills') + ' checked \u00b7 average ' + summary.average + '/100'));
  lines.push('');

  for (const result of results) {
    const errors = result.findings.filter((item) => item.severity === 'error').length;
    const warnings = result.findings.filter((item) => item.severity === 'warn').length;
    const label = labelFor(result);
    let head = paint(color, 'bold', label) + '  ' + paint(color, scoreColor(result.score), result.score + '/100') + '  ' + paint(color, scoreColor(result.score), result.grade);
    if (errors > 0) head += '  ' + paint(color, 'red', '\u2716 ' + plural(errors, 'error', 'errors'));
    if (warnings > 0) head += '  ' + paint(color, 'yellow', '\u25b2 ' + plural(warnings, 'warning', 'warnings'));
    lines.push(head);

    if (!quiet) {
      const parts = [];
      for (const category of CATEGORIES) parts.push(category.id + ' ' + result.categories[category.id]);
      lines.push('  ' + paint(color, 'dim', parts.join(' \u00b7 ')));
      if (result.findings.length === 0) {
        lines.push('  ' + paint(color, 'green', '\u2714 clean'));
      } else {
        for (const item of result.findings) {
          const line = '  ' + symbol(item.severity) + ' ' + paint(color, 'dim', item.ruleId.padEnd(22)) + ' SKILL.md:' + item.line + '  ' + item.message;
          lines.push(line);
          if (item.hint) lines.push('    ' + paint(color, 'dim', '\u2192 ' + item.hint));
        }
      }
    }
    lines.push('');
  }

  lines.push(paint(color, 'dim', 'average ' + summary.average + '/100 \u00b7 ' + plural(summary.errors, 'error', 'errors') + ' \u00b7 ' + plural(summary.warnings, 'warning', 'warnings')));
  return lines.join('\n').replace(/\n+$/, '') + '\n';
}

export function renderJson(results, meta = {}) {
  const payload = {
    tool: 'skillcheck',
    version: meta.version || '0.1.0',
    generatedAt: new Date().toISOString(),
    summary: summarize(results),
    results: results.map((result) => ({
      name: result.skill.name,
      dir: result.skill.dir,
      file: result.skill.file,
      score: result.score,
      grade: result.grade,
      categories: result.categories,
      findings: result.findings,
    })),
  };
  return JSON.stringify(payload, null, 2) + '\n';
}

export function renderMarkdown(results, meta = {}) {
  const summary = summarize(results);
  const tick = TICK;
  const lines = [];
  lines.push('# skillcheck report');
  lines.push('');
  lines.push('**' + plural(summary.skills, 'skill', 'skills') + '** \u00b7 average **' + summary.average + '/100** \u00b7 '
    + summary.errors + ' errors \u00b7 ' + summary.warnings + ' warnings');
  lines.push('');
  lines.push('| Skill | Score | Grade | Errors | Warnings |');
  lines.push('| --- | ---: | :---: | ---: | ---: |');
  for (const result of results) {
    const errors = result.findings.filter((item) => item.severity === 'error').length;
    const warnings = result.findings.filter((item) => item.severity === 'warn').length;
    lines.push('| ' + tick + labelFor(result) + tick + ' | ' + result.score + ' | ' + result.grade + ' | ' + errors + ' | ' + warnings + ' |');
  }
  lines.push('');
  for (const result of results) {
    lines.push('### ' + tick + labelFor(result) + tick + ' \u2014 ' + result.score + '/100 (' + result.grade + ')');
    lines.push('');
    if (result.findings.length === 0) {
      lines.push('Clean. No findings.');
    } else {
      lines.push('| Severity | Rule | Line | Finding |');
      lines.push('| --- | --- | ---: | --- |');
      for (const item of result.findings) {
        lines.push('| ' + item.severity + ' | ' + tick + item.ruleId + tick + ' | ' + item.line + ' | ' + item.message + ' |');
      }
    }
    lines.push('');
  }
  return lines.join('\n');
}

export function renderSarif(results, meta = {}) {
  const ruleIndex = new Map();
  RULES.forEach((rule, index) => ruleIndex.set(rule.id, index));
  const rules = RULES.map((rule) => ({
    id: rule.id,
    name: rule.id,
    shortDescription: { text: rule.title },
    fullDescription: { text: rule.why },
    defaultConfiguration: { level: sarifLevel(rule.severity) },
    properties: { category: rule.category, points: rule.points },
  }));
  const sarifResults = [];
  for (const result of results) {
    for (const item of result.findings) {
      sarifResults.push({
        ruleId: item.ruleId,
        ruleIndex: ruleIndex.get(item.ruleId),
        level: sarifLevel(item.severity),
        message: { text: item.hint ? item.message + ' ' + item.hint : item.message },
        locations: [{
          physicalLocation: {
            artifactLocation: { uri: path.relative(process.cwd(), result.skill.file).split(path.sep).join('/') },
            region: { startLine: item.line },
          },
        }],
      });
    }
  }
  const payload = {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [{
      tool: { driver: { name: 'skillcheck', version: meta.version || '0.1.0', rules } },
      results: sarifResults,
    }],
  };
  return JSON.stringify(payload, null, 2) + '\n';
}

function sarifLevel(severity) {
  if (severity === 'error') return 'error';
  if (severity === 'warn') return 'warning';
  return 'note';
}

export function renderRuleTable() {
  const byCategory = new Map();
  for (const rule of RULES) {
    if (!byCategory.has(rule.category)) byCategory.set(rule.category, []);
    byCategory.get(rule.category).push(rule);
  }
  const lines = [];
  for (const category of CATEGORIES) {
    lines.push('### ' + category.label + ' (' + category.weight + '% of score)');
    lines.push('');
    lines.push('| Rule | Severity | Points | Checks |');
    lines.push('| --- | --- | ---: | --- |');
    for (const rule of byCategory.get(category.id) || []) {
      lines.push('| ' + TICK + rule.id + TICK + ' | ' + rule.severity + ' | ' + rule.points + ' | ' + rule.title + ': ' + rule.why + ' |');
    }
    lines.push('');
  }
  return lines.join('\n');
}

export function badgeSvg(score) {
  const value = Math.max(0, Math.min(100, Math.round(score)));
  const color = value >= 90 ? '#4c1' : value >= 80 ? '#97ca00' : value >= 70 ? '#dfb317' : value >= 60 ? '#fe7d37' : '#e05d44';
  const labelWidth = 78;
  const valueWidth = 52;
  const width = labelWidth + valueWidth;
  const left = labelWidth / 2;
  const right = labelWidth + valueWidth / 2;
  const text = value + '/100';
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="20" role="img" aria-label="skillcheck: ' + text + '">',
    '  <title>skillcheck: ' + text + '</title>',
    '  <linearGradient id="s" x2="0" y2="100%">',
    '    <stop offset="0" stop-color="#bbb" stop-opacity=".1"/>',
    '    <stop offset="1" stop-opacity=".1"/>',
    '  </linearGradient>',
    '  <clipPath id="r"><rect width="' + width + '" height="20" rx="3" fill="#fff"/></clipPath>',
    '  <g clip-path="url(#r)">',
    '    <rect width="' + labelWidth + '" height="20" fill="#555"/>',
    '    <rect x="' + labelWidth + '" width="' + valueWidth + '" height="20" fill="' + color + '"/>',
    '    <rect width="' + width + '" height="20" fill="url(#s)"/>',
    '  </g>',
    '  <g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11">',
    '    <text x="' + left + '" y="15" fill="#010101" fill-opacity=".3">skillcheck</text>',
    '    <text x="' + left + '" y="14">skillcheck</text>',
    '    <text x="' + right + '" y="15" fill="#010101" fill-opacity=".3">' + text + '</text>',
    '    <text x="' + right + '" y="14">' + text + '</text>',
    '  </g>',
    '</svg>',
    '',
  ].join('\n');
}
