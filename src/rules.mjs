// Every check lives here. A rule is one pass/fail check: it may return
// several findings, but the skill loses the rule's points at most once.
// Severity controls both the exit code and how much of the rule's points
// are lost (error 100%, warn 60%, info 25%).

import fs from 'node:fs';
import path from 'node:path';
import { lineAt, lineOfMatch } from './util.mjs';

export const CATEGORIES = [
  { id: 'structure', label: 'Structure', weight: 20 },
  { id: 'trigger', label: 'Trigger', weight: 25 },
  { id: 'content', label: 'Content', weight: 20 },
  { id: 'safety', label: 'Safety', weight: 25 },
  { id: 'hygiene', label: 'Hygiene', weight: 10 },
];

const VAGUE = [
  'stuff', 'things', 'various', 'several', 'general', 'generic',
  'helpful', 'better', 'misc', 'etc',
];

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'when', 'use', 'this', 'that', 'from',
  'your', 'you', 'user', 'users', 'skill', 'skills', 'asks', 'ask',
  'want', 'wants', 'need', 'needs', 'into', 'about', 'them', 'they',
  'can', 'will', 'should', 'have', 'has', 'are', 'was', 'were', 'not',
]);

const CUES = /\b(?:use (?:this|when|for|it)|when (?:the )?user|when you|when someone|trigger|invoke|apply (?:this|when))\b/i;

function finding(line, message, hint, severity) {
  return { line: line || 1, message, hint: hint || '', severity: severity || '' };
}

function nonEmptyLines(text) {
  return String(text).split('\n').filter((line) => line.trim() !== '');
}

function tokenSet(text) {
  const words = String(text).toLowerCase().match(/[a-z0-9]+/g) || [];
  return {
    size: words.length,
    set: new Set(words.filter((word) => word.length > 2 && !STOPWORDS.has(word))),
  };
}

function jaccard(a, b) {
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const word of a) if (b.has(word)) shared += 1;
  return shared / (a.size + b.size - shared);
}

const DANGER_PATTERNS = [
  {
    re: /\bcurl\b[^\n|]*\|\s*(?:sudo\s+)?(?:ba|z|k)?sh\b/i,
    severity: 'error',
    message: 'Pipes a downloaded script straight into a shell.',
    hint: 'Download to a file first, inspect it, then run it as a separate step.',
  },
  {
    re: /\bwget\b[^\n|]*\|\s*(?:sudo\s+)?(?:ba|z|k)?sh\b/i,
    severity: 'error',
    message: 'Pipes a downloaded script straight into a shell.',
    hint: 'Download to a file first, inspect it, then run it as a separate step.',
  },
  {
    re: /\brm\s+-[a-z]*r[a-z]*f[a-z]*\s+\/(?:\s|$)/i,
    severity: 'error',
    message: 'Recursive delete of the filesystem root.',
    hint: 'Delete a named project path, never /.',
  },
  {
    re: /\brm\s+-[a-z]*f[a-z]*r[a-z]*\s+\/(?:\s|$)/i,
    severity: 'error',
    message: 'Recursive delete of the filesystem root.',
    hint: 'Delete a named project path, never /.',
  },
  {
    re: /\bsudo\b/,
    severity: 'warn',
    message: 'Asks the agent to run sudo.',
    hint: 'Agents should not escalate privileges; write commands that run as the current user.',
  },
  {
    re: /\bchmod\s+(?:-R\s+)?(?:777|a\+rwx)\b/,
    severity: 'warn',
    message: 'Makes files world-writable.',
    hint: 'Use the narrowest permissions that work, usually 755 or 644.',
  },
  {
    re: /--no-verify\b/,
    severity: 'warn',
    message: 'Bypasses git hooks.',
    hint: 'Let hooks run; if a hook is wrong, fix the hook.',
  },
  {
    re: /\bgit\s+push\b[^\n]*--force\b/,
    severity: 'warn',
    message: 'Force-pushes a branch.',
    hint: 'Prefer --force-with-lease, or push a new branch.',
  },
  {
    re: /\bgit\s+reset\s+--hard\b/,
    severity: 'warn',
    message: 'Discards uncommitted work with git reset --hard.',
    hint: 'Stash or commit first, and say so in the instructions.',
  },
  {
    re: /\bgit\s+clean\s+-[a-z]*[dfx]/,
    severity: 'warn',
    message: 'Deletes untracked files with git clean.',
    hint: 'List what would be removed first with git clean -n.',
  },
  {
    re: /\bDROP\s+(?:TABLE|DATABASE|SCHEMA)\b/i,
    severity: 'warn',
    message: 'Runs destructive SQL.',
    hint: 'Guard destructive SQL behind an explicit confirmation step.',
  },
];

