-- app.has_role, lifted word for word out of the other repository's
-- supabase/migrations/20261027030100_counterparty_directory.sql (F-313), where it sat among the
-- counterparty tables: member management (the next migration) needs it.

-- True when the current user is an active member of an active organization with one
-- of the given roles. SECURITY DEFINER for the same reason as app.is_active_member.
create function app.has_role(org uuid, roles app.member_role[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from app.organization_members m
    join app.organizations o on o.id = m.organization_id
    where m.organization_id = org
      and m.user_id = app.current_user_id()
      and m.status = 'active'
      and m.role = any (roles)
      and o.active
  )
$$;

revoke all on function app.has_role(uuid, app.member_role[]) from public, anon, authenticated, service_role;
grant execute on function app.has_role(uuid, app.member_role[]) to app_api;
