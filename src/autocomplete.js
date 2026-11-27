// Suggestions for quick-add shortcuts (#project, @owner, !importance, ^deadline).
// Pure functions: find the shortcut being typed at the caret, list matches, and apply one.

import { addDays, parseDateWord } from './dates.js';
import { getField } from './model.js';

const MAX_SUGGESTIONS = 8;
const SIGIL_FIELD = { '#': 'project', '@': 'owner', '!': 'importance', '^': 'deadline' };

/**
 * @typedef {{ sigil: string, query: string, start: number, end: number }} Token
 * @typedef {{ label: string, insert: string, color?: string, hint?: string, create?: boolean }} Suggestion
 */

/**
 * The shortcut word the caret is in, e.g. "#Cli|" → { sigil: '#', query: 'Cli' }.
 * The sigil must start the text or follow a space, matching the quick-add parser.
 * @param {string} text @param {number} caret
 * @returns {Token | null}
 */
export function tokenAtCaret(text, caret) {
  let start = caret;
  while (start > 0 && !/\s/.test(text[start - 1])) start--;
  const sigil = text[start];
  if (!(sigil in SIGIL_FIELD)) return null;
  let end = caret;
  while (end < text.length && !/\s/.test(text[end])) end++;
  return { sigil, query: text.slice(start + 1, caret), start, end };
}

/** Words with spaces are written with underscores in quick-add. @param {string} label */
const toWord = (label) => label.trim().replace(/\s+/g, '_');

/** Case-insensitive match; words that start with the query come first. */
function rank(items, query, getLabel) {
  const q = query.replace(/_/g, ' ').toLowerCase();
  return items
    .map((item) => ({ item, at: getLabel(item).toLowerCase().indexOf(q) }))
    .filter((x) => x.at >= 0)
    .sort((a, b) => Number(a.at !== 0) - Number(b.at !== 0) || a.at - b.at)
    .map((x) => x.item);
}

/**
 * @param {Token} token
 * @param {import('./model.js').Data} data
 * @param {string} today
 * @returns {Suggestion[]}
 */
export function suggestionsFor(token, data, today) {
  const { sigil, query } = token;

  if (sigil === '#' || sigil === '@') {
    const field = getField(data, SIGIL_FIELD[sigil]);
    if (!field) return [];
    const matches = rank(field.options, query, (o) => o.label).map((o) => ({ label: o.label, insert: toWord(o.label), color: o.color }));
    const typed = query.replace(/_/g, ' ').trim();
    const exists = field.options.some((o) => o.label.toLowerCase() === typed.toLowerCase());
    const create = typed && !exists ? [{ label: `Create “${typed}”`, insert: toWord(typed), create: true, hint: field.name }] : [];
    return [...matches.slice(0, MAX_SUGGESTIONS - create.length), ...create];
  }

  if (sigil === '!') {
    const field = getField(data, 'importance');
    // Only the built-in levels are understood by the parser.
    const levels = (field?.options ?? []).filter((o) => ['high', 'medium', 'low'].includes(o.id));
    return rank(levels, query, (o) => o.label).map((o) => ({ label: o.label, insert: o.id, color: o.color }));
  }

  if (sigil === '^') {
    const words = ['today', 'tomorrow'];
    for (let i = 2; i <= 7; i++) {
      words.push(new Date(`${addDays(today, i)}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long' }).toLowerCase());
    }
    const dated = words.map((word) => ({ word, date: /** @type {string} */ (parseDateWord(word, today)) }));
    return rank(dated, query, (d) => d.word).map(({ word, date }) => ({
      label: word[0].toUpperCase() + word.slice(1),
      insert: word,
      hint: new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
    }));
  }

  return [];
}

/**
 * Replaces the token with the chosen suggestion and adds a trailing space.
 * @param {string} text @param {Token} token @param {Suggestion} suggestion
 * @returns {{ text: string, caret: number }}
 */
export function applySuggestion(text, token, suggestion) {
  const before = text.slice(0, token.start) + token.sigil + suggestion.insert;
  const after = text.slice(token.end).replace(/^\s*/, '');
  return { text: `${before} ${after}`, caret: before.length + 1 };
}
