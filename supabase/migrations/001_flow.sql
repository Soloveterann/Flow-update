begin;
create table public.flow_backups (
  owner uuid not null references auth.users(id) on delete cascade,
  revision bigint not null,
  saved_at timestamptz not null default now(),
  payload jsonb not null check (jsonb_typeof(payload)='object'),
  primary key(owner,revision)
);
alter table public.flow_backups enable row level security;
revoke all on public.flow_backups from public, anon, authenticated;
grant select on public.flow_backups to authenticated;
create policy own_snapshots on public.flow_backups for select to authenticated using ((select auth.uid())=owner);

create schema flow_private;
revoke all on schema flow_private from public, anon, authenticated;
grant usage on schema flow_private to authenticated;

create function flow_private.flow_save(expected bigint, snapshot jsonb) returns bigint
language plpgsql security definer set search_path='' as $$
declare u uuid := auth.uid(); current_rev bigint;
begin
  if u is null then raise exception 'Sign in first'; end if;
  perform pg_advisory_xact_lock(hashtextextended(u::text,0));
  select coalesce(max(revision),0) into current_rev from public.flow_backups where owner=u;
  if expected is distinct from current_rev then raise exception 'Revision conflict'; end if;
  insert into public.flow_backups(owner,revision,payload) values(u,current_rev+1,snapshot);
  delete from public.flow_backups where owner=u and revision<=current_rev-19;
  return current_rev+1;
end $$;
create function flow_private.flow_delete_account() returns void
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or coalesce((auth.jwt()->>'iat')::bigint,0) < extract(epoch from now())-300 then
    raise exception 'Sign in again to delete your account';
  end if;
  delete from auth.users where id=auth.uid();
end $$;
revoke all on function flow_private.flow_save(bigint,jsonb),flow_private.flow_delete_account() from public,anon;
grant execute on function flow_private.flow_save(bigint,jsonb),flow_private.flow_delete_account() to authenticated;

-- The Data API exposes invoker functions only. Privileged operations live in a private schema.
create function public.flow_save(expected bigint, snapshot jsonb) returns bigint
language sql security invoker set search_path='' as $$
  select flow_private.flow_save(expected, snapshot);
$$;
create function public.flow_delete_account() returns void
language sql security invoker set search_path='' as $$
  select flow_private.flow_delete_account();
$$;
revoke all on function public.flow_save(bigint,jsonb),public.flow_delete_account() from public,anon;
grant execute on function public.flow_save(bigint,jsonb),public.flow_delete_account() to authenticated;
commit;
