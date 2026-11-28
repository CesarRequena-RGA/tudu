// Turns pasted text into one task title per line, stripping list formatting from Notes, Notion,
// Slack, Markdown, email… Pure, no DOM.

// "- ", "* ", "• ", "– ", "1. ", "2) ", "a. ", and Markdown checkboxes "[ ] " / "[x] " (after a bullet or alone).
const LIST_MARKER = /^\s*(?:[-*•–·▪◦‣]\s+|\d{1,3}[.)]\s+|[a-z][.)]\s+)?(?:\[[ xX]?\]\s+)?/;

/**
 * @param {string} text
 * @returns {string[]} non-empty, trimmed lines without list markers
 */
export function splitPastedLines(text) {
  return text
    .split(/\r\n|\r|\n/)
    .map((line) => line.replace(LIST_MARKER, '').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}
