/**
 * Plain-text summary of a markdown post, for meta descriptions and link previews.
 * Cuts at a word boundary and returns '' when there is no usable text.
 */
export function excerpt(markdown: string | null | undefined, maxLength = 160): string {
  const text = (markdown ?? '')
    .replace(/```[\s\S]*?(```|$)/g, ' ') // fenced code
    .replace(/<[^>]*>/g, ' ') // inline HTML
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ') // images
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1') // links keep their text
    .replace(/^\s*#{1,6}\s.*$/gm, ' ') // headings
    .replace(/^\s*\|.*$/gm, ' ') // tables
    .replace(/^\s*([-*_])(\s*\1){2,}\s*$/gm, ' ') // horizontal rules
    .replace(/^\s*(>|[-*+]|\d+\.)\s+/gm, '') // quotes and list markers
    .replace(/\*\*|__|~~|[*`]/g, '') // emphasis and inline code
    .replace(/\s+/g, ' ')
    .trim();

  if (text.length <= maxLength) return text;
  const cut = text.slice(0, maxLength - 1);
  return `${cut.slice(0, cut.lastIndexOf(' ') > 0 ? cut.lastIndexOf(' ') : cut.length).replace(/[\s,;:.]+$/, '')}…`;
}
