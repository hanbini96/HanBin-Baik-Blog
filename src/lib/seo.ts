// Sitemap and structured data (schema.org) helpers.

const SITE_NAME = 'HanBin Marrero-Baik';

const person = (site: URL) => ({
  '@type': 'Person',
  '@id': new URL('/#person', site).href,
  name: SITE_NAME,
  url: site.href,
  jobTitle: 'Full-stack developer and project manager',
  sameAs: ['https://github.com/hanbini96', 'https://linkedin.com/in/hanbin-baik'],
});

export const homeSchema = (site: URL) => ({
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'WebSite', name: SITE_NAME, url: site.href, publisher: { '@id': person(site)['@id'] } },
    person(site),
  ],
});

export type PostMeta = { slug: string; title: string; created_at: string; updated_at?: string | null };

export const postSchema = (site: URL, post: PostMeta, description: string) => ({
  '@context': 'https://schema.org',
  '@type': 'BlogPosting',
  headline: post.title,
  description: description || undefined,
  url: new URL(`/blog/${post.slug}/`, site).href,
  image: new URL('/og.png', site).href,
  datePublished: post.created_at,
  dateModified: post.updated_at ?? post.created_at,
  author: person(site),
});

/** JSON for a <script> tag. Escapes `<`, so text such as a post title can't close the tag. */
export const jsonLd = (data: unknown) => JSON.stringify(data).replace(/</g, '\\u003c');

const escapeXml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function sitemapXml(site: URL, pages: { path: string; lastmod?: string | null }[]): string {
  const urls = pages.map(({ path, lastmod }) => {
    const date = lastmod ? `<lastmod>${new Date(lastmod).toISOString()}</lastmod>` : '';
    return `  <url><loc>${escapeXml(new URL(path, site).href)}</loc>${date}</url>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}
