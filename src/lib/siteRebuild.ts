import { supabase } from './supabase';

const TIMEOUT_MS = 20_000;

/**
 * The site is static, so a change to a published post only shows after a build.
 * Asks for one now and returns a sentence saying when to expect the change.
 * Never throws: the post itself is already saved, and builds also run on a schedule.
 */
export async function rebuildSite(): Promise<string> {
  const timeout = new Promise<false>((resolve) => setTimeout(() => resolve(false), TIMEOUT_MS));
  const request = supabase.functions
    .invoke('rebuild-site', { body: {} })
    .then(({ data, error }) => !error && data?.ok === true)
    .catch(() => false);

  return (await Promise.race([request, timeout]))
    ? 'Your site is rebuilding and should show the change in about 3 minutes.'
    : 'A rebuild could not be started, so your site shows the change after its next scheduled one, which can take a few hours.';
}
