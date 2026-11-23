-- A row naming a person must name that person's own tour. Run with: supabase test db
begin;
select plan(3);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'owner@x.test'),
  ('00000000-0000-0000-0000-00000000000d', 'attacker@x.test');
insert into public.tours (id, name, start_date, owner_member_id, updated_at, created_by) values
  ('b', 'Victim trip', '2026-01-01', 'bo', 'u', '00000000-0000-0000-0000-00000000000a'),
  ('atk', 'Mine', '2026-01-01', 'am', 'u', '00000000-0000-0000-0000-00000000000d');
insert into public.members (id, tour_id, name, is_pot_holder, is_owner, removed, user_id, updated_at) values
  ('bo', 'b', 'Owner', false, true, false, '00000000-0000-0000-0000-00000000000a', 'u'),
  ('victim', 'b', 'Ayon', false, false, false, null, 'u'),
  ('am', 'atk', 'Me', false, true, false, '00000000-0000-0000-0000-00000000000d', 'u');

create function pg_temp.as_user(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
select throws_ok(
  $$insert into personal_funds (member_id, tour_id, amount, updated_at) values ('victim', 'atk', 0, 'u')$$,
  '23503', null, 'the owner of another tour cannot file personal money for someone in this tour');
select throws_ok(
  $$insert into invites (token, tour_id, member_id) values ('cross-tour-token-0123456789', 'atk', 'victim')$$,
  '23503', null, 'an invite names a person of its own tour only');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select lives_ok(
  $$insert into personal_funds (member_id, tour_id, amount, updated_at) values ('victim', 'b', 500, 'u')$$,
  'the real owner still records it');

select * from finish();
rollback;
