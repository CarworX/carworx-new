-- A person who set up an authenticator app gives a second step at every
-- sign-in (owner, 31 Dec 2026): the app's code, or an emailed code, which
-- everyone can ask for (amends D-089). The app sends them to the code page; this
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
  if v_session is null or v_session !~ '^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$' then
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
        '/rpc/redeem_recovery_code', '/rpc/accept_account_terms') then
    if private.second_step_missing() then
      raise sqlstate 'PT403' using message = 'two_step_required';
    end if;
  end if;
end $$;
revoke all on function public.two_step_gate() from public;
grant execute on function public.two_step_gate() to anon, authenticated, service_role;

-- Everyone can ask for the emailed code, admins and Google-only accounts too.
-- Admin pages still need the app: they ask for aal2, and a team rule below
-- still never counts an admin's email. A Google-only account proves itself
-- with a fresh Google sign-in where others re-enter their password. Either
-- proof is accepted: recording it already checked it fits the account, and a
-- Google user who later set a password still only has a Google sign-in.
create or replace function private.issue_email_stepup(
  p_user uuid, p_session uuid, p_challenge uuid, p_code_hash bytea,
  p_recipient_hash text, p_envelope text, p_expires timestamptz
) returns boolean language plpgsql security definer set search_path = '' as $$
declare v_receipt private.primary_auth_receipts; v_user auth.users; v_existing private.mfa_email_challenges; v_now timestamptz := clock_timestamp();
begin
  if p_user is null or p_session is null or p_challenge is null or p_code_hash is null
    or octet_length(p_code_hash) <> 32 or p_expires is null
    or p_expires <= v_now or p_expires > v_now + interval '10 minutes'
    then return false; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('carworx_auth/' || p_user::text, 0));
  v_now := clock_timestamp();
  if p_expires <= v_now then return false; end if;
  select * into v_user from auth.users where id = p_user;
  if not found or v_user.email is null or v_user.updated_at is null
    or p_recipient_hash is null
    or p_recipient_hash <> pg_catalog.encode(extensions.digest(convert_to(lower(btrim(v_user.email)), 'UTF8'), 'sha256'), 'hex')
    or not exists (select from auth.sessions where id = p_session and user_id = p_user
      and (not_after is null or not_after > v_now))
    then return false; end if;
  select * into v_existing from private.mfa_email_challenges where id = p_challenge;
  if found then
    return v_existing.user_id = p_user and v_existing.session_id = p_session
      and v_existing.code_hash = p_code_hash and v_existing.expires_at = p_expires
      and v_existing.used_at is null and v_existing.invalidated_at is null
      and v_existing.expires_at > v_now and v_existing.attempts < 5;
  end if;
  select * into v_receipt from private.primary_auth_receipts
    where user_id = p_user and session_id = p_session for update;
  if not found or v_receipt.expires_at <= v_now
    or v_receipt.used_at is not null or v_receipt.issued_at > v_now
    or v_user.updated_at > v_receipt.issued_at then return false; end if;
  if exists (select from private.mfa_email_challenges where user_id = p_user
      and created_at > v_now - interval '1 minute')
    or (select count(*) from private.mfa_email_challenges where user_id = p_user
      and created_at > v_now - interval '1 hour') >= 3 then return false; end if;
  update private.mfa_email_challenges set invalidated_at = v_now
    where user_id = p_user and session_id = p_session and used_at is null and invalidated_at is null;
  insert into private.mfa_email_challenges(id,user_id,session_id,code_hash,expires_at)
    values(p_challenge,p_user,p_session,p_code_hash,p_expires);
  update private.primary_auth_receipts set used_at = v_now where user_id = p_user and session_id = p_session;
  perform private.enqueue_mail('mfa/' || p_challenge::text, 'security_code', p_recipient_hash, p_envelope, p_expires);
  return true;
end $$;

