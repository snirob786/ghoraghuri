-- A row that names a person must name that person's own tour. Without this, the owner of any tour could file a
-- personal-money row (or an invite) for someone in another tour, block it from syncing, and later read it after a merge.
alter table public.members add constraint members_id_tour unique (id, tour_id);
alter table public.personal_funds add constraint personal_funds_member_tour
  foreign key (member_id, tour_id) references public.members (id, tour_id);
alter table public.invites add constraint invites_member_tour
  foreign key (member_id, tour_id) references public.members (id, tour_id);
