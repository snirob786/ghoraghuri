-- Joining by link, owner approval, search and merge (design §7-§9). Run with: supabase test db
begin;
select plan(28);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'owner@x.test', '{"full_name":"Nirob"}'),
  ('00000000-0000-0000-0000-00000000000c', 'ayon@x.test', '{"full_name":"Ayon Vai"}'),
  ('00000000-0000-0000-0000-00000000000d', 'rafi@x.test', '{"full_name":"Rafi"}'),
  ('00000000-0000-0000-0000-00000000000f', 'hidden@x.test', '{"full_name":"Hidden"}');
update public.profiles set username = 'ayonvai', phone = '01711000000' where id = '00000000-0000-0000-0000-00000000000c';
update public.profiles set username = 'hidden', findable_by_email = false where id = '00000000-0000-0000-0000-00000000000f';

insert into public.tours (id, name, start_date, owner_member_id, updated_at, created_by) values
  ('t1', 'Rangamati', '2026-01-01', 'mo', 'u', '00000000-0000-0000-0000-00000000000a');
insert into public.members (id, tour_id, name, is_pot_holder, is_owner, removed, user_id, updated_at) values
  ('mo', 't1', 'Nirob', true, true, false, '00000000-0000-0000-0000-00000000000a', 'u'),
  ('ma', 't1', 'Ayon', false, false, false, null, 'u'),
  ('mb', 't1', 'Dip', false, false, false, null, 'u');
insert into public.invites (token, tour_id, member_id) values ('general-token-0123456789abcdef', 't1', null), ('ayon-token-0123456789abcdef', 't1', 'ma'), ('dead-token-0123456789abcdef', 't1', null);
update public.invites set revoked_at = now() where token = 'dead-token-0123456789abcdef';

create function pg_temp.as_user(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;

select throws_ok($$insert into public.invites (token, tour_id) values ('short', 't1')$$, '23514', null, 'a short, guessable invite token is refused');

-- Joining.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select throws_ok($$select public.join_tour('dead-token-0123456789abcdef')$$, 'P0001', 'This invite link is no longer valid.', 'a revoked link does not work');
select throws_ok($$select public.join_tour('nope')$$, 'P0001', 'This invite link is no longer valid.', 'an unknown link does not work');
select is(public.join_tour('ayon-token-0123456789abcdef'), 'claimed', 'a personal link asks the owner to approve that name');
select is(public.join_tour('ayon-token-0123456789abcdef'), 'claimed', 'opening it again does not make a second claim');
reset role;
select is((select count(*) from public.claims where member_id = 'ma' and status = 'pending'), 1::bigint, 'one pending claim for Ayon');
select is((select user_id from public.members where id = 'ma'), null, 'the name is not linked before the owner approves');

select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
select throws_ok($$select public.approve_claim((select id from public.claims limit 1), true)$$, 'P0001', 'Only the tour owner can do this.', 'only the owner approves');
select is(public.join_tour('general-token-0123456789abcdef'), 'joined', 'not on the list: joins as a new person straight away');
select is(public.join_tour('general-token-0123456789abcdef'), 'already', 'joining twice changes nothing');
reset role;
select is((select name from public.members where tour_id = 't1' and user_id = '00000000-0000-0000-0000-00000000000d'), 'Rafi', 'the new person gets their account name');

select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select lives_ok($$select public.approve_claim((select id from public.claims where member_id = 'ma'), true)$$, 'the owner approves the claim');
reset role;
select is((select user_id from public.members where id = 'ma'), '00000000-0000-0000-0000-00000000000c'::uuid, 'Ayon is now Ayon vai''s account: one person');
select is((select status from public.claims where member_id = 'ma'), 'approved', 'the claim is closed');

select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select is(public.join_tour('general-token-0123456789abcdef'), 'already', 'a linked person cannot join a second time');
select throws_ok($$select public.join_tour('general-token-0123456789abcdef', 'mb')$$, 'P0001', 'You are already in this tour.', 'a linked person cannot claim another name');

-- Search.
select is((select array_agg(username) from public.search_profiles('ayon')), array['ayonvai'], 'username matches from the start');
select is((select count(*) from public.search_profiles('Vai')), 1::bigint, 'the name matches anywhere');
select is((select count(*) from public.search_profiles('ayon@x.test')), 1::bigint, 'email matches only in full');
select is((select count(*) from public.search_profiles('ayon@x')), 0::bigint, 'part of an email finds nobody');
select is((select count(*) from public.search_profiles('01711000000')), 1::bigint, 'a phone number matches in full');
select is((select count(*) from public.search_profiles('hidden@x.test')), 0::bigint, 'nobody is found by an email they chose to hide');
select is((select count(*) from public.search_profiles('a')), 0::bigint, 'one letter lists nobody');
select is(pg_get_function_result('public.search_profiles(text)'::regprocedure),
  'TABLE(id uuid, username text, display_name text, avatar_url text)', 'search never returns an email or phone number');
reset role;

-- Merge: Dip was added twice. Every other balance stays; the kept row gets both balances.
insert into public.members (id, tour_id, name, is_pot_holder, is_owner, removed, user_id, updated_at) values
  ('md', 't1', 'Dip again', false, false, false, null, 'u');
insert into public.personal_funds (member_id, tour_id, amount, updated_at) values ('mb', 't1', 1000, 'u'), ('md', 't1', 500, 'u');
insert into public.expenses (id, tour_id, title, category, amount, payer_id, shares, date, updated_at) values
  ('e1', 't1', 'Bus', 'Transport', 9000, 'mo', '{"mo":3000,"mb":3000,"md":3000}', '2026-01-02', 'u'),
  ('e2', 't1', 'Tea', 'Food', 1000, 'md', '{"ma":500,"md":500}', '2026-01-02', 'u');
insert into public.transfers (id, tour_id, from_id, to_id, amount, kind, date, note, updated_at) values
  ('x1', 't1', 'md', 'mo', 2000, 'contribution', '2026-01-01', '', 'u'),
  ('x2', 't1', 'mb', 'md', 700, 'payment', '2026-01-03', '', 'u');

create function pg_temp.balances() returns jsonb language sql as $$
  select jsonb_object_agg(m.id, coalesce(paid, 0) + coalesce(sent, 0) - coalesce(got, 0) - coalesce(owed, 0))
  from public.members m
  left join lateral (select sum(amount) paid from public.expenses where payer_id = m.id and personal_of is null and deleted_at is null) p on true
  left join lateral (select sum(amount) sent from public.transfers where from_id = m.id and deleted_at is null) s on true
  left join lateral (select sum(amount) got from public.transfers where to_id = m.id and deleted_at is null) g on true
  left join lateral (select sum((shares ->> m.id)::bigint) owed from public.expenses where shares ? m.id and deleted_at is null) o on true
  where m.tour_id = 't1' and m.deleted_at is null
$$;
create temp table before_merge as select pg_temp.balances() b;
grant select on before_merge to authenticated;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select lives_ok($$select public.merge_members('mb', 'md')$$, 'the owner merges Dip again into Dip');
reset role;
select is(
  pg_temp.balances(),
  (select (b - 'md') || jsonb_build_object('mb', (b ->> 'mb')::bigint + (b ->> 'md')::bigint) from before_merge),
  'no other balance changes, and Dip''s balance is the two added together');
select is((select deleted_at is not null and merged_into = 'mb' from public.members where id = 'md'), true, 'the extra row is gone and points at the kept one');
select is((select amount from public.personal_funds where member_id = 'mb'), 1500::bigint, 'personal budgets are added together');

select * from finish();
rollback;
