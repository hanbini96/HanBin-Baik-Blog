// Supabase Edge Function: rebuild-site
// Starts the "Deploy to GitHub Pages" workflow, so that a post published in the
// editor gets its page within minutes instead of at the next scheduled build.
//
// Secrets (synced from GitHub by .github/workflows/db.yml):
//   SITE_REBUILD_TOKEN   fine-grained GitHub token for this repository only, with
//                        "Actions: Read and write" and nothing else
//   ALLOWED_ORIGINS      shared with submit-inquiry
// SUPABASE_URL is injected by Supabase.

import { handleRebuild } from './handler.ts';

Deno.serve((req) => handleRebuild(req, (name) => Deno.env.get(name)));
