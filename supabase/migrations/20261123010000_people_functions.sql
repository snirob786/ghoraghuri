-- Joining by invite link, owner approval, user search and merging two rows of one person (design §7-§9).
-- These run as security definer because they cross row rules on purpose; each checks the caller itself.

-- Invite tokens are made on the phone; refuse anything short enough to guess (128-bit random is 22+ characters).
alter table public.invites add constraint invites_token_long check (length(token) >= 22);

create function public.now_text() returns text
language sql stable as $$ select to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') $$;

-- The phone's shape of a member, so log entries written here read like the phone's own.
create function public.member_snapshot(m public.members) returns text
language sql stable as $$
  select json_build_object('id', m.id, 'tourId', m.tour_id, 'name', m.name, 'isPotHolder', m.is_pot_holder,
    'isOwner', m.is_owner, 'removed', m.removed, 'personalFund', 0, 'updatedAt', m.updated_at)::text
$$;

create function public.log_member(t text, action text, member_id text, old_value text, new_value text) returns void
language sql security definer set search_path = '' as $$
  insert into public.activity (id, tour_id, action, entity_type, entity_id, old_value, new_value, at)
  values (gen_random_uuid()::text, t, action, 'member', member_id, old_value, new_value, public.now_text())
$$;

create function public.in_tour(t text, who uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members where tour_id = t and user_id = who and not removed and deleted_at is null)
$$;

-- Returns 'joined' (added as a new person), 'claimed' (waiting for the owner to approve a name) or 'already'.
create function public.join_tour(p_token text, p_member text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare
  inv public.invites;
  me uuid := auth.uid();
  target text;
  added public.members;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  select * into inv from public.invites where token = p_token and revoked_at is null;
  if not found then raise exception 'This invite link is no longer valid.'; end if;
  if public.in_tour(inv.tour_id, me) then
    if p_member is not null then raise exception 'You are already in this tour.'; end if;
    return 'already';
  end if;

  target := coalesce(inv.member_id, p_member);
  if target is null then
    insert into public.members (id, tour_id, name, is_pot_holder, is_owner, removed, user_id, updated_at)
    select gen_random_uuid()::text, inv.tour_id,
           coalesce(nullif(trim(p.display_name), ''), p.username, split_part(p.email, '@', 1), 'New person'),
           false, false, false, me, public.now_text()
    from public.profiles p where p.id = me
    returning * into added;
    perform public.log_member(inv.tour_id, 'create', added.id, null, public.member_snapshot(added));
    return 'joined';
  end if;

  if not exists (select 1 from public.members where id = target and tour_id = inv.tour_id
                 and user_id is null and not removed and deleted_at is null) then
    raise exception 'That name is already taken or no longer in the tour.';
  end if;
  insert into public.claims (tour_id, member_id, user_id)
  select inv.tour_id, target, me
  where not exists (select 1 from public.claims where member_id = target and user_id = me and status = 'pending');
  return 'claimed';
end $$;

-- The owner approves (links the name to the account) or rejects a claim.
create function public.approve_claim(p_claim uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.claims;
  old_m public.members;
  new_m public.members;
begin
  select * into c from public.claims where id = p_claim;
  if not found or not public.is_owner(c.tour_id) then raise exception 'Only the tour owner can do this.'; end if;
  if c.status <> 'pending' then raise exception 'This request was already handled.'; end if;
  if p_approve then
    if public.in_tour(c.tour_id, c.user_id) then
      raise exception 'They are already in this tour. Merge the two instead.';
    end if;
    select * into old_m from public.members where id = c.member_id and user_id is null and not removed and deleted_at is null;
    if not found then raise exception 'That name is already linked or no longer in the tour.'; end if;
    update public.members set user_id = c.user_id, updated_at = public.now_text() where id = c.member_id returning * into new_m;
    perform public.log_member(c.tour_id, 'edit', c.member_id, public.member_snapshot(old_m), public.member_snapshot(new_m));
  end if;
  update public.claims set status = case when p_approve then 'approved' else 'rejected' end where id = p_claim;
end $$;

-- Find people to add: username from the start, name anywhere, email or phone only in full and only if allowed.
-- Never returns email or phone.
create function public.search_profiles(q text)
returns table (id uuid, username text, display_name text, avatar_url text)
language sql stable security definer set search_path = '' as $$
  with term as (select trim(q) as t, replace(replace(replace(trim(q), '\', '\\'), '%', '\%'), '_', '\_') as e)
  select p.id, p.username, p.display_name, p.avatar_url
  from public.profiles p, term
  where auth.uid() is not null and length(term.t) >= 2
    and (p.username ilike term.e || '%'
         or p.display_name ilike '%' || term.e || '%'
         or (p.findable_by_email and lower(p.email) = lower(term.t))
         or (p.findable_by_phone and p.phone = term.t))
  order by p.username nulls last, p.display_name
  limit 20
$$;

-- Two rows that are one person become one (owner only). Every reference moves to the kept row, so every other
-- balance is unchanged and the kept balance is the two added together. Money between the two of them is deleted.
create function public.merge_members(p_keep text, p_drop text) returns void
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

revoke execute on function public.join_tour(text, text), public.approve_claim(uuid, boolean), public.search_profiles(text),
  public.merge_members(text, text), public.log_member(text, text, text, text, text), public.in_tour(text, uuid) from public, anon;
grant execute on function public.join_tour(text, text), public.approve_claim(uuid, boolean), public.search_profiles(text),
  public.merge_members(text, text) to authenticated;
revoke execute on function public.log_member(text, text, text, text, text), public.in_tour(text, uuid) from authenticated;
