-- Lock down publishing and private data.
--
-- signInWithOtp lets anyone create an account, so `authenticated` != owner.
-- After this migration only accounts listed in public.app_owners can write posts
-- or edit a profile, drafts are visible only to the owner, and account emails are
-- not readable through the API at all.
--
-- Production's posts/users tables predate migration tracking, so their policies
-- and grants may not match this repo. Permissive policies are OR-ed together: one
-- leftover would reopen the gap. This migration therefore replaces every policy
-- on those two tables, and the checks at the end abort it if anything is still open.
--
-- BEFORE applying: run supabase/checks/production_audit.sql and make sure your
-- login email is in public.app_owners, or you cannot publish until it is.

-- ---------------------------------------------------------------------------
-- Preflight: stop before changing anything if the schema is not as expected.
-- ---------------------------------------------------------------------------
do $$
declare
  missing text;
begin
  if current_setting('server_version_num')::int < 150000 then
    raise exception 'Postgres 15+ is required (security_invoker views)';
  end if;

  select string_agg(format('%s.%s', r.tbl, r.col), ', ')
    into missing
    from (values
      ('users', 'id'), ('users', 'email'), ('users', 'display_name'),
      ('users', 'avatar_url'), ('users', 'bio'), ('users', 'created_at'),
      ('users', 'updated_at'),
      ('posts', 'id'), ('posts', 'author_id'), ('posts', 'title'),
      ('posts', 'slug'), ('posts', 'content'), ('posts', 'cover_url'),
      ('posts', 'views'), ('posts', 'published'), ('posts', 'published_at'),
      ('posts', 'deleted_at'), ('posts', 'created_at'), ('posts', 'updated_at'),
      ('comments', 'id'), ('comments', 'post_id'), ('comments', 'author_id'),
      ('comments', 'body'), ('comments', 'deleted_at'), ('comments', 'created_at')
    ) as r(tbl, col)
   where not exists (
     select 1 from information_schema.columns c
      where c.table_schema = 'public' and c.table_name = r.tbl and c.column_name = r.col
   );
  if missing is not null then
    raise exception 'Schema differs from the repo, nothing changed. Missing: %', missing;
  end if;

  if not exists (select 1 from public.app_owners) then
    raise warning 'public.app_owners is empty: nobody can publish until you add your login email';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Drop every existing policy on users and posts (logged, so it can be restored).
-- ---------------------------------------------------------------------------
do $$
declare
  p record;
begin
  for p in
    select * from pg_policies
     where schemaname = 'public' and tablename in ('users', 'posts')
  loop
    raise notice 'dropping policy % on %: % to % using (%) with check (%)',
      p.policyname, p.tablename, p.cmd, p.roles, p.qual, p.with_check;
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end;
$$;

alter table public.users    enable row level security;
alter table public.posts    enable row level security;
alter table public.comments enable row level security;

-- ---------------------------------------------------------------------------
-- POSTS: everyone reads published posts, only the owner does anything else.
-- is_owner() is not executable by anon, so its policies are `to authenticated`.
-- ---------------------------------------------------------------------------
revoke all on public.posts from public, anon, authenticated;
grant select on public.posts to anon, authenticated;
grant insert, update, delete on public.posts to authenticated;

create policy posts_read_published
  on public.posts for select
  to anon, authenticated
  using (published = true and deleted_at is null);

create policy posts_owner_select
  on public.posts for select
  to authenticated
  using ((select public.is_owner()));

create policy posts_owner_insert
  on public.posts for insert
  to authenticated
  with check ((select public.is_owner()) and author_id = (select auth.uid()));

-- No author check: the owner must be able to unpublish a post someone else inserted.
create policy posts_owner_update
  on public.posts for update
  to authenticated
  using ((select public.is_owner()))
  with check ((select public.is_owner()));

create policy posts_owner_delete
  on public.posts for delete
  to authenticated
  using ((select public.is_owner()));

-- ---------------------------------------------------------------------------
-- USERS: email has no grant, so no API role can select it (service_role still
-- can). Rows are visible only for people with public content, and to themselves.
-- ---------------------------------------------------------------------------
revoke all on public.users from public, anon, authenticated;
grant select (id, display_name, avatar_url, bio, created_at, updated_at)
  on public.users to anon, authenticated;
