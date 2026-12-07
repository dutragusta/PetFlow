begin;

create table public.petflow_organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 160),
  meta_phone_id text unique check (meta_phone_id ~ '^[0-9]{5,30}$'),
  created_at timestamptz not null default now()
);

create table public.petflow_members (
  organization_id uuid not null references public.petflow_organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('admin', 'operational')),
  primary key (organization_id, user_id)
);
create index petflow_members_user on public.petflow_members(user_id);

-- A private aggregate groups records validated together by the scheduling engine.
create table public.petflow_workspaces (
  organization_id uuid primary key references public.petflow_organizations(id) on delete cascade,
  revision bigint not null default 0 check (revision >= 0),
  snapshot jsonb not null check (
    jsonb_typeof(snapshot) = 'object' and snapshot @> '{"version":1}'::jsonb
  ),
  updated_at timestamptz not null default now()
);

-- Realtime publishes only revisions. The browser reads authenticated data through the API.
create table public.petflow_revisions (
  organization_id uuid primary key references public.petflow_organizations(id) on delete cascade,
  revision bigint not null default 0 check (revision >= 0),
  updated_at timestamptz not null default now()
);

create table public.petflow_webhook_events (
  organization_id uuid not null references public.petflow_organizations(id) on delete cascade,
  event_key text not null check (length(event_key) between 1 and 240),
  kind text not null check (kind in ('message', 'unsupported', 'status')),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  state text not null default 'pending' check (state in ('pending', 'working', 'processed', 'failed')),
  attempts integer not null default 0 check (attempts >= 0),
  queued_at timestamptz not null default now(),
  ready_at timestamptz not null default now(),
  lease_until timestamptz,
  error_code text,
  primary key (organization_id, event_key)
);
create index petflow_webhook_ready on public.petflow_webhook_events (organization_id, queued_at, event_key)
  where state in ('pending','working');

create table public.petflow_ai_usage (
  organization_id uuid not null references public.petflow_organizations(id) on delete cascade,
  day date not null,
  calls integer not null default 0 check (calls >= 0),
  input_tokens bigint not null default 0 check (input_tokens >= 0),
  output_tokens bigint not null default 0 check (output_tokens >= 0),
  primary key (organization_id, day)
);

alter table public.petflow_organizations enable row level security;
alter table public.petflow_members enable row level security;
alter table public.petflow_workspaces enable row level security;
alter table public.petflow_revisions enable row level security;
alter table public.petflow_webhook_events enable row level security;
alter table public.petflow_ai_usage enable row level security;

revoke all on public.petflow_organizations, public.petflow_members, public.petflow_workspaces,
  public.petflow_revisions, public.petflow_webhook_events, public.petflow_ai_usage from public, anon, authenticated;
grant select on public.petflow_members, public.petflow_revisions to authenticated;
grant select, insert, update, delete on public.petflow_organizations, public.petflow_members, public.petflow_workspaces,
  public.petflow_revisions, public.petflow_webhook_events, public.petflow_ai_usage to service_role;

create policy petflow_own_membership on public.petflow_members
  for select to authenticated using (user_id = (select auth.uid()));
create policy petflow_member_revisions on public.petflow_revisions
  for select to authenticated using (
    exists (select 1 from public.petflow_members
      where user_id = (select auth.uid()) and petflow_members.organization_id = petflow_revisions.organization_id)
  );

alter publication supabase_realtime add table public.petflow_revisions;

create function public.petflow_commit(p_org uuid, p_expected bigint, p_snapshot jsonb)
returns boolean language plpgsql set search_path = '' as $$
declare
  next_revision bigint;
begin
  update public.petflow_workspaces
    set snapshot = p_snapshot, revision = revision + 1, updated_at = now()
    where organization_id = p_org and revision = p_expected
    returning revision into next_revision;
  if not found then return false; end if;

  insert into public.petflow_revisions (organization_id, revision)
    values (p_org, next_revision)
    on conflict (organization_id) do update
      set revision = excluded.revision, updated_at = now();

  return true;
end;
$$;

-- Lease only one event per organization. Advisory locking serializes competing workers
-- during claim, while the persisted lease covers work outside the transaction.
create function public.petflow_claim_inbound(p_org uuid)
returns setof public.petflow_webhook_events language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_org::text, 0));
  if exists (select 1 from public.petflow_webhook_events
      where organization_id = p_org and state = 'working' and lease_until > now()) then
    return;
  end if;
  update public.petflow_webhook_events
    set state = 'failed', error_code = 'lease_expired', payload = '{}'::jsonb
    where organization_id = p_org and state = 'working' and lease_until <= now() and attempts >= 5;
  return query
    with candidate as (
      select event_key from public.petflow_webhook_events
      where organization_id = p_org
        and ((state = 'pending' and ready_at <= now()) or (state = 'working' and lease_until <= now()))
      order by queued_at, event_key
      limit 1
      for update skip locked
    )
    update public.petflow_webhook_events e
      set state = 'working', attempts = attempts + 1, lease_until = now() + interval '90 seconds'
      from candidate c
      where e.organization_id = p_org and e.event_key = c.event_key
      returning e.*;
end;
$$;

create function public.petflow_reserve_ai(p_org uuid, p_day date, p_limit integer)
returns boolean language plpgsql set search_path = '' as $$
begin
  if p_limit <= 0 then return false; end if;
  insert into public.petflow_ai_usage (organization_id, day, calls) values (p_org, p_day, 1)
    on conflict (organization_id, day) do update set calls = petflow_ai_usage.calls + 1
    where petflow_ai_usage.calls < p_limit;
  return found;
end;
$$;

create function public.petflow_record_ai(p_org uuid, p_day date, p_input integer, p_output integer)
returns void language sql set search_path = '' as $$
  update public.petflow_ai_usage
    set input_tokens = input_tokens + greatest(0,p_input), output_tokens = output_tokens + greatest(0,p_output)
    where organization_id = p_org and day = p_day;
$$;

revoke execute on function public.petflow_commit(uuid,bigint,jsonb), public.petflow_claim_inbound(uuid),
  public.petflow_reserve_ai(uuid,date,integer), public.petflow_record_ai(uuid,date,integer,integer) from public, anon, authenticated;
grant execute on function public.petflow_commit(uuid,bigint,jsonb), public.petflow_claim_inbound(uuid),
  public.petflow_reserve_ai(uuid,date,integer), public.petflow_record_ai(uuid,date,integer,integer) to service_role;

commit;
