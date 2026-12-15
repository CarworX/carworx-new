-- Supabase's optional automatic RLS helper can be absent on fresh databases.
-- PUBLIC also grants EXECUTE on staging, independently of the direct grants.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end;
$$;
