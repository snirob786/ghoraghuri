-- Scheduled clean-up (design §13). A phone that has not synced for longer than the retention period
-- re-downloads its trips in full instead of pulling changes, so removing old deletion marks is safe.
create extension if not exists pg_cron;

create function public.clean_up() returns void
language plpgsql security definer set search_path = '' as $$
declare
  cutoff text := to_char((now() - interval '180 days') at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  gone text[];
begin
  -- Whole tours deleted long ago go with everything that belongs to them.
  select coalesce(array_agg(id), '{}') into gone from public.tours where deleted_at < cutoff;
  delete from public.claims where tour_id = any (gone);
  delete from public.invites where tour_id = any (gone);
  delete from public.activity where tour_id = any (gone);
  delete from public.personal_funds where tour_id = any (gone);
  delete from public.expenses where tour_id = any (gone);
  delete from public.transfers where tour_id = any (gone);
  delete from public.members where tour_id = any (gone);
  delete from public.tours where id = any (gone);

  -- Single rows deleted long ago inside live tours.
  delete from public.expenses where deleted_at < cutoff;
  delete from public.transfers where deleted_at < cutoff;

  -- Nobody answered these within a month.
  update public.claims set status = 'rejected' where status = 'pending' and created_at < now() - interval '30 days';
end $$;
revoke execute on function public.clean_up() from public, anon, authenticated;

select cron.schedule('ghoraghuri-clean-up', '30 3 * * *', 'select public.clean_up()');
