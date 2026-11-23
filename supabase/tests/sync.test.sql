-- Phone sync: push with a server-version check, pull by server time (design §10). Run with: supabase test db
begin;
select plan(30);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'owner@x.test'),
  ('00000000-0000-0000-0000-00000000000b', 'treasurer@x.test'),
  ('00000000-0000-0000-0000-00000000000c', 'member@x.test'),
  ('00000000-0000-0000-0000-00000000000d', 'outsider@x.test');

create function pg_temp.as_user(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;
-- One pushed row's result, by table and id.
create function pg_temp.res(r jsonb, t text, id text) returns jsonb language sql as $$
  select x from jsonb_array_elements(r) x where x ->> 't' = t and x ->> 'id' = id limit 1
$$;

select is((select bool_or(prosecdef) from pg_proc where proname in ('sync_push', 'sync_pull')), false, 'sync runs as the caller, so row security applies');

-- The owner uploads a trip from the phone: tour, owner row, people, an expense and a log entry in one push.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
create temp table up as select public.sync_push($$[
  {"t":"tours","base":null,"row":{"id":"t1","name":"Rangamati","start_date":"2026-01-01","end_date":null,"owner_member_id":"mo","updated_at":"u","deleted_at":null}},
  {"t":"members","base":null,"row":{"id":"mo","tour_id":"t1","name":"Nirob","is_pot_holder":false,"is_owner":true,"removed":false,"user_id":"00000000-0000-0000-0000-00000000000a","updated_at":"u","deleted_at":null}},
  {"t":"members","base":null,"row":{"id":"mt","tour_id":"t1","name":"Sagar","is_pot_holder":true,"is_owner":false,"removed":false,"user_id":"00000000-0000-0000-0000-00000000000b","updated_at":"u","deleted_at":null}},
  {"t":"members","base":null,"row":{"id":"mm","tour_id":"t1","name":"Ayon","is_pot_holder":false,"is_owner":false,"removed":false,"user_id":"00000000-0000-0000-0000-00000000000c","updated_at":"u","deleted_at":null}},
  {"t":"expenses","base":null,"row":{"id":"e1","tour_id":"t1","title":"Lunch","category":"Food","amount":10000,"payer_id":"mo","shares":{"mo":5000,"mm":5000},"personal_of":null,"date":"2026-01-02","status":"approved","updated_at":"u","deleted_at":null}},
  {"t":"activity","base":null,"row":{"id":"a1","tour_id":"t1","action":"create","entity_type":"expense","entity_id":"e1","old_value":null,"new_value":"{}","at":"u","personal_of":null}}
]$$::jsonb) r;
grant select on up to authenticated;
select is((select count(*) from up, jsonb_array_elements(r) x where (x ->> 'ok')::boolean), 6::bigint, 'a whole new trip uploads in one push');
select ok((select pg_temp.res(r, 'expenses', 'e1') -> 'row' ->> 'server_updated_at' from up) is not null, 'each accepted row comes back with its server version');
reset role;
select is((select created_by from public.expenses where id = 'e1'), '00000000-0000-0000-0000-00000000000a'::uuid, 'the server stamps who wrote it');
select is((select actor_user_id from public.activity where id = 'a1'), '00000000-0000-0000-0000-00000000000a'::uuid, 'and who wrote the log entry');

-- Edits: the version the phone started from decides, never the phone's clock.
create temp table v as select server_updated_at::text as e1 from public.expenses where id = 'e1';
grant select on v to authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select is(
  (select pg_temp.res(public.sync_push(jsonb_build_array(jsonb_build_object('t', 'expenses', 'base', (select e1 from v),
    'row', '{"id":"e1","tour_id":"t1","title":"Lunch at Kaptai","category":"Food","amount":10000,"payer_id":"mo","shares":{"mo":5000,"mm":5000},"personal_of":null,"date":"2026-01-02","status":"approved","updated_at":"1999-01-01","deleted_at":null}'::jsonb))), 'expenses', 'e1') ->> 'ok'),
  'true', 'an edit based on the current server version is applied, whatever the phone clock says');
reset role;
select is((select title from public.expenses where id = 'e1'), 'Lunch at Kaptai', 'the edit is stored');

-- Someone else changed it since this phone last saw it: refused, and the server copy comes back.
update public.expenses set title = 'Lunch (treasurer)', updated_by = '00000000-0000-0000-0000-00000000000b' where id = 'e1';
alter table public.expenses disable trigger stamp;
update public.expenses set updated_by = '00000000-0000-0000-0000-00000000000b' where id = 'e1';
alter table public.expenses enable trigger stamp;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
create temp table stale as select pg_temp.res(public.sync_push($$[
  {"t":"expenses","base":"2000-01-01T00:00:00+00","row":{"id":"e1","tour_id":"t1","title":"Old edit","category":"Food","amount":10000,"payer_id":"mo","shares":{"mo":5000,"mm":5000},"personal_of":null,"date":"2026-01-02","status":"approved","updated_at":"2099-01-01","deleted_at":null}}
]$$::jsonb), 'expenses', 'e1') x;
select is((select x ->> 'ok' from stale), 'false', 'an edit based on an old version is refused when another account changed the row since');
select is((select x -> 'row' ->> 'title' from stale), 'Lunch (treasurer)', 'the refusal returns the server copy for the phone to keep');
reset role;
select is((select title from public.expenses where id = 'e1'), 'Lunch (treasurer)', 'the newer edit by the other account stays');

-- Only this account changed it since: newest edit wins.
alter table public.expenses disable trigger stamp;
update public.expenses set updated_by = '00000000-0000-0000-0000-00000000000a' where id = 'e1';
alter table public.expenses enable trigger stamp;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select is(
  (select pg_temp.res(public.sync_push($$[
    {"t":"expenses","base":"2000-01-01T00:00:00+00","row":{"id":"e1","tour_id":"t1","title":"Second phone edit","category":"Food","amount":10000,"payer_id":"mo","shares":{"mo":5000,"mm":5000},"personal_of":null,"date":"2026-01-02","status":"approved","updated_at":"u","deleted_at":null}}
  ]$$::jsonb), 'expenses', 'e1') ->> 'ok'),
  'true', 'an older base is fine when no other account changed the row since');
-- A delete is an edit like any other, and it sticks.
select is(
  (select pg_temp.res(public.sync_push(jsonb_build_array(jsonb_build_object('t', 'expenses', 'base', (select server_updated_at::text from public.expenses where id = 'e1'),
    'row', '{"id":"e1","tour_id":"t1","title":"Second phone edit","category":"Food","amount":10000,"payer_id":"mo","shares":{"mo":5000,"mm":5000},"personal_of":null,"date":"2026-01-02","status":"approved","updated_at":"u","deleted_at":"2026-01-03"}'::jsonb))), 'expenses', 'e1') ->> 'ok'),
  'true', 'a delete is pushed as a mark');
reset role;
select is((select deleted_at from public.expenses where id = 'e1'), '2026-01-03', 'the deleted mark is stored, so the expense cannot come back');

-- A member: waiting entries only, own personal money, nobody else's rows.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
create temp table mem as select public.sync_push($$[
  {"t":"expenses","base":null,"row":{"id":"x1","tour_id":"t1","title":"Boat","category":"Transport","amount":4000,"payer_id":"mm","shares":{"mm":4000},"personal_of":null,"date":"2026-01-03","status":"approved","updated_at":"u","deleted_at":null}},
  {"t":"expenses","base":null,"row":{"id":"x2","tour_id":"t1","title":"Boat","category":"Transport","amount":4000,"payer_id":"mm","shares":{"mm":4000},"personal_of":null,"date":"2026-01-03","status":"waiting","updated_at":"u","deleted_at":null}},
  {"t":"expenses","base":null,"row":{"id":"p1","tour_id":"t1","title":"Chips","category":"Food","amount":300,"payer_id":"mm","shares":{},"personal_of":"mm","date":"2026-01-03","status":"approved","updated_at":"u","deleted_at":null}},
  {"t":"personal_funds","base":null,"row":{"member_id":"mm","tour_id":"t1","amount":500000,"updated_at":"u"}},
  {"t":"personal_funds","base":null,"row":{"member_id":"mt","tour_id":"t1","amount":1,"updated_at":"u"}},
  {"t":"members","base":null,"row":{"id":"m9","tour_id":"t1","name":"Rafi","is_pot_holder":false,"is_owner":false,"removed":false,"user_id":null,"updated_at":"u","deleted_at":null}},
  {"t":"activity","base":null,"row":{"id":"a2","tour_id":"t1","action":"create","entity_type":"expense","entity_id":"p1","old_value":null,"new_value":"{}","at":"u","personal_of":"mm"}},
  {"t":"activity","base":null,"row":{"id":"a2","tour_id":"t1","action":"create","entity_type":"expense","entity_id":"p1","old_value":null,"new_value":"{}","at":"u","personal_of":"mm"}}
]$$::jsonb) r;
grant select on mem to authenticated;
select is((select pg_temp.res(r, 'expenses', 'x1') ->> 'ok' from mem), 'false', 'a member cannot push an approved tour expense');
select is((select pg_temp.res(r, 'expenses', 'x2') ->> 'ok' from mem), 'true', 'a member can push a waiting one');
select is((select pg_temp.res(r, 'expenses', 'p1') ->> 'ok' from mem), 'true', 'a member can push their own personal expense');
select is((select pg_temp.res(r, 'personal_funds', 'mm') ->> 'ok' from mem), 'true', 'a member sets their own personal money');
select is((select pg_temp.res(r, 'personal_funds', 'mt') ->> 'ok' from mem), 'false', 'but not someone else''s');
select is((select pg_temp.res(r, 'members', 'm9') ->> 'ok' from mem), 'false', 'a member cannot add people');
select is((select count(*) from mem, jsonb_array_elements(r) x where x ->> 't' = 'activity' and (x ->> 'ok')::boolean), 2::bigint, 'a log entry pushed twice is fine');
-- Someone else's expense, even with the right version: row security refuses it.
select is(
  (select pg_temp.res(public.sync_push(jsonb_build_array(jsonb_build_object('t', 'expenses', 'base', (select server_updated_at::text from public.expenses where id = 'e1'),
    'row', '{"id":"e1","tour_id":"t1","title":"Hacked","category":"Food","amount":1,"payer_id":"mo","shares":{"mo":1},"personal_of":null,"date":"2026-01-02","status":"waiting","updated_at":"u","deleted_at":null}'::jsonb))), 'expenses', 'e1') ->> 'ok'),
  'false', 'a member cannot overwrite an expense someone else added');
reset role;
select is((select count(*) from public.activity where id = 'a2'), 1::bigint, 'the log entry is stored once');
select is((select count(*) from public.expenses where id = 'x1'), 0::bigint, 'the refused expense was not stored');
select is((select title from public.expenses where id = 'e1'), 'Second phone edit', 'nor the refused edit');

-- The link between a person and an account is never changed by a push.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.sync_push(jsonb_build_array(jsonb_build_object('t', 'members', 'base', (select server_updated_at::text from public.members where id = 'mm'),
  'row', '{"id":"mm","tour_id":"t1","name":"Ayon vai","is_pot_holder":false,"is_owner":false,"removed":false,"user_id":"00000000-0000-0000-0000-00000000000d","updated_at":"u","deleted_at":null}'::jsonb)));
reset role;
select is((select name || ' ' || user_id from public.members where id = 'mm'), 'Ayon vai 00000000-0000-0000-0000-00000000000c', 'a pushed edit renames the person but keeps their account');

-- Pull: my tours only, private money stays private, the cursor skips what the phone already has.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
create temp table pull_t as select public.sync_pull('{}'::jsonb) p;
grant select on pull_t to authenticated;
select is((select jsonb_array_length(p -> 'expenses') from pull_t), 3, 'a treasurer pulls every expense, deleted ones as marks, personal ones included');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
select is((select jsonb_array_length(p -> 'tours') + jsonb_array_length(p -> 'expenses') from (select public.sync_pull('{}'::jsonb) p) s), 0, 'an outsider pulls nothing');
reset role;
insert into public.members (id, tour_id, name, is_pot_holder, is_owner, removed, user_id, updated_at) values ('mz', 't1', 'Zed', false, false, false, null, 'u');
update public.members set user_id = '00000000-0000-0000-0000-00000000000d' where id = 'mz';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
create temp table pull_d as select public.sync_pull('{}'::jsonb) p;
grant select on pull_d to authenticated;
select is((select array_agg(x ->> 'id' order by x ->> 'id') from pull_d, jsonb_array_elements(p -> 'expenses') x), array['e1', 'x2'], 'another member never pulls someone else''s personal expense');
select is((select count(*) from pull_d, jsonb_array_elements(p -> 'activity') x where x ->> 'id' = 'a2'), 0::bigint, 'nor the log entry about it');
reset role;
alter table public.expenses disable trigger stamp;
update public.expenses set server_updated_at = '2026-01-01' where id <> 'x2';
alter table public.expenses enable trigger stamp;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
select is(
  (select array_agg(x ->> 'id') from (select public.sync_pull('{"t1":"2026-06-01T00:00:00+00"}'::jsonb) p) s, jsonb_array_elements(p -> 'expenses') x),
  array['x2'], 'with a cursor, only rows the server changed after it come down');
reset role;

select * from finish();
rollback;
