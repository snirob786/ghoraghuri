-- The owner links an account found by search to an existing name (design §7). Run with: supabase test db
begin;
select plan(6);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'owner@x.test'),
  ('00000000-0000-0000-0000-00000000000c', 'ayon@x.test'),
  ('00000000-0000-0000-0000-00000000000d', 'rafi@x.test');
insert into public.tours (id, name, start_date, owner_member_id, updated_at, created_by) values
  ('t1', 'Rangamati', '2026-01-01', 'mo', 'u', '00000000-0000-0000-0000-00000000000a');
insert into public.members (id, tour_id, name, is_pot_holder, is_owner, removed, user_id, updated_at) values
  ('mo', 't1', 'Nirob', false, true, false, '00000000-0000-0000-0000-00000000000a', 'u'),
  ('ma', 't1', 'Ayon', false, false, false, null, 'u'),
  ('mr', 't1', 'Rafi', false, false, false, '00000000-0000-0000-0000-00000000000d', 'u'),
  ('mb', 't1', 'Dip', false, false, false, null, 'u');

create function pg_temp.as_user(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
select throws_ok($$select public.link_member('ma', '00000000-0000-0000-0000-00000000000c')$$, 'P0001', 'Only the tour owner can do this.', 'only the owner links');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select lives_ok($$select public.link_member('ma', '00000000-0000-0000-0000-00000000000c')$$, 'the owner links Ayon vai''s account to Ayon');
select throws_ok($$select public.link_member('mr', '00000000-0000-0000-0000-00000000000c')$$, 'P0001', 'That name is already linked or no longer in the tour.', 'a linked name cannot be linked again');
select throws_ok($$select public.link_member('mb', '00000000-0000-0000-0000-00000000000d')$$, 'P0001', 'They are already in this tour. Merge the two instead.', 'an account already in the trip is merged, not linked twice');
reset role;
select is((select user_id from public.members where id = 'ma'), '00000000-0000-0000-0000-00000000000c'::uuid, 'Ayon is one person with the account');
select is((select count(*) from public.activity where entity_id = 'ma' and action = 'edit'), 1::bigint, 'the link is in the activity log');

select * from finish();
rollback;
