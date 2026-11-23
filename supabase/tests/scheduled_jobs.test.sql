-- Scheduled clean-up (design §13). Run with: supabase test db
begin;
select plan(7);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a', 'owner@x.test');
insert into public.tours (id, name, start_date, owner_member_id, updated_at, deleted_at) values
  ('old', 'Old', '2025-01-01', 'mo', 'u', '2025-01-01T00:00:00.000Z'),
  ('new', 'New', '2026-01-01', 'mn', 'u', null);
insert into public.members (id, tour_id, name, is_pot_holder, is_owner, removed, updated_at, deleted_at) values
  ('mo', 'old', 'A', false, true, false, 'u', '2025-01-01T00:00:00.000Z'),
  ('mn', 'new', 'B', false, true, false, 'u', null);
insert into public.expenses (id, tour_id, title, category, amount, payer_id, shares, date, updated_at, deleted_at) values
  ('e-old', 'new', 'Gone long ago', 'Food', 100, 'mn', '{}', '2026-01-01', 'u', '2025-01-01T00:00:00.000Z'),
  ('e-recent', 'new', 'Gone yesterday', 'Food', 100, 'mn', '{}', '2026-01-01', 'u', public.now_text()),
  ('e-live', 'new', 'Here', 'Food', 100, 'mn', '{}', '2026-01-01', 'u', null);
insert into public.activity (id, tour_id, action, entity_type, entity_id, at) values ('a-old', 'old', 'create', 'tour', 'old', 'u');
insert into public.claims (tour_id, member_id, user_id, created_at) values
  ('new', 'mn', '00000000-0000-0000-0000-00000000000a', now() - interval '40 days'),
  ('new', 'mn', '00000000-0000-0000-0000-00000000000a', now());

select public.clean_up();

select is((select array_agg(id order by id) from public.expenses), array['e-live', 'e-recent'], 'rows deleted over 180 days ago are removed, newer ones stay');
select is((select count(*) from public.tours where id = 'old'), 0::bigint, 'an old deleted tour is removed with everything in it');
select is((select count(*) from public.activity where tour_id = 'old'), 0::bigint, 'its log goes with it');
select is((select count(*) from public.tours where id = 'new'), 1::bigint, 'a live tour stays');
select is((select array_agg(status order by created_at) from public.claims), array['rejected', 'pending'], 'claims nobody answered for 30 days expire');
select is((select count(*) from cron.job where jobname = 'ghoraghuri-clean-up'), 1::bigint, 'the clean-up runs on a schedule');
select is(has_function_privilege('authenticated', 'public.clean_up()', 'execute'), false, 'nobody can run the clean-up from the app');

select * from finish();
rollback;
