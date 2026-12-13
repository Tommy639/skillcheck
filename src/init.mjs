import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = path.join(HERE, 'templates', 'SKILL.md.tmpl');

const CHECKLIST = [
  '# Checklist',
  '',
  '- [ ] The request matches "When to use".',
  '- [ ] The input is the real input, not an example.',
  '- [ ] The output was checked against the user ask.',
  '- [ ] Nothing outside the skill folder was written without asking.',
  '',
].join('\n');

export function initSkill(target, options = {}) {
  const dir = path.resolve(target || 'my-skill');
  const skillFile = path.join(dir, 'SKILL.md');
  if (fs.existsSync(skillFile)) {
    throw new Error('SKILL.md already exists in ' + dir);
  }
  const name = options.name ? String(options.name) : toName(path.basename(dir));
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) {
    throw new Error('Invalid skill name "' + name + '": use lowercase letters, digits and hyphens.');
  }
  const template = fs.readFileSync(TEMPLATE, 'utf8');
  const content = template
    .split('{{name}}').join(name)
    .split('{{title}}').join(toTitle(name));

  fs.mkdirSync(path.join(dir, 'references'), { recursive: true });
  fs.writeFileSync(skillFile, content, 'utf8');
  const checklist = path.join(dir, 'references', 'checklist.md');
  if (!fs.existsSync(checklist)) fs.writeFileSync(checklist, CHECKLIST, 'utf8');
  return { dir, skillFile, checklist, name };
}

function toName(base) {
  const slug = String(base)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'my-skill';
}

function toTitle(name) {
  return name
    .split('-')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ') || 'My Skill';
}
