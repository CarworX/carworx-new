-- The outbox sends one email a minute, oldest first. With 15 waiting, "your
-- booking was accepted, pay within 15 minutes" could end before it was sent.
-- After sign-in emails, one that ends within the half hour now goes
-- first, the soonest to end before the others.
create or replace function private.claim_mail(p_daily_limit integer default 100)
returns table(id uuid, logical_key text, template text, encrypted_payload text,
  expires_at timestamptz, lease_token uuid, attempts integer)
language plpgsql security definer set search_path = '' as $$
declare v_job private.mail_outbox%rowtype; v_used integer;
begin
  if p_daily_limit is null or p_daily_limit < 1 or p_daily_limit > 100 then
    raise exception 'invalid_input' using errcode = '22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(172908, 1);
  update private.mail_outbox q set state = 'failed', encrypted_payload = null,
    lease_token = null, lease_until = null, updated_at = now()
    where q.state in ('queued','leased') and q.expires_at <= now();
  update private.mail_outbox q set state = 'reconcile', lease_token = null,
    lease_until = null, encrypted_payload = null, updated_at = now()
    where q.state in ('queued','leased') and q.first_attempt_at <= now() - interval '23 hours 50 minutes'
      and (q.state <> 'leased' or q.lease_until <= now());
  perform private.retire_suppressed_mail();
  select count(*) into v_used from private.mail_outbox q
    where q.first_attempt_at > now() - interval '24 hours';
  select q.* into v_job from private.mail_outbox q
    where ((q.state = 'queued' and q.available_at <= now()) or (q.state = 'leased' and q.lease_until <= now()))
      and q.expires_at > now() and q.encrypted_payload is not null
      and not exists (select from private.mail_outbox s
        where s.recipient_hash = q.recipient_hash and s.state in ('bounced','complained'))
      and (q.first_attempt_at is not null or v_used < p_daily_limit)
    order by case when q.template in ('security_code','auth_signup','auth_recovery') then 0
        when q.expires_at <= now() + interval '30 minutes' then 1 else 2 end,
      case when q.template not in ('security_code','auth_signup','auth_recovery')
        and q.expires_at <= now() + interval '30 minutes' then q.expires_at end,
      q.available_at, q.created_at, q.id for update skip locked limit 1;
  if not found then return; end if;
  if v_job.attempts >= 12 then
    update private.mail_outbox q set state = 'reconcile', encrypted_payload = null,
      lease_token = null, lease_until = null, updated_at = now() where q.id = v_job.id;
    return;
  end if;
  return query update private.mail_outbox q set state = 'leased',
    first_attempt_at = coalesce(q.first_attempt_at, now()), attempts = q.attempts + 1,
    lease_token = gen_random_uuid(), lease_until = now() + interval '2 minutes', updated_at = now()
    where q.id = v_job.id returning q.id,q.logical_key,q.template,q.encrypted_payload,q.expires_at,q.lease_token,q.attempts;
end $$;
