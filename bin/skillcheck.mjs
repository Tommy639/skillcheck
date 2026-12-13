#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { findSkillDirs, loadSkill } from '../src/discover.mjs';
import { checkSkill, summarize } from '../src/score.mjs';
import { renderPretty, renderJson, renderMarkdown, renderSarif, renderRuleTable, badgeSvg } from '../src/report.mjs';
import { initSkill } from '../src/init.mjs';

const VERSION = '0.1.0';

const HELP = [
  'skillcheck ' + VERSION,
  '',
  'Lint, score and CI-test agent skill packs.',
  '',
  'Usage:',
  '  skillcheck [paths...] [options]',
  '  skillcheck init [dir] [--name <name>]',
  '  skillcheck rules [--markdown]',
  '',
  'Options:',
  '  --min-score <n>     Fail when any skill scores below n',
  '  --strict            Treat warnings as failures',
  '  --fail-on <level>   error (default) | warn | none',
  '  --json              Machine-readable output',
  '  --markdown          Markdown output, good for pull request comments',
  '  --sarif             SARIF 2.1.0 output for GitHub code scanning',
  '  --badge <file>      Write an SVG score badge',
  '  --quiet, -q         One line per skill',
  '  --no-color          Disable ANSI color',
  '  --version, -v       Print the version',
  '  --help, -h          Print this help',
  '',
  'Exit codes:',
  '  0  all skills pass',
  '  1  at least one skill failed',
  '  2  usage error, or no SKILL.md found',
  '',
  'Examples:',
  '  node bin/skillcheck.mjs .',
  '  node bin/skillcheck.mjs skills --min-score 80 --badge score.svg',
  '  node bin/skillcheck.mjs skills --json > report.json',
].join('\n');

async function main() {
  const argv = process.argv.slice(2);
  const command = argv[0];

  if (command === 'init') return runInit(argv.slice(1));
  if (command === 'rules') return runRules(argv.slice(1));
  return runCheck(argv);
}

function runInit(args) {
  let target = '';
  let name = '';
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--help' || arg === '-h') {
      process.stdout.write('Usage: skillcheck init [dir] [--name <name>]\n');
      return 0;
    }
    if (arg === '--name') {
      name = args[i + 1] || '';
      i += 1;
      continue;
    }
    if (arg.startsWith('-')) throw new Error('Unknown option: ' + arg);
    if (!target) target = arg;
  }
  const result = initSkill(target || 'my-skill', { name });
  const rel = (file) => path.relative(process.cwd(), file) || file;
  process.stdout.write('created ' + rel(result.skillFile) + '\n');
  process.stdout.write('created ' + rel(result.checklist) + '\n');
  process.stdout.write('\nnext: node bin/skillcheck.mjs ' + rel(result.dir) + '\n');
  return 0;
}

function runRules(args) {
  if (args.indexOf('--markdown') !== -1) {
    process.stdout.write(renderRuleTable());
    return 0;
  }
  const rows = renderRuleTable().split('\n');
  process.stdout.write(rows.join('\n'));
  return 0;
}

