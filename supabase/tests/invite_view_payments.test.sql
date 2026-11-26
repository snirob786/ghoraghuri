-- "See what you owe" for an expense paid in parts. Run with: supabase test db
begin;
select plan(3);

insert into public.tours (id, name, start_date, owner_member_id, updated_at) values ('t1', 'Rangamati', '2026-01-01', 'mo', 'u');
insert into public.members (id, tour_id, name, is_pot_holder, is_owner, removed, updated_at) values
  ('mo', 't1', 'Nirob', true, true, false, 'u'),
  ('ma', 't1', 'Ayon', false, false, false, 'u'),
  ('mb', 't1', 'Dip', false, false, false, 'u');
insert into public.expenses (id, tour_id, title, category, amount, payer_id, shares, payments, date, updated_at) values
  ('e1', 't1', 'Boat', 'Transport', 9000, 'mo', '{"mo":4500,"mb":4500}',
   '[{"payerId":"ma","amount":4000,"date":"2026-01-01","kind":"advance"},{"payerId":"mo","amount":5000,"date":"2026-01-03","kind":"balance"}]', '2026-01-02', 'u'),
  ('e2', 't1', 'Tea', 'Food', 500, 'mo', '{"mo":500}', null, '2026-01-02', 'u');
insert into public.invites (token, tour_id, member_id) values ('ayon-token-0123456789abcdef', 't1', 'ma');

set local role anon;
select is(
  (select e -> 'payments' from jsonb_array_elements(public.invite_view('ayon-token-0123456789abcdef') -> 'expenses') e where e ->> 'id' = 'e1'),
  '[{"payerId":"ma","amount":4000,"date":"2026-01-01","kind":"advance"},{"payerId":"mo","amount":5000,"date":"2026-01-03","kind":"balance"}]'::jsonb,
  'who paid which part is shown, so the figures match the phone');
select is(
  (select e ->> 'title' from jsonb_array_elements(public.invite_view('ayon-token-0123456789abcdef') -> 'expenses') e where e ->> 'id' = 'e1'),
  'Boat', 'Ayon sees the title of an expense he paid an advance on');
select is(
  (select e -> 'payments' from jsonb_array_elements(public.invite_view('ayon-token-0123456789abcdef') -> 'expenses') e where e ->> 'id' = 'e2'),
  'null'::jsonb, 'an expense paid in full by its payer has no parts');
reset role;

select * from finish();
rollback;
