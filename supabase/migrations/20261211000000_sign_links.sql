-- Sending for signature by email: each sent document gets a private signing
-- link (a long random token). Whoever has the link can view and sign or
-- decline that one document, without logging in; it stops working once the
-- document is signed, declined or taken back. Each signature records the
-- name, the drawn signature, the time, the IP address and the device.

alter table public.estimates
  add column if not exists sign_token  text unique,
  add column if not exists sign_email  text,
  add column if not exists signed_ip   text;

-- What the signing page shows. Null when the link is unknown.
create or replace function public.proposal_by_token(p_token text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('id', e.id, 'status', e.status, 'kind', e.kind, 'copy', e.client_copy,
           'signed_at', e.signed_at, 'signed_by_name', e.signed_by_name, 'signature', e.signature, 'declined_at', e.declined_at)
    from public.estimates e
   where p_token is not null and char_length(p_token) >= 32 and e.sign_token = p_token and e.client_copy is not null
$$;

-- Opening the link counts as a view (a reload within 10 minutes doesn't).
create or replace function public.view_by_token(p_token text) returns void
language plpgsql security definer set search_path = ''
as $$
declare e record;
begin
  select id, project_id, status into e from public.estimates where sign_token = p_token and char_length(p_token) >= 32;
  if e.id is null or e.status <> 'pending' then return; end if;
  if exists (select 1 from public.estimate_views where estimate_id = e.id and viewer_id is null and viewed_at > now() - interval '10 minutes') then return; end if;
  insert into public.estimate_views (estimate_id, project_id, viewer_id) values (e.id, e.project_id, null);
end;
$$;

create or replace function public.sign_by_token(p_token text, p_name text, p_signature text, p_from text, p_ip text) returns void
language plpgsql security definer set search_path = ''
as $$
declare e public.estimates;
begin
  select * into e from public.estimates where sign_token = p_token and char_length(p_token) >= 32 for update;
  if e.id is null then raise exception 'This signing link isn''t valid anymore. Ask Beshara Builders for a new one.'; end if;
  if e.status <> 'pending' then raise exception 'This document isn''t waiting for a signature anymore.'; end if;
  if char_length(trim(coalesce(p_name, ''))) < 2 then raise exception 'Type your full name to sign.'; end if;
  if p_signature is null or p_signature not like 'data:image/png;base64,%' or char_length(p_signature) > 400000 then raise exception 'Draw your signature to sign.'; end if;
  update public.estimates
     set status = 'approved', signed_at = now(), signed_by = null, signed_by_name = trim(p_name),
         signature = p_signature, signed_from = left(p_from, 300), signed_ip = left(p_ip, 60)
   where id = e.id;
  if e.kind = 'Proposal' then
    update public.projects set status = 'Approved' where id = e.project_id and status in ('New Lead', 'Estimating', 'On Hold');
  end if;
end;
$$;

create or replace function public.decline_by_token(p_token text, p_reason text) returns void
language plpgsql security definer set search_path = ''
as $$
declare e public.estimates;
begin
  select * into e from public.estimates where sign_token = p_token and char_length(p_token) >= 32 for update;
  if e.id is null or e.status <> 'pending' then raise exception 'This document isn''t waiting for a signature anymore.'; end if;
  update public.estimates set status = 'denied', declined_at = now(), decline_reason = nullif(left(trim(p_reason), 2000), '') where id = e.id;
end;
$$;

revoke all on function public.proposal_by_token(text), public.view_by_token(text), public.sign_by_token(text, text, text, text, text), public.decline_by_token(text, text) from public;
grant execute on function public.proposal_by_token(text), public.view_by_token(text), public.sign_by_token(text, text, text, text, text), public.decline_by_token(text, text) to anon, authenticated;

-- How many days a document is valid for ("Valid 15 days" on the cover),
-- set on each document; it starts from the template's.
alter table public.estimates add column if not exists valid_days integer check (valid_days is null or valid_days between 1 and 365);