grant update (display_name, avatar_url, bio) on public.users to authenticated;

create policy users_read_public_authors
  on public.users for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.posts p
       where p.author_id = users.id and p.published = true and p.deleted_at is null
    )
    or exists (
      select 1 from public.comments c
        join public.posts p on p.id = c.post_id
       where c.author_id = users.id and c.deleted_at is null
         and p.published = true and p.deleted_at is null
    )
  );

create policy users_read_self
  on public.users for select
  to authenticated
  using (id = (select auth.uid()));

create policy users_owner_update_self
  on public.users for update
  to authenticated
  using (id = (select auth.uid()) and (select public.is_owner()))
  with check (id = (select auth.uid()) and (select public.is_owner()));

-- The sign-up trigger used to copy the email into display_name when no name was
-- given, which would leak it through a public column.
update public.users
   set display_name = null
 where display_name ~ '^[^@[:space:]]+@[^@[:space:]]+$';

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_name text := nullif(trim(new.raw_user_meta_data->>'name'), '');
begin
  if v_name like '%@%' then
    v_name := null;
  end if;
  insert into public.users (id, email, display_name, avatar_url, created_at, updated_at)
  values (new.id, new.email, v_name, new.raw_user_meta_data->>'avatar_url', now(), now())
  on conflict (id) do update
    set email = excluded.email,
        display_name = excluded.display_name,
        avatar_url = excluded.avatar_url,
        updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- VIEWS: a plain view runs with its creator's rights and skips RLS, both for
-- reads (drafts, emails) and for writes (v_user_profile is auto-updatable).
-- security_invoker makes the caller's own policies and grants apply.
-- ---------------------------------------------------------------------------
drop view if exists public.v_published_posts;
create view public.v_published_posts with (security_invoker = true) as
select
  p.id, p.title, p.slug, p.content, p.cover_url, p.views,
  p.published, p.published_at, p.created_at, p.updated_at,
  u.id as author_id, u.display_name as author_name,
  u.avatar_url as author_avatar_url
from public.posts p
left join public.users u on u.id = p.author_id
where p.published = true and p.deleted_at is null;

drop view if exists public.v_user_profile;
create view public.v_user_profile with (security_invoker = true) as
select u.id, u.display_name, u.avatar_url, u.bio, u.created_at, u.updated_at
from public.users u;

drop view if exists public.v_post_with_comments;
create view public.v_post_with_comments with (security_invoker = true) as
select
  p.id as post_id, p.title, p.slug, p.content, p.cover_url, p.views,
  p.published, p.published_at, p.created_at as post_created_at,
  u.id as post_author_id, u.display_name as post_author_name,
  c.id as comment_id, c.body as comment_body, c.created_at as comment_created_at,
  cu.id as comment_author_id, cu.display_name as comment_author_name
from public.posts p
left join public.users u  on u.id  = p.author_id
left join public.comments c on c.post_id = p.id and c.deleted_at is null
left join public.users cu on cu.id = c.author_id
where p.deleted_at is null;

revoke all on public.v_published_posts, public.v_user_profile, public.v_post_with_comments
  from public, anon, authenticated;
grant select on public.v_published_posts, public.v_user_profile, public.v_post_with_comments
  to anon, authenticated;

-- These update posts and must run with the caller's rights so RLS applies.
do $$
declare
  f text;
begin
  foreach f in array array[
    'public.publish_post(uuid)',
    'public.soft_delete(text,uuid)',
    'public.increment_post_views(text)'
  ] loop
    if to_regprocedure(f) is not null then
      execute format('alter function %s security invoker', f);
    end if;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Postconditions: fail the migration rather than report success while open.
-- ---------------------------------------------------------------------------
do $$
declare
  r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if has_column_privilege(r, 'public.users', 'email', 'select') then
      raise exception '% can still read public.users.email', r;
    end if;
    if has_table_privilege(r, 'public.v_user_profile', 'insert, update, delete') then
      raise exception '% can still write through public.v_user_profile', r;
    end if;
  end loop;
  if has_table_privilege('anon', 'public.posts', 'insert, update, delete')
     or has_any_column_privilege('anon', 'public.posts', 'insert, update')
     or has_any_column_privilege('anon', 'public.users', 'insert, update') then
    raise exception 'anon can still write to posts or users';
  end if;
end;
$$;