create or replace function private.verify_email_stepup(
  p_user uuid, p_session uuid, p_challenge uuid, p_code_hash bytea,
  p_recipient_hash text, p_alert_envelope text, p_alert_expires timestamptz
) returns boolean language plpgsql security definer set search_path = '' as $$
declare v_challenge private.mfa_email_challenges; v_user auth.users; v_end timestamptz; v_now timestamptz := clock_timestamp();
begin
  if p_user is null or p_session is null or p_challenge is null or p_code_hash is null
    or octet_length(p_code_hash) <> 32 then return false; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('carworx_auth/' || p_user::text, 0));
  v_now := clock_timestamp();
  select * into v_challenge from private.mfa_email_challenges
    where id = p_challenge and user_id = p_user and session_id = p_session for update;
  if not found or v_challenge.expires_at <= v_now or v_challenge.created_at > v_now
    or v_challenge.used_at is not null or v_challenge.invalidated_at is not null
    or v_challenge.attempts >= 5 then return false; end if;
  -- Return normally for wrong codes so the attempt increment commits.
  update private.mfa_email_challenges set attempts = attempts + 1 where id = p_challenge;
  if v_challenge.code_hash <> p_code_hash then return false; end if;
  select * into v_user from auth.users where id = p_user;
  if not found or v_user.email is null or v_user.updated_at is null
    or v_user.updated_at > v_challenge.created_at
    or exists (select from auth.mfa_factors where user_id = p_user and created_at > v_challenge.created_at)
    or p_recipient_hash is null
    or p_recipient_hash <> pg_catalog.encode(extensions.digest(convert_to(lower(btrim(v_user.email)), 'UTF8'), 'sha256'), 'hex')
    then
      update private.mfa_email_challenges set invalidated_at = v_now where id = p_challenge;
      return false;
  end if;
  select not_after into v_end from auth.sessions where id = p_session and user_id = p_user
    and (not_after is null or not_after > v_now);
  if not found then return false; end if;
  if p_alert_expires is null or p_alert_expires <= v_now
    or p_alert_expires > v_now + interval '1 day' then return false; end if;
  -- Enqueue the alert in the same transaction as proof creation and code use.
  -- A mail outage/suppressed recipient cannot produce an unannounced proof.
  perform private.enqueue_mail('mfa-alert/' || p_challenge::text,'security_alert',
    p_recipient_hash,p_alert_envelope,p_alert_expires);
  insert into private.mfa_stepups(user_id,session_id,issued_at,expires_at,revoked_at)
    values(p_user,p_session,v_now,least(v_now + interval '12 hours',v_end),null)
    on conflict(user_id,session_id) do update set issued_at = excluded.issued_at,
      expires_at = excluded.expires_at, revoked_at = null;
  update private.mfa_email_challenges set used_at = v_now where id = p_challenge;
  return true;
end $$;

create or replace function private.org_mfa_satisfied(p_org uuid) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_role text; v_policy text; v_session text;
begin
  if v_uid is null or p_org is null then return false; end if;
  select m.role, o.team_mfa_policy into v_role, v_policy
    from public.memberships m join public.organisations o on o.id = m.organisation_id
    where m.organisation_id = p_org and m.user_id = v_uid and m.status = 'active';
  if not found then return false; end if;
  if v_role = 'owner' or v_policy = 'optional'
    or (v_policy = 'managers' and v_role = 'staff') then return true; end if;
  if auth.jwt()->>'aal' = 'aal2' then return true; end if;
  -- An administrator never gets access from a custom email proof.
  if exists (select from private.platform_admins where user_id = v_uid) then return false; end if;
  v_session := auth.jwt()->>'session_id';
  if v_session is null or v_session !~ '^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$'
    then return false; end if;
  return exists (
    select from private.mfa_stepups p
      join auth.sessions s on s.id = p.session_id and s.user_id = p.user_id
      join auth.users u on u.id = p.user_id
    where p.user_id = v_uid and p.session_id = v_session::uuid
      and p.issued_at <= clock_timestamp() and p.expires_at > clock_timestamp() and p.revoked_at is null
      and (s.not_after is null or s.not_after > clock_timestamp())
      -- Conservative invalidation also catches direct Auth API password/profile
      -- changes and factor enrolment, before Worker revocation is connected.
      and u.updated_at <= p.issued_at
      and not exists (select from auth.mfa_factors f where f.user_id = p.user_id and f.created_at > p.issued_at)
  );
end $$;

-- PostgREST runs it before every request.
alter role authenticator set pgrst.db_pre_request = 'public.two_step_gate';
notify pgrst, 'reload config';
