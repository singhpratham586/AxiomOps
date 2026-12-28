-- Apply once as the database owner. Provision a LOGIN role named axiom_api separately.
create schema ops;
revoke all on schema ops from public;
grant usage on schema ops to axiom_api;

create table ops.users (
  id uuid primary key default gen_random_uuid(),
  username text unique not null check (username ~ '^[a-z0-9_-]{3,32}$'),
  name text not null,
  password_hash text not null,
  recovery_hash text not null,
  created_at timestamptz not null default now()
);
create table ops.sessions (
  digest text primary key,
  account uuid not null references ops.users on delete cascade,
  expires timestamptz not null
);
create index sessions_account on ops.sessions(account);
create index sessions_expires on ops.sessions(expires);
create table ops.quota (
  key text primary key,
  hits integer not null,
  expires timestamptz not null
);
create index quota_expires on ops.quota(expires);
create table ops.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  require_second boolean not null default false,
  seq integer not null default 0,
  created_at timestamptz not null default now()
);
create table ops.members (
  workspace uuid references ops.workspaces on delete cascade,
  account uuid references ops.users on delete cascade,
  role text not null check (role in ('Owner','Operator','Viewer')),
  primary key (workspace,account)
);
create index members_by_user on ops.members(account);
create table ops.connectors (
  id uuid primary key default gen_random_uuid(),
  workspace uuid not null references ops.workspaces on delete cascade,
  type text not null check(type in ('webhook','github','statuspage')),
  target text not null,
  credential text,
  hook_digest text unique,
  last_sync timestamptz,
  count integer not null default 0,
  unique(workspace,type,target)
);
create table ops.incidents (
  workspace uuid references ops.workspaces on delete cascade,
  id text not null,
  version integer not null default 1,
  dedup text,
  body jsonb not null check (body->>'status' in ('Open','Rejected','Awaiting approval','Approved','Resolved')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key(workspace,id),
  unique(workspace,dedup)
);
create index incidents_recent on ops.incidents(workspace,updated_at desc);
create table ops.audit (
  id bigint generated always as identity primary key,
  workspace uuid not null references ops.workspaces on delete cascade,
  incident_id text,
  actor text not null,
  event text not null,
  detail text not null,
  at timestamptz not null default clock_timestamp(),
  foreign key(workspace,incident_id) references ops.incidents(workspace,id)
);
create index audit_recent on ops.audit(workspace,id desc);
create index audit_incident on ops.audit(workspace,incident_id);

-- Server-only role. No PostgREST or browser role has access to this schema.
do $$
declare rel text;
begin
  foreach rel in array array['users','sessions','quota','workspaces','members','connectors','incidents','audit']
  loop
    execute format('alter table ops.%I enable row level security', rel);
    execute format('create policy server_access on ops.%I to axiom_api using (true) with check (true)',rel);
  end loop;
end $$;
revoke all on all tables in schema ops from public;
grant select,insert on all tables in schema ops to axiom_api;
grant update on ops.users,ops.workspaces,ops.quota,ops.members,ops.incidents,ops.connectors to axiom_api;
grant delete on ops.sessions,ops.members,ops.connectors,ops.quota to axiom_api;
