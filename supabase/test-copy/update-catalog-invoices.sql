-- A catalog item inside a cost group can come from an item in the library
-- (the ungrouped, priced items), like JobTread's catalog: it copies that
-- item's price, cost, unit, type and description, and remembers where it
-- came from.
alter table public.cost_items add column if not exists source_item_id uuid references public.cost_items (id) on delete set null;
create index if not exists cost_items_source_idx on public.cost_items (source_item_id);

-- Clients see their own job's invoices (sent, partly paid or paid; never
-- drafts or voided ones), with payments, through this function. The invoices
-- table itself stays office-only.
create or replace function public.client_invoices(p_project uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when not public.can_access_project(p_project) then '[]'::jsonb else coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', i.id, 'seq', i.seq, 'description', i.description, 'amount', i.amount, 'status', i.status,
      'issued_on', i.issued_on, 'due_on', i.due_on, 'paid_total', i.paid_total,
      'payments', coalesce((select jsonb_agg(jsonb_build_object('amount', p.amount, 'paid_on', p.paid_on) order by p.paid_on)
                            from public.invoice_payments p where p.invoice_id = i.id), '[]'::jsonb)
    ) order by i.issued_on desc, i.seq desc)
    from public.invoices i
    where i.project_id = p_project and i.status in ('sent', 'partial', 'paid')), '[]'::jsonb) end
$$;
revoke all on function public.client_invoices(uuid) from public, anon;
grant execute on function public.client_invoices(uuid) to authenticated;
