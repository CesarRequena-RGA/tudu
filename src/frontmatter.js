// YAML front matter ("---" header) for note files, without a YAML library.
// Understands the subset TuDú writes: plain or quoted scalars, [a, b] lists and "- a" lists.
// Every other key (nested maps, multi-line text, anything unusual) is kept as its original lines,
// so files from Obsidian and other apps keep their properties untouched.

/**
 * One top-level key of the header, with its original lines.
 * `value` is undefined when the key holds something this module doesn't parse.
 * @typedef {{ key: string, lines: string[], value?: string | boolean | string[] }} Entry
 */

const OPEN = /^---[ \t]*$/;

/**
 * Splits a file into its header lines and body. Line endings are normalized to "\n" and
 * the blank lines between header and body are dropped.
 * @param {string} text
 * @returns {{ header: string[] | null, body: string }}
 */
export function splitFrontmatter(text) {
  const normalized = text.replace(/\r\n?/g, '\n').replace(/^﻿/, '');
  const lines = normalized.split('\n');
  if (!OPEN.test(lines[0] ?? '')) return { header: null, body: normalized };
  const close = lines.findIndex((line, i) => i > 0 && /^(---|\.\.\.)[ \t]*$/.test(line));
  if (close < 0) return { header: null, body: normalized };
  return { header: lines.slice(1, close), body: lines.slice(close + 1).join('\n').replace(/^\n+/, '') };
}

/**
 * Groups header lines into top-level entries. Comments and blank lines stay with the entry above.
 * @param {string[]} lines
 * @returns {Entry[]}
 */
