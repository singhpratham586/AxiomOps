# AxiomOps

**Connect. Investigate. Resolve.**

[Open the live demo](https://axiomops.vercel.app/) · [Investigate a paid order](https://axiomops.vercel.app/app/incidents/INC-1042?tenant=retail) · [Operations workspace](https://axiomops.vercel.app/app/dashboard) · [Service guide](server/README.md)

A customer paid yesterday. The storefront lists stock. The warehouse has nothing to pick. **Should an operator charge the customer again, wait for a carrier, or move the order?**

AxiomOps traces that question across five records. It ranks explanations by their supporting evidence, checks what a proposed change would cost, and waits for a human decision. The operator gets a readback of the changed order and an audit history.

This is a working portfolio demo with synthetic enterprise data. The investigation engine uses deterministic rules. No API keys, customer systems, or paid model calls are needed to try it.

![Animated 2D investigation pipeline. Five source records converge on an inventory mismatch. Policy and human approval gate reassignment and verification.](docs/pipeline.svg)

## Try the incident in two minutes

1. Start on the [landing page](https://axiomops.vercel.app/). Drag the particle core or use its arrow keys. Select a system to inspect its connection and record count. The six orbiting systems represent the retail workspace.
2. In **Use cases**, select **Delayed shipment** and **Start investigation**. Watch the evidence arrive. Select **Review proposal** to continue the same case in the application.
3. Select a stage in the **Resolution pipeline** to inspect the evidence, policy or decision behind it. Select **Follow live** to resume tracking the current stage.
4. Review the East and West stock counts. Select **Approve & execute** and confirm the simulated change. The case closes only after the engine reads back the West assignment.
5. Open **Audit** from the timeline. Find the approval, the write and its verification under the same incident and run number. Refresh the case to check persistence.

Already resolved it? Create a new **Delayed shipment** with **Standard** evidence. A private browser window starts an independent hosted demo.

## Why the investigation reaches this conclusion

| Source | Evidence in INC-1042 | What it changes |
| --- | --- | --- |
| Shopify | ORD-8842 needs 3 units at East | Establishes the quantity and current assignment. |
| Stripe | Payment captured | Contradicts a payment hold. A second charge would be the wrong operation. |
| SAP ERP | 12 units listed | Explains why the order was accepted. |
| Snowflake | East has 0 units and West has 28 | Identifies the discrepancy and a feasible alternative. |
| FedEx | Dispatch pending | The order has yet to leave the warehouse. |
| Salesforce | Connected, outside this investigation | The customer record is unnecessary for the stock decision. |

The best-supported explanation is **inventory mismatch**. The proposed action changes the fulfilment warehouse, leaving payment untouched. The estimated impact of $4,800 falls within the retail limit of $25,000. Policy eligibility still requires an operator's approval.

### What can stop a write?

| Experiment | Expected outcome |
| --- | --- |
| Create an incident with conflicting stock records. | The investigation blocks. The operator can inspect the conflicting evidence. |
| Disconnect Snowflake and investigate a fresh delayed shipment. | The missing source blocks the investigation. Reconnect and rerun it. |
| Lower the retail impact limit below $4,800 after a proposal is ready. | The policy check denies execution. Restore the limit to continue. |
| Switch the demo role to Analyst. | The analyst can investigate. A manager, administrator or approver must decide. |
| Reject a proposal or request a new investigation. | The prior proposal cannot be used to execute a change. |
| Repeat an approved command within the same history. | The unique execution key prevents another simulated write. |

The [engine tests](server/engine.test.mjs) also simulate a target that silently ignores a write. A failed readback rolls back the transaction. This guarantee applies to the SQLite simulation. A remote fulfilment API would require its own idempotency key, retries and reconciliation.

## Architecture

```mermaid
flowchart LR
  UI["React · Three.js · GSAP"] --> T["Request transport"]
  T -->|Hosted| F["Vercel Function"]
  T -->|Local| N["Node HTTP"]
  F <-->|Sealed checkpoint| B["Browser storage"]
  F --> M["Per-request SQLite"]
  N --> L["Local SQLite file"]
  M --> E["Shared investigation engine"]
  L --> E
  E --> R["Read records and rank causes"]
  R --> P{"Evidence and policy pass?"}
  P -->|No| H["Block and explain"]
  P -->|Yes| A{"Human decision"}
  A -->|Approved| W["Write and read back"]
  A -->|Reject or reopen| H
  W --> V["Audit outcome"]
  H --> V
```

**Two workspaces share one engine.** Northstar Retail uses orders, inventory, payment, warehouse and shipping fixtures. Atlas Industries uses a procurement API, supplier spreadsheets, purchase orders, materials and a production plan. The [adapters](server/scenarios.mjs) normalize legacy column names and numeric strings before applying evidence rules. Each workspace has its own records, connector state, workflows and policy threshold.

**A read can advance an investigation.** The engine stores the current step and start time. A poll advances the elapsed steps at 1.15-second intervals. A reload resumes the investigation. A poll cannot approve a proposal. A synthetic exception is scheduled after the first workspace read. The telemetry heartbeat is a deterministic simulation, independent of actual site latency.

**The two persistence modes serve different purposes.**

- The public build invokes [one Vercel Function](api/demo.js). It restores verified rows in a fresh in-memory SQLite database for each request. A changed state returns as a compressed, authenticated AES-GCM checkpoint stored in the visitor's browser for up to 12 hours. Web Locks serialize requests across supported same-origin tabs. A fresh browser profile gets a separate simulation.
- The local build uses a persistent SQLite file at `data/axiomops.sqlite`. It supports the same investigations and decisions through the [local HTTP API](server/README.md#http-interface). Set `AXIOM_DB=:memory:` for a disposable run.

**Security boundary.** Use synthetic data only. The public checkpoint is a bearer snapshot. Someone with a copy can replay it or branch the simulation. A checkpoint can expire or be cleared, and changes do not sync across devices. Role switching is intentional for the demo. There is no verified identity, private organization membership, durable remote job queue or live connector write. Production deployments would need those controls and an authoritative server-side ledger.

## Does correlating evidence help?

Run `node server/evaluate.mjs` to generate a fresh report, or open the [evaluation lab](https://axiomops.vercel.app/app/evaluations). The [fixture generator](server/evaluate.mjs) emits 120 cases per domain, including alternate causes, reordered records, ambiguity and schema changes.

| Approach | Retail correct | Manufacturing correct |
| --- | ---: | ---: |
| Default cause for the incident category | 60 / 120 | 60 / 120 |
| Highest-ranked cause from a single record | 56 / 120 | 60 / 120 |
| Correlated rules with abstention | **100 / 120** | **100 / 120** |

The 83.3% figure includes 40 correct abstentions per domain. The other 60 correct cases have a supported diagnosis. Each domain's 20 misses came from renamed fields. A useful next experiment would test schema mapping against unseen column aliases and measure whether the engine can recover diagnoses without increasing unsupported claims.

A displayed rule match is the fraction of conditions satisfied. It is not a calibrated probability. These are regression fixtures from the same scenario families as the demo. Generalization to real incidents remains unmeasured.

## Run locally

Use Node.js 22.16 or later and npm. From a clone of this repository run the following.

```sh
npm ci
npm run build
npm start
```

Open [localhost:4173](http://127.0.0.1:4173). For live edits use `npm run dev`. On Windows, **Launch AxiomOps.cmd** opens the compiled app after the build. Optional Docker setup is available with `docker compose up --build`.

### Tests

```sh
npm test
npm run test:views
npx playwright install chromium
npm run test:browser
npm run test:workspace
node server/evaluate.mjs --dataset
```

Set `BROWSER_PATH` to an existing Chrome executable to skip the Chromium download. The browser suites use separate temporary databases. To check a deployed, visitor-isolated demo, set `BASE_URL` to its HTTPS origin and run `npm run test:public`. This test approves a simulated case, reloads, checks the audit entries and verifies that a second visitor sees an open case.

### Deploy a separate copy on Vercel

Import the repository as a Vite project with Node.js 24.x or newer. Configure `AXIOM_DEMO_KEY` as a sensitive server-only variable containing 32 random bytes encoded as 64 hexadecimal characters. Use a distinct value for each environment. Changing this key invalidates previous demo checkpoints. The included [Vercel configuration](vercel.json) selects hosted mode and preserves direct links under `/app`. Keep databases and secrets outside the repository.

## Interaction design

The landing page renders the silver core with a Three.js particle shader and the application connections with SVG. GSAP handles the typography, parallax and pointer lighting. The custom pointer is limited to the landing page and can be disabled beneath the core. Touch and text entry retain native behavior. Reduced motion, keyboard navigation, a lightweight Canvas fallback and offscreen rendering limits keep the interactions optional.

[Service API, schema and threat model](server/README.md) · [Third-party notices](NOTICES.txt)

