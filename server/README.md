# AxiomOps demo service

The workspace runs against a local SQLite database. Every connector name refers to a synthetic dataset. No API keys, customer data, identity provider or external network calls are involved. All changes, including fulfilment changes, stay in the local database. This guide describes the local server. The public Vercel demo uses the isolated browser checkpoints described in the [project guide](../README.md).

## Run and verify

Use Node.js 22.16 or newer. From the project root, run `npm ci`, then `npm run dev`. For the compiled build run `npm run build` and `npm start`. The server serves the interface and API on the same origin. Node 22 may print an experimental SQLite warning.

The first API call creates `data/axiomops.sqlite`. To try another clean dataset, set the `AXIOM_DB` environment variable to an unused writable path before starting the process. Use `:memory:` for a disposable run. Schema version 1 lives in [001_initial.sql](001_initial.sql). The migration and initial seed run in transactions.

```sh
npm test
node server/views.check.mjs
node server/evaluate.mjs
node server/evaluate.mjs --dataset
```

The test suite uses an in-memory database except for the restart test, which creates a temporary isolated file. The separate view check renders every workspace module against real engine snapshots for both domains and all six roles. It requires the development dependencies. Evaluation and dataset commands print JSON for both domains. They have no dependency on the state of an existing workspace.

## Walkthrough

1. Open the Northstar Retail workspace and select incident **INC-1042**. The linked order ORD-8842 has a captured payment and no dispatch.
2. Start an investigation. The system retrieves the order, payment, stock listing, warehouse counts and shipment record in sequence. The current run stores an immutable copy of each read.
3. Compare the listing of 12 units with East’s available stock of zero. West has 28 and the order requires three. Captured payment contradicts a payment hold. Rule scores measure the share of satisfied conditions.
4. Review the proposal to reassign fulfilment. As the demo Operations Manager, approve the change. The engine updates the simulated order, reads it back, and records the approval, execution and verified result. Earlier evidence still shows the East assignment.
5. Open the audit trail and search for the incident ID. A correlation ID combines the incident and run number. To repeat the scenario, create a new **Delayed shipment** with **Standard** evidence.

For a blocked path, select conflicting or missing records on creation. To test an outage, disconnect Snowflake before starting a standard delayed shipment investigation. Reconnect it and run the blocked investigation again. To check the policy gate, lower the impact limit below the incident amount, then restore it. The approval is reevaluated immediately. Switch the demo role to Analyst to test permissions.

Atlas Industries uses separate procurement, supplier, materials, purchase order and production data. **INC-2042** demonstrates late supplier dispatch. The legacy adapters normalize uppercase headers and string values before running the same evidence logic.

### Add a workspace

Open Deployments, select **Deploy workspace**, name it and select Retail or Manufacturing. Set its whole-dollar impact threshold and review the template. Activation installs independent connector fixtures, source records, seeded history and versioned workflows in one transaction. Select the workspace and run its starter incident to validate the setup. The templates determine field mappings and available incident types. The demo supports up to 20 local workspaces.

## How it runs

```mermaid
flowchart LR
  Browser --> HTTP[Node HTTP API]
  HTTP --> Session[Demo session and role]
  Session --> Engine[Incident state machine]
  Engine --> Source[Read synthetic adapters]
  Source --> Evidence[Normalized evidence snapshots]
  Evidence --> Rules[Compare two hypotheses]
  Rules --> Policy[Evidence and impact checks]
  Policy --> Human[Human decision]
  Human --> Verify[Atomic change and readback]
  Engine --> Audit[(SQLite audit trail)]
  Verify --> Audit
```

An investigation persists its run number, start time and next step. State requests and commands advance elapsed steps at 1.15-second intervals. After a restart the next request resumes the run. The first workspace snapshot starts a 65-second timer for one additional synthetic alert. The event appears on the next poll after that interval. There is no independent background worker. Polling never approves a proposal.

The evidence evaluator requires a single fully matched hypothesis and rejects conflicting fields. Missing connectors or insufficient records block progress. The system checks the impact limit, input equality, connector availability and 30-minute expiry at approval time. A proposal identifier binds a human decision to the exact run. The server derives the permitted edit from the rule and rechecks the resulting source record in the same transaction. The unique execution key allows only one verified resolution per incident. Repeating an already successful approval has no further effect.

The simulated event counters and latency use a deterministic varying signal per online adapter at each UTC second. The 60-second counter sums that signal using the current connector count. Incident counts, decisions, source totals and audit history come from SQLite. The synthetic stream measures neither network performance nor real enterprise traffic.

```mermaid
erDiagram
  TENANTS ||--o{ CONNECTORS : configures
  TENANTS ||--o{ INCIDENTS : owns
  TENANTS ||--o{ WORKFLOWS : versions
  TENANTS ||--o{ AUDIT : records
  INCIDENTS ||--o{ RECORDS : links
  CONNECTORS ||--o{ RECORDS : supplies
  RECORDS ||--o{ EVIDENCE : snapshots
  INCIDENTS ||--o| EXECUTIONS : resolves
  INCIDENTS o|--o{ AUDIT : traces
```

