-- When a client opened a proposal is for the Owner and Admin only.
drop policy if exists "estimate views: office" on public.estimate_views;
create policy "estimate views: owner and admin" on public.estimate_views for select to authenticated using (public.is_admin());

-- Roles & Permissions: the Principal Contractor ticks what each role can do
-- (app_settings perm:<key>:<column>). These functions let the database
-- enforce the boxes that protect data: prices and costs ('numbers'), when
-- clients open proposals ('client_activity') and clients' invoices
-- ('client_invoices'). The defaults here match lib/permissions.ts.

create or replace function public.perm_cell(p_key text, p_col text, p_default boolean) returns boolean
language sql stable security definer set search_path = ''
as $$ select coalesce((select value = 'true' from public.app_settings where key = 'perm:' || p_key || ':' || p_col), p_default) $$;

create or replace function public.perm_default(p_key text, p_col text) returns boolean
language sql immutable set search_path = ''
as $$
  select case
    when p_key = 'numbers' then p_col in ('admin', 'senior', 'precon')
    when p_key = 'client_activity' then p_col = 'admin'
    when p_key = 'invoicing' then p_col = 'admin'
    when p_key = 'client_invoices' then p_col = 'client'
    else false end
$$;

-- Whether the signed-in person may do this.
create or replace function public.may(p_key text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select case p.role
      when 'owner' then true
      when 'admin' then public.perm_cell(p_key, 'admin', public.perm_default(p_key, 'admin'))
      when 'construction' then public.perm_cell(p_key, 'pm', public.perm_default(p_key, 'pm'))
        or (public.is_senior_pm() and public.perm_cell(p_key, 'senior', public.perm_default(p_key, 'senior')))
        or (public.is_precon() and public.perm_cell(p_key, 'precon', public.perm_default(p_key, 'precon')))
      when 'client' then public.perm_cell(p_key, 'client', public.perm_default(p_key, 'client'))
      else false end
    from public.profiles p where p.id = auth.uid()), false)
$$;
revoke all on function public.perm_cell(text, text, boolean), public.may(text) from public, anon;
grant execute on function public.may(text) to authenticated;

-- Prices, costs and budgets: the Owner and Admin always; Senior PMs and
-- Preconstruction Managers while their box is ticked.
create or replace function public.sees_numbers() returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.is_admin()
      or (public.is_senior_pm() and public.perm_cell('numbers', 'senior', true))
      or (public.is_precon() and public.perm_cell('numbers', 'precon', true))
$$;

-- When clients open proposals.
drop policy if exists "estimate views: owner and admin" on public.estimate_views;
drop policy if exists "estimate views: office" on public.estimate_views;
create policy "estimate views: allowed" on public.estimate_views for select to authenticated
  using (public.sees_numbers() and public.may('client_activity'));

-- Clients' invoices.
create or replace function public.client_invoices(p_project uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when not public.can_access_project(p_project) or not public.may('client_invoices') then '[]'::jsonb else coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', i.id, 'seq', i.seq, 'description', i.description, 'amount', i.amount, 'status', i.status,
      'issued_on', i.issued_on, 'due_on', i.due_on, 'paid_total', i.paid_total,
      'payments', coalesce((select jsonb_agg(jsonb_build_object('amount', p.amount, 'paid_on', p.paid_on) order by p.paid_on)
                            from public.invoice_payments p where p.invoice_id = i.id), '[]'::jsonb)
    ) order by i.issued_on desc, i.seq desc)
    from public.invoices i
    where i.project_id = p_project and i.status in ('sent', 'partial', 'paid')), '[]'::jsonb) end
$$;
