-- When a client opened a proposal is for the Owner and Admin only.
drop policy if exists "estimate views: office" on public.estimate_views;
create policy "estimate views: owner and admin" on public.estimate_views for select to authenticated using (public.is_admin());
