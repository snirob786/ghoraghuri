-- Shared trips, release 1: cloud copy of the phone's tables plus profiles, invites and claims.
-- Design: docs/superpowers/specs/2026-11-23-shared-trips-design.md §6-§10.
-- Ids are the phone's UUID strings (text). Money is integer paisa (bigint). Client times stay text, as on the phone;
-- server_updated_at is the server's clock, used by sync to pull changes.

-- ---------- profiles ----------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text unique,
  display_name text,
  email text,
  phone text,
  avatar_url text,
  findable_by_email boolean not null default true,
  findable_by_phone boolean not null default true,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, display_name, avatar_url)
  values (new.id, new.email, new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'avatar_url');
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- ---------- trip tables ----------
create table public.tours (
  id text primary key,
  name text not null,
  start_date text not null,
  end_date text,
  owner_member_id text not null,
  created_by uuid references auth.users (id),
  updated_by uuid references auth.users (id),
  updated_at text not null,
  deleted_at text,
  server_updated_at timestamptz not null default now()
);

create table public.members (
  id text primary key,
  tour_id text not null references public.tours (id),
  name text not null,
  is_pot_holder boolean not null,
  is_owner boolean not null,
  removed boolean not null,
  user_id uuid references auth.users (id),
  merged_into text,
  created_by uuid references auth.users (id),
  updated_by uuid references auth.users (id),
  updated_at text not null,
  deleted_at text,
  server_updated_at timestamptz not null default now()
);
create index members_tour on public.members (tour_id);
create index members_user on public.members (user_id);
-- One person per trip: an account is linked to at most one live row of a tour.
create unique index members_one_account_per_tour on public.members (tour_id, user_id) where user_id is not null and not removed and deleted_at is null;

-- Personal budget lives apart from members so only that person, the owner, treasurers and the admin can read it.
create table public.personal_funds (
  member_id text primary key references public.members (id),
  tour_id text not null references public.tours (id),
  amount bigint not null default 0,
  updated_by uuid references auth.users (id),
  updated_at text not null,
  server_updated_at timestamptz not null default now()
);

create table public.expenses (
  id text primary key,
  tour_id text not null references public.tours (id),
  title text not null,
  category text not null,
  amount bigint not null,
  payer_id text,
  shares jsonb not null,
  personal_of text,
  date text not null,
  status text not null default 'approved' check (status in ('approved', 'waiting')),
  created_by uuid references auth.users (id),
  updated_by uuid references auth.users (id),
  updated_at text not null,
  deleted_at text,
  server_updated_at timestamptz not null default now()
);
create index expenses_tour on public.expenses (tour_id, server_updated_at);

create table public.transfers (
  id text primary key,
  tour_id text not null references public.tours (id),
  from_id text not null,
  to_id text not null,
  amount bigint not null,
  kind text not null check (kind in ('contribution', 'payment')),
  date text not null,
  note text not null,
  status text not null default 'approved' check (status in ('approved', 'waiting')),
  created_by uuid references auth.users (id),
  updated_by uuid references auth.users (id),
  updated_at text not null,
  deleted_at text,
  server_updated_at timestamptz not null default now()
);
create index transfers_tour on public.transfers (tour_id, server_updated_at);

-- Append-only. personal_of is set by the phone for entries about someone's personal money, so they stay private.
create table public.activity (
  id text primary key,
  tour_id text not null references public.tours (id),
  action text not null,
  entity_type text not null,
  entity_id text not null,
  old_value text,
  new_value text,
  at text not null,
  personal_of text,
  actor_user_id uuid references auth.users (id),
  server_updated_at timestamptz not null default now()
);
create index activity_tour on public.activity (tour_id, server_updated_at);

create table public.invites (
  token text primary key,
  tour_id text not null references public.tours (id),
  member_id text references public.members (id),
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);

create table public.claims (
  id uuid primary key default gen_random_uuid(),
  tour_id text not null references public.tours (id),
  member_id text not null references public.members (id),
  user_id uuid not null references auth.users (id),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now()
);

-- ---------- who is who (security definer so policies can read members without recursion) ----------
create function public.my_member(t text) returns text
language sql stable security definer set search_path = '' as $$
  select id from public.members
  where tour_id = t and user_id = auth.uid() and not removed and deleted_at is null limit 1
$$;
create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select is_admin from public.profiles where id = auth.uid()), false)
$$;
create function public.is_owner(t text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members where tour_id = t and user_id = auth.uid() and is_owner and not removed and deleted_at is null)
$$;
create function public.is_treasurer(t text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members where tour_id = t and user_id = auth.uid() and is_pot_holder and not removed and deleted_at is null)
$$;
-- True until the first person is added; only then may the creator add themselves as owner.
create function public.tour_is_empty(t text) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.members where tour_id = t)
$$;
-- Owner or treasurer: sees all personal money, never needs approval, approves others.
create function public.runs_money(t text) returns boolean
language sql stable as $$ select public.is_owner(t) or public.is_treasurer(t) $$;
create function public.can_see(t text) returns boolean
language sql stable as $$ select public.my_member(t) is not null or public.is_admin() $$;
create function public.sees_personal(t text, person text) returns boolean
language sql stable as $$ select person is null or person = public.my_member(t) or public.runs_money(t) or public.is_admin() $$;

-- ---------- server stamps: author and server time, never trusted from the phone ----------
create function public.stamp_write() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' and auth.uid() is not null then
    if tg_table_name = 'activity' then new.actor_user_id := auth.uid();
    elsif tg_table_name in ('invites') then new.created_by := auth.uid();
    elsif tg_table_name <> 'personal_funds' then new.created_by := auth.uid(); end if;
  end if;
  -- Who created a row never changes.
  if tg_op = 'UPDATE' and tg_table_name in ('tours', 'members', 'expenses', 'transfers', 'invites') then new.created_by := old.created_by; end if;
  if tg_table_name not in ('activity', 'invites', 'claims') then
    if auth.uid() is not null then new.updated_by := auth.uid(); end if;
    new.server_updated_at := now();
  end if;
  return new;
