// The text corpus is configuration, never inserted into workspaces.
// To change this library, rebuild its vectors with scripts/index-guides.mjs.
export const guides = [
  [
    'Queue backlog',
    'Worker stopped consuming queued messages, pending jobs piling up with zero active consumers after restart, no completions.',
    'A worker may be disconnected from its queue or unable to acknowledge jobs.',
    'Inspect worker health, subscriptions and the oldest outstanding job. Compare consumer counts with the last healthy deployment. After approval, restore one consumer and monitor acknowledgements and duplicate deliveries. Revert if errors rise. Verify that backlog age falls.',
  ],
  [
    'Dependency outage',
    'External service reports degraded performance, partial outage, elevated errors, regional incident or service disruption on its public status page.',
    'A dependency outage may overlap the affected traffic. A public status report alone cannot establish impact.',
    'Compare affected components, region and start time with internal errors. Check a read-only request through the affected path. Consider an approved fallback only if it preserves data consistency. Confirm recovery in the application as well as on the provider status page.',
  ],
  [
    'Request latency',
    'Slow responses, high p95 latency, requests timing out, elevated 504 gateway timeout errors, upstream delays.',
    'A slow upstream call or a saturated request pool may be exhausting the timeout budget.',
    'Compare latency by endpoint, region and dependency. Inspect the slowest span and queue time. Test a limited traffic reduction or rollback after review. Verify p95 latency and timeout rate over a normal traffic interval.',
  ],
  [
    'Database capacity',
    'Database connections exhausted, too many connections, pool wait timeout, PostgreSQL lock contention, long running queries.',
    'Database connections or locks may be held longer than expected.',
    'Inspect active sessions, pool wait time and blocking transactions. Compare with recent traffic and deployment changes. Review a targeted fix with the database owner before interrupting work. Verify pool headroom and transaction success.',
  ],
  [
    'Authentication',
    'Login sign in fails with 401 unauthorized, invalid token, expired session, authentication error, SSO failure.',
    'An identity token, session or provider configuration may no longer be valid.',
    'Compare an affected sign-in with a known healthy account. Inspect expiry, issuer, audience and clock skew without copying credentials. Review any identity configuration change. Verify sign-in and sign-out while preserving access restrictions.',
  ],
  [
    'Authorization',
    'Permission denied, access forbidden 403, missing role or scope, user cannot access resource.',
    'The requested operation may fall outside the caller’s current role or scopes.',
    'Verify the intended role and resource owner. Compare effective permissions with the documented minimum. Have an owner approve a narrowly scoped correction. Test the intended operation and verify unrelated resources stay inaccessible.',
  ],
  [
    'Rate limits',
    '429 too many requests, throttling, API quota or rate limit exceeded, requests rejected due to burst of traffic.',
    'A request burst or retry loop may have consumed the available quota.',
    'Identify the caller and check quota reset headers. Compare retries to successful requests. Apply approved backoff and concurrency limits without purchasing more capacity. Verify throughput and that 429 responses decline.',
  ],
  [
    'Release regression',
    'New deploy causes regression, application crash, elevated 500 internal server errors after rollout of a new release.',
    'A release or configuration change may correlate with the new failure.',
    'Compare error signatures and version distribution before and after deployment. Reproduce with the smallest affected request. Review rollback compatibility and data migrations before reverting. Verify stable error rates and core workflows.',
  ],
  [
    'Build failure',
    'GitHub Actions workflow test suite fails in CI build, broken dependency, installation error, pipeline failed.',
    'The build environment or a dependency change may explain the failed job.',
    'Locate the first failing step. Compare lockfile, runtime and runner with the last successful run. Reproduce on a clean checkout and propose a minimal change. Verify both the failed job and the complete required checks.',
  ],
  [
    'Resource pressure',
    'Out of memory OOM killed, process restarting under high load, memory leak or CPU saturation.',
    'Resource pressure may be causing process restarts or degraded throughput.',
    'Compare resource use per instance with restarts and workload. Check recent limits, allocations and deploys. Review load shedding or rollback before acting. Verify sustained headroom, successful requests and stable process counts.',
  ],
  [
    'Storage',
    'Disk full, insufficient space, storage capacity exhausted, cannot write files or persist data.',
    'Storage or inode exhaustion may be blocking writes.',
    'Check capacity, inode use and growth by volume. Identify the writer and retention requirements. Confirm a backup and approval before any cleanup. Verify writes and free space without removing required records.',
  ],
  [
    'Data freshness',
    'ETL import sync delayed, stale records, failed batch data pipeline, missing new records, last successful import was hours ago.',
    'A batch job or integration may have stopped advancing its checkpoint.',
    'Compare the last successful watermark with the source and destination. Inspect the first failed batch and schema changes. Review an idempotent replay of a small range. Reconcile counts, unique IDs and the new watermark.',
  ],
  [
    'Data quality',
    'Malformed record schema validation error missing columns unexpected field type failed to parse CSV invalid payload.',
    'The incoming record format may differ from the expected schema.',
    'Inspect the failing field and compare it with a valid sample and the current contract. Test a mapping change on an isolated copy. Confirm row counts, values and rejected rows before replay.',
  ],
  [
    'Duplicate processing',
    'Duplicate payment, double charge or same transaction processed twice, request retried multiple times, duplicate order.',
    'A retry may have produced more than one record for the same business event.',
    'Reconcile external references, timestamps and idempotency keys with the source of truth. Pause manual retries. Require financial owner review for any corrective action. Confirm one intended outcome and reconcile downstream records.',
  ],
  [
    'Fulfilment delay',
    'Customer paid order has not shipped, carrier pending dispatch, delivery missed, delayed shipment awaiting pickup.',
    'A fulfilment handoff may be waiting for stock, release or carrier pickup.',
    'Trace the order from payment capture through allocation, pick and dispatch. Confirm actual stock and carrier scan times. Review reassignment with fulfilment before acting. Verify the new dispatch reference and a single payment.',
  ],
  [
    'Inventory mismatch',
    'Stock count mismatch, warehouse empty while ERP shows inventory, oversold or out of stock items.',
    'Stock records may be out of sync across locations or reservations.',
    'Compare on-hand, reserved and available quantities at the same time and location. Reconcile open transfers and the last stock update. Have inventory control approve any correction. Verify counts in both systems.',
  ],
  [
    'Webhook delivery',
    'Webhook deliveries failed, callback endpoint unreachable, signature verification error, event not received.',
    'An incoming event may have failed delivery or validation.',
    'Match the sender delivery ID to receiver logs. Confirm endpoint, content type and authorization configuration without exposing tokens. Review a replay with the same event ID. Verify receipt and a single stored record.',
  ],
  [
    'Connectivity',
    'DNS resolution failed, connection refused, TLS handshake or certificate error, network unreachable.',
    'A name resolution, certificate or connectivity problem may be preventing a connection.',
    'Compare DNS and certificate health for the affected service with the known configuration. Check the provider incident timeline. Review any correction with the service owner. Verify a normal authenticated request with certificate validation enabled.',
  ],
  [
    'User interface',
    'Broken UI button does not work, blank page, frontend layout bug, mobile display rendering issue or accessibility defect.',
    'A client-side regression may be affecting a particular environment or interaction.',
    'Capture the affected browser, viewport and exact reproduction steps. Compare with a known working version. Propose a targeted fix, then verify keyboard and pointer use on both small and large screens.',
  ],
  [
    'Feature request',
    'Request to add a new feature, enhancement or improvement, proposal for additional functionality, documentation question.',
    'This may be an enhancement or documentation request rather than a service interruption.',
    'Confirm whether an existing behavior has regressed. Record the expected behavior and acceptance criteria. Have the owning team review priority. Verify the agreed outcome with the reporter before closing.',
  ],
]
