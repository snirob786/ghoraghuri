-- Access rules for shared trips (design §6). Run with: supabase test db
begin;
select plan(32);

-- Users: owner, treasurer, member, outsider, admin.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'owner@x.test'),
  ('00000000-0000-0000-0000-00000000000b', 'treasurer@x.test'),
  ('00000000-0000-0000-0000-00000000000c', 'member@x.test'),
  ('00000000-0000-0000-0000-00000000000d', 'outsider@x.test'),
  ('00000000-0000-0000-0000-00000000000e', 'admin@x.test');
update public.profiles set is_admin = true where id = '00000000-0000-0000-0000-00000000000e';

-- One tour seen from the inside, one nobody here belongs to.
insert into public.tours (id, name, start_date, owner_member_id, updated_at, created_by) values
  ('t1', 'Rangamati', '2026-01-01', 'mo', 'u', '00000000-0000-0000-0000-00000000000a'),
  ('t2', 'Sylhet', '2026-02-01', 'zz', 'u', '00000000-0000-0000-0000-00000000000d');
insert into public.members (id, tour_id, name, is_pot_holder, is_owner, removed, user_id, updated_at) values
  ('mo', 't1', 'Nirob', false, true, false, '00000000-0000-0000-0000-00000000000a', 'u'),
  ('mt', 't1', 'Sagar', true, false, false, '00000000-0000-0000-0000-00000000000b', 'u'),
  ('mm', 't1', 'Ayon', false, false, false, '00000000-0000-0000-0000-00000000000c', 'u'),
  ('mn', 't1', 'Dip', false, false, false, null, 'u'),
  ('zz', 't2', 'Zed', false, true, false, '00000000-0000-0000-0000-00000000000d', 'u');
insert into public.personal_funds (member_id, tour_id, amount, updated_at) values
  ('mm', 't1', 500000, 'u'), ('mt', 't1', 300000, 'u');
insert into public.expenses (id, tour_id, title, category, amount, payer_id, shares, personal_of, date, status, updated_at, created_by) values
  ('e1', 't1', 'Lunch', 'Food', 10000, 'mt', '{"mo":5000,"mm":5000}', null, '2026-01-02', 'approved', 'u', '00000000-0000-0000-0000-00000000000a'),
  ('pm', 't1', 'Chips', 'Food', 3000, 'mm', '{}', 'mm', '2026-01-02', 'approved', 'u', '00000000-0000-0000-0000-00000000000c'),
  ('pt', 't1', 'Gift', 'Other', 9000, 'mt', '{}', 'mt', '2026-01-02', 'approved', 'u', '00000000-0000-0000-0000-00000000000b');
insert into public.activity (id, tour_id, action, entity_type, entity_id, at, personal_of) values
  ('a1', 't1', 'create', 'expense', 'e1', 'u', null),
  ('a2', 't1', 'create', 'expense', 'pt', 'u', 'mt');

