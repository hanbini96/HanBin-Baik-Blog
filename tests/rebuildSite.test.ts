import { expect, it, vi } from 'vitest';
import { handleRebuild } from '../supabase/functions/rebuild-site/handler';

const ENV: Record<string, string> = {
  SUPABASE_URL: 'https://db.test',
  SITE_REBUILD_TOKEN: 'secret-token',
};

const call = async ({
  owner = { status: 200, body: 'true' },
  github = 204,
  env = ENV,
  origin = 'https://hanbinbaik.dev',
  authorization = 'Bearer user-login' as string | null,
  method = 'POST',
} = {}) => {
  const fetcher = vi.fn(async (url: any, _init?: any) =>
    String(url).startsWith('https://db.test')
      ? new Response(owner.body, { status: owner.status })
      : new Response(null, { status: github })
  );
  const headers: Record<string, string> = { origin, apikey: 'public-key' };
  if (authorization) headers.authorization = authorization;
  const res = await handleRebuild(
    new Request('https://fn.test', { method, headers }),
    (name) => env[name],
    fetcher as typeof fetch
  );
  const github_calls = fetcher.mock.calls.filter(([url]) => String(url).includes('github.com'));
  return { status: res.status, text: await res.text(), res, fetcher, github_calls };
};

it('starts one build of main for the owner', async () => {
  const { status, fetcher, github_calls } = await call();
  expect(status).toBe(200);
  // The database judges the caller's own login, not the public key.
  expect(fetcher.mock.calls[0][0]).toBe('https://db.test/rest/v1/rpc/is_owner');
  expect(fetcher.mock.calls[0][1].headers.Authorization).toBe('Bearer user-login');
  expect(fetcher.mock.calls[0][1].headers.apikey).toBe('public-key');
  expect(github_calls).toHaveLength(1);
  expect(github_calls[0][1].headers.Authorization).toBe('Bearer secret-token');
  expect(JSON.parse(github_calls[0][1].body)).toEqual({ ref: 'main' });
});

it.each([
  ['a stranger with an account', { owner: { status: 200, body: 'false' } }],
  ['a visitor', { owner: { status: 401, body: '{"message":"denied"}' } }],
  ['a request without a login', { authorization: null }],
  ['another website', { origin: 'https://evil.example' }],
])('refuses %s', async (_who, options) => {
  const { status, github_calls } = await call(options);
  expect(status).toBe(403);
  expect(github_calls).toHaveLength(0);
});

it('reports a missing token and a GitHub refusal without leaking the token', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  expect((await call({ env: { ...ENV, SITE_REBUILD_TOKEN: '' } })).status).toBe(503);
  const refused = await call({ github: 401 });
  expect(refused.status).toBe(502);
  expect(refused.text).not.toContain('secret-token');
});

it('answers the browser preflight', async () => {
  const { status, res, fetcher } = await call({ method: 'OPTIONS', authorization: null });
  expect(status).toBe(200);
  expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://hanbinbaik.dev');
  expect(fetcher).not.toHaveBeenCalled();
});
