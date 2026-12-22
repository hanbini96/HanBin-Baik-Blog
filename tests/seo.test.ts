import { expect, it } from 'vitest';
import { jsonLd, postSchema, sitemapXml } from '../src/lib/seo';

const site = new URL('https://hanbinbaik.dev');

it('lists pages with absolute, escaped addresses and dates', () => {
  const xml = sitemapXml(site, [{ path: '/' }, { path: '/blog/a&b/', lastmod: '2026-01-02T03:04:05+00:00' }]);
  expect(xml).toContain('<url><loc>https://hanbinbaik.dev/</loc></url>');
  expect(xml).toContain('<loc>https://hanbinbaik.dev/blog/a&amp;b/</loc><lastmod>2026-01-02T03:04:05.000Z</lastmod>');
});

it('keeps a hostile post title inside the structured data', () => {
  const title = '</script><script>alert(1)</script>';
  const json = jsonLd(postSchema(site, { slug: 'x', title, created_at: '2026-01-02T00:00:00Z' }, ''));
  expect(json).not.toContain('<');
  expect(JSON.parse(json).headline).toBe(title);
});