export function parseHeader(lines) {
  /** @type {Entry[]} */
  const entries = [];
  for (const line of lines) {
    const match = /^([^\s#:'"\-][^:]*?|"[^"]*"|'[^']*'):(?:[ \t]+(.*))?$/.exec(line);
    if (match && !/^[ \t]/.test(line)) {
      entries.push({ key: unquote(match[1].trim()), lines: [line] });
    } else if (entries.length) {
      entries[entries.length - 1].lines.push(line);
    } else {
      entries.push({ key: '', lines: [line] }); // a leading comment: keep it
    }
  }
  for (const entry of entries) if (entry.key) entry.value = parseValue(entry.lines);
  return entries;
}

/** @param {string[]} lines @returns {Entry['value']} */
function parseValue(lines) {
  const first = lines[0];
  // A trailing " # comment" (outside quotes) isn't part of the value.
  const rest = first.slice(first.indexOf(':') + 1).trim().replace(/\s+#[^"'\]]*$/, '');
  const more = lines.slice(1).filter((l) => l.trim() && !/^\s*#/.test(l));
  if (rest && !more.length) {
    if (rest.startsWith('[')) return rest.endsWith(']') ? splitFlowList(rest.slice(1, -1)) : undefined;
    if (/^[|>{&*!]/.test(rest)) return undefined; // block text, maps, anchors, tags
    const scalar = parseScalar(rest);
    if (scalar === 'true' || scalar === 'false') return scalar === 'true';
    return scalar;
  }
  if (!rest && !more.length) return '';
  if (!rest && more.every((l) => /^\s*- /.test(l) || /^\s*-$/.test(l))) {
    const items = more.map((l) => l.replace(/^\s*-\s?/, '').trim());
    if (items.some((i) => /^[[{|>]/.test(i) || /^[^'"]*:\s/.test(i))) return undefined; // nested lists or maps
    return items.map(parseScalar).filter((v) => v !== '');
  }
  return undefined;
}

/** A plain or quoted scalar, without a trailing " # comment". @param {string} raw */
function parseScalar(raw) {
  const text = raw.trim();
  if (text.startsWith('"')) {
    const end = findClosingQuote(text, '"');
    try {
      return JSON.parse(text.slice(0, end + 1));
    } catch {
      return text.slice(1, end);
    }
  }
  if (text.startsWith("'")) return text.slice(1, findClosingQuote(text, "'")).replace(/''/g, "'");
  return text.replace(/\s+#.*$/, '');
}

function findClosingQuote(text, quote) {
  for (let i = 1; i < text.length; i++) {
    if (quote === '"' && text[i] === '\\') i++;
    else if (text[i] === quote) {
      if (quote === "'" && text[i + 1] === "'") i++;
      else return i;
    }
  }
  return text.length - 1;
}

/** Splits "a, 'b, c', d" at the commas outside quotes. @param {string} inner */
function splitFlowList(inner) {
  const items = [];
  let current = '';
  let quote = '';
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (quote) {
      current += ch;
      if (ch === '\\' && quote === '"') current += inner[++i] ?? '';
      else if (ch === quote) quote = '';
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
    } else if (ch === ',') {
      items.push(current);
      current = '';
    } else current += ch;
  }
  items.push(current);
  return items.map(parseScalar).filter((v) => v !== '');
}

const unquote = (key) => (/^(["']).*\1$/.test(key) ? key.slice(1, -1) : key);

// ---- Writing ----------------------------------------------------------------

const RESERVED = /^(true|false|yes|no|on|off|null|~|[-+]?(\d[\d_]*(\.\d*)?|\.\d+)([eE][-+]?\d+)?|0x[\da-fA-F]+|\.(inf|nan))$/i;

/**
 * A scalar written so YAML readers get back the same string.
 * @param {string | boolean} value @param {boolean} [inList] inside [a, b], commas and brackets need quotes
 */
export function formatScalar(value, inList = false) {
  if (typeof value === 'boolean') return String(value);
  const text = String(value);
  const needsQuotes =
    text === '' ||
    text !== text.trim() ||
    /^[-?:,[\]{}#&*!|>'"%@`]/.test(text) ||
    /: |\s#|[\n\t]/.test(text) ||
    text.endsWith(':') ||
    (inList && /[,[\]{}]/.test(text)) ||
    (RESERVED.test(text) && !/^\d{4}-\d{2}-\d{2}/.test(text));
  return needsQuotes ? JSON.stringify(text) : text;
}

/** @param {string} key @param {string | boolean | string[]} value */
export function formatEntry(key, value) {
  const k = /^[^\s#:'"\-][^:]*$/.test(key) && key.trim() === key ? key : JSON.stringify(key);
  if (Array.isArray(value)) return `${k}: [${value.map((v) => formatScalar(v, true)).join(', ')}]`;
  return `${k}: ${formatScalar(value)}`;
}

/**
 * Builds a header: entries keep their position and lines unless `owned` has their key
 * (case-insensitive), in which case they're rewritten, or dropped when the value is null.
 * Owned keys not in the file yet are added at the end, in the order given.
 * @param {Entry[]} entries
 * @param {Array<[string, string | boolean | string[] | null]>} owned
 * @param {(entry: Entry) => boolean} [drop] entries to remove whatever their key
 * @returns {string[]}
 */
export function buildHeader(entries, owned, drop = () => false) {
  const pending = new Map(owned.map(([key, value]) => [key.toLowerCase(), { key, value }]));
  const lines = [];
  for (const entry of entries) {
    if (drop(entry)) continue;
    const mine = pending.get(entry.key.toLowerCase());
    if (!mine) {
      lines.push(...entry.lines);
      continue;
    }
    pending.delete(entry.key.toLowerCase());
    if (isEmpty(mine.value)) continue;
    // Unchanged values keep their original lines (and comments).
    // Comment lines under a rewritten key are kept.
    const comments = entry.lines.slice(1).filter((l) => /^\s*#/.test(l));
    lines.push(...(same(entry.value, mine.value) ? entry.lines : [formatEntry(entry.key, mine.value), ...comments]));
  }
  for (const { key, value } of pending.values()) if (!isEmpty(value)) lines.push(formatEntry(key, value));
  return lines;
}

const isEmpty = (v) => v == null || (Array.isArray(v) && v.length === 0) || v === '';
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
