-- What the web's /j/<token> page may show without signing in (design §8), and who is asking for a name (§7).
-- Security definer because a visitor has no row access; each function returns only the fields its page needs.

-- A general link: the trip name and the names nobody has linked yet ("Which one is you?").
-- A personal link ("See what you owe"): the people (names and roles only), approved shared expenses and
-- payments between two people. Never personal money, waiting or deleted entries, or anyone's account.
-- Expense titles are given only for expenses the invited person paid or shares; the rest show only amounts.
-- The figures are computed in the web app with src/money, the same code as the phone.
-- Returns null for an unknown or revoked link, a deleted trip, or a person who was merged away.
create function public.invite_view(p_token text) returns jsonb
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
        'title', case when e.payer_id = who.id or e.shares ? who.id then e.title end,
        'category', e.category, 'amount', e.amount, 'payer_id', e.payer_id, 'shares', e.shares, 'date', e.date)
        order by e.date, e.id)
      from public.expenses e
      where e.tour_id = t.id and e.deleted_at is null and e.status = 'approved' and e.personal_of is null), '[]'::jsonb),
    'transfers', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'from_id', x.from_id, 'to_id', x.to_id, 'amount', x.amount,
        'kind', x.kind, 'date', x.date) order by x.date, x.id)
      from public.transfers x
      where x.tour_id = t.id and x.deleted_at is null and x.status = 'approved' and x.from_id <> x.to_id), '[]'::jsonb));
end $$;

-- The owner's list of people asking to be a name, with the account's username and name (profiles are otherwise
-- private). Nobody else gets any rows. Never returns email or phone.
create function public.pending_claims(p_tour text)
returns table (id uuid, member_id text, username text, display_name text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.id, c.member_id, p.username, p.display_name, c.created_at
  from public.claims c join public.profiles p on p.id = c.user_id
  where c.tour_id = p_tour and c.status = 'pending' and public.is_owner(p_tour)
  order by c.created_at
$$;

revoke execute on function public.invite_view(text), public.pending_claims(text) from public;
grant execute on function public.invite_view(text) to anon, authenticated;
revoke execute on function public.pending_claims(text) from anon;
grant execute on function public.pending_claims(text) to authenticated;