Tenant identifiers participate in composite primary and foreign keys. Business entities derive from stored source references, including the customer reference on the order. Evidence nodes represent actual source reads. Workflow runs copy the selected steps and version into the incident. Earlier workflow versions and previous runs’ evidence remain in SQLite. The session table represents a single local demo user with access to all workspaces.

## HTTP interface

All responses use JSON and include an `X-Request-ID` header. Errors return `error` and `correlationId`. Send `Content-Type: application/json` for commands and retain the `axiom_demo` cookie. The initial role is Operations Manager. Reads default to tenant `retail`. Commands require the tenant ID.

| Endpoint | Response |
| --- | --- |
| `GET /api/state?tenant=retail` | Workspace snapshot with incidents, evidence, ranked causes, graph relationships, activity, connectors, workflows, policy and role |
| `GET /api/telemetry?tenant=retail` | Simulated 60-second volume, current rate, latency, online count and connector status |
| `GET /api/evaluate?tenant=manufacturing` | Fresh, domain-specific rule evaluation with individual predictions |
| `POST /api/action` | Updated state and, when relevant, `createdId` or the new tenant |

For example, start an investigation with this body.

```json
{"tenant":"retail","action":"investigate","id":"INC-1042"}
```

| Action | Additional fields |
| --- | --- |
| `create` | `title`, `description`, `category`, `severity`, `impact`, `variant`. Variant options are standard, alternate, conflict or incomplete. If category is omitted, a keyword matcher selects the fixture family. |
| `detect` | Generate a simulated incoming exception. |
| `assign` | Incident `id` and `assignee`. |
| `investigate` | Incident `id` in Open, Rejected or Blocked status. |
| `approve`, `reject`, `request` | Incident `id` and the current `action.proposalId` sent as `proposalId`. Request reopens the incident. |
| `sync`, `toggle` | Connector `id`. Sync reads local fixtures and records the successful read. Toggle changes availability. |
| `workflow` | `name`, `category`, `steps`, `published`. Include `id` and `version` when editing. Required steps and ordering are checked server-side. |
| `run` | Published workflow `id` and `incidentId` with a matching category. |
| `policy` | Whole-dollar `limit` from 0 through 100,000,000. |
| `deploy` | Unique `name`, `domain` (Retail or Manufacturing), optional `limit`. |
| `role` | A `role` from the snapshot. This switches the demonstration persona for the current browser session. |

## Reproducible evaluation

The generator emits 120 synthetic cases per domain. Each case has a unique identifier, expected label, relevant record IDs and source data. It varies quantities, record order and input quality across standard, alternate, conflicting, missing and renamed-field examples. The expected labels are declared separately from the classifier. These are regression fixtures based on the same scenario families as the demo. They do not constitute an independent customer validation set.

| Domain | Method | Correct / 120 | Reference precision | Unsupported claims |
| --- | --- | ---: | ---: | ---: |
| Retail | Category baseline | 60 | No references | 120 / 120 |
| Retail | Single record | 56 | 60 / 92 | 120 / 120 |
| Retail | Correlated rules | 100 | 160 / 160 | 0 / 60 |
| Manufacturing | Category baseline | 60 | No references | 120 / 120 |
| Manufacturing | Single record | 60 | 20 / 25 | 120 / 120 |
| Manufacturing | Correlated rules | 100 | 165 / 165 | 0 / 60 |

Accuracy counts exact matches, including appropriate abstention on incomplete and contradictory inputs. The correlated rules matched 83.3% of cases in each domain. They correctly abstained on 40 ambiguous inputs and missed 20 causes after field names changed. This falls short of 85%. Evidence precision counts references relevant to the expected diagnosis among emitted references. The API uses zero when no references were emitted. A diagnosis is unsupported if its label is incorrect or its citations omit any necessary record. Abstentions are excluded from the unsupported-claim denominator. Latency in the report measures mean local prediction CPU-path elapsed time in milliseconds and changes on each run. It excludes network, persistence and the staged UI timeline. The benchmark makes no LLM calls.

## Threat model and limits

The demo is intentionally open to anyone who can reach the local server. Its 12-hour HTTP-only, same-site cookie selects a demo role. Administrators and Operations Managers can manage data and decide on proposals. Analysts create, assign, investigate, run workflows and sync. Approvers decide on proposals. Auditors and Viewers can inspect state. Every visitor can change roles and select any workspace. This is a teaching aid for policy enforcement, with no identity verification or private tenant membership.

The service bounds JSON requests to 16 KiB, rate-limits each client address to 300 requests per minute, uses parameterized SQL, checks active proposals and isolates failed commands in a savepoint. Denied commands leave an audit event. The local database, backups and development server must stay private. Use synthetic input only. Source text and descriptions do not execute commands. No arbitrary connector URLs, credentials or untrusted scripts are accepted.

Before use with real organizations, add authenticated tenant membership, managed identity and secrets, durable external job processing, actual adapter validation and reauthorization, transaction-safe external idempotency, encrypted storage, protected audit retention, server-side pagination and monitoring. Current snapshots return the full local workspace. The service targets a small demo dataset.

