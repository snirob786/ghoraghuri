-- The owner links an account found by search straight to an existing name (design §7), so the person is one row
-- from the start: no extra person, no merge. Same checks as approving a claim.
create function public.link_member(p_member text, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  old_m public.members;
  new_m public.members;
begin
  select * into old_m from public.members where id = p_member;
  if not found or not public.is_owner(old_m.tour_id) then raise exception 'Only the tour owner can do this.'; end if;
  if old_m.user_id is not null or old_m.removed or old_m.deleted_at is not null then
    raise exception 'That name is already linked or no longer in the tour.';
  end if;
  if public.in_tour(old_m.tour_id, p_user) then raise exception 'They are already in this tour. Merge the two instead.'; end if;
  if not exists (select 1 from public.profiles where id = p_user) then raise exception 'That account was not found.'; end if;
  update public.members set user_id = p_user, updated_at = public.now_text() where id = p_member returning * into new_m;
  perform public.log_member(old_m.tour_id, 'edit', p_member, public.member_snapshot(old_m), public.member_snapshot(new_m));
end $$;
revoke execute on function public.link_member(text, uuid) from public, anon;
grant execute on function public.link_member(text, uuid) to authenticated;
