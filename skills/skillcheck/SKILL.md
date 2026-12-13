---
name: skillcheck
description: Use when the user wants to audit, score, or regression-test an agent skill pack (a SKILL.md plus its references). Checks trigger wording, context budget, safety, and CI readiness, then reports a 0-100 score with concrete fixes.
license: MIT
---

# skillcheck

Audit an agent skill before publishing it, or wire the check into CI. The tool is dependency-free Node: it reads SKILL.md, applies 17 checks across five categories, and prints a score with a file and line for every finding.

## When to use

- The user asks whether a skill is ready to publish, or why an agent never picks it.
- A repository contains one or more SKILL.md files and needs a CI gate.
- A skill changed and you want to know whether its score moved.

## When not to use

- The user wants help writing the task content itself; this tool grades, it does not write.
- The user is asking about a different format, such as a plain prompt file with no frontmatter.

## Run it

From a clone of the repository:

~~~bash
node bin/skillcheck.mjs path/to/skill
node bin/skillcheck.mjs skills --min-score 80 --badge score.svg
node bin/skillcheck.mjs skills --json > report.json
~~~

Scaffold a new skill that starts clean:

~~~bash
node bin/skillcheck.mjs init my-skill
~~~

## How to read the result

- error findings fail CI by default; warn and info findings do not.
- The score is a weighted average of five categories: structure 20, trigger 25, content 20, safety 25, hygiene 10.
- Suppress one line with an HTML comment containing skillcheck-ignore and the rule id, or the whole file with skillcheck-ignore-file.
- Use --sarif to emit SARIF 2.1.0 for GitHub code scanning.

## Example

A thin skill:

~~~text
description: Helps with code.
~~~

skillcheck reports the missing trigger, the thin description, and the absent example, with line numbers. After adding a "Use when" clause, an example and boundaries, the same skill scores in the nineties.

## Rules of thumb

- Keep SKILL.md under about 1500 tokens; move detail into references/ and link it.
- Say when to use the skill, and when not to.
- Never put credentials or absolute home paths in a skill.
- Prefer an example over another paragraph of rules.
