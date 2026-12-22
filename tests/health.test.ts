import { afterEach, expect, it, vi } from 'vitest';
import { GET } from '../src/pages/api/health.json';

afterEach(() => vi.unstubAllGlobals());

it('reports healthy when Supabase answers', async () => {
  const fetchMock = vi.fn(async () => new Response(null, { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);

  const res = await GET();
  const body = await res.json();

  expect(res.status).toBe(200);
  expect(body.status).toBe('healthy');
  expect(body.checks.database).toBe('connected');
  expect(fetchMock).toHaveBeenCalled();
});

it('reports unhealthy when Supabase returns an error', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 500 })));

  const res = await GET();

  expect(res.status).toBe(503);
  expect((await res.json()).status).toBe('unhealthy');
});
