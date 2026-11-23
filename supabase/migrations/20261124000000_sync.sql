-- Phone sync (design §10). Both functions run as the caller (security invoker), so every row goes through the
-- same row security as a direct write or read: these add the version check and batching, never new rights.

-- Columns a phone may write, per table. Server stamps (created_by, updated_by, server_updated_at, actor_user_id)
-- are set by triggers; members.user_id and merged_into are only set on insert or by the server functions.
create function public.sync_columns(t text, inserting boolean) returns text[]
language sql immutable as $$
  select case t
    when 'tours' then array['name', 'start_date', 'end_date', 'owner_member_id', 'updated_at', 'deleted_at']
    when 'members' then array['name', 'is_pot_holder', 'is_owner', 'removed', 'updated_at', 'deleted_at']
      || case when inserting then array['user_id'] else '{}' end
    when 'personal_funds' then array['amount', 'updated_at']
    when 'expenses' then array['title', 'category', 'amount', 'payer_id', 'shares', 'personal_of', 'date', 'status', 'updated_at', 'deleted_at']
    when 'transfers' then array['from_id', 'to_id', 'amount', 'kind', 'date', 'note', 'status', 'updated_at', 'deleted_at']
    when 'activity' then array['action', 'entity_type', 'entity_id', 'old_value', 'new_value', 'at', 'personal_of']
  end
  || case when inserting then case t when 'tours' then array['id'] when 'personal_funds' then array['member_id', 'tour_id']
       else array['id', 'tour_id'] end else '{}' end
$$;

-- p_rows: [{t: table, base: server_updated_at the phone last saw (null for a new row), row: {snake_case columns}}].
-- A row is applied when its base is still the server's version, or when it is older but the last change on the
-- server was made by this same account (newest edit wins per row). The phone's clock never decides.
-- Returns one result per row: {t, id, ok, row: the server copy after the push (null if the caller cannot see it)}.
create function public.sync_push(p_rows jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  item jsonb;
  t text;
  r jsonb;
  key_col text;
  id text;
  cur record;
  n int;
  ok boolean;
  err text;
  cols text[];
  copy jsonb;
  out jsonb := '[]';
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  for item in select * from jsonb_array_elements(p_rows) loop
    t := item ->> 't';
    r := item -> 'row';
    if t not in ('tours', 'members', 'personal_funds', 'expenses', 'transfers', 'activity') then
      raise exception 'Unknown table %', t;
    end if;
    key_col := case when t = 'personal_funds' then 'member_id' else 'id' end;
    id := r ->> key_col;
    ok := false;
    err := null;
    begin
      if t = 'activity' then
        -- Append-only: a second copy of the same entry changes nothing.
        cols := public.sync_columns(t, true);
        execute format('insert into public.activity (%1$s) select %1$s from jsonb_populate_record(null::public.activity, $1) on conflict (id) do nothing',
          (select string_agg(quote_ident(c), ', ') from unnest(cols) c)) using r;
        ok := true;
      else
        execute format('select server_updated_at, updated_by from public.%I where %I = $1', t, key_col) into cur using id;
        if cur is null then
          cols := public.sync_columns(t, true);
          execute format('insert into public.%1$I (%2$s) select %2$s from jsonb_populate_record(null::public.%1$I, $1)',
            t, (select string_agg(quote_ident(c), ', ') from unnest(cols) c)) using r;
          ok := true;
        elsif cur.server_updated_at = (item ->> 'base')::timestamptz or cur.updated_by = auth.uid() then
          -- shortcut: "no other account changed it since" is read from the last writer only; a row edited by
          -- someone else and then by this account again counts as this account's. Upgrade with a change history.
          cols := public.sync_columns(t, false);
          execute format('update public.%1$I x set (%2$s) = (select %2$s from jsonb_populate_record(null::public.%1$I, $1)) where x.%3$I = $2',
            t, (select string_agg(quote_ident(c), ', ') from unnest(cols) c), key_col) using r, id;
          get diagnostics n = row_count;
          ok := n = 1;  -- 0 rows: row security did not let this account change it
        end if;
      end if;
    exception when others then
      -- One refused row (row security, a broken reference) must not undo the rest of the push.
      ok := false;
      err := sqlstate || ' ' || sqlerrm;
    end;
    execute format('select to_jsonb(x) from public.%I x where x.%I = $1', t, key_col) into copy using id;
    out := out || jsonb_build_object('t', t, 'id', id, 'ok', ok, 'row', copy, 'error', err);
  end loop;
  return out;
end $$;

-- Everything in my tours that the server changed after the phone's cursor for that tour (p_cursors: {tour_id:
-- server time}; a tour without a cursor comes down in full). Returns each table's rows and the new cursors.
create function public.sync_pull(p_cursors jsonb) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  res jsonb := '{}';
  t text;
  rows_ jsonb;
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  foreach t in array array['tours', 'members', 'personal_funds', 'expenses', 'transfers', 'activity'] loop
    -- Only tours I am in (the admin can see every tour but does not download them all). A transaction still open
    -- when the cursor was taken can commit rows with an earlier time; a minute of overlap catches them, and
    -- applying a row twice on the phone is harmless.
    execute format(
      'with mine as (select tr.id, (cast($1 ->> tr.id as timestamptz) - interval ''1 minute'') as since
                     from public.tours tr where public.my_member(tr.id) is not null)
       select coalesce(jsonb_agg(to_jsonb(x) order by x.server_updated_at), ''[]'') from public.%I x join mine m on m.id = x.%I
       where m.since is null or x.server_updated_at > m.since',
      t, case when t = 'tours' then 'id' else 'tour_id' end) into rows_ using p_cursors;
    res := res || jsonb_build_object(t, rows_);
  end loop;
  select coalesce(jsonb_object_agg(tid, top), '{}') into rows_ from (
    select x ->> case when key = 'tours' then 'id' else 'tour_id' end tid, max((x ->> 'server_updated_at')::timestamptz) top
    from jsonb_each(res) e(key, val), jsonb_array_elements(val) x group by 1
  ) c;
  return res || jsonb_build_object('cursors', rows_, 'now', now());
end $$;

revoke execute on function public.sync_push(jsonb), public.sync_pull(jsonb) from public, anon;
grant execute on function public.sync_push(jsonb), public.sync_pull(jsonb) to authenticated;
