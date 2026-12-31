-- A person who set up an authenticator app gives a second step at every
-- sign-in (owner, 31 Dec 2026): the app's code, or D-089's emailed code for
-- someone whose app gives trouble. The app sends them to the code page; this
-- stops a password alone from reading or changing anything through the API.
create function private.second_step_missing() returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_session text := auth.jwt()->>'session_id';
begin
  if v_uid is null or auth.jwt()->>'aal' = 'aal2'
    or not exists (select from auth.mfa_factors f
                   where f.user_id = v_uid and f.status = 'verified') then
    return false;
  end if;
  if exists (select from private.platform_admins where user_id = v_uid)
    or v_session is null or v_session !~ '^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$' then
    return true;
  end if;
  -- A live emailed-code grant for this sign-in: the same conditions as
  -- private.org_mfa_satisfied.
  return not exists (
    select from private.mfa_stepups p
      join auth.sessions s on s.id = p.session_id and s.user_id = p.user_id
      join auth.users u on u.id = p.user_id
    where p.user_id = v_uid and p.session_id = v_session::uuid
      and p.issued_at <= now() and p.expires_at > now() and p.revoked_at is null
      and coalesce(u.encrypted_password, '') <> ''
      and (s.not_after is null or s.not_after > now())
      and u.updated_at <= p.issued_at
      and not exists (select from auth.mfa_factors f where f.user_id = p.user_id and f.created_at > p.issued_at)
  );
end $$;
revoke all on function private.second_step_missing() from public, anon, authenticated, service_role;
grant execute on function private.second_step_missing() to authenticated;
create function public.second_step_missing() returns boolean
language sql stable security invoker set search_path = '' as $$
  select private.second_step_missing();
$$;
revoke all on function public.second_step_missing() from public, anon, authenticated, service_role;
grant execute on function public.second_step_missing() to authenticated;

create function public.two_step_gate() returns void
language plpgsql stable security invoker set search_path = '' as $$
begin
  -- Nested on purpose: visitors have no access to the private schema.
  if auth.jwt()->>'role' = 'authenticated'
     -- What the app needs to reach the code page, and the ways in from there.
     -- A Google sign-in also records the accepted terms before the code page.
     and coalesce(current_setting('request.path', true), '') not in
       ('/rpc/account_closure_status', '/rpc/my_terms_status', '/rpc/second_step_missing',
        '/rpc/redeem_recovery_code', '/rpc/my_org_memberships', '/rpc/caller_is_listed_admin',
        '/rpc/accept_account_terms') then
    if private.second_step_missing() then
      raise sqlstate 'PT403' using message = 'two_step_required';
    end if;
  end if;
end $$;
revoke all on function public.two_step_gate() from public;
grant execute on function public.two_step_gate() to anon, authenticated, service_role;

-- PostgREST runs it before every request.
alter role authenticator set pgrst.db_pre_request = 'public.two_step_gate';
notify pgrst, 'reload config';
