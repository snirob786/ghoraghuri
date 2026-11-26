-- "See what you owe" also needs who paid which part of an expense (advance payments), or a part-paid expense would
-- count as paid in full by payer_id and the page would disagree with the phone. Same function, plus 'payments';
-- the invited person also sees the title of an expense they paid part of. Grants are unchanged by create or replace.
create or replace function public.invite_view(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  inv public.invites;
  t public.tours;
  who public.members;
  trip jsonb;
begin
  select * into inv from public.invites where token = p_token and revoked_at is null;
  if not found then return null; end if;
  select * into t from public.tours where id = inv.tour_id and deleted_at is null;
  if not found then return null; end if;
  trip := jsonb_build_object('name', t.name, 'start_date', t.start_date, 'end_date', t.end_date);

  if inv.member_id is null then
    return jsonb_build_object('kind', 'general', 'tour', trip, 'unlinked', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name) order by m.name)
      from public.members m
      where m.tour_id = t.id and m.user_id is null and not m.removed and m.deleted_at is null), '[]'::jsonb));
  end if;

  select * into who from public.members where id = inv.member_id and deleted_at is null;
  if not found then return null; end if;

  return jsonb_build_object(
    'kind', 'personal',
    'tour', trip,
    'member_id', who.id,
    'linked', who.user_id is not null,
    'members', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'is_owner', m.is_owner,
        'is_pot_holder', m.is_pot_holder, 'removed', m.removed) order by m.name)
      from public.members m where m.tour_id = t.id and m.deleted_at is null), '[]'::jsonb),
    'expenses', coalesce((
      select jsonb_agg(jsonb_build_object('id', e.id,
        'title', case when e.payer_id = who.id or e.shares ? who.id
          or exists (select 1 from jsonb_array_elements(e.payments) p where p ->> 'payerId' = who.id) then e.title end,
        'category', e.category, 'amount', e.amount, 'payer_id', e.payer_id, 'shares', e.shares, 'payments', e.payments, 'date', e.date)
        order by e.date, e.id)
      from public.expenses e
      where e.tour_id = t.id and e.deleted_at is null and e.status = 'approved' and e.personal_of is null), '[]'::jsonb),
    'transfers', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'from_id', x.from_id, 'to_id', x.to_id, 'amount', x.amount,
        'kind', x.kind, 'date', x.date) order by x.date, x.id)
      from public.transfers x
      where x.tour_id = t.id and x.deleted_at is null and x.status = 'approved' and x.from_id <> x.to_id), '[]'::jsonb));
end $$;
