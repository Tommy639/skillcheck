// Small shared helpers. No dependencies, no magic.

export const TICK = String.fromCharCode(96);

export function estimateTokens(text) {
  let cjk = 0;
  let other = 0;
  for (const ch of String(text == null ? '' : text)) {
    const cp = ch.codePointAt(0);
    const wide =
      (cp >= 0x2e80 && cp <= 0x9fff) ||
      (cp >= 0xf900 && cp <= 0xfaff) ||
      (cp >= 0x3040 && cp <= 0x30ff) ||
      (cp >= 0xac00 && cp <= 0xd7af);
    if (wide) cjk += 1;
    else other += 1;
  }
  return Math.ceil(cjk + other / 4);
}

export function lineAt(text, index) {
  if (typeof index !== 'number' || index < 0) return 1;
  const src = String(text == null ? '' : text);
  let line = 1;
  const end = Math.min(index, src.length);
  for (let i = 0; i < end; i += 1) {
    if (src[i] === '\n') line += 1;
  }
  return line;
}

export function lineOfMatch(text, re) {
  const m = re.exec(String(text == null ? '' : text));
  return m ? lineAt(text, m.index) : 1;
}

export function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}\x28\x29|[\]\\]/g, '\\$&');
}

export function plural(n, one, many) {
  return n + ' ' + (n === 1 ? one : many);
}

export function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

export function truncate(value, max) {
  const s = String(value == null ? '' : value);
  if (s.length <= max) return s;
  return s.slice(0, Math.max(0, max - 1)) + '\u2026';
}
