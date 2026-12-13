---
name: changelog-writer
description: Use when the user asks to turn a git log, merged pull requests, or a list of commits into release notes. Groups changes by user impact, leads with breaking changes, and writes for people who use the product rather than people who read the diff.
license: MIT
---

# Changelog writer

Turn a raw commit range into release notes a customer can read. The output is Markdown, grouped by impact, with a link back to the pull request when one exists.

## When to use

- The user asks for release notes, a changelog entry, or "what changed in this release".
- The user pastes a git log or a list of merged pull requests and wants it summarized.
- A release is being cut and the notes need to ship with it.

## When not to use

- The user wants a commit message rewritten; use a commit skill instead.
- The user wants an internal incident timeline; that is a different audience.

## Workflow

1. Collect the commits or pull requests between the last tag and the target ref.
2. Drop noise: merges, version bumps, formatting-only changes, and reverted pairs.
3. Group what remains into Added, Changed, Fixed, and Breaking changes.
4. Write each line from the user's point of view: what they can do now, or what stopped hurting.
5. Check every claim against the diff or the pull request body. Remove anything you cannot verify.
6. Run the checklist in references/release-checklist.md before returning the notes.

## Example

Input:

~~~text
a1b2c3d feat: support SAML login
d4e5f6a fix: stop duplicating webhook deliveries
g7h8i9j chore: bump eslint to 9
~~~

Output:

~~~markdown
## Added

- SAML single sign-on for team accounts (#482).

## Fixed

- Webhook deliveries are no longer sent twice when a request is retried (#491).
~~~

## Rules

- One line per user-visible change. Merge related commits.
- Never invent a change that is not in the input.
- Say "no user-facing changes" when that is the truth.

## References

- [Release checklist](references/release-checklist.md): what to verify before returning the notes.
