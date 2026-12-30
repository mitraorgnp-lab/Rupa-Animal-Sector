-- Idempotent migration for Admin Broadcast Notices.
-- Admin can publish, toggle, and delete notices; all active logged-in users (farmers & technicians)
-- receive active notices in real time and after login.
begin;

create table if not exists public.admin_notices (
 id uuid primary key default gen_random_uuid(),
 title text not null check(char_length(trim(title)) between 1 and 140),
 message text not null check(char_length(trim(message)) between 1 and 1000),
 is_active boolean not null default true,
 created_by uuid not null references public.profiles(id) on delete cascade,
 created_at timestamptz not null default now()
);

create index if not exists admin_notices_active_created_idx
 on public.admin_notices(is_active, created_at desc);

revoke all on public.admin_notices from public, anon, authenticated;

create or replace function public.list_admin_notices()
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
declare
 me public.profiles;
begin
 select * into me from public.profiles where id=auth.uid() and is_active;
 if me.id is null or public.current_user_role() is null then
  raise exception 'Not authorized';
 end if;
 return coalesce((
  select jsonb_agg(jsonb_build_object(
   'id', n.id,
   'title', n.title,
   'message', n.message,
   'is_active', n.is_active,
   'created_by', n.created_by,
   'created_by_name', coalesce(nullif(trim(p.full_name),''), 'Admin'),
   'created_at', n.created_at
  ) order by n.created_at desc)
  from (
   select * from public.admin_notices
   where me.role='admin' or is_active=true
   order by created_at desc
   limit 50
  ) n
  left join public.profiles p on p.id=n.created_by
 ), '[]'::jsonb);
end $$;

create or replace function public.create_admin_notice(p_title text, p_message text)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
 me public.profiles;
 clean_title text;
 clean_message text;
 created_row public.admin_notices;
begin
 select * into me from public.profiles where id=auth.uid() and is_active;
 if me.id is null or public.current_user_role()<>'admin' then
  raise exception 'Administrator required';
 end if;
 clean_title:=trim(coalesce(p_title,''));
 clean_message:=trim(coalesce(p_message,''));
 if char_length(clean_title) not between 1 and 140 then
  raise exception 'Notice title must be 1 to 140 characters';
 end if;
 if char_length(clean_message) not between 1 and 1000 then
  raise exception 'Notice message must be 1 to 1000 characters';
 end if;
 insert into public.admin_notices(title, message, is_active, created_by)
 values(clean_title, clean_message, true, me.id)
 returning * into created_row;
 return jsonb_build_object(
  'id', created_row.id,
  'title', created_row.title,
  'message', created_row.message,
  'is_active', created_row.is_active,
  'created_by', created_row.created_by,
  'created_by_name', coalesce(nullif(trim(me.full_name),''), 'Admin'),
  'created_at', created_row.created_at
 );
end $$;

create or replace function public.toggle_admin_notice(p_id uuid, p_active boolean)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
 updated_row public.admin_notices;
begin
 if public.current_user_role()<>'admin' then
  raise exception 'Administrator required';
 end if;
 update public.admin_notices
  set is_active=coalesce(p_active, false)
  where id=p_id
  returning * into updated_row;
 if updated_row.id is null then
  raise exception 'Notice not found';
 end if;
 return jsonb_build_object(
  'id', updated_row.id,
  'title', updated_row.title,
  'message', updated_row.message,
  'is_active', updated_row.is_active,
  'created_by', updated_row.created_by,
  'created_at', updated_row.created_at
 );
end $$;

create or replace function public.delete_admin_notice(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path=''
as $$
begin
 if public.current_user_role()<>'admin' then
  raise exception 'Administrator required';
 end if;
 delete from public.admin_notices where id=p_id;
 return found;
end $$;

revoke all on function
 public.list_admin_notices(),
 public.create_admin_notice(text, text),
 public.toggle_admin_notice(uuid, boolean),
 public.delete_admin_notice(uuid)
 from public, anon;

grant execute on function
 public.list_admin_notices(),
 public.create_admin_notice(text, text),
 public.toggle_admin_notice(uuid, boolean),
 public.delete_admin_notice(uuid)
 to authenticated;

notify pgrst, 'reload schema';
commit;
