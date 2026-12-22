import type { APIRoute } from 'astro';
import { sitemapXml } from '../lib/seo';
import { supabase } from '../lib/supabase';

// Public pages only. Add new ones here; posts are added automatically at build time.
const PAGES = ['/', '/blog/', '/about/', '/hire/'];

export const GET: APIRoute = async ({ site }) => {
  const { data: posts, error } = await supabase
    .from('posts')
    .select('slug, created_at, updated_at')
    .eq('published', true)
    .order('created_at', { ascending: false });
  if (error) throw error;

  const xml = sitemapXml(site!, [
    ...PAGES.map((path) => ({ path })),
    ...(posts ?? []).map((p) => ({ path: `/blog/${p.slug}/`, lastmod: p.updated_at ?? p.created_at })),
  ]);
  return new Response(xml, { headers: { 'Content-Type': 'application/xml' } });
};
