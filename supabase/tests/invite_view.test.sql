-- What an invite link shows without signing in, and the owner's claim list (design §7-§8). Run with: supabase test db
begin;
select plan(20);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'owner@x.test', '{"full_name":"Nirob"}'),
  ('00000000-0000-0000-0000-00000000000c', 'rafi@x.test', '{"full_name":"Rafi Ahmed"}'),
  ('00000000-0000-0000-0000-00000000000d', 'outsider@x.test', '{"full_name":"Zed"}');
update public.profiles set username = 'rafi1' where id = '00000000-0000-0000-0000-00000000000c';

insert into public.tours (id, name, start_date, owner_member_id, updated_at, created_by) values
  ('t1', 'Rangamati', '2026-01-01', 'mo', 'u', '00000000-0000-0000-0000-00000000000a'),
  ('t2', 'Gone', '2026-01-01', 'zo', 'u', '00000000-0000-0000-0000-00000000000a');
update public.tours set deleted_at = 'u' where id = 't2';
insert into public.members (id, tour_id, name, is_pot_holder, is_owner, removed, user_id, updated_at) values
  ('mo', 't1', 'Nirob', true, true, false, '00000000-0000-0000-0000-00000000000a', 'u'),
  ('ma', 't1', 'Ayon', false, false, false, null, 'u'),
  ('mb', 't1', 'Dip', false, false, false, null, 'u'),
  ('mr', 't1', 'Rafi', false, false, false, '00000000-0000-0000-0000-00000000000c', 'u'),
  ('mx', 't1', 'Left', false, false, true, null, 'u'),
  ('zo', 't2', 'Zed', false, true, false, null, 'u');
insert into public.members (id, tour_id, name, is_pot_holder, is_owner, removed, user_id, updated_at, deleted_at, merged_into) values
  ('mz', 't1', 'Ayon again', false, false, false, null, 'u', 'u', 'ma');
insert into public.personal_funds (member_id, tour_id, amount, updated_at) values ('ma', 't1', 777700, 'u');
insert into public.expenses (id, tour_id, title, category, amount, payer_id, shares, personal_of, date, status, updated_at, deleted_at) values
  ('e1', 't1', 'Bus', 'Transport', 9000, 'mo', '{"mo":3000,"ma":3000,"mb":3000}', null, '2026-01-02', 'approved', 'u', null),
  ('e2', 't1', 'Secret dinner', 'Food', 1000, 'mb', '{"mb":500,"mr":500}', null, '2026-01-02', 'approved', 'u', null),
  ('ew', 't1', 'Boat', 'Transport', 4000, 'ma', '{"ma":4000}', null, '2026-01-03', 'waiting', 'u', null),
  ('ep', 't1', 'Chips', 'Food', 300, 'ma', '{}', 'ma', '2026-01-03', 'approved', 'u', null),
  ('ed', 't1', 'Deleted', 'Food', 800, 'ma', '{"ma":800}', null, '2026-01-03', 'approved', 'u', 'u');
insert into public.transfers (id, tour_id, from_id, to_id, amount, kind, date, note, status, updated_at) values
  ('x1', 't1', 'ma', 'mo', 1000, 'payment', '2026-01-04', '', 'approved', 'u'),
  ('xs', 't1', 'mo', 'mo', 5000, 'contribution', '2026-01-01', '', 'approved', 'u'),
  ('xw', 't1', 'mb', 'mo', 2000, 'payment', '2026-01-04', '', 'waiting', 'u');
insert into public.invites (token, tour_id, member_id) values
  ('general-token-0123456789abcdef', 't1', null),
  ('ayon-token-0123456789abcdef', 't1', 'ma'),
  ('rafi-token-0123456789abcdef', 't1', 'mr'),
  ('merged-token-0123456789abcdef', 't1', 'mz'),
  ('dead-token-0123456789abcdef', 't1', null),
  ('gone-token-0123456789abcdef', 't2', null);
update public.invites set revoked_at = now() where token = 'dead-token-0123456789abcdef';
insert into public.claims (tour_id, member_id, user_id) values ('t1', 'mb', '00000000-0000-0000-0000-00000000000c');

create function pg_temp.as_user(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;

-- A visitor who has not signed in.
set local role anon;
select is(public.invite_view('general-token-0123456789abcdef') ->> 'kind', 'general', 'a visitor can open a general link');
select is(
  (select array_agg(x ->> 'name' order by x ->> 'name') from jsonb_array_elements(public.invite_view('general-token-0123456789abcdef') -> 'unlinked') x),
  array['Ayon', 'Dip'], 'a general link lists only the names nobody has linked yet');
select is(public.invite_view('general-token-0123456789abcdef') ?| array['members', 'expenses', 'transfers', 'member_id'], false,
  'a general link shows no money and no people beyond the unlinked names');
select is(public.invite_view('general-token-0123456789abcdef') -> 'tour' ->> 'name', 'Rangamati', 'a general link shows the trip name');
select is(public.invite_view('dead-token-0123456789abcdef'), null, 'a revoked link shows nothing');
select is(public.invite_view('nope'), null, 'an unknown link shows nothing');
select is(public.invite_view('gone-token-0123456789abcdef'), null, 'a link to a deleted trip shows nothing');
select is(public.invite_view('merged-token-0123456789abcdef'), null, 'a link to a person who was merged away shows nothing');

select is(public.invite_view('ayon-token-0123456789abcdef') ->> 'member_id', 'ma', 'a personal link names its person');
select is((public.invite_view('ayon-token-0123456789abcdef') ->> 'linked')::boolean, false, 'Ayon has no account yet');
select is((public.invite_view('rafi-token-0123456789abcdef') ->> 'linked')::boolean, true, 'Rafi is linked to an account');
select is(
  (select array_agg(x ->> 'id' order by x ->> 'id') from jsonb_array_elements(public.invite_view('ayon-token-0123456789abcdef') -> 'expenses') x),
  array['e1', 'e2'], 'only approved, shared, live expenses are shown: no waiting, personal or deleted ones');
select is(
  (select array_agg(coalesce(x ->> 'title', '-') order by x ->> 'id') from jsonb_array_elements(public.invite_view('ayon-token-0123456789abcdef') -> 'expenses') x),
  array['Bus', '-'], 'titles only for expenses the person paid or shares');
select is(
  (select array_agg(x ->> 'id') from jsonb_array_elements(public.invite_view('ayon-token-0123456789abcdef') -> 'transfers') x),
  array['x1'], 'only approved money between two people: no waiting entries, no own money');
select is(
  (select array_agg(k order by k) from jsonb_object_keys(public.invite_view('ayon-token-0123456789abcdef') -> 'members' -> 0) k),
  array['id', 'is_owner', 'is_pot_holder', 'name', 'removed'], 'people are names and roles only, never accounts or personal money');
select is(position('777700' in public.invite_view('ayon-token-0123456789abcdef')::text), 0, 'personal money never appears');
select is((select count(*) from public.invites), 0::bigint, 'a visitor still cannot read the invites table');
select throws_ok($$select * from public.pending_claims('t1')$$, '42501', null, 'a visitor cannot list claims');
reset role;

-- The owner's claim list.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select is((select array_agg(member_id || ':' || username || ':' || display_name) from public.pending_claims('t1')),
  array['mb:rafi1:Rafi Ahmed'], 'the owner sees who asks to be Dip');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select is((select count(*) from public.pending_claims('t1')), 0::bigint, 'a member who is not the owner sees no claims');
reset role;

select * from finish();
rollback;
