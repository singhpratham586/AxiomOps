-- Existing password identities remain unchanged. Never match identities by email.
alter table ops.users
  alter column password_hash drop not null,
  alter column recovery_hash drop not null,
  add column google_sub text unique,
  add column google_email text,
  add constraint user_identity_required check (
    (password_hash is not null or google_sub is not null) and
    (password_hash is null) = (recovery_hash is null) and
    (google_sub is null) = (google_email is null)
  );

create table ops.identity_requests (
  digest text primary key,
  nonce text not null,
  linking uuid references ops.users(id) on delete cascade,
  session_hash text not null,
  expires timestamptz not null
);
alter table ops.identity_requests enable row level security;
create policy server_access on ops.identity_requests to axiom_api using(true) with check(true);
grant select, insert, delete on ops.identity_requests to axiom_api;
create index identity_requests_expires on ops.identity_requests(expires);
create index identity_requests_linking on ops.identity_requests(linking);
