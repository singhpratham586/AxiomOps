-- Run after schema.sql. Existing logins keep working until a user verifies enrollment.
alter table ops.users
  add column mfa_secret text,
  add column mfa_last bigint,
  add column mfa_codes text[] not null default '{}',
  add column mfa_pending text,
  add column mfa_pending_until timestamptz,
  add column mfa_pending_session text,
  add constraint mfa_active_state check (
    (mfa_secret is null and mfa_last is null and cardinality(mfa_codes) = 0)
    or (mfa_secret is not null and mfa_last is not null and mfa_pending is null)
  ),
  add constraint mfa_setup_state check (
    num_nonnulls(mfa_pending, mfa_pending_until, mfa_pending_session) in (0, 3)
  );

alter table ops.sessions add column sso_at timestamptz;
