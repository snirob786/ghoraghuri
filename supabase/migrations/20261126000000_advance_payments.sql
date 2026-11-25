-- Advance payments: an expense can be paid in parts (an advance now, the balance later, several payers).
-- payments is a list of {payerId, amount, date, kind}. NULL on older rows: they count as paid in full by payer_id.
alter table public.expenses add column payments jsonb;

-- Any member who can write an expense can write this column, so the server checks its shape: a list of
-- {payerId, amount, date, kind} with whole amounts above zero, a known kind, and a total no more than the cost.
create function public.payments_ok(p jsonb, cost bigint) returns boolean
language sql immutable as $$
  select p is null or (
    jsonb_typeof(p) = 'array'
    and not exists (
      select 1 from jsonb_array_elements(p) e
      -- A missing key makes a test NULL, and NULL would let the entry through, so every test is NULL-safe.
      where jsonb_typeof(e) is distinct from 'object'
        or jsonb_typeof(e -> 'payerId') is distinct from 'string'
        or jsonb_typeof(e -> 'date') is distinct from 'string'
        or jsonb_typeof(e -> 'amount') is distinct from 'number'
        or coalesce((e ->> 'amount') !~ '^[0-9]+$', true)
        or coalesce((e ->> 'amount')::bigint <= 0, true)
        or (e ->> 'kind') is null
        or (e ->> 'kind') not in ('advance', 'balance', 'full'))
    and coalesce((select sum((e ->> 'amount')::bigint) from jsonb_array_elements(p) e), 0) <= cost
  )
$$;
alter table public.expenses add constraint expenses_payments_ok check (public.payments_ok(payments, amount));

-- Phones may write the new column.
create or replace function public.sync_columns(t text, inserting boolean) returns text[]
language sql immutable as $$
  select case t
    when 'tours' then array['name', 'start_date', 'end_date', 'owner_member_id', 'updated_at', 'deleted_at']
    when 'members' then array['name', 'is_pot_holder', 'is_owner', 'removed', 'updated_at', 'deleted_at']
      || case when inserting then array['user_id'] else '{}' end
    when 'personal_funds' then array['amount', 'updated_at']
    when 'expenses' then array['title', 'category', 'amount', 'payer_id', 'shares', 'personal_of', 'payments', 'date', 'status', 'updated_at', 'deleted_at']
    when 'transfers' then array['from_id', 'to_id', 'amount', 'kind', 'date', 'note', 'status', 'updated_at', 'deleted_at']
    when 'activity' then array['action', 'entity_type', 'entity_id', 'old_value', 'new_value', 'at', 'personal_of']
  end
  || case when inserting then case t when 'tours' then array['id'] when 'personal_funds' then array['member_id', 'tour_id']
       else array['id', 'tour_id'] end else '{}' end
$$;

-- Merging two people also moves the payments the dropped person made (same function as before, plus one update).
create or replace function public.merge_members(p_keep text, p_drop text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  k public.members;
  d public.members;
  old_k public.members;
  at text := public.now_text();
begin
  select * into k from public.members where id = p_keep and not removed and deleted_at is null;
  select * into d from public.members where id = p_drop and not removed and deleted_at is null;
  if k.id is null or d.id is null or k.tour_id <> d.tour_id or k.id = d.id then raise exception 'Pick two people in the same tour.'; end if;
  if not public.is_owner(k.tour_id) then raise exception 'Only the tour owner can do this.'; end if;
  if d.is_owner then raise exception 'Keep the owner and merge the other person into them.'; end if;
  if k.user_id is not null and d.user_id is not null and k.user_id <> d.user_id then
    raise exception 'These two are different accounts.';
  end if;
  old_k := k;

  update public.transfers set deleted_at = at, updated_at = at
  where tour_id = k.tour_id and deleted_at is null and ((from_id = p_drop and to_id = p_keep) or (from_id = p_keep and to_id = p_drop));
  update public.transfers set from_id = p_keep, updated_at = at where tour_id = k.tour_id and from_id = p_drop;
  update public.transfers set to_id = p_keep, updated_at = at where tour_id = k.tour_id and to_id = p_drop;
  update public.expenses set payer_id = p_keep, updated_at = at where tour_id = k.tour_id and payer_id = p_drop;
  update public.expenses set personal_of = p_keep, updated_at = at where tour_id = k.tour_id and personal_of = p_drop;
  -- Advance payments are a list of {payerId, amount, date, kind}: whatever the dropped person paid is now the kept person's.
  update public.expenses
  set payments = (select jsonb_agg(case when t.p ->> 'payerId' = p_drop then jsonb_set(t.p, '{payerId}', to_jsonb(p_keep)) else t.p end order by t.n)
                  from jsonb_array_elements(payments) with ordinality as t(p, n)),
      updated_at = at
  where tour_id = k.tour_id and jsonb_typeof(payments) = 'array'
    and exists (select 1 from jsonb_array_elements(payments) p where p ->> 'payerId' = p_drop);
  update public.expenses
  set shares = (shares - p_drop) || jsonb_build_object(p_keep, coalesce((shares ->> p_keep)::bigint, 0) + (shares ->> p_drop)::bigint),
      updated_at = at
  where tour_id = k.tour_id and shares ? p_drop;

  insert into public.personal_funds (member_id, tour_id, amount, updated_at)
  select p_keep, k.tour_id, amount, at from public.personal_funds where member_id = p_drop
  on conflict (member_id) do update set amount = public.personal_funds.amount + excluded.amount, updated_at = at;
  update public.personal_funds set amount = 0, updated_at = at where member_id = p_drop;

  update public.members set user_id = null, deleted_at = at, merged_into = p_keep, updated_at = at where id = p_drop;
  update public.members set user_id = coalesce(k.user_id, d.user_id), is_pot_holder = k.is_pot_holder or d.is_pot_holder, updated_at = at
  where id = p_keep returning * into k;

  perform public.log_member(k.tour_id, 'edit', p_keep, public.member_snapshot(old_k), public.member_snapshot(k));
  perform public.log_member(k.tour_id, 'delete', p_drop, public.member_snapshot(d), null);
end $$;