function runCheck(args) {
  const options = {
    paths: [],
    json: false,
    markdown: false,
    sarif: false,
    strict: false,
    quiet: false,
    color: process.stdout.isTTY === true && !process.env.NO_COLOR,
    colorExplicit: false,
    minScore: null,
    badge: null,
    failOn: 'error',
  };

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--json') options.json = true;
    else if (arg === '--markdown' || arg === '--md') options.markdown = true;
    else if (arg === '--sarif') options.sarif = true;
    else if (arg === '--strict') { options.strict = true; options.failOn = 'warn'; }
    else if (arg === '--fail-on') { options.failOn = args[++i] || 'error'; }
    else if (arg.startsWith('--fail-on=')) options.failOn = arg.slice('--fail-on='.length);
    else if (arg === '--quiet' || arg === '-q') options.quiet = true;
    else if (arg === '--no-color') { options.color = false; options.colorExplicit = true; }
    else if (arg === '--color') { options.color = true; options.colorExplicit = true; }
    else if (arg === '--version' || arg === '-v') { process.stdout.write(VERSION + '\n'); return 0; }
    else if (arg === '--help' || arg === '-h') { process.stdout.write(HELP + '\n'); return 0; }
    else if (arg === '--badge') options.badge = args[++i] || '';
    else if (arg.startsWith('--badge=')) options.badge = arg.slice('--badge='.length);
    else if (arg === '--min-score') options.minScore = Number(args[++i]);
    else if (arg.startsWith('--min-score=')) options.minScore = Number(arg.slice('--min-score='.length));
    else if (arg.startsWith('-')) throw new Error('Unknown option: ' + arg);
    else options.paths.push(arg);
  }

  if (options.minScore != null && (Number.isNaN(options.minScore) || options.minScore < 0 || options.minScore > 100)) {
    throw new Error('--min-score must be a number between 0 and 100.');
  }
  if (['error', 'warn', 'none'].indexOf(options.failOn) === -1) {
    throw new Error('--fail-on must be one of: error, warn, none.');
  }
  if (!options.colorExplicit && options.json) options.color = false;

  const inputs = options.paths.length > 0 ? options.paths : ['.'];
  const dirs = findSkillDirs(inputs);
  if (dirs.length === 0) {
    process.stderr.write('skillcheck: no SKILL.md found in ' + inputs.join(', ') + '\n');
    process.stderr.write('Scaffold one with: skillcheck init my-skill\n');
    return 2;
  }

  const skills = dirs.map((dir) => loadSkill(dir));
  const results = skills.map((skill) => checkSkill(skill, skills));
  for (const result of results) result.label = labelFor(result.skill.dir);
  const summary = summarize(results);

  if (options.badge) {
    const lowest = results.reduce((min, item) => (item.score < min.score ? item : min), results[0]);
    fs.writeFileSync(path.resolve(options.badge), badgeSvg(lowest.score), 'utf8');
    process.stderr.write('badge written to ' + options.badge + ' (' + lowest.score + '/100)\n');
  }

  if (options.json) {
    process.stdout.write(renderJson(results, { version: VERSION }));
  } else if (options.sarif) {
    process.stdout.write(renderSarif(results, { version: VERSION }));
  } else if (options.markdown) {
    process.stdout.write(renderMarkdown(results, { version: VERSION }));
  } else {
    process.stdout.write(renderPretty(results, { color: options.color, quiet: options.quiet }));
  }

  const failing = results.filter((result) => {
    const hasError = result.findings.some((item) => item.severity === 'error');
    const hasWarn = result.findings.some((item) => item.severity === 'warn');
    if (options.failOn === 'error' && hasError) return true;
    if (options.failOn === 'warn' && (hasError || hasWarn)) return true;
    if (options.minScore != null && result.score < options.minScore) return true;
    return false;
  });

  if (!options.json && !options.sarif && !options.markdown) {
    let verdict;
    if (failing.length > 0) {
      verdict = '\u2716 ' + pluralSkills(results.length) + ' checked \u00b7 ' + failing.length + ' failed';
      if (options.minScore != null) verdict += ' \u00b7 min score ' + options.minScore;
    } else if (summary.errors > 0 || summary.warnings > 0) {
      verdict = '\u2714 ' + pluralSkills(results.length) + ' checked \u00b7 not gated (' + summary.errors + ' errors, ' + summary.warnings + ' warnings)';
    } else {
      verdict = '\u2714 ' + pluralSkills(results.length) + ' checked \u00b7 all clear';
    }
    process.stdout.write(verdict + '\n');
  }

  return failing.length > 0 ? 1 : 0;
}

function pluralSkills(count) {
  return count + (count === 1 ? ' skill' : ' skills');
}

function labelFor(dir) {
  const relative = path.relative(process.cwd(), dir) || '.';
  return relative.startsWith('..') ? dir : relative;
}

const code = await main();
process.exitCode = code;