create function pg_temp.as_user(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;

-- Who sees which tours.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
select is((select count(*) from tours where id = 't1'), 0::bigint, 'an outsider does not see a tour they are not in');
select is((select count(*) from expenses where tour_id = 't1'), 0::bigint, 'an outsider sees none of its expenses');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select is((select array_agg(id order by id) from tours), array['t1'], 'a member sees only the tours they joined');
select is((select array_agg(id order by id) from expenses), array['e1', 'pm'], 'a member sees tour expenses and only their own personal ones');
select is((select array_agg(member_id order by member_id) from personal_funds), array['mm'], 'a member sees only their own personal budget');
select is((select array_agg(id order by id) from activity), array['a1'], 'a member does not see log entries about someone else''s personal money');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select is((select array_agg(id order by id) from expenses), array['e1', 'pm', 'pt'], 'a treasurer sees everyone''s personal expenses in their tour');
select is((select count(*) from personal_funds), 2::bigint, 'a treasurer sees every personal budget in their tour');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
select is((select array_agg(id order by id) from tours), array['t1', 't2'], 'the admin sees every tour');
update tours set name = 'Hacked' where id = 't1';
reset role;
select is((select name from tours where id = 't1'), 'Rangamati', 'the admin cannot edit a tour they are not in');

-- Logging and approval.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select throws_ok(
  $$insert into expenses (id, tour_id, title, category, amount, payer_id, shares, date, status, updated_at) values ('x1', 't1', 'Boat', 'Transport', 4000, 'mm', '{"mm":4000}', '2026-01-03', 'approved', 'u')$$,
  '42501', null, 'a member cannot add an approved tour expense');
select lives_ok(
  $$insert into expenses (id, tour_id, title, category, amount, payer_id, shares, date, status, updated_at, created_by) values ('x2', 't1', 'Boat', 'Transport', 4000, 'mm', '{"mm":4000}', '2026-01-03', 'waiting', 'u', '00000000-0000-0000-0000-00000000000a')$$,
  'a member can add a tour expense that waits for a treasurer');
select lives_ok(
  $$insert into expenses (id, tour_id, title, category, amount, payer_id, shares, personal_of, date, status, updated_at) values ('x3', 't1', 'Tea', 'Food', 500, 'mm', '{}', 'mm', '2026-01-03', 'approved', 'u')$$,
  'a member can add their own personal expense, counted straight away');
select throws_ok(
  $$insert into expenses (id, tour_id, title, category, amount, payer_id, shares, personal_of, date, status, updated_at) values ('x4', 't1', 'Tea', 'Food', 500, 'mt', '{}', 'mt', '2026-01-03', 'approved', 'u')$$,
  '42501', null, 'a member cannot add a personal expense for someone else');
reset role;
select is((select created_by from expenses where id = 'x2'), '00000000-0000-0000-0000-00000000000c'::uuid, 'created_by is the signed-in user, whatever the phone sent');
select is((select server_updated_at is not null from expenses where id = 'x2'), true, 'the server stamps its own time on every write');

select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
update expenses set title = 'Hacked' where id = 'e1';
select throws_ok($$update expenses set status = 'approved' where id = 'x2'$$, '42501', null, 'a member cannot approve their own entry');
update expenses set title = 'Boat ride' where id = 'x2';
reset role;
select is((select title from expenses where id = 'e1'), 'Lunch', 'a member cannot edit an expense someone else added');
select is((select title from expenses where id = 'x2'), 'Boat ride', 'a member can edit their own waiting expense');

select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
update expenses set status = 'approved' where id = 'x2';
reset role;
select is((select status from expenses where id = 'x2'), 'approved', 'a treasurer approves a waiting expense');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select throws_ok($$update expenses set amount = 1 where id = 'x2'$$, '42501', null, 'editing an approved entry as a member must send it back to waiting');
update expenses set amount = 3500, status = 'waiting' where id = 'x2';
reset role;
select is((select amount from expenses where id = 'x2'), 3500::bigint, 'a member edit of an approved entry goes back to waiting');

select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select throws_ok(
  $$insert into transfers (id, tour_id, from_id, to_id, amount, kind, date, note, status, updated_at) values ('tx', 't1', 'mm', 'mt', 1000, 'contribution', '2026-01-03', '', 'approved', 'u')$$,
  '42501', null, 'a member cannot add approved money in');
select lives_ok(
  $$insert into transfers (id, tour_id, from_id, to_id, amount, kind, date, note, status, updated_at) values ('ty', 't1', 'mm', 'mt', 1000, 'contribution', '2026-01-03', '', 'waiting', 'u')$$,
  'a member can add money in that waits for a treasurer');

select throws_ok($$update expenses set tour_id = 't2' where id = 'x2'$$, '42501', null, 'an entry cannot move to another tour');
reset role;
update members set removed = true where id = 'mm';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
update expenses set title = 'After leaving' where id = 'x2';
reset role;
select is((select title from expenses where id = 'x2'), 'Boat ride', 'a removed member can no longer edit what they added');
update members set removed = false where id = 'mm';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');

-- People and the tour itself.
update tours set name = 'Hacked' where id = 't1';
select throws_ok(
  $$insert into members (id, tour_id, name, is_pot_holder, is_owner, removed, updated_at) values ('m9', 't1', 'Rafi', false, false, false, 'u')$$,
  '42501', null, 'a member cannot add people');
update personal_funds set amount = 1 where member_id = 'mt';
update personal_funds set amount = 700000 where member_id = 'mm';
select throws_ok($$update profiles set is_admin = true where id = auth.uid()$$, '42501', null, 'nobody can make themselves admin');
reset role;
select is((select name from tours where id = 't1'), 'Rangamati', 'a member cannot edit the tour');
select is((select array_agg(amount order by member_id) from personal_funds), array[700000, 300000]::bigint[], 'a member edits only their own personal budget');

update members set user_id = null where id = 'zz';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
select throws_ok(
  $$insert into members (id, tour_id, name, is_pot_holder, is_owner, removed, user_id, updated_at) values ('z2', 't2', 'Zed again', false, true, false, auth.uid(), 'u')$$,
  '42501', null, 'a creator no longer in the tour cannot make themselves owner again');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
update tours set name = 'Rangamati 2026' where id = 't1';
reset role;
select is((select name from tours where id = 't1'), 'Rangamati 2026', 'the owner can edit the tour');

select * from finish();
rollback;
