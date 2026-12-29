# Deployment owner setup and activation checklist

This document lists work that cannot reliably or appropriately be performed from
the repository alone. **None of the setup below is provisioned or enabled by this
PR.** Authorized GitHub/Azure owners must complete and validate it before setting
any enable variable. Do not put secret values in this document or source code.

## Current implementation and validation limitations

- This implements deployment after an approved PR merges into `main`, not when
  an unmerged PR is opened or updated. The task owner must confirm that this
  interpretation matches the requested behavior.
- The repository-side workflows and tooling are implemented, but the complete
  operational CI/CD task is not finished until external setup, real deployment,
  recovery testing, and authorized activation succeed.
- At implementation time, 20 local release-tool tests passed, together with
  Actionlint, syntax, documentation-example, and whitespace validation. The
  tests use mocked Azure/HTTP/socket behavior and do not prove live platform
  correctness or actual Stockfish execution.
- The full existing application test suite was not rerun locally. GitHub CI
  subsequently passed all eight checks, including application validation,
  release-tool tests, all five Docker builds, and the aggregate image check.
  See [the successful CI run](https://github.com/YSTEM-LMS/react/actions/runs/50138050270).
  Required checks must continue to pass on subsequent revisions.
- Docker and Azure CLI were unavailable locally. Image builds and the Stockfish
  startup check were exercised in GitHub CI, not on the local machine. Registry
  publishing, staging/production deployment, and live Azure recovery remain
  unverified.
- The required acceptance/monitoring service is not implemented in this PR, and
  an existing compatible service has not been confirmed. Providing it is
  additional engineering work, not merely entering a credential. Without it,
  deployment intentionally fails.
- Actual Azure CLI responses, operation timing, permissions, revision access,
  and application compatibility require staging validation. Passing local
  tests or workflow lint is not sufficient evidence to enable production.
- Owner approval is initially required for production. Removing that approval
  for fully automatic deployment is a separate decision after successful
  validation; this PR does not configure GitHub's approval settings.

## 1. Confirm production architecture and ownership

- Confirm Azure Container Apps is the actual deployment target for all five
  services. Resolve any differences from the existing Compose deployment.
- Identify an accountable deployment owner and an incident/recovery contact.
- Confirm the subscription, resource group, app names, Linux AMD64 support,
  domain routing, ingress ports, TLS, networking, and image-registry access.
- Review this implementation's sequential blue/green promotion. It cannot switch
  five services atomically and does not implement percentage canary rollout.
- Review existing dependency audit findings and base-image/runtime support before
  activation. Package installation warnings are not resolved or waived by this PR.
- Decide which changes require separate approval: migrations, workflow changes,
  infrastructure changes, and incompatible application releases.

If this architecture is unsuitable, do not arm the workflow. Review the required
code/design changes instead of bypassing its guards.

## 2. GitHub protections and credentials

Repository administrators must:

- Protect `main`, require approved PRs and the `build`, `Release tooling tests`,
  and `Docker image validation` checks. Assign designated reviewers for workflow
  and deployment-tool changes. Decide on action-version pinning/update policy.
- Create `staging` and `production` environments. Restrict deployment to `main`.
  Require production owner approval initially and prevent self-approval/bypass
  where supported. Confirm these controls exist under the GitHub plan.
- Configure Azure OIDC federation for each environment's intended identity.
  Production trust must match the production environment subject. Grant only the
  existing app/revision/traffic permissions and required blob data permissions.
  Do not grant resource provisioning or subscription-wide owner privileges.
- Configure environment secrets `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`,
  `AZURE_SUBSCRIPTION_ID`, and `ACCEPTANCE_TOKEN`.
- Permit package publishing via the workflow's `GITHUB_TOKEN` to the six image
  outputs in GHCR. Arrange Azure pull access to private packages independently;
  the short-lived publishing token is not a production pull credential.
- Ensure PR jobs never receive production credentials. The release workflow
  accepts only successful same-repository push CI on `main`.
- Subscribe owners to failed workflow notifications and test delivery.

Do not enable a merge queue without adding and testing its CI trigger. Global
release concurrency prevents overlapping workflow execution, but GitHub may
replace pending runs; every merge is not guaranteed a separate deployment. The
stale-source guard prevents deploying a superseded commit before an environment
starts. Coordinate all manual Azure changes with the release owner.

## 3. Staging, Azure revision settings, and database safety

Azure owners must:

- Create isolated staging apps and databases. Verify that staging secrets,
  storage, email, analytics, and other integrations cannot affect customers.
- Configure `Multiple` revision mode outside the script.
- Replace dynamic `latestRevision`/label-based traffic entries with explicit
  revision names whose positive weights sum to 100.
- Migrate currently serving images to verified SHA-256 digest references.
  Resolving today's mutable tag does not prove what was previously running.
- Keep all traffic-bearing baseline revisions active and healthy with
  `minReplicas >= 1`. Configure effective readiness/liveness probes and retention
  so rollback revisions remain available.
- Confirm each app has exactly one container. Sidecars require reviewed
  container-specific deployment support before activation.
- Permit the runner to reach app and revision FQDNs over HTTPS and Stockfish over
  WebSocket. Private ingress requires an authorized runner/networking solution.
- Verify new zero-traffic revisions cannot corrupt data, send customer emails,
  run destructive startup migrations, or duplicate background jobs.
- Confirm old/new API compatibility and frontend/backends coexistence.
- Review in-memory game/session handling and WebSocket draining. Traffic revert
  does not move existing connections, restore lost game state, or kill candidate
  sessions. This code intentionally does not deactivate revisions.
- Verify persistent login sessions, cookies, CORS, trusted proxy hops, and
  frontend routing. The release script preserves revision configuration; it does
  not repair or change these settings.
- Plan backups, tested restore procedures, and expand/contract database changes.
  Container traffic rollback cannot undo data corruption or incompatible schema.

## 4. Durable recovery storage and operations

Create an existing private Azure storage account/container and grant the
environment identity read/write blob data access. No account/container creation
is performed by the script.

- Protect records against unauthorized modification/deletion; configure suitable
  retention, access logging, and recovery procedures.
- Allow immutable snapshot creation and immediate read-back. Each blob is
  `<environment>/r<12-char-commit>-<run-id>-<attempt>/snapshot.json`.
- Preserve old GHCR digest images and Azure revisions for the recovery window.
- Snapshot records contain revision names, digests, traffic weights, resource
  identities, and release identity, not environment values or secret contents.
- Establish an independent alert/watchdog and owner response for cancelled jobs,
  runner loss, and GitHub/Azure outages. Automatic recovery inside a failed job
  does not cover a terminated runner.
- Rehearse the manual recovery workflow. It intentionally refuses newer
  revisions/unrecognized traffic rather than overwriting another release.
- Assign revision cleanup/draining, quota management, and secret/configuration
  recovery to owners. Secrets and app-wide settings are not rolled back.

## 5. Owner-operated acceptance and monitoring service

Provide a protected HTTPS endpoint, reachable from GitHub runners, that runs
authenticated synthetic journeys and evaluates environment monitoring. The
repository implements the caller, not this external service or its credentials.

The release sends `POST` JSON with a bearer `ACCEPTANCE_TOKEN`:

```json
{
  "environment": "staging",
  "releaseId": "raaaaaaaaaaaa-123-1",
  "phase": "candidate",
  "targets": {
    "middlewareNode": "https://middleware-revision.example.com",
    "chessServer": "https://chess-revision.example.com",
    "stockfishServer": "https://stockfish-revision.example.com",
    "chessclient": "https://client-revision.example.com",
    "react-ystemandchess": "https://frontend-revision.example.com"
  }
}
```

Only return HTTP 200 with the matching identity after checks succeed:

```json
{
  "healthy": true,
  "environment": "staging",
  "releaseId": "raaaaaaaaaaaa-123-1",
  "phase": "candidate"
}
```

Supported phases are `baseline`, `candidate`, `promoted-<service>`, `observation`,
and `recovery`. The endpoint must use the supplied target revisions for candidate
tests, not simply check the old healthy production application. It must respond
within 60 seconds. Any unavailable, mismatched, or unhealthy result fails closed.

Owners must supply:

- Dedicated synthetic accounts/test data and safe authentication/session tests.
- Lesson loading/progress, real frontend routing, cookie/CORS, Socket.IO
  reconnect, session continuity/cleanup, and end-to-end gameplay checks.
- Agreed error-rate/latency/gameplay thresholds and meaningful monitoring
  coverage. Missing telemetry must not be reported as healthy.
- Verification of the production-specific frontend bundle's service URLs.
- Monitoring beyond the workflow's two-minute observation window and an incident
  response policy for delayed failures.

The script additionally probes every service and verifies a legal Stockfish
move, resulting FEN, and session-ended acknowledgment. Those checks do not
replace authenticated acceptance or monitoring. Never implement the endpoint as
an unconditional `healthy: true` response.

## 6. Values to configure

### Repository variables

Leave these unset/false until the activation checklist is complete:

| Variable | Meaning |
| --- | --- |
| `DEPLOY_OWNER_SETUP_CONFIRMED` | Owner has completed/reviewed external setup |
| `DEPLOY_STAGING_ENABLED` | Permit publishing and staging releases |
| `DEPLOY_PRODUCTION_ENABLED` | Permit production after successful staging |

Do not duplicate these gates as environment variables with conflicting values.
GitHub environments remain an additional approval/restriction layer.

Configure `STAGING_FRONTEND_CONFIG` and `PRODUCTION_FRONTEND_CONFIG` as JSON
repository variables containing the five public build-time settings:

```json
{
  "REACT_APP_MIDDLEWARE_URL": "https://staging.example.com/middleware",
  "REACT_APP_STOCKFISH_SERVER_URL": "https://staging.example.com/stockfishserver",
  "REACT_APP_CHESS_SERVER_URL": "https://staging.example.com/chessserver",
  "REACT_APP_CHESS_CLIENT_URL": "https://staging.example.com/chessclient",
  "REACT_APP_AGORA_APP_ID": "public-app-id"
}
```

Provide the real production endpoints in the production JSON. All four URL
values must be HTTPS without credentials, query, or fragment, and must have
different origins between environments. Owners must independently verify actual
isolation; distinct origins alone do not prove it. React embeds these settings publicly: never
use an Agora certificate or any other secret as a build argument.

### Environment variable: `DEPLOYMENT_CONFIG`

Configure separately in the GitHub `staging` and `production` environments.
The following is an illustrative staging shape, **not deployable settings**:

```json
{
  "environment": "staging",
  "subscriptionId": "11111111-2222-3333-4444-555555555555",
  "resourceGroup": "staging-resource-group",
  "storageAccount": "stagingreleasestorage",
  "storageContainer": "releases",
  "acceptanceUrl": "https://acceptance.example.com",
  "apps": {
    "middlewareNode": {
      "name": "staging-middleware",
      "probe": { "path": "/health", "status": 200, "contains": "\"status\":\"ok\"" }
    },
    "chessServer": {
      "name": "staging-chessserver",
      "probe": { "path": "/health", "status": 200, "contains": "\"status\":\"ok\"" }
    },
    "stockfishServer": {
      "name": "staging-stockfish",
      "probe": { "path": "/health", "status": 200, "contains": "\"status\":\"ok\"" },
      "socketPath": "/socket.io"
    },
    "chessclient": {
      "name": "staging-chessclient",
      "probe": { "path": "/", "status": 200, "contains": "<html" }
    },
    "react-ystemandchess": {
      "name": "staging-frontend",
      "probe": { "path": "/", "status": 200, "contains": "<html" }
    }
  }
}
```

Owners must inspect each service's actual health routes/content. This PR does not
add missing application routes; configure truthful probes or separately review
readiness changes. Baseline/candidate FQDN probes bypass custom-domain routing,
so the acceptance service must also verify the real user-facing route.

## 7. Activation sign-off

- [ ] Review the PR and observe successful Docker builds and release-tool tests.
- [ ] Validate the real Azure CLI/revision/traffic behavior in staging.
- [ ] Verify all six published digests and the two frontend configurations.
- [ ] Exercise successful staging deployment and functional acceptance.
- [ ] Inject failed candidates, partial promotion, storage failure, missing
      telemetry, and an interrupted job; demonstrate recovery.
- [ ] Confirm alerts and owner-run recovery work without the original runner.
- [ ] Confirm old/new API, database, session, and active-game compatibility.
- [ ] Enable production only with owner approval and verify real gameplay.
- [ ] Keep approval until repeated releases/recovery are satisfactory; any later
      removal of approval for full automation is a separate owner decision.

For an incident, disable `DEPLOY_STAGING_ENABLED` and
`DEPLOY_PRODUCTION_ENABLED` to stop new releases. Keep setup confirmation and
recovery access available while an owner coordinates an active-run cancellation
and recovery; changing enable variables does not interrupt a running script.

Until sign-off, this is a code implementation, not a verified operational
production deployment system. No workflow can guarantee zero failures.

## Deployment target

Set `DEPLOY_TARGET=container-apps` for Container Apps. For existing Azure VMs, see [VM deployment](vm-deployment.md).
