-- Daily logs in OnSite, and who opened a proposal and when.
--
-- Daily logs: the team writes one (or more) per job per day, with notes,
-- weather, who was on site, and photos taken with the in-app camera. Team
-- only: clients never see them. The Daily Check-In counts them.
--
-- Proposal views: each time a client opens a proposal, change order or
-- additional scope that was sent to them, it's recorded, so the office sees
-- when it was first opened and every time since.

create table public.daily_logs (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects (id) on delete cascade,
  log_date    date not null default (now() at time zone 'America/New_York')::date,
  author_id   uuid references public.profiles (id) on delete set null default auth.uid(),
  notes       text not null default '' check (char_length(notes) <= 20000),
  weather     text not null default '' check (char_length(weather) <= 200),
  crew        text not null default '' check (char_length(crew) <= 1000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index daily_logs_project_idx on public.daily_logs (project_id, log_date desc);
create index daily_logs_date_idx on public.daily_logs (log_date);
create trigger daily_logs_touch before update on public.daily_logs for each row execute function public.touch_updated_at();

create table public.daily_log_photos (
  id            uuid primary key default gen_random_uuid(),
  log_id        uuid not null references public.daily_logs (id) on delete cascade,
  project_id    uuid not null references public.projects (id) on delete cascade,
  storage_path  text not null unique,
  created_at    timestamptz not null default now()
);
create index daily_log_photos_log_idx on public.daily_log_photos (log_id);

alter table public.daily_logs enable row level security;
alter table public.daily_log_photos enable row level security;
-- The team on the job reads and writes; only the author (or the Owner/Admin) edits or deletes.
create policy "daily logs: team read" on public.daily_logs for select to authenticated using (public.team_can_open(project_id));
create policy "daily logs: team write" on public.daily_logs for insert to authenticated with check (public.team_can_open(project_id) and author_id = auth.uid());
create policy "daily logs: author edit" on public.daily_logs for update to authenticated
  using (public.team_can_open(project_id) and (author_id = auth.uid() or public.is_admin()))
  with check (public.team_can_open(project_id));
create policy "daily logs: author delete" on public.daily_logs for delete to authenticated
  using (public.team_can_open(project_id) and (author_id = auth.uid() or public.is_admin()));
create policy "daily log photos: team" on public.daily_log_photos for all to authenticated
  using (public.team_can_open(project_id)) with check (public.team_can_open(project_id));
revoke all on public.daily_logs, public.daily_log_photos from anon;
grant select, insert, update, delete on public.daily_logs, public.daily_log_photos to authenticated, service_role;

-- Photos: a private bucket, files at <project id>/<log id>/<name>.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('daily-logs', 'daily-logs', false, 26214400, array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'])
on conflict (id) do nothing;
create policy "daily logs: team read" on storage.objects for select to authenticated
  using (bucket_id = 'daily-logs' and public.team_can_open(((storage.foldername(name))[1])::uuid));
create policy "daily logs: team upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'daily-logs' and public.team_can_open(((storage.foldername(name))[1])::uuid));
create policy "daily logs: team delete" on storage.objects for delete to authenticated
  using (bucket_id = 'daily-logs' and public.team_can_open(((storage.foldername(name))[1])::uuid));

-- ---------------------------------------------------------------------------
-- Proposal views
-- ---------------------------------------------------------------------------

create table public.estimate_views (
  id           uuid primary key default gen_random_uuid(),
  estimate_id  uuid not null references public.estimates (id) on delete cascade,
  project_id   uuid not null references public.projects (id) on delete cascade,
  viewer_id    uuid references public.profiles (id) on delete set null,
  viewed_at    timestamptz not null default now()
);
create index estimate_views_estimate_idx on public.estimate_views (estimate_id, viewed_at desc);
create index estimate_views_recent_idx on public.estimate_views (viewed_at desc);
alter table public.estimate_views enable row level security;
create policy "estimate views: office" on public.estimate_views for select to authenticated using (public.sees_numbers());
revoke all on public.estimate_views from anon;
grant select on public.estimate_views to authenticated;
grant select, insert, delete on public.estimate_views to service_role;

-- Called when a client opens a sent document. Only clients on the job count,
-- and a reload within 10 minutes isn't a new view.
create or replace function public.record_estimate_view(p_estimate uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare e record;
begin
  select id, project_id, status into e from public.estimates where id = p_estimate;
  if e.id is null or e.status = 'draft' then return; end if;
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'client') then return; end if;
  if not public.can_access_project(e.project_id) then return; end if;
  if exists (select 1 from public.estimate_views where estimate_id = e.id and viewer_id = auth.uid() and viewed_at > now() - interval '10 minutes') then return; end if;
  insert into public.estimate_views (estimate_id, project_id, viewer_id) values (e.id, e.project_id, auth.uid());
end;
$$;
revoke all on function public.record_estimate_view(uuid) from public, anon;
grant execute on function public.record_estimate_view(uuid) to authenticated;
