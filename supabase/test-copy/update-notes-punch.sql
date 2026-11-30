-- Daily log trade lines; invoice template and manual payments; punch lists;
-- job notes and to-dos.

-- ---------------------------------------------------------------------------
-- Daily logs: one line per trade on site, with what they did and how many
-- people. [{ "trade": "Daily Labor", "people": 3, "notes": "..." }, ...]
-- ---------------------------------------------------------------------------
alter table public.daily_logs add column if not exists entries jsonb not null default '[]'::jsonb;

-- ---------------------------------------------------------------------------
-- Invoices: QuickBooks' pay-online link, payments recorded by hand (cash,
-- check), and the link shown to clients.
-- ---------------------------------------------------------------------------
alter table public.invoices add column if not exists qbo_link text;
alter table public.invoice_payments add column if not exists recorded_by uuid references public.profiles (id) on delete set null;

create or replace function public.client_invoices(p_project uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when not public.can_access_project(p_project) or not public.may('client_invoices') then '[]'::jsonb else coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', i.id, 'seq', i.seq, 'description', i.description, 'amount', i.amount, 'status', i.status,
      'issued_on', i.issued_on, 'due_on', i.due_on, 'paid_total', i.paid_total, 'memo', i.memo, 'pay_link', i.qbo_link,
      'payments', coalesce((select jsonb_agg(jsonb_build_object('amount', p.amount, 'paid_on', p.paid_on, 'method', p.method) order by p.paid_on)
                            from public.invoice_payments p where p.invoice_id = i.id), '[]'::jsonb)
    ) order by i.issued_on desc, i.seq desc)
    from public.invoices i
    where i.project_id = p_project and i.status in ('sent', 'partial', 'paid')), '[]'::jsonb) end
$$;

-- ---------------------------------------------------------------------------
-- Punch list: the final walkthrough items, shared with the client. The team
-- adds items and checks them off; the client sees progress and can add items
-- they notice. Each item can have a photo (a project file).
-- ---------------------------------------------------------------------------
create table if not exists public.punch_items (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null references public.projects (id) on delete cascade,
  title        text not null check (char_length(trim(title)) between 1 and 300),
  location     text not null default '' check (char_length(location) <= 120),
  photo_path   text,
  position     integer not null default 0,
  created_by   uuid references public.profiles (id) on delete set null default auth.uid(),
  done_at      timestamptz,
  done_by      uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now()
);
create index if not exists punch_items_project_idx on public.punch_items (project_id, position);
alter table public.punch_items enable row level security;
drop policy if exists "punch: read" on public.punch_items;
drop policy if exists "punch: add" on public.punch_items;
drop policy if exists "punch: team edit" on public.punch_items;
drop policy if exists "punch: delete" on public.punch_items;
create policy "punch: read" on public.punch_items for select to authenticated using (public.can_access_project(project_id));
create policy "punch: add" on public.punch_items for insert to authenticated with check (public.can_access_project(project_id) and created_by = auth.uid());
create policy "punch: team edit" on public.punch_items for update to authenticated using (public.team_can_open(project_id)) with check (public.team_can_open(project_id));
create policy "punch: delete" on public.punch_items for delete to authenticated using (public.team_can_open(project_id) or (created_by = auth.uid() and done_at is null));
revoke all on public.punch_items from anon;
grant select, insert, update, delete on public.punch_items to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Job notes: internal notes between the team (never clients), each with an
-- optional to-do list; a to-do can be assigned to someone and checked off.
-- ---------------------------------------------------------------------------
create table if not exists public.job_notes (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects (id) on delete cascade,
  author_id   uuid references public.profiles (id) on delete set null default auth.uid(),
  body        text not null default '' check (char_length(body) <= 10000),
  pinned      boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists job_notes_project_idx on public.job_notes (project_id, created_at desc);

create table if not exists public.note_todos (
  id           uuid primary key default gen_random_uuid(),
  note_id      uuid not null references public.job_notes (id) on delete cascade,
  project_id   uuid not null references public.projects (id) on delete cascade,
  text         text not null check (char_length(trim(text)) between 1 and 500),
  assignee_id  uuid references public.profiles (id) on delete set null,
  due_on       date,
  done_at      timestamptz,
  done_by      uuid references public.profiles (id) on delete set null,
  position     integer not null default 0,
  created_at   timestamptz not null default now()
);
create index if not exists note_todos_note_idx on public.note_todos (note_id, position);
create index if not exists note_todos_assignee_idx on public.note_todos (assignee_id) where done_at is null;

alter table public.job_notes enable row level security;
alter table public.note_todos enable row level security;
drop policy if exists "notes: team" on public.job_notes;
drop policy if exists "notes: author edit" on public.job_notes;
drop policy if exists "notes: add" on public.job_notes;
drop policy if exists "notes: delete" on public.job_notes;
drop policy if exists "todos: team" on public.note_todos;
create policy "notes: team" on public.job_notes for select to authenticated using (public.team_can_open(project_id));
create policy "notes: add" on public.job_notes for insert to authenticated with check (public.team_can_open(project_id) and author_id = auth.uid());
create policy "notes: author edit" on public.job_notes for update to authenticated using (public.team_can_open(project_id) and (author_id = auth.uid() or public.is_admin())) with check (public.team_can_open(project_id));
create policy "notes: delete" on public.job_notes for delete to authenticated using (public.team_can_open(project_id) and (author_id = auth.uid() or public.is_admin()));
-- Anyone on the team with the job can add, tick off or untick to-dos.
create policy "todos: team" on public.note_todos for all to authenticated using (public.team_can_open(project_id)) with check (public.team_can_open(project_id));
revoke all on public.job_notes, public.note_todos from anon;
grant select, insert, update, delete on public.job_notes, public.note_todos to authenticated, service_role;
drop trigger if exists job_notes_touch on public.job_notes;
create trigger job_notes_touch before update on public.job_notes for each row execute function public.touch_updated_at();