end $$;
do $$
declare t text;
begin
  foreach t in array array['tours', 'members', 'personal_funds', 'expenses', 'transfers', 'activity', 'invites'] loop
    execute format('create trigger stamp before insert or update on public.%I for each row execute function public.stamp_write()', t);
  end loop;
end $$;

-- A row never moves to another tour: the rules for the new tour would not have been checked against the old one.
create function public.keep_tour() returns trigger
language plpgsql as $$
begin
  if new.tour_id is distinct from old.tour_id then
    raise exception 'A row cannot move to another tour' using errcode = '42501';
  end if;
  return new;
end $$;
do $$
declare t text;
begin
  foreach t in array array['members', 'personal_funds', 'expenses', 'transfers'] loop
    execute format('create trigger keep_tour before update on public.%I for each row execute function public.keep_tour()', t);
  end loop;
end $$;

-- ---------- row security ----------
alter table public.profiles enable row level security;
alter table public.tours enable row level security;
alter table public.members enable row level security;
alter table public.personal_funds enable row level security;
alter table public.expenses enable row level security;
alter table public.transfers enable row level security;
alter table public.activity enable row level security;
alter table public.invites enable row level security;
alter table public.claims enable row level security;

-- Profiles: your own row only. Search and member names go through functions that return safe fields (chunk 9).
create policy profiles_own on public.profiles for select to authenticated using (id = auth.uid());
create policy profiles_edit_own on public.profiles for update to authenticated using (id = auth.uid());
revoke update on public.profiles from authenticated, anon;
grant update (username, display_name, phone, avatar_url, findable_by_email, findable_by_phone) on public.profiles to authenticated;

-- Tours: seen by members and the admin. Created by anyone signed in; edited and deleted (deleted_at) by the owner.
create policy tours_read on public.tours for select to authenticated using (public.can_see(id) or (created_by = auth.uid() and public.tour_is_empty(id)));
create policy tours_create on public.tours for insert to authenticated with check (true);
create policy tours_edit on public.tours for update to authenticated using (public.is_owner(id));

-- Members: the owner manages people. The creator adds themselves as owner when a tour is first uploaded.
create policy members_read on public.members for select to authenticated using (public.can_see(tour_id));
create policy members_add on public.members for insert to authenticated with check (
  public.is_owner(tour_id)
  or (is_owner and user_id = auth.uid() and public.tour_is_empty(tour_id)
      and exists (select 1 from public.tours where id = tour_id and created_by = auth.uid()))
);
create policy members_edit on public.members for update to authenticated using (public.is_owner(tour_id));

-- Personal budget: that person, the owner, treasurers and the admin see it; the person and the owner change it.
create policy funds_read on public.personal_funds for select to authenticated using (public.can_see(tour_id) and public.sees_personal(tour_id, member_id));
create policy funds_add on public.personal_funds for insert to authenticated with check (public.is_owner(tour_id) or member_id = public.my_member(tour_id));
create policy funds_edit on public.personal_funds for update to authenticated using (public.is_owner(tour_id) or member_id = public.my_member(tour_id));

-- Expenses and money entries (design §6, rule (b) and treasurer approval):
--   owner or treasurer: add and edit anything, approved or not;
--   member: add or edit their own entries; a tour entry must be waiting; a personal expense must be their own.
create policy expenses_read on public.expenses for select to authenticated using (public.can_see(tour_id) and public.sees_personal(tour_id, personal_of));
create policy expenses_add on public.expenses for insert to authenticated with check (
  public.runs_money(tour_id)
  or (public.my_member(tour_id) is not null
      and (status = 'waiting' and personal_of is null or personal_of = public.my_member(tour_id)))
);
create policy expenses_edit on public.expenses for update to authenticated
  using (public.runs_money(tour_id) or (created_by = auth.uid() and public.my_member(tour_id) is not null))
  with check (
    public.runs_money(tour_id)
    or (created_by = auth.uid() and public.my_member(tour_id) is not null and (status = 'waiting' and personal_of is null or personal_of = public.my_member(tour_id)))
  );

create policy transfers_read on public.transfers for select to authenticated using (
  public.can_see(tour_id) and (from_id <> to_id or public.sees_personal(tour_id, from_id))
);
create policy transfers_add on public.transfers for insert to authenticated with check (
  public.runs_money(tour_id)
  or (public.my_member(tour_id) is not null and (status = 'waiting' or from_id = to_id and from_id = public.my_member(tour_id)))
);
create policy transfers_edit on public.transfers for update to authenticated
  using (public.runs_money(tour_id) or (created_by = auth.uid() and public.my_member(tour_id) is not null))
  with check (public.runs_money(tour_id) or (created_by = auth.uid() and public.my_member(tour_id) is not null and (status = 'waiting' or from_id = to_id and from_id = public.my_member(tour_id))));

-- Activity: append-only, written by members, private when it is about personal money.
create policy activity_read on public.activity for select to authenticated using (public.can_see(tour_id) and public.sees_personal(tour_id, personal_of));
create policy activity_add on public.activity for insert to authenticated with check (public.my_member(tour_id) is not null);

-- Invites and claims: the owner manages them. Joining and approving go through functions in chunk 8.
create policy invites_owner on public.invites for all to authenticated using (public.is_owner(tour_id)) with check (public.is_owner(tour_id));
create policy claims_read on public.claims for select to authenticated using (user_id = auth.uid() or public.is_owner(tour_id));
