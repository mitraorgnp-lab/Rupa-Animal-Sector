-- Owner-only, optional bootstrap AFTER verified-login.sql. Do not automate grants by email.
-- Verify the person's identity and confirmed Auth UUID before replacing the placeholder.
-- Existing Super Admin accounts need no changes.
do $$
declare target uuid := 'REPLACE_WITH_CONFIRMED_AUTH_UUID';
begin
 update public.profiles p set role='admin',is_super_admin=true,farmer_id=null,assigned_wards=array[1,2,3,4,5,6,7]
 from auth.users u where p.id=target and u.id=p.id and u.email_confirmed_at is not null and p.is_active;
 if not found then raise exception 'Active confirmed profile required'; end if;
end $$;
