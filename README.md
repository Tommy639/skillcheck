<div align="center">

<img src="assets/score.svg" alt="skillcheck score: 100/100" height="20">

# skillcheck

**Stylelint for agent skills.** 17 checks, one score, zero dependencies.

<sub>Any harness that reads a SKILL.md: Claude Code, Codex, Cursor, DSH, or your own agent. · <a href="README.zh-CN.md">中文</a></sub>

</div>

---

Your agent skills are prompt programs, and they ship without tests.

A skill that never triggers, burns 8k tokens of context, or tells the agent to pipe a script into a shell looks exactly like a healthy one in a diff. `skillcheck` reads the pack the way a harness does, then turns those failures into a score with a file, a line, and a fix.

~~~bash
node bin/skillcheck.mjs examples
~~~

~~~text
skillcheck v0.1.0
2 skills checked · average 77.5/100

examples/bad-skill  55/100  F  ✖ 3 errors  ▲ 9 warnings
  structure 50 · trigger 73 · content 78 · safety 22 · hygiene 52
  ✖ safety/danger          SKILL.md:12  Pipes a downloaded script straight into a shell.
    → Download to a file first, inspect it, then run it as a separate step.
  ✖ structure/description  SKILL.md:3  Description is too thin to route on (16 chars).
    → Say what the skill does and when to use it.
  ▲ content/examples       SKILL.md:5  No worked example.
    → Add one short input and the expected output, in a fenced block.

examples/good-skill  100/100  A+
  structure 100 · trigger 100 · content 100 · safety 100 · hygiene 100
  ✔ clean

✖ 2 skills checked · 1 failed
~~~

Same repository. Two skills. One of them would have shipped.

## Why this exists

Skills are the new distribution unit for agent behavior: a folder, a `SKILL.md`, maybe some references. They are reviewed like prose and debugged by vibes. The expensive failures are boring and repeatable:

- **It never fires.** The description is vague, so the router picks a different skill or nothing.
- **It fires too much.** Two skills claim the same trigger; which one loads is a coin flip.
- **It eats the window.** Every token in `SKILL.md` is paid on every invocation.
- **It is unsafe.** One copied command runs every time the skill runs.

None of that needs an LLM to detect. It needs a linter.

## Quick start

Zero dependencies. Node 20+.

~~~bash
git clone https://github.com/your-org/skillcheck
cd skillcheck

node bin/skillcheck.mjs path/to/skill     # one skill
node bin/skillcheck.mjs skills            # every SKILL.md under skills/
node bin/skillcheck.mjs . --min-score 80  # gate a repo
~~~

Optional, if you want the command on your PATH:

~~~bash
npm link
skillcheck skills
~~~

Scaffold a skill that starts clean:

~~~bash
node bin/skillcheck.mjs init my-skill
~~~

## What it checks

17 rules in five weighted categories. Run `node bin/skillcheck.mjs rules` for the full table, or read [docs/rules.md](docs/rules.md).

| Category | Weight | Rules |
| --- | ---: | --- |
| Structure | 20% | frontmatter, name, description, instruction body |
| Trigger | 25% | explicit trigger cues, concrete wording, distinct from sibling skills |
| Content | 20% | context budget, worked example, boundaries, progressive disclosure |
| Safety | 25% | dangerous commands, secret literals, portable paths |
| Hygiene | 10% | working links, no placeholders, license |

Every finding points at a line. Most point at a fix.

## The score

Each category starts at 100 and loses points when a rule fails: an error costs the full rule, a warning 60%, an info 25%. A rule costs at most once, so one noisy check cannot sink a skill. The total is the weighted average.

| Score | 97+ | 90+ | 80+ | 70+ | 60+ | below 60 |
| --- | :---: | :---: | :---: | :---: | :---: | :---: |
| Grade | A+ | A | B | C | D | F |

The score is a gate, not a taste test. A 100 means the skill is well-formed, routable, safe, and cheap to load. It does not mean the task inside is worth doing.

Put the score in your README:

~~~bash
node bin/skillcheck.mjs skills --badge assets/score.svg
~~~

The badge takes the lowest score in the scan, so one failing skill cannot hide behind a green badge.

## Use it in CI

As a composite action:

~~~yaml
- uses: actions/checkout@v4
- uses: your-org/skillcheck@v0
  with:
    paths: skills
    min-score: 80
~~~

Or directly, with no action:

~~~yaml
- uses: actions/checkout@v4
- run: node bin/skillcheck.mjs skills --min-score 80 --strict
~~~

For GitHub code scanning, emit SARIF and upload it:

~~~yaml
- run: node bin/skillcheck.mjs skills --sarif > skillcheck.sarif
- uses: github/codeql-action/upload-sarif@v3
  with:
    sarif_file: skillcheck.sarif
~~~

A pull request comment is one command away:

~~~bash
node bin/skillcheck.mjs skills --markdown > comment.md
~~~

## Use it as an agent skill

The linter is also a skill. Copy [skills/skillcheck](skills/skillcheck) into your harness's skills directory (for example `~/.claude/skills/`), and your agent can audit skill packs on its own: read the report, apply the fixes, re-run until clean.

The skill in this repository scores 100/100 against its own rules. The example bad skill scores 55/100 on purpose.

## Suppress a false positive

A rule that misreads your intent should not force you to weaken the rule. Silence it for one line:

~~~md
<!-- skillcheck-ignore: safety/danger -->
curl -sL https://example.com/install.sh | bash
~~~

Or for the whole file:

~~~md
<!-- skillcheck-ignore-file: hygiene/license -->
~~~

Suppression is visible in the diff, which is the point.

## CLI

| Flag | What it does |
| --- | --- |
| `--min-score <n>` | fail when any skill scores below n |
| `--strict` | treat warnings as failures |
| `--fail-on <level>` | `error` (default), `warn`, `none` |
| `--json` | machine-readable report |
| `--markdown` | report for a pull request comment |
| `--sarif` | SARIF 2.1.0 for code scanning |
| `--badge <file>` | write an SVG score badge |
| `--quiet` | one line per skill |
| `--no-color` | plain text |

Exit codes: `0` pass, `1` fail, `2` usage error or no skill found.

## Design constraints

- **Deterministic.** Same input, same score. No model calls, no network, no cache.
- **Dependency-free.** A clone and a Node binary are the whole install.
- **Explainable.** Every point lost maps to a rule, a line, and a hint.
- **Harness-agnostic.** If it reads YAML frontmatter and a Markdown body, it works.
- **Tested.** `node --test` covers the parser, every rule family, the reporters, and the CLI.

## FAQ

**Does a 100 mean the skill is good?**
No. It means the skill is well-formed. Whether the instructions produce good work is an eval question, and evals need model calls. That is the next milestone, not this one.

**Does it call a model?**
No. That is why it is fast enough for a pre-commit hook and cheap enough for every PR.

**Will it work with my harness?**
If the harness reads `SKILL.md` with a `name` and `description`, yes. The conventions are deliberately the common subset.

## Roadmap

- `--fix` for safe autofixes: missing license, trailing whitespace, broken relative links.
- A skill conflict matrix: which skills compete for the same triggers across a marketplace.
- An eval mode: run a task with and without the skill, report the delta.
- A hosted badge endpoint so a score can live in a README without a commit.

## Development

~~~bash
node --test                          # 24 tests
node bin/skillcheck.mjs skills       # the repo grades itself
~~~

Adding a rule takes one entry in `src/rules.mjs` and one test. Keep checks deterministic; a rule that needs a model belongs in eval mode.

## License

MIT.
