insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('task-attachments', 'task-attachments', false, 50000000, array[
  'application/pdf', 'application/zip', 'audio/mpeg', 'audio/wav', 'audio/flac',
  'audio/mp4', 'audio/ogg', 'image/jpeg', 'image/png', 'image/webp', 'video/mp4'
])
on conflict (id) do update set public = false,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Keep direct access closed even if another bucket uses a broad Storage policy.
create policy veritrack_task_attachments_server_only on storage.objects
  as restrictive for all to anon, authenticated
  using (bucket_id <> 'task-attachments')
  with check (bucket_id <> 'task-attachments');

create table public.task_attachments (
  id uuid primary key default gen_random_uuid(),
  band_id text not null,
  project_scope text not null,
  task_id text not null,
  task_version text not null,
  name text not null check (char_length(name) between 1 and 250),
  size integer not null check (size between 1 and 50000000),
  content_type text not null,
  uploaded_by text not null,
  uploaded_at timestamptz not null default now(),
  state text not null default 'pending' check (state in ('pending', 'ready', 'deleting'))
);

create index task_attachments_scope on public.task_attachments
  (band_id, project_scope, task_id, task_version, uploaded_at);
create index task_attachments_cleanup on public.task_attachments (state, uploaded_at);

alter table public.task_attachments enable row level security;
revoke all on public.task_attachments from public, anon, authenticated;
grant select, update, delete on public.task_attachments to service_role;

create function public.task_attachment_remaining() returns bigint
language sql stable security definer set search_path = ''
as $$
  select greatest(0, 1000000000 - coalesce(sum(size), 0)) from public.task_attachments;
$$;

create function public.reserve_task_attachment(
  p_band_id text, p_project_scope text, p_task_id text, p_task_version text,
  p_name text, p_size integer, p_content_type text, p_uid text
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  attachment_id uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(1050230320);
  if p_size is null or p_size < 1 or p_size > 50000000 then
    raise exception 'INVALID_SIZE';
  end if;
  if public.task_attachment_remaining() < p_size then
    raise exception 'ATTACHMENT_QUOTA';
  end if;
  insert into public.task_attachments (band_id, project_scope, task_id, task_version,
    name, size, content_type, uploaded_by)
  values (p_band_id, p_project_scope, p_task_id, p_task_version,
    p_name, p_size, p_content_type, p_uid)
  returning id into attachment_id;
  return attachment_id;
end;
$$;

revoke all on function public.task_attachment_remaining() from public, anon, authenticated;
revoke all on function public.reserve_task_attachment(text, text, text, text, text, integer, text, text)
  from public, anon, authenticated;
grant execute on function public.task_attachment_remaining() to service_role;
grant execute on function public.reserve_task_attachment(text, text, text, text, text, integer, text, text)
  to service_role;
