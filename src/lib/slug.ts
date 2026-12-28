/** Turns a post title into a URL slug, e.g. "Hello, World!" becomes "hello-world". */
export function generateSlug(title: string): string {
  return title
    .normalize('NFKD') // splits accents off their letters, so "é" becomes "e"
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s-]+/g, '-')
    .replace(/^-|-$/g, '');
}
