const DISPATCH_URL =
  'https://api.github.com/repos/hanbini96/HanBin-Baik-Blog/actions/workflows/github_pages.yml/dispatches';
const DEFAULT_ORIGINS = 'https://hanbinbaik.dev,https://www.hanbinbaik.dev';
const TIMEOUT_MS = 8000;

/** Kept free of Deno globals, so tests/rebuildSite.test.ts can run it in Node. */
export async function handleRebuild(
  req: Request,
  env: (name: string) => string | undefined,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  const origins = (env('ALLOWED_ORIGINS') || DEFAULT_ORIGINS).split(',').map((o) => o.trim());
  const origin = req.headers.get('origin');
  const headers = {
    'Access-Control-Allow-Origin': origin && origins.includes(origin) ? origin : origins[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
  const json = (body: unknown, status: number) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...headers, 'Content-Type': 'application/json' },
    });

  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  if (origin && !origins.includes(origin)) return json({ error: 'origin_not_allowed' }, 403);

  const authorization = req.headers.get('authorization');
  if (!authorization) return json({ error: 'not_owner' }, 403);

  try {
    // Anyone can sign up, so a valid login is not enough. The database checks the
    // caller's token and decides, with the same rule that protects the posts.
    const owner = await fetcher(`${env('SUPABASE_URL')}/rest/v1/rpc/is_owner`, {
      method: 'POST',
      headers: {
        // The site's own public key, so this keeps working when the key is replaced.
        apikey: req.headers.get('apikey') ?? '',
        Authorization: authorization,
        'Content-Type': 'application/json',
      },
      body: '{}',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!owner.ok || (await owner.json()) !== true) return json({ error: 'not_owner' }, 403);

    const token = env('SITE_REBUILD_TOKEN');
    if (!token) return json({ error: 'not_configured' }, 503);

    const started = await fetcher(DISPATCH_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'User-Agent': 'rebuild-site',
      },
      body: JSON.stringify({ ref: 'main' }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!started.ok) {
      // An expired token shows up here as 401.
      console.error('GitHub refused the rebuild', started.status);
      return json({ error: 'github_refused' }, 502);
    }
    return json({ ok: true }, 200);
  } catch (err) {
    console.error('rebuild failed', err instanceof Error ? err.message : err);
    return json({ error: 'server_error' }, 500);
  }
}
