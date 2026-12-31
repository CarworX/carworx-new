-- Plan step A5: closing an account also erases the person at Didit.
-- Deleting a check there leaves Didit's own profile of the person: name, date
-- of birth and devices. This queues that profile, under the id we gave Didit.
create table private.didit_user_deletions (
  id uuid primary key default gen_random_uuid(),
  provider_user_id uuid unique not null,
  provider_session_ids text[] not null default '{}',
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  claim_id uuid,
  check ((claimed_at is null) = (claim_id is null))
);
comment on table private.didit_user_deletions is
  'People to erase at Didit after their account is gone. A row leaves once Didit confirms.';
alter table private.didit_user_deletions enable row level security;
revoke all on private.didit_user_deletions from public, anon, authenticated, service_role, retention_server;
create index didit_user_deletions_due_idx on private.didit_user_deletions(created_at, id);

-- On the row, not in finalize_account_deletion: the checks go with the account
-- however it is deleted. A check removed while its account stays queues nothing.
create function private.queue_didit_user_deletion() returns trigger
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not exists (select from auth.users u where u.id = old.user_id) then
    insert into private.didit_user_deletions as q (provider_user_id, provider_session_ids)
      values (old.user_id, array[old.provider_session_id])
      on conflict (provider_user_id) do update
        set provider_session_ids = array_append(q.provider_session_ids, old.provider_session_id);
  end if;
  return null;
end $$;
create trigger identity_checks_erase_person after delete on private.identity_checks
  for each row execute function private.queue_didit_user_deletion();

create function private.claim_didit_user_deletions(p_limit integer)
returns table(id uuid, provider_user_id uuid, claim_id uuid)
language plpgsql security definer set search_path = '' as $$
begin
  if p_limit is null or p_limit not between 1 and 50 then perform private.bad_input(); end if;
  return query
    with due as (
      select d.id from private.didit_user_deletions d
      where d.claimed_at is null or d.claimed_at < now() - interval '1 hour'
      -- Never tried first, so a person Didit has to keep for now blocks nobody.
      order by d.claimed_at nulls first, d.created_at, d.id limit p_limit for update skip locked
    )
    update private.didit_user_deletions d set claim_id = gen_random_uuid(), claimed_at = now()
      from due where d.id = due.id returning d.id, d.provider_user_id, d.claim_id;
end $$;

-- p_with_checks: Didit deleted the person now, and their checks with them, so
-- those have nothing left to delete one by one.
create function private.complete_didit_user_deletion(p_id uuid, p_claim uuid, p_with_checks boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_sessions text[];
begin
  delete from private.didit_user_deletions d where d.id = p_id and d.claim_id = p_claim
    returning d.provider_session_ids into v_sessions;
  if not found then return false; end if;
  if p_with_checks then
    delete from private.didit_session_deletions s where s.provider_session_id = any(v_sessions);
  end if;
  insert into public.audit_log(action,target_table,target_id,details)
    values ('delete','didit_user_deletions',p_id::text,
      jsonb_build_object('outcome', case when p_with_checks then 'erased' else 'not_there' end));
  return true;
end $$;

create function public.claim_didit_user_deletions(p_limit integer)
returns table(id uuid, provider_user_id uuid, claim_id uuid)
language sql security invoker set search_path = '' as $$
  select * from private.claim_didit_user_deletions(p_limit)
$$;
create function public.complete_didit_user_deletion(p_id uuid, p_claim uuid, p_with_checks boolean) returns boolean
language sql security invoker set search_path = '' as $$
  select private.complete_didit_user_deletion(p_id, p_claim, p_with_checks)
$$;
revoke all on function private.queue_didit_user_deletion(),
  private.claim_didit_user_deletions(integer), private.complete_didit_user_deletion(uuid,uuid,boolean),
  public.claim_didit_user_deletions(integer), public.complete_didit_user_deletion(uuid,uuid,boolean)
  from public, anon, authenticated, service_role, retention_server;
grant execute on function private.claim_didit_user_deletions(integer), private.complete_didit_user_deletion(uuid,uuid,boolean),
  public.claim_didit_user_deletions(integer), public.complete_didit_user_deletion(uuid,uuid,boolean) to retention_server;
