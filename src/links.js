// Finds web addresses in plain text (descriptions, comments, note excerpts). Pure, no DOM.

// "https://…", "http://…" or "www.…", up to the next space or quote.
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"'`]+/gi;

/**
 * Splits text into plain parts and links: "see example.com" stays text, "www.example.com" and
 * "https://example.com/a" are links. Trailing punctuation ("…/page." or "(…/page)") is left out.
 * @param {string} text
 * @returns {({ text: string } | { text: string, href: string })[]}
 */
export function splitLinks(text) {
  const parts = [];
  let last = 0;
  for (const match of text.matchAll(URL_RE)) {
    const url = trimUrl(match[0]);
    if (!/^(https?:\/\/|www\.)./i.test(url) || /^www\.$/i.test(url)) continue;
    const start = match.index ?? 0;
    if (start > last) parts.push({ text: text.slice(last, start) });
    parts.push({ text: url, href: /^www\./i.test(url) ? `https://${url}` : url });
    last = start + url.length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

/** Only the links. @param {string} text */
export function findLinks(text) {
  return splitLinks(text).filter((p) => 'href' in p);
}

/** Drops sentence punctuation and a closing bracket that isn't part of the address. @param {string} url */
function trimUrl(url) {
  let out = url;
  for (;;) {
    const next = out.replace(/[.,;:!?*]+$/, '');
    const last = next.at(-1);
    const pair = { ')': '(', ']': '[', '}': '{' }[last ?? ''];
    if (pair && count(next, last) > count(next, pair)) {
      out = next.slice(0, -1);
      continue;
    }
    if (next === out) return out;
    out = next;
  }
}

const count = (text, char) => text.split(char).length - 1;

/** "https://www.example.com/a/" → "example.com/a", for showing a link compactly. @param {string} href */
export function shortUrl(href) {
  return href.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, '');
}
