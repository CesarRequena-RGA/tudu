// Search the emoji list by name, e.g. "fire", "thumbs up", "red heart". Pure, no DOM.

/**
 * @param {{ name: string, emojis: [string, string][] }[]} groups
 * @param {string} query
 * @param {number} [limit]
 * @returns {[string, string][]} [emoji, name] pairs, best matches first
 */
export function searchEmojis(groups, query, limit = 96) {
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const results = [];
  for (const group of groups) {
    for (const entry of group.emojis) {
      const name = entry[1].toLowerCase();
      const nameWords = name.split(/[\s:,-]+/);
      // Every typed word must start one of the name's words ("thu up" → "thumbs up").
      if (!words.every((w) => nameWords.some((n) => n.startsWith(w)))) continue;
      // Rank: exact name, then name starting with the query, then the rest (in palette order).
      const score = name === words.join(' ') ? 0 : name.startsWith(words[0]) ? 1 : 2;
      results.push({ entry, score, index: results.length });
    }
  }
  return results
    .sort((a, b) => a.score - b.score || a.index - b.index)
    .slice(0, limit)
    .map((r) => r.entry);
}
