-- An unfinished checkout no longer keeps its old price.
-- Before: the same fines always returned the first checkout, at the amount it
-- was opened with, and any overlap with it was refused for ever.
-- Now an unpaid checkout is reused only for the same fines at the same amount,
-- within 24 hours. Otherwise it is cancelled and a new one is opened.
alter table public.fines_payments add column superseded_at timestamptz;
comment on column public.fines_payments.superseded_at is
  'Set when we cancelled an unpaid checkout for a newer one. Money that still arrives on it is recorded, not ignored.';

create or replace function private.start_fines_payment(p_user uuid, p_notices text[], p_cents integer) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_notices text[]; v_id uuid;
begin
  if p_user is null or p_notices is null or cardinality(p_notices) not between 1 and 20
    or p_cents is null or p_cents <= 0
    or exists (select from unnest(p_notices) n where n is null or n !~ '^[A-Za-z0-9_-]{1,64}$')
  then raise exception 'invalid_fines_checkout' using errcode = '22023'; end if;
  select array_agg(distinct n order by n) into v_notices from unnest(p_notices) n;
  perform pg_advisory_xact_lock(172912, hashtext(p_user::text));
  perform from private.identity_checks where user_id = p_user and status = 'approved' limit 1 for update;
  if not found or exists (select from private.account_closures where user_id = p_user) then
    raise exception 'identity_required' using errcode = '42501';
  end if;
  -- Money already sent: show that payment again, never open a second one.
  select id into v_id from public.fines_payments
   where user_id = p_user and notice_ids = v_notices and status in ('pending_issuer','paid')
   order by created_at desc, id limit 1;
  if found then return v_id; end if;
  if exists (select from public.fines_payments where user_id = p_user
    and notice_ids && v_notices and status in ('pending_issuer','paid')) then
    raise exception 'fines_checkout_exists' using errcode = 'P0001';
  end if;
  select id into v_id from public.fines_payments
   where user_id = p_user and notice_ids = v_notices and status = 'created'
     and cents = p_cents and created_at > now() - interval '24 hours'
   order by created_at desc, id limit 1;
  if found then return v_id; end if;
  -- A real payment partner must also be told to close these checkouts.
  update public.fines_payments set status = 'cancelled', superseded_at = now()
   where user_id = p_user and notice_ids && v_notices and status = 'created';
  loop
    v_id := gen_random_uuid();
    insert into public.fines_payments(id,user_id,notice_ids,cents,provider_ref)
      values(v_id,p_user,v_notices,p_cents,'sandbox:' || v_id::text)
      on conflict ((left(id::text, 8))) do nothing;
    if found then return v_id; end if;
  end loop;
end $$;

create or replace function private.apply_fines_callback(p_payment uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_user uuid; v_notices text[];
begin
  -- The same lock as a new checkout, so the two can't cross.
  select user_id into v_user from public.fines_payments where id = p_payment;
  if v_user is not null then
    perform pg_advisory_xact_lock(172912, hashtext(v_user::text));
  end if;
  update public.fines_payments
  set status = p_status,
      superseded_at = null,
      settled_at = case when p_status = 'paid' then now() end,
      receipt_number = case when p_status = 'paid' then 'CXF-' || upper((left(id::text, 8))) end
  where id = p_payment and provider_ref = 'sandbox:' || id::text
    and status <> p_status
    and p_status in ('paid','failed','cancelled','pending_issuer')
    and (status in ('created','pending_issuer')
      -- Paid on a checkout we had replaced: the money moved, so record it.
      or (status = 'cancelled' and superseded_at is not null and p_status in ('paid','pending_issuer')))
  returning user_id, notice_ids into v_user, v_notices;
  -- Close any other unpaid checkout for these fines, so they aren't paid twice.
  if found and p_status in ('paid','pending_issuer') then
    update public.fines_payments set status = 'cancelled', superseded_at = now()
     where user_id = v_user and id <> p_payment and notice_ids && v_notices and status = 'created';
  end if;
end $$;