const SECRET_PATTERNS = [
  { re: /\bAKIA[0-9A-Z]{16}\b/, severity: 'error', message: 'Looks like an AWS access key ID.', hint: 'Read credentials from the environment, never from SKILL.md.' },
  { re: /\bsk-[A-Za-z0-9_-]{20,}\b/, severity: 'error', message: 'Looks like an API key literal.', hint: 'Read credentials from the environment, never from SKILL.md.' },
  { re: /\bgh[pousr]_[A-Za-z0-9]{30,}\b/, severity: 'error', message: 'Looks like a GitHub token.', hint: 'Read credentials from the environment, never from SKILL.md.' },
  { re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/, severity: 'error', message: 'Looks like a Slack token.', hint: 'Read credentials from the environment, never from SKILL.md.' },
  { re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/, severity: 'error', message: 'Contains a private key block.', hint: 'Remove it and rotate the key.' },
  {
    re: /\b(?:api[_-]?key|secret|token|password|passwd)\s*[:=]\s*["'][^"'\n]{8,}["']/i,
    severity: 'warn',
    message: 'Hard-codes a credential-looking value.',
    hint: 'Reference an environment variable instead.',
  },
];

const PATH_PATTERNS = [
  { re: /(?:^|[\s"'(=])\/Users\/[A-Za-z0-9._-]+/, message: 'Hard-codes a macOS home directory.' },
  { re: /(?:^|[\s"'(=])\/home\/[A-Za-z0-9._-]+/, message: 'Hard-codes a Linux home directory.' },
  { re: /[A-Za-z]:\\Users\\[A-Za-z0-9._-]+/, message: 'Hard-codes a Windows user directory.' },
];

const LINK_RE = /\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
const FENCE = String.fromCharCode(96).repeat(3);

export const RULES = [
  {
    id: 'structure/frontmatter',
    category: 'structure',
    title: 'Frontmatter block',
    severity: 'error',
    points: 30,
    why: 'Harnesses read name and description from YAML frontmatter. Without it the skill cannot be registered or routed.',
    run({ skill }) {
      if (skill.parsed.error === 'missing') {
        return [finding(1, 'No YAML frontmatter block.', 'Start SKILL.md with ---, then name and description, then ---.')];
      }
      if (skill.parsed.error === 'unterminated') {
        return [finding(1, 'Frontmatter is never closed.', 'Add the closing --- line before the body.')];
      }
      return [];
    },
  },
  {
    id: 'structure/name',
    category: 'structure',
    title: 'Skill name',
    severity: 'error',
    points: 25,
    why: 'Names are identifiers: they show up in logs, install paths, and slash commands.',
    run({ skill }) {
      const line = lineOfMatch(skill.raw, /^name\s*:/m);
      if (skill.name === '') return [finding(line, 'Frontmatter has no name.', 'Add name: my-skill, lowercase with hyphens.')];
      if (skill.name.length > 64) return [finding(line, 'Name is longer than 64 characters.', 'Shorten it to one or two words.')];
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(skill.name)) {
        return [finding(line, 'Name "' + skill.name + '" is not lowercase-hyphenated.', 'Use lowercase letters, digits, and single hyphens, for example release-notes.')];
      }
      return [];
    },
  },
  {
    id: 'structure/description',
    category: 'structure',
    title: 'Description present',
    severity: 'error',
    points: 25,
    why: 'The description is the only text a router sees before deciding to load the skill.',
    run({ skill }) {
      const line = skill.descriptionLine;
      if (skill.description === '') return [finding(line, 'Frontmatter has no description.', 'Describe the task and the triggers in one or two sentences.')];
      if (skill.description.length < 20) return [finding(line, 'Description is too thin to route on (' + skill.description.length + ' chars).', 'Say what the skill does and when to use it.')];
      if (skill.description.length > 1024) return [finding(line, 'Description is over the 1024 character cap used by several harnesses.', 'Move detail into the body and keep the description routing-focused.')];
      return [];
    },
  },
  {
    id: 'structure/body',
    category: 'structure',
    title: 'Instruction body',
    severity: 'error',
    points: 20,
    why: 'A skill without instructions is just a name; the agent has nothing to follow.',
    run({ skill }) {
      if (nonEmptyLines(skill.body).length < 3) {
        return [finding(skill.parsed.bodyLine || 1, 'Body has fewer than three non-empty lines.', 'Add the workflow, an example, and boundaries.')];
      }
      return [];
    },
  },
  {
    id: 'trigger/cues',
    category: 'trigger',
    title: 'Explicit trigger cues',
    severity: 'warn',
    points: 45,
    why: 'Models pick skills from descriptions. A description that never says when to use it turns into a coin flip.',
    run({ skill }) {
      if (skill.description === '') return [];
      if (CUES.test(skill.description)) return [];
      return [finding(skill.descriptionLine, 'Description never says when to use the skill.', 'Add a clause like: Use when the user asks to <concrete task>.')];
    },
  },
  {
    id: 'trigger/precision',
    category: 'trigger',
    title: 'Concrete wording',
    severity: 'info',
    points: 20,
    why: 'Vague descriptions overlap with everything, so routers cannot tell skills apart.',
    run({ skill }) {
      const text = skill.description.toLowerCase();
      const hits = VAGUE.filter((word) => new RegExp('\\b' + word + '\\b').test(text));
      if (hits.length < 2) return [];
      return [finding(skill.descriptionLine, 'Description leans on vague wording: ' + hits.join(', ') + '.', 'Name the concrete input, action, and output instead.')];
    },
  },
  {
    id: 'trigger/unique',
    category: 'trigger',
    title: 'Distinct from siblings',
    severity: 'warn',
    points: 35,
    why: 'Two skills with the same trigger compete; which one loads becomes random.',
    run({ skill, all }) {
      if (all.length < 2) return [];
      const base = tokenSet(skill.description);
      let worst = null;
      let worstScore = 0;
      for (const other of all) {
        if (other.dir === skill.dir) continue;
        const score = jaccard(base.set, tokenSet(other.description).set);
        if (score > worstScore) {
          worstScore = score;
          worst = other;
        }
      }
      if (!worst || worstScore < 0.62) return [];
      return [finding(skill.descriptionLine, 'Description overlaps ' + Math.round(worstScore * 100) + '% with "' + (worst.name || worst.dir) + '".', 'Differentiate the Use when clause, or merge the two skills.')];
    },
  },
  {
    id: 'content/budget',
    category: 'content',
    title: 'Context budget',
    severity: 'warn',
    points: 30,
    why: 'Every token in SKILL.md is paid on every invocation. Long skills crowd out the actual task.',
    run({ skill }) {
      if (skill.bodyTokens > 12000) {
        return [finding(skill.parsed.bodyLine || 1, 'Body is about ' + skill.bodyTokens + ' tokens.', 'Move reference material into references/ and link it; keep SKILL.md under ~1500 tokens.', 'error')];
      }
      if (skill.bodyTokens > 6000) {
        return [finding(skill.parsed.bodyLine || 1, 'Body is about ' + skill.bodyTokens + ' tokens.', 'Move reference material into references/ and link it; keep SKILL.md under ~1500 tokens.')];
      }
      return [];
    },
  },
  {
    id: 'content/examples',
    category: 'content',
    title: 'Worked example',
    severity: 'warn',
    points: 30,
    why: 'Agents imitate examples more reliably than they follow rules.',
    run({ skill }) {
      const hasFence = skill.body.indexOf(FENCE) !== -1 || /^~{3,}/m.test(skill.body);
      const hasExampleWord = /\bexamples?\b(?!\.\w)/i.test(skill.body);
      if (hasFence || hasExampleWord) return [];
      return [finding(skill.parsed.bodyLine || 1, 'No worked example.', 'Add one short input and the expected output, in a fenced block.')];
    },
  },
  {
    id: 'content/boundaries',
    category: 'content',
    title: 'Boundaries',
    severity: 'info',
    points: 15,
    why: 'Saying what NOT to do prevents the most expensive failure: confident work on the wrong problem.',
    run({ skill }) {
      if (/\b(?:when not to use|do not use (?:this|it)|don't use (?:this|it)|not for|out of scope|avoid using|stop and ask)\b/i.test(skill.body)) return [];
      return [finding(skill.parsed.bodyLine || 1, 'No boundaries or stop conditions.', 'Add a short When not to use section.')];
    },
  },
  {
    id: 'content/progressive',
    category: 'content',
    title: 'Progressive disclosure',
    severity: 'warn',
    points: 25,
    why: 'Skills load in layers: the body first, references only when needed. Unlinked files are dead weight.',
    run({ skill }) {
      if (skill.bodyTokens <= 1500) return [];
      const refs = skill.resources.filter((file) => file.startsWith('references/'));
      if (refs.length === 0) {
        return [finding(skill.parsed.bodyLine || 1, 'Body is long (~' + skill.bodyTokens + ' tokens) with no references/ folder.', 'Keep SKILL.md lean and move deep detail into references/.')];
      }
      const links = [...skill.body.matchAll(LINK_RE)].map((match) => match[1]);
      if (!links.some((link) => link.indexOf('references/') !== -1)) {
        return [finding(skill.parsed.bodyLine || 1, 'references/ exists but SKILL.md never links into it.', 'Link the exact file the agent should open, with a one-line reason.')];
      }
      return [];
    },
  },
  {
    id: 'safety/danger',
    category: 'safety',
    title: 'Dangerous commands',
    severity: 'warn',
    points: 45,
    why: 'A skill is an instruction multiplier: one bad command runs every time the skill runs.',
    run({ skill }) {
      return scanPatterns(skill.raw, DANGER_PATTERNS);
    },
  },
  {
    id: 'safety/secrets',
    category: 'safety',
    title: 'Secrets',
    severity: 'error',
    points: 40,
    why: 'Skills get copied, forked, and pasted into chats. A secret in SKILL.md is a leaked secret.',
    run({ skill }) {
      return scanPatterns(skill.raw, SECRET_PATTERNS);
    },
  },
  {
    id: 'safety/paths',
    category: 'safety',
    title: 'Portable paths',
    severity: 'warn',
    points: 15,
    why: 'Absolute paths from one machine fail on every other machine.',
    run({ skill }) {
      return scanPatterns(skill.raw, PATH_PATTERNS).map((item) => Object.assign({}, item, {
        hint: 'Use a repo-relative path, an argument, or an environment variable.',
      }));
    },
  },
  {
    id: 'hygiene/links',
    category: 'hygiene',
    title: 'Working links',
    severity: 'warn',
    points: 40,
    why: 'A broken link is an instruction the agent cannot follow.',
    run({ skill }) {
      const out = [];
      const linked = new Set();
      for (const match of skill.body.matchAll(LINK_RE)) {
        const rawTarget = match[1];
        if (!rawTarget || rawTarget[0] === '<' || rawTarget[0] === '#') continue;
        if (/^(?:https?:|mailto:|tel:|data:|ftp:)/i.test(rawTarget)) continue;
        if (rawTarget[0] === '/') continue;
        let target = rawTarget;
        try {
          target = decodeURIComponent(target);
        } catch {
          target = rawTarget;
        }
        const clean = target.split('#')[0].split('?')[0];
        if (clean === '') continue;
        const resolved = path.resolve(skill.dir, clean);
        const inside = resolved === skill.dir || resolved.startsWith(skill.dir + path.sep);
        if (!inside) {
          out.push(finding(lineAt(skill.raw, match.index), 'Link points outside the skill folder: ' + rawTarget, 'Keep support files inside the skill so the folder stays portable.'));
          continue;
        }
        if (!exists(resolved)) {
          out.push(finding(lineAt(skill.raw, match.index), 'Link target not found: ' + rawTarget, 'Fix the path or remove the link.'));
          continue;
        }
        linked.add(path.relative(skill.dir, resolved).split(path.sep).join('/'));
      }
      const refs = skill.resources.filter((file) => file.startsWith('references/'));
      for (const ref of refs) {
        if (!linked.has(ref)) {
          out.push(finding(skill.parsed.bodyLine || 1, 'references/' + ref.slice('references/'.length) + ' is never linked from SKILL.md.', 'Link it, or delete it; unlinked files are never loaded.'));
        }
      }
      return out;
    },
  },
  {
    id: 'hygiene/placeholders',
    category: 'hygiene',
    title: 'No placeholders',
    severity: 'warn',
    points: 40,
    why: 'Placeholders are an unfinished skill shipped as if it were done.',
    run({ skill }) {
      const patterns = [
        { re: /\b(?:TODO|TBD|FIXME|XXX)\b/, label: 'TODO-style marker' },
        { re: /\bYOUR[_-](?:API[_-]?KEY|TOKEN|SECRET)\b/i, label: 'placeholder credential' },
        { re: /<your[-_ ]/i, label: 'placeholder value' },
        { re: /\bREPLACE[_-]ME\b/i, label: 'placeholder value' },
        { re: /lorem ipsum/i, label: 'lorem ipsum text' },
      ];
      const out = [];
      for (const pattern of patterns) {
        const match = pattern.re.exec(skill.raw);
        if (match) out.push(finding(lineAt(skill.raw, match.index), 'Contains a ' + pattern.label + '.', 'Finish the content or remove the placeholder.'));
      }
      return out.slice(0, 1);
    },
  },
  {
    id: 'hygiene/license',
    category: 'hygiene',
    title: 'License',
    severity: 'info',
    points: 20,
    why: 'Skills get vendored into other repos. A license tells people what they may do.',
    run({ skill }) {
      const hasMeta = typeof skill.meta.license === 'string' && skill.meta.license.trim() !== '';
      if (hasMeta || findLicense(skill.dir)) return [];
      return [finding(1, 'No license declared.', 'Add license: MIT to the frontmatter, or a LICENSE file at the repo root.')];
    },
  },
];

function scanPatterns(text, patterns) {
  const out = [];
  for (const pattern of patterns) {
    const flags = pattern.re.flags.indexOf('g') === -1 ? pattern.re.flags + 'g' : pattern.re.flags;
    const re = new RegExp(pattern.re.source, flags);
    let match;
    while ((match = re.exec(text)) !== null) {
      out.push(finding(lineAt(text, match.index), pattern.message, pattern.hint || '', pattern.severity || ''));
      if (match.index === re.lastIndex) re.lastIndex += 1;
      if (out.length >= 20) return out;
    }
  }
  return out;
}

function exists(target) {
  try {
    return fs.statSync(target).isFile();
  } catch {
    return false;
  }
}

function findLicense(dir) {
  let current = path.resolve(dir);
  for (let i = 0; i < 4; i += 1) {
    let entries = [];
    try {
      entries = fs.readdirSync(current);
    } catch {
      return false;
    }
    if (entries.some((name) => /^license(?:\.|$)/i.test(name))) return true;
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return false;
}
