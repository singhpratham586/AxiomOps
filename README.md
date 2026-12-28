# AxiomOps

[Website](https://axiomops.vercel.app/) · [Open your workspace](https://axiomops.vercel.app/app/dashboard) · [Connect a source](https://axiomops.vercel.app/app/connectors) · [Review approvals](https://axiomops.vercel.app/app/approvals)

**Connect. Investigate. Resolve.**

AxiomOps turns incoming issues, outages and alerts into a shared incident record. An operator collects evidence and proposes a plan with or without AI. The team reviews that exact version, carries out the work and records how it verified the result.

![Animated pipeline from GitHub, service status, webhook and CSV intake through evidence, AI or human investigation, approval, manual remediation, verification and the PostgreSQL audit log.](docs/pipeline.svg)

## Your first investigation

1. [Create an account](https://axiomops.vercel.app/app/dashboard) and save your one-time recovery code in a password manager. Each account starts with a private, empty workspace. Use the workspace switcher to create another team.
2. Open **Connectors**. Select **GitHub Issues**, enter an authorized repository in `owner/repository` format, connect it, then choose **Sync now**. You can also create a case directly in **Incidents**.
3. Open an incident. Assign an operator and use **Add evidence** to record an observation. Click any step in the live 2D pipeline to see what has happened.
4. Choose **Generate with Qwen** to create an editable draft on this device. You can also use **Investigate with AI** to search response guides, or **Propose manually** for a plan of your own.
5. In **Approvals**, compare the proposed explanation with the evidence. Reject it to request another investigation or approve the plan. **Policies** can require another operator to approve.
6. Perform the approved work in the source system. Select **Verify resolution** and record what you checked and what changed. Find the resulting entries in the audit trail.

An approval authorizes a plan inside AxiomOps. A human performs the fix and attests to the outcome. The connectors do not close GitHub issues, change deployments or write to customer systems.

## Choosing an investigation method

| Action | Where the incident is processed | What you get |
| --- | --- | --- |
| **Generate with Qwen** | A WebAssembly worker in this browser | An editable cause hypothesis, a diagnostic step, a proposed remedy and a recovery check. Review the draft against the original evidence before submitting it. |
| **Investigate with AI** | Supabase Edge Function, after you confirm the fields | A semantic match against a response guide and related resolved cases. The result goes directly to the approval queue. |
| **Propose manually** | AxiomOps only | Your own hypothesis and plan. Useful on a phone, a metered connection or an inconclusive investigation. |

### Local generation

[The generator](src/live/generate.js) loads [Qwen2.5 0.5B Instruct Q4_K_M](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF) through wllama. The first run downloads about **491 MB** from Hugging Face. A pin to a specific revision and a SHA-256 check protect against a changed or incomplete file. Browser storage is best effort. Private browsing or low disk space can require another download. Use a recent desktop browser with memory to spare. Canceling or closing the dialog leaves the incident unchanged.

The model receives the incident title, severity and a bounded excerpt that preserves the first and most recent observations. A local keyword match can include one of the bundled runbooks. A JSON schema constrains the output shape. The model is small and can misread evidence, invent observations or suggest a regression. Check actual logs and independently define a measurable recovery condition and a rollback threshold. No incident text is sent to the model host. Only the reviewed proposal is submitted back to AxiomOps. Model attribution on a browser proposal is supplied by the client. The API enforces permissions, version checks and approval rules regardless of that label.

## Sign-in, linking and recovery

- **Enable MFA** from your profile under **Account security → Set up MFA**. Scan the locally generated QR code with a time-based authenticator, then enter its six-digit code. Keep all eight one-use backup codes in a password manager. The password recovery code is separate. Password reset still requires the second factor.
- **Lost device** — sign in with a backup code. Disable MFA using another valid code and enroll your replacement device. Replacing backup codes invalidates the entire former set. Keep multiple unused codes available. There is no self-service override after losing every factor.
- **Existing account** — choose **Account security → Link Google account** and verify your password and any enrolled second factor. Linking ends other sessions. Signing in with a previously unknown Google identity creates a separate private workspace. A matching email never grants access to a team.
- **Google accounts** — the [public deployment](https://axiomops.vercel.app/app/dashboard) accepts personal Gmail and managed Google Workspace accounts. Choose **Continue with Google**. If MFA is enabled, AxiomOps requests an authenticator or backup code before opening your workspace. Sign in again within five minutes before changing MFA on a Google-only account.
- **Identity boundaries** — the server verifies the Google signature, issuer, audience, lifetime and single-use sign-in challenge. A signed hosted domain controls Workspace access. A personal account must have a verified `@gmail.com` address. Other consumer email domains are excluded. AxiomOps identifies accounts using the stable Google subject and checks membership separately. [Google’s ID token validation guide](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token) explains the claims. SAML, SCIM and organization-wide enforcement are outside this release.

[Privacy and data handling](https://axiomops.vercel.app/privacy.html) · [Identity verifier](live/google.mjs) · [Authenticator and backup codes](live/mfa.mjs)

## What arrives from each source

| Source | How to connect | Import behavior |
| --- | --- | --- |
| GitHub Issues | Public repository or a fine-grained token with Issues read access for the chosen repository | Each sync examines the 30 most recently updated open items, excluding pull requests. |
| Service status | Select Cloudflare, GitHub, OpenAI or Vercel | Sync imports unresolved events from the official public feed. A healthy feed can return zero incidents. |
| Webhook | Create a named webhook and save the displayed bearer token once | Send one JSON incident per request. Disconnecting immediately revokes that token. |
| CSV | Upload UTF-8 with a header row | Up to 100 rows and 128 KiB. Only title is required. Include stable external IDs for repeat imports. |

GitHub and status feeds use operator-triggered sync. Identical source references are deduplicated. Importing again leaves the original evidence and review history intact. A new incident should have a new external ID. Disconnecting preserves imported records.

### Webhook contract

Set `AXIOM_HOOK_TOKEN` in the sending system's secret store. Keep it out of URLs, version control and logs. This is an AxiomOps JSON intake endpoint, so map vendor-specific payloads to these fields first.

```sh
curl --fail-with-body https://axiomops.vercel.app/api/hooks \
  -H "Authorization: Bearer $AXIOM_HOOK_TOKEN" \
  -H "Content-Type: application/json" \
  --data '{"externalId":"job-701","title":"Order import stalled","severity":"High","description":"No successful imports in 15 minutes."}'
```

A first delivery returns `{"received":true,"created":true}`. Replaying the same reference on that webhook returns `created:false`. Use Low, Medium, High or Critical for severity. CSV accepts the same four property names as headers.

## Where trust changes

```mermaid
flowchart LR
  UI[React workspace] -->|HttpOnly session| API[Vercel functions]
  Google[Google Identity Services] -->|Signed ID token via browser| API
  UI -->|Local draft| Qwen[Qwen in a browser worker]
  Qwen -->|Editable plan| UI
  Hook[External sender] -->|Bearer| API
  API -->|Read only| Sources[GitHub and public status feeds]
  API -->|TLS and pooled transactions| PG[(Supabase PostgreSQL)]
  API -->|Confirmed text only| GW[Supabase Edge Function]
  GW --> AI[GTE-small encoder]
  AI -->|384 dimensional vector| API
  PG --> Review[Versioned approval]
  Review --> Human[Operator verifies outcome]
  Human --> API
```

- **Identity.** Username and password accounts use salted scrypt hashes, 12-hour revocable sessions and single-use recovery codes. Password changes rotate the recovery code and revoke other sessions. Usernames are independent of email addresses. Verify the recipient's username through a trusted channel before granting access.
- **Authorization.** Owners manage members, sources and policy. Operators can investigate, import, sync and review. Viewers can read the workspace. Owners add existing accounts in **Team**. The API checks membership for each workspace, including after a slow external call. A browser cannot switch its own role.
- **Storage.** The database lives in a private PostgreSQL schema. Only the server connects with a dedicated restricted login. Row-level security allows the server role. Tenant checks are implemented by the API. The runtime role can insert and read audit rows but cannot change or delete them. GitHub tokens use authenticated encryption bound to the workspace and connector. Webhook tokens and session identifiers are stored as digests.
- **Concurrency.** Source requests and model inference take place outside database transactions. The server locks the workspace, rechecks permissions and compares the submitted incident version before committing a proposal or decision. Stale actions return HTTP 409. The audit entry and state change commit together.
- **Guide retrieval.** [The investigation adapter](live/ai.mjs) uses a real neural encoder, [GTE-small on Supabase](https://supabase.com/docs/guides/functions/ai-models). After confirmation it sends the English incident title, description and severity to a server-authenticated Edge Function. Long inputs use the beginning and end. A 384-dimensional vector ranks [20 operator guides](live/guides.mjs) and the latest 150 resolved, AI-indexed cases in this workspace. No paid model fallback is configured.
- **Interpreting the result.** The top guide supplies a written hypothesis and checklist when cosine similarity reaches 0.84 and beats the next guide by 0.012. Otherwise the system reports an undetermined cause and asks for evidence. Related cases need a similarity of 0.91. These are retrieval heuristics, not calibrated probabilities. This retrieval path ranks existing guidance. Use Qwen for new prose. Review the concrete observations and any related case before approving.
- **Limits.** The workspace view refreshes every 45 seconds while visible and after changes. This deployment bounds each workspace at 500 incidents and 30 connectors, and loads the latest 300 audit events. Hosted guide searches are limited to 10 per user per hour and 40 per workspace per day, subject to provider availability. Use a manual proposal when the model is unavailable.

## Run your own installation

Use Node.js 22.16 or newer, npm and a new PostgreSQL database. Keep development and production separate.

1. As a database administrator create a dedicated login named `axiom_api` with a unique random password and no administrator privileges. Apply [live/schema.sql](live/schema.sql), [live/mfa.sql](live/mfa.sql) and [live/google.sql](live/google.sql) once each, in order, as the database owner. Existing installations with the base schema need only the two new migrations. The runtime login must not own the schema.
2. Copy [.env.example](.env.example) to `.env`. Set `DATABASE_URL` to the runtime connection string. For Supabase, use the transaction pooler on port 6543 with username `axiom_api.PROJECT_REF` and no query parameters. The driver verifies TLS using the [Supabase CA](https://supabase.com/docs/guides/platform/ssl-enforcement). Only loopback connections allow plain PostgreSQL.
3. Set `AXIOM_KEY` to 32 random bytes encoded as 64 hexadecimal characters. Back it up securely. It encrypts authenticator secrets and GitHub credentials. Rotate only with a migration that re-encrypts both or users may lose access. For hosted guide retrieval, generate a separate 32-byte random hex token. In [edge/index.ts](edge/index.ts) replace the verifier with the SHA-256 digest of that token string. Deploy the function as `incident-embedding` in the same Supabase project. It implements its own bearer authentication, so use the custom-auth deployment mode with gateway JWT verification off. Set `AXIOM_MODEL_URL` to its HTTPS endpoint and `AXIOM_MODEL_TOKEN` to the token on the application server. Keep both credentials outside version control. To refresh the guide index after editing the corpus, run `node --env-file=.env scripts/index-guides.mjs` and rerun tests.
4. To enable SSO, register a [Google web application client](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid). Set the exact production origin, for example `https://axiomops.vercel.app`, under authorized JavaScript origins. Use your deployed home and privacy links for the Google brand, configure the audience and publish it. Set `GOOGLE_CLIENT_ID` to the public web client ID in the production environment and redeploy. No Google client secret is needed. Set `GOOGLE_ALLOW_PERSONAL=true` to allow personal Gmail alongside managed accounts. Leaving it unset or false keeps a private installation Workspace-only. Optionally set `GOOGLE_WORKSPACE_DOMAINS` to a comma-separated list of permitted managed hosted domains. This list always applies to managed identities, independently of the Gmail switch. A missing client ID disables the SSO controls. Use a separate web client for development.
5. Build and launch.

```sh
npm ci
npm run build
node --env-file=.env serve.mjs
```

Open [localhost](http://127.0.0.1:4173). For hot reload append `--dev` to the last command. The Windows launcher reads the same file. Docker Compose also consumes these variables. Keep local HTTP on loopback. For Vercel, import the repository, configure server-only sensitive environment variables and deploy. The [Vercel configuration](vercel.json) serves deep links and runs the API in Mumbai.

## Verification

```sh
npm test
npm run build
npx playwright install chromium
npm run test:browser
npm run test:google-flow
npm run test:google-browser
```

Set `BROWSER_PATH` to a local Chrome executable to skip the browser download. Set `AXIOM_TEST_SOURCES=1` to include live public provider reads in the unit suite.

The following opt-in suites create actual disposable accounts and records. Use a dedicated test deployment, set `BASE_URL` to its origin, and remove the logged test accounts and their owned workspaces after verification.

| Command | What it checks |
| --- | --- |
| `npm run test:tenant` | Two accounts, workspace isolation, role changes, independent approval, stale decisions, CSV and webhook replay, token revocation and persistence |
| `npm run test:public` | Registration through the website, new incident, proposal, approval, verification, mobile layout and a fresh login |
| `AXIOM_TEST_AI=1 npm run test:public` | Same browser flow with an actual provider call on a non-sensitive test incident |
| `AXIOM_TEST_AI=qwen npm run test:public` | Download failure, cancellation, real local inference and reviewed submission through verification. Downloads the model. |
| `npm run test:security` | Enrollment, session revocation, TOTP replay, protected recovery, code rotation and removal |
| `npm run test:identity` | Browser enrollment, TOTP and backup login, replay rejection, protected password recovery and sign-out |

Run `npm run test:sso` with `BASE_URL` to check the live Google sign-in challenge, cookie and provider button without using an account. Set `AXIOM_TEST_WORKSPACE_ONLY=1` when checking a managed-only installation. [Google’s web client guide](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid) recommends the strict-origin-when-cross-origin referrer policy so the button receives the authorized origin.

The Google flow suites use in-memory PostgreSQL and ephemeral signing keys. The browser suite serves the built app on loopback and uses a test identity picker for Gmail and Workspace. It exercises the real API and session cookies, including setup expiry, an expired Google challenge, retry, TOTP enrollment, sign-in, backup codes, logout and MFA removal.

### Live Google and MFA check

Use a dedicated Google test account under your control. Start with MFA off in **AxiomOps**. Keep Google’s own account protection unchanged. Stop if the account already has an authenticator, is linked to someone else, or contains unexpected workspaces. Never store QR codes, secrets, sign-in tokens or backup codes in screenshots, logs or the repository.

1. On the deployed origin, sign in with Google. Check the connected address under **Account security** and note the private workspace. Verify a reload keeps the session.
2. Set up AxiomOps MFA, confirm a code from an authenticator and save the eight backup codes securely until cleanup. Sign out.
3. Choose the same Google identity. Confirm the workspace stays closed until a fresh code is entered. Verify a valid code opens the original workspace.
4. Sign out and return. Try the previously used code once. Confirm it is rejected and a different factor can be entered without repeating Google consent. Use a backup code, then sign out and confirm that same backup code fails on reuse. Finish using a fresh factor.
5. Restore the test account’s original state. Only remove MFA enrolled by this test. Use another fresh factor to confirm removal, sign out, and check that Google opens the same workspace without an AxiomOps code. Sign out and reload once more. Confirm that no session remains, then discard the temporary test credentials.

## Deployment scope

This is a working small-team incident system. MFA is opt-in. Local inference carries no per-token API fee. Free hosting quotas apply. Review [Vercel plan terms](https://vercel.com/legal/terms) before commercial use. This deployment has no uptime guarantee or compliance certification. Before admitting regulated data, review provider retention, regional processing, backups, access controls and the hosting plan with your organization. The earlier synthetic version is preserved in [Git history](https://github.com/singhpratham586/AxiomOps/tree/ca1a12d2822cdbdb87eb6afee5654f41647109ca). Browser demo snapshots do not migrate into real accounts.

[Third-party notices](NOTICES.txt)
