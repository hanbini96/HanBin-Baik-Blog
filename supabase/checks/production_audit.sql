-- Read-only audit of the live database. Paste into Supabase -> SQL Editor -> Run.
-- It is one query, because the editor shows only the last result. The output
-- contains account emails: do not post it in a public issue or PR.
-- Rows marked CHECK need a look; INFO rows are context.
with owners as (
  select u.id, u.email from auth.users u
    join public.app_owners o on o.email = lower(u.email)
)
select * from (
  select 1 as step, 'owner list' as what, 'CHECK' as status, 'app_owners is empty' as item,
         'Add your login email first, or you cannot publish after the lockdown' as detail
   where not exists (select 1 from public.app_owners)
  union all
  select 1, 'owner list',
         case when u.id is null then 'CHECK' else 'INFO' end, o.email,
         case when u.id is null then 'No account uses this email: typo?' else 'Can publish. Must be you' end
    from public.app_owners o left join auth.users u on lower(u.email) = o.email

  union all
  select 2, 'unknown account', 'CHECK', coalesce(u.email, u.id::text),
         format('created %s, last sign-in %s', u.created_at::date, coalesce(u.last_sign_in_at::date::text, 'never'))
    from auth.users u where u.id not in (select id from owners)

  union all
  select 3, 'post not by an owner', 'CHECK', p.slug,
         format('%s, created %s, author %s', case when p.published then 'PUBLISHED' else 'draft' end,
                p.created_at::date, coalesce(u.email, p.author_id::text, 'none'))
    from public.posts p left join auth.users u on u.id = p.author_id
   where p.author_id is null or p.author_id not in (select id from owners)

  union all
  select 4, 'post with active HTML', 'CHECK', p.slug,
         'Contains script, iframe, an event handler or a javascript: link'
    from public.posts p
   where p.content ~* '<\s*(script|iframe|object|embed|form)|<[^>]+\son[a-z]+\s*=|javascript:'

  union all
  select 5, 'row security off', 'CHECK', c.relname, 'Anyone with the public key gets whatever the grants allow'
    from pg_class c
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not c.relrowsecurity

  union all
  select 6, 'view bypasses row security', 'CHECK', c.relname,
         'The lockdown fixes v_published_posts, v_user_profile and v_post_with_comments; review any other'
    from pg_class c
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('v', 'm')
     and not coalesce(c.reloptions::text ~* 'security_invoker=(true|on|1)', false)
     and (has_table_privilege('anon', c.oid, 'select') or has_table_privilege('authenticated', c.oid, 'select'))

  union all
  select 7, 'function bypasses row security', 'CHECK', p.oid::regprocedure::text,
         'Not in the repo as security definer: review what it does'
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.prosecdef
     and p.proname not in ('is_owner', 'handle_new_user')

  union all
  select 8, 'policy', case when tablename in ('users', 'posts') then 'INFO' else 'CHECK' end,
         tablename || '.' || policyname,
         format('%s to %s using (%s) check (%s)%s', cmd, roles, qual, with_check,
                case when tablename in ('users', 'posts') then ' - the lockdown replaces this' else '' end)
    from pg_policies
   where schemaname = 'public'
     and policyname not in (
       'comments_read_public', 'comments_read_own', 'comments_insert_own',
       'comments_update_own', 'comments_delete_own',
       'inquiries_owner_select', 'inquiries_owner_update',
       'posts_read_published', 'posts_owner_select', 'posts_owner_insert',
       'posts_owner_update', 'posts_owner_delete',
       'users_read_public_authors', 'users_read_self', 'users_owner_update_self')
) audit
order by step, status, item;
