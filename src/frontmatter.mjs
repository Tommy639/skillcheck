// A small, dependency-free YAML frontmatter parser.
// Supports the subset agent skills actually use: scalars, quoted strings,
// block scalars (| and >), nested maps, and lists. Tolerant by design:
// malformed lines are skipped instead of throwing.

const INDENT = (line) => line.length - line.trimStart().length;

export function parseFrontmatter(raw) {
  const text = String(raw == null ? '' : raw).replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/);
  if (!/^---[ \t]*$/.test(lines[0] || '')) {
    return { data: {}, body: text, error: 'missing', bodyLine: 1, endLine: 0 };
  }
  let end = -1;
  for (let i = 1; i < lines.length; i += 1) {
    if (/^---[ \t]*$/.test(lines[i])) {
      end = i;
      break;
    }
  }
  if (end === -1) {
    return { data: {}, body: text, error: 'unterminated', bodyLine: 1, endLine: 0 };
  }
  const fmLines = lines.slice(1, end);
  const data = parseNode(fmLines, { i: 0 }, 0);
  return {
    data: isObject(data) ? data : {},
    body: lines.slice(end + 1).join('\n'),
    error: null,
    bodyLine: end + 2,
    endLine: end + 1,
  };
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function parseNode(lines, state, indent) {
  const map = {};
  const list = [];
  let isList = null;
  while (state.i < lines.length) {
    const line = lines[state.i];
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('#')) {
      state.i += 1;
      continue;
    }
    const ind = INDENT(line);
    if (ind < indent) break;
    if (ind > indent) {
      state.i += 1;
      continue;
    }
    if (isList === null) isList = trimmed === '-' || trimmed.startsWith('- ');
    if (isList && trimmed !== '-' && !trimmed.startsWith('- ')) break;
    state.i += 1;
    if (isList) {
      list.push(parseListItem(trimmed.slice(1).trim(), lines, state, ind));
    } else {
      const m = trimmed.match(/^([A-Za-z0-9_.-]+):(?:[ \t]+(.*))?$/);
      if (!m) continue;
      map[m[1]] = readValue(m[2] || '', lines, state, ind);
    }
  }
  return isList ? list : map;
}

function parseListItem(text, lines, state, indent) {
  if (text === '') return '';
  const m = text.match(/^([A-Za-z0-9_.-]+):(?:[ \t]+(.*))?$/);
  if (!m) return parseScalar(text);
  const item = {};
  item[m[1]] = readValue(m[2] || '', lines, state, indent + 2);
  while (state.i < lines.length) {
    const line = lines[state.i];
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('#')) {
      state.i += 1;
      continue;
    }
    if (INDENT(line) !== indent + 2) break;
    const mm = trimmed.match(/^([A-Za-z0-9_.-]+):(?:[ \t]+(.*))?$/);
    if (!mm) break;
    state.i += 1;
    item[mm[1]] = readValue(mm[2] || '', lines, state, indent + 2);
  }
  return item;
}

function readValue(rest, lines, state, indent) {
  const trimmed = rest.trim();
  if (trimmed === '') {
    let j = state.i;
    while (j < lines.length && lines[j].trim() === '') j += 1;
    if (j >= lines.length) {
      state.i = j;
      return '';
    }
    const next = lines[j];
    const nextIndent = INDENT(next);
    const nextText = next.trim();
    if (nextIndent > indent) return parseNode(lines, state, nextIndent);
    if (nextIndent === indent && (nextText === '-' || nextText.startsWith('- '))) {
      return parseNode(lines, state, nextIndent);
    }
    return '';
  }
  if (/^[|>][+-]?$/.test(trimmed)) return readBlockScalar(trimmed, lines, state, indent);
  return parseScalar(trimmed);
}

function readBlockScalar(marker, lines, state, indent) {
  const style = marker[0];
  const chomp = marker.indexOf('-') !== -1 ? 'strip' : marker.indexOf('+') !== -1 ? 'keep' : 'clip';
  const collected = [];
  let blockIndent = null;
  while (state.i < lines.length) {
    const line = lines[state.i];
    if (line.trim() === '') {
      collected.push('');
      state.i += 1;
      continue;
    }
    const ind = INDENT(line);
    if (ind <= indent) break;
    if (blockIndent === null) blockIndent = ind;
    collected.push(line.slice(blockIndent));
    state.i += 1;
  }
  while (collected.length > 0 && collected[collected.length - 1] === '') collected.pop();
  let value = style === '|' ? collected.join('\n') : fold(collected);
  if (chomp !== 'strip') value += '\n';
  return value;
}

function fold(lines) {
  let out = '';
  let previousBlank = true;
  for (const line of lines) {
    if (line.trim() === '') {
      out += '\n';
      previousBlank = true;
      continue;
    }
    if (!previousBlank) out += ' ';
    out += line.trim();
    previousBlank = false;
  }
  return out;
}

function parseScalar(value) {
  const t = String(value).trim();
  if (t === '') return '';
  if (t === 'true') return true;
  if (t === 'false') return false;
  if (t === 'null' || t === '~') return null;
  if (/^-?\d+$/.test(t)) return Number(t);
  if (/^-?\d*\.\d+$/.test(t)) return Number(t);
  const first = t[0];
  const last = t[t.length - 1];
  if ((first === '"' && last === '"') || (first === "'" && last === "'")) return unquote(t);
  if (first === '[' && last === ']') {
    return splitInline(t.slice(1, -1)).map((part) => parseScalar(part));
  }
  return t.replace(/[ \t]+#.*$/, '').trim();
}

function unquote(t) {
  const quote = t[0];
  const inner = t.slice(1, -1);
  if (quote === "'") return inner.replace(/''/g, "'");
  return inner
    .replace(/\\n/g, '\n')
    .replace(/\\t/g, '\t')
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, '\\');
}

function splitInline(value) {
  const out = [];
  let current = '';
  let quote = '';
  for (let i = 0; i < value.length; i += 1) {
    const ch = value[i];
    if (quote !== '') {
      current += ch;
      if (ch === quote) quote = '';
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === ',') {
      out.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  if (current.trim() !== '') out.push(current);
  return out.map((part) => part.trim()).filter(Boolean);
}
