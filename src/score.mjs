import { RULES, CATEGORIES } from './rules.mjs';
import { escapeRegExp } from './util.mjs';

const RANK = { info: 1, warn: 2, error: 3 };
const COST = { error: 1, warn: 0.6, info: 0.25 };

export function checkSkill(skill, all) {
  const findings = [];
  const failed = new Map();

  for (const rule of RULES) {
    let produced = [];
    try {
      produced = rule.run({ skill, all }) || [];
    } catch (error) {
      produced = [{ line: 1, message: 'Rule crashed: ' + error.message, severity: 'error' }];
    }
    for (const item of produced) {
      const severity = item.severity || rule.severity || 'warn';
      const line = item.line || 1;
      if (isSuppressed(skill.raw, rule.id, line)) continue;
      findings.push({
        ruleId: rule.id,
        ruleTitle: rule.title,
        category: rule.category,
        severity,
        line,
        message: item.message,
        hint: item.hint || '',
        why: rule.why,
      });
      const previous = failed.get(rule.id);
      if (!previous || RANK[severity] > RANK[previous]) failed.set(rule.id, severity);
    }
  }

  const categories = {};
  for (const category of CATEGORIES) categories[category.id] = 100;
  for (const rule of RULES) {
    const severity = failed.get(rule.id);
    if (!severity) continue;
    categories[rule.category] = Math.max(0, categories[rule.category] - rule.points * COST[severity]);
  }
  for (const key of Object.keys(categories)) categories[key] = Math.round(categories[key]);

  let weighted = 0;
  let weight = 0;
  for (const category of CATEGORIES) {
    weighted += categories[category.id] * category.weight;
    weight += category.weight;
  }
  const score = Math.max(0, Math.min(100, Math.round(weighted / weight)));

  findings.sort((a, b) => {
    const bySeverity = RANK[b.severity] - RANK[a.severity];
    if (bySeverity !== 0) return bySeverity;
    return a.ruleId.localeCompare(b.ruleId);
  });

  return { skill, findings, categories, score, grade: gradeFor(score) };
}

export function gradeFor(score) {
  if (score >= 97) return 'A+';
  if (score >= 90) return 'A';
  if (score >= 80) return 'B';
  if (score >= 70) return 'C';
  if (score >= 60) return 'D';
  return 'F';
}

export function summarize(results) {
  let errors = 0;
  let warnings = 0;
  let infos = 0;
  let total = 0;
  let lowest = null;
  for (const result of results) {
    total += result.score;
    for (const finding of result.findings) {
      if (finding.severity === 'error') errors += 1;
      else if (finding.severity === 'warn') warnings += 1;
      else infos += 1;
    }
    if (lowest === null || result.score < lowest.score) lowest = result;
  }
  return {
    skills: results.length,
    errors,
    warnings,
    infos,
    average: results.length ? Math.round((total / results.length) * 10) / 10 : 0,
    lowest: lowest ? { name: lowest.skill.name || lowest.skill.dir, score: lowest.score } : null,
  };
}

function isSuppressed(raw, ruleId, line) {
  const id = escapeRegExp(ruleId);
  if (new RegExp('skillcheck-ignore-file:\\s*[^\\n]*' + id).test(raw)) return true;
  const lines = String(raw).split(/\r?\n/);
  const index = Math.max(0, (line || 1) - 1);
  for (const current of [index, index - 1]) {
    const text = lines[current];
    if (!text) continue;
    if (new RegExp('skillcheck-ignore:\\s*[^\\n]*' + id).test(text)) return true;
  }
  return false;
}
