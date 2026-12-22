import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.{ts,tsx}'],
    env: {
      PUBLIC_SUPABASE_URL: 'http://supabase.test',
      PUBLIC_SUPABASE_ANON_KEY: 'anon-key',
      // CI sets a real key. Off here, because the captcha can't load in tests.
      PUBLIC_TURNSTILE_SITE_KEY: '',
    },
  },
});
