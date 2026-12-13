import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFrontmatter } from '../src/frontmatter.mjs';

test('parses a typical skill header', () => {
  const source = [
    '---',
    'name: demo-skill',
    'description: >-',
    '  Use when the user asks for a demo.',
    '  Keep the second line.',
    'license: MIT',
    'allowed-tools: [Read, Grep]',
    'metadata:',
    '  owner: me',
    '  tags:',
    '    - one',
    '    - two',
    '---',
    '',
    '# Body',
    'hello',
  ].join('\n');
  const parsed = parseFrontmatter(source);
  assert.equal(parsed.error, null);
  assert.equal(parsed.data.name, 'demo-skill');
  assert.equal(parsed.data.description, 'Use when the user asks for a demo. Keep the second line.');
  assert.deepEqual(parsed.data['allowed-tools'], ['Read', 'Grep']);
  assert.equal(parsed.data.metadata.owner, 'me');
  assert.deepEqual(parsed.data.metadata.tags, ['one', 'two']);
  assert.equal(parsed.body, '\n# Body\nhello');
});

test('keeps quoted values with colons intact', () => {
  const parsed = parseFrontmatter(['---', 'name: "a: b"', 'description: \'it is fine\'', '---'].join('\n'));
  assert.equal(parsed.data.name, 'a: b');
  assert.equal(parsed.data.description, 'it is fine');
});

test('parses a literal block scalar', () => {
  const parsed = parseFrontmatter(['---', 'name: x', 'body: |', '  line one', '  line two', '---'].join('\n'));
  assert.equal(parsed.data.body, 'line one\nline two\n');
});

test('reports missing frontmatter without losing the body', () => {
  const parsed = parseFrontmatter('# Just a heading');
  assert.equal(parsed.error, 'missing');
  assert.equal(parsed.body, '# Just a heading');
});

test('reports unterminated frontmatter', () => {
  const parsed = parseFrontmatter(['---', 'name: x', 'description: y'].join('\n'));
  assert.equal(parsed.error, 'unterminated');
});
