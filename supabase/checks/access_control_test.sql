-- Access-control test: what anonymous visitors, a stranger with an account, and
-- the owner can do. Runs in CI (db.yml) and locally; rolls everything back.
-- LOCAL DATABASES ONLY, it creates accounts:
--   psql "$LOCAL_DB" -v ON_ERROR_STOP=1 -f supabase/checks/access_control_test.sql
\set QUIET on
begin;

insert into public.app_owners (email) values ('owner@test.local');
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-00000000000a', 'owner@test.local', '{"name":"Test Owner"}'),
  ('00000000-0000-4000-8000-00000000000b', 'stranger@test.local', '{}');
insert into public.posts (id, author_id, title, slug, content, published, published_at) values
  ('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-00000000000a', 'Live', 't-live', 'live', true, now()),
  ('10000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-00000000000a', 'Draft', 't-draft', 'secret draft', false, null),
  -- A draft the stranger already had from before the lockdown.
  ('10000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-00000000000b', 'Old', 't-old', 'old', false, null);

create function pg_temp.act_as(who text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', case who
    when 'owner' then '{"sub":"00000000-0000-4000-8000-00000000000a","email":"owner@test.local","role":"authenticated"}'
    when 'stranger' then '{"sub":"00000000-0000-4000-8000-00000000000b","email":"stranger@test.local","role":"authenticated"}'
    else '{"role":"anon"}' end, true);
  perform set_config('role', case who when 'anon' then 'anon' else 'authenticated' end, true);
end $$;

-- Passes when the statement is refused or touches no rows.
create function pg_temp.denied(label text, stmt text) returns void language plpgsql as $$
declare n bigint;
begin
  begin
    execute stmt;
    get diagnostics n = row_count;
  exception when insufficient_privilege then
    raise notice 'ok   % (refused)', label;
    return;
  end;
  if n > 0 then raise exception 'FAIL %: % row(s)', label, n; end if;
  raise notice 'ok   % (0 rows)', label;
end $$;

create function pg_temp.allowed(label text, stmt text, expected bigint default 1) returns void language plpgsql as $$
declare n bigint;
begin
  execute stmt;
  get diagnostics n = row_count;
  if n <> expected then raise exception 'FAIL %: expected % row(s), got %', label, expected, n; end if;
  raise notice 'ok   %', label;
end $$;

do $$
declare
  who text;
  owner_id text := '00000000-0000-4000-8000-00000000000a';
  stranger_id text := '00000000-0000-4000-8000-00000000000b';
begin
  -- Accounts created without a name must not expose their email as one.
  if exists (select 1 from public.users where display_name like '%@%') then
    raise exception 'FAIL email stored as display_name';
  end if;

  foreach who in array array['anon', 'stranger'] loop
    perform pg_temp.act_as(who);

    -- Publishing
    perform pg_temp.denied(who || ': publish a post', format(
      'insert into public.posts (author_id,title,slug,content,published) values (%L,''x'',''t-x'',''x'',true)', stranger_id));
    perform pg_temp.denied(who || ': publish as the owner', format(
      'insert into public.posts (author_id,title,slug,content,published) values (%L,''x'',''t-x'',''x'',true)', owner_id));
    perform pg_temp.denied(who || ': publish without an author',
      'insert into public.posts (title,slug,content,published) values (''x'',''t-x'',''x'',true)');
    perform pg_temp.denied(who || ': create a draft', format(
      'insert into public.posts (author_id,title,slug,content) values (%L,''x'',''t-x'',''x'')', stranger_id));
    perform pg_temp.denied(who || ': publish an old draft', 'update public.posts set published = true');
    perform pg_temp.denied(who || ': delete posts', 'delete from public.posts');

    -- Drafts
    perform pg_temp.denied(who || ': drafts via posts', 'select 1 from public.posts where not published');
    perform pg_temp.denied(who || ': drafts via v_post_with_comments', 'select 1 from public.v_post_with_comments where not published');
    perform pg_temp.denied(who || ': drafts via v_published_posts', 'select 1 from public.v_published_posts where slug <> ''t-live'' and slug like ''t-%''');

    -- Emails
    perform pg_temp.denied(who || ': emails via users', 'select email from public.users');
    perform pg_temp.denied(who || ': emails via select *', 'select * from public.users');
    perform pg_temp.denied(who || ': emails in v_user_profile', 'select 1 from public.v_user_profile v where to_jsonb(v)::text like ''%@%''');
    perform pg_temp.denied(who || ': emails in v_published_posts', 'select 1 from public.v_published_posts where author_name like ''%@%''');
    perform pg_temp.denied(who || ': emails in v_post_with_comments', 'select 1 from public.v_post_with_comments where post_author_name like ''%@%'' or comment_author_name like ''%@%''');
    perform pg_temp.denied(who || ': owner list', 'select 1 from public.app_owners');

    -- Profiles
    perform pg_temp.denied(who || ': edit profiles', 'update public.users set display_name = ''x''');
    perform pg_temp.denied(who || ': edit profiles via view', 'update public.v_user_profile set display_name = ''x''');
    perform pg_temp.denied(who || ': delete profiles', 'delete from public.users');
    perform pg_temp.denied(who || ': delete profiles via view', 'delete from public.v_user_profile');
    perform pg_temp.denied(who || ': add a profile', 'insert into public.users (id) values (gen_random_uuid())');

    -- The public site still works.
    perform pg_temp.allowed(who || ': read the published post', 'select id, title, slug, content from public.posts where slug = ''t-live''');
    perform pg_temp.allowed(who || ': see its author name', 'select 1 from public.v_published_posts where slug = ''t-live'' and author_name = ''Test Owner''');

    reset role;
  end loop;

  perform pg_temp.act_as('stranger');
  perform public.publish_post('10000000-0000-4000-8000-000000000003');
  perform public.soft_delete('posts', '10000000-0000-4000-8000-000000000001');
  reset role;
  if exists (select 1 from public.posts where slug = 't-old' and published)
     or exists (select 1 from public.posts where slug = 't-live' and deleted_at is not null) then
    raise exception 'FAIL stranger changed a post through a function';
  end if;
  raise notice 'ok   stranger: publish_post / soft_delete change nothing';

  perform pg_temp.act_as('owner');
  perform pg_temp.allowed('owner: publish a new post', format(
    'insert into public.posts (author_id,title,slug,content,published,published_at) values (%L,''New'',''t-new'',''x'',true,now()) returning id', owner_id));
  perform pg_temp.allowed('owner: read a draft', 'select * from public.posts where slug = ''t-draft''');
  perform pg_temp.allowed('owner: publish the draft', 'update public.posts set published = true, published_at = now() where slug = ''t-draft''');
  perform pg_temp.allowed('owner: remove a stranger''s post', 'delete from public.posts where slug = ''t-old''');
  perform pg_temp.allowed('owner: edit own profile', format('update public.users set bio = ''hi'' where id = %L', owner_id));
  perform pg_temp.denied('owner: edit someone else''s profile', format('update public.users set bio = ''x'' where id = %L', stranger_id));
  reset role;

  perform pg_temp.act_as('anon');
  perform pg_temp.allowed('anon: sees both newly published posts', 'select 1 from public.posts where slug in (''t-new'',''t-draft'')', 2);
  reset role;
end $$;

rollback;
\echo 'access control: all checks passed'
