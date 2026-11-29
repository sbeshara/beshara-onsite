-- Tuck old things away, and clients approve finishes.
--
-- Archive: plan sets and files can be archived. They move to a folded
-- Archive section at the bottom instead of being deleted; restoring brings
-- them back.
--
-- Approvals: photos the team posts in a job's Selections & Finishes chat get
-- Yes / No buttons for the client. Approved ones collect in an Approved
-- Finishes folder in Files.

alter table public.plan_files add column if not exists archived_at timestamptz;
alter table public.files
  add column if not exists archived_at timestamptz,
  add column if not exists approval    text check (approval in ('approved', 'declined')),
  add column if not exists approval_by uuid references public.profiles (id) on delete set null,
  add column if not exists approval_at timestamptz;

-- The client's answer on one photo (null clears it). Only a client on the
-- job, only for a photo the team posted in a Selections chat they can see.
create or replace function public.set_file_approval(p_file uuid, p_choice text) returns void
language plpgsql security definer set search_path = ''
as $$
declare f record;
begin
  if p_choice is not null and p_choice not in ('approved', 'declined') then raise exception 'Choose approved or declined.'; end if;
  select fl.id, fl.project_id, fl.is_internal, fl.mime_type, fl.name, up.role as uploader_role, c.name as chat_name, c.id as chat_id
    into f
    from public.files fl
    left join public.profiles up on up.id = fl.uploaded_by
    left join public.messages m on m.id = fl.message_id
    left join public.chats c on c.id = m.chat_id
   where fl.id = p_file;
  if f.id is null then raise exception 'That photo is gone.'; end if;
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'client') then raise exception 'Only the client can approve finishes.'; end if;
  if not public.can_access_project(f.project_id) or f.is_internal or f.chat_id is null or not public.can_see_chat(f.chat_id) then raise exception 'You can''t approve that photo.'; end if;
  if f.uploader_role = 'client' or f.chat_name not ilike '%selection%' then raise exception 'Only photos from your Beshara team in Selections & Finishes need approval.'; end if;
  update public.files set approval = p_choice, approval_by = case when p_choice is null then null else auth.uid() end,
         approval_at = case when p_choice is null then null else now() end
   where id = f.id;
end;
$$;
revoke all on function public.set_file_approval(uuid, text) from public, anon;
grant execute on function public.set_file_approval(uuid, text) to authenticated;
