// Parses quick-add text such as:  Call Ana #ClientX @Cesar !high ^friday
//   #word  → Project      @word → Owner   (repeat for several: #Work #Home)
//   !word  → Importance (high/medium/low, or !1 !2 !3)
//   ^word  → Deadline (today, tomorrow, a weekday, or YYYY-MM-DD)
// Use underscores for spaces: #Client_X → "Client X".

import { parseDateWord } from './dates.js';

const TOKEN = /(^|\s)([#@!^])(\S+)/g;

/**
 * @param {string} text
 * @param {string} today
 * @returns {{ title: string, projects: string[], owners: string[], importance?: string, deadline?: string }}
 */
export function parseQuickAdd(text, today) {
  /** @type {ReturnType<typeof parseQuickAdd>} */
  const result = { title: '', projects: [], owners: [] };
  const title = text.replace(TOKEN, (match, lead, sigil, rawWord) => {
    const word = rawWord.replace(/_/g, ' ');
    if (sigil === '#') result.projects.push(word);
    else if (sigil === '@') result.owners.push(word);
    else if (sigil === '!') {
      const importance = parseImportance(word);
      if (!importance) return match; // keep "!" text that isn't an importance, e.g. "Done!"
      result.importance = importance;
    } else if (sigil === '^') {
      const date = parseDateWord(word, today);
      if (!date) return match;
      result.deadline = date;
    }
    return lead;
  });
  result.title = title.replace(/\s+/g, ' ').trim();
  return result;
}

/** "high", "medium" or "low" for !high, !med, !1…, else null. @param {string} word */
export function parseImportance(word) {
  const w = word.toLowerCase();
  if (w === '1' || w.startsWith('hi')) return 'high';
  if (w === '2' || w.startsWith('med')) return 'medium';
  if (w === '3' || w.startsWith('lo')) return 'low';
  return null;
}
