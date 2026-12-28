# CI/CD release and recovery

## Scope

This implementation adds container validation, immutable release publishing,
staging/production deployment, and independent recovery workflows. Release
publishing and deployment are disabled unless owners explicitly configure and
enable them. Merging these files alone does not deploy an application.

The intended future release trigger is an approved PR merged into protected
`main`. Opening or updating an unmerged PR must not deploy it to production.

## CI checks

The existing application test/build job remains unchanged. On PRs targeting
`main`, pushes to `main`, and manual CI runs, separate jobs build these images:

| Build context | Local CI image name |
| --- | --- |
| `middlewareNode` | `ci/middlewarenode` |
| `chessServer` | `ci/chessserver` |
| `stockfishServer` | `ci/stockfishserver` |
| `chessclient` | `ci/chessclient` |
| `react-ystemandchess` | `ci/ystemandchess` |

Each image is built for Linux AMD64, tagged with the workflow's commit SHA, and
loaded only into its ephemeral runner's Docker daemon. The workflow uses
read-only repository access, performs no registry login, and does not push
images. Builds use clean GitHub checkouts without production secrets.

The main frontend receives public placeholder build arguments using
`https://ci.invalid` endpoints and a placeholder Agora app ID. These images are
compile-validation artifacts, not production-ready releases. Future deployment
must explicitly validate the frontend's build-time configuration.

The Stockfish Dockerfile already checks engine initialization during its build.
CI also starts the bundled engine in the final image with container networking
disabled, requires `uciok` and `readyok`, and limits engine execution to 15
seconds. This is an engine-startup check, not a server, Socket.IO, or gameplay
integration test.

All five builds run even if another build fails. The stable
`Docker image validation` check fails unless the complete matrix succeeds,
including the Stockfish runtime check. A successful Docker check does not
replace the existing application tests.

## Repository administrator setup

After the new checks have run on the PR:

1. Require the existing `build` check and `Docker image validation` in the
   protection or ruleset for `main`, together with `Release tooling tests`.
2. Require PR review and successful checks before merging. Keep deployment
   workflow changes subject to designated-owner review.
3. Confirm GitHub Actions is permitted to use the existing checkout action and
   the Docker Buildx/build actions on GitHub-hosted Ubuntu runners.
4. Use the Actions tab to inspect every matrix result and the Stockfish check.

Adding YAML alone does not configure branch protection. If merge queues are
introduced, add the appropriate merge-group trigger and validate that required
checks run there before enabling the queue.

For local validation, with Actionlint installed:

```bash
npm ci --prefix stockfishServer --ignore-scripts
node --test scripts/deploy/*.test.mjs
actionlint .github/workflows/ci.yml .github/workflows/deploy.yml .github/workflows/recover.yml
git diff --check
```

Docker validation requires a working Docker daemon. Use a clean checkout without
local credentials when reproducing image builds. All five Docker contexts exclude
`.env*` files, including nested ones; production configuration must be supplied
externally, not copied into images. The frontend and Stockfish dependency installs
now use the committed lockfiles rather than first running `npm install`.

## Release flow

`Release to Azure` listens for completed `CI` runs. It only accepts a successful
push run on this repository's `main`, not a PR run or another repository's code.
The checkout and image tags use that run's exact commit. Current `main` is checked
before publishing and before each environment's deployment; superseded releases
fail closed. Production follows successful staging and the production enable
gate. GitHub environment approval is configured externally.

When enabled, four backend/client images and two main-frontend images are
published to `ghcr.io/ystem-lms`. The frontend currently bakes service URLs into
its bundle, so staging and production need separate frontend digests. Both are
recorded in `release-manifest.json` along with the shared backend digests. The
production frontend is checked as a production candidate; it is not claimed to
be the same artifact tested in staging. No `latest` tag is deployed.

Each environment's release script:

1. Requires owner configuration, five multiple-revision apps with explicit
   revision traffic, healthy digest-pinned baselines, and warm baseline replicas.
2. Checks the current application and owner-operated acceptance service.
3. Uploads a secret-free snapshot to existing Azure Blob storage and reads it
   back before any app mutation. Existing snapshots cannot be overwritten.
4. Copies each app's highest-weight healthy baseline revision into a new
   digest-pinned candidate, preserving its configuration. It does not set env
   vars, rotate secrets, change revision mode, or provision resources.
5. Verifies unchanged baseline traffic, candidate image identity, readiness,
   revision-specific HTTP probes, a legal Stockfish move/FEN and session cleanup,
   and the acceptance service's candidate result.
6. Promotes middleware, chess server, Stockfish, chess client, then frontend,
   verifying traffic and running checks after every app. This is sequential
   blue/green promotion, not an atomic five-service switch or percentage canary.
7. Observes the release for at least two minutes with eight further checks.

Candidate readiness is polled for up to about 200 seconds, excluding bounded
Azure CLI calls. HTTP and engine operations have their own timeouts. CLI errors,
invalid responses, unavailable acceptance checks, and drift fail the release.

Release IDs have the form `r<12-char-commit>-<run-id>-<attempt>`. The leading
letter satisfies Azure revision-suffix naming rules, including numeric commit
prefixes.

The scripts never deactivate old revisions or candidates. Old connections may
remain attached after traffic changes; retention, draining, side-effect safety,
and resource limits are owner responsibilities. Any cleanup must be coordinated
separately.

## Recovery

On a handled deployment failure after snapshot persistence, the script attempts
to restore saved traffic for all five apps and runs recovery checks. It continues
attempting other restores if one traffic operation fails, then reports an
explicit error. A recovered deployment still has a failed workflow result.

Before restoring any app, recovery verifies the snapshot's environment, app
identities, weights/images, healthy previous revisions, and current traffic. It
refuses a snapshot that would undo a newer revision or unrecognized operator
changes. Such drift requires owner intervention; it is not silently overwritten.

For cancellation, runner loss, or manual recovery:

1. Disable new releases using the enable variables.
2. Coordinate with the deployment owner; cancel an interrupted active run if
   necessary. Release/recovery workflows share one concurrency group.
3. Read the release ID printed by the failed deploy step. The durable blob is
   `<environment>/<release-id>/snapshot.json`.
4. In GitHub Actions, open **Recover Azure release**, click **Run workflow**,
   select `main`, the environment, that release ID, and explicit confirmation.
5. Obtain the environment approval, inspect results, and independently verify
   application health before re-enabling releases.

Recovery reads the existing storage record; it does not require the original
runner or its artifact. It must be launched by an authorized owner. This PR does
not implement an external outage watchdog, and cannot run recovery while GitHub
Actions or Azure are unavailable.

## External owner setup

All prerequisites, configuration examples, responsibilities and activation
checks are in [Deployment owner setup](./deployment-owner-setup.md). They are
deliberately not provisioned or enabled by this code.

The deployment owner must confirm the actual production platform and topology.
The existing Azure deployment work in PR #312 is not merged by this PR;
PR #374 was merged into that PR's feature branch, not directly into `main`.

Before implementing or activating deployment:

- Confirm the five Azure Container Apps, subscription, resource group, ingress,
  domain routing, revision modes, and registry access.
- Establish isolated staging resources and test data. Staging and PR tests must
  not use the production database or customer credentials.
- Configure GitHub staging/production environments, with production approval
  initially and deployment restricted to protected `main`.
- Establish Azure OIDC trust bound to the intended repository/environment and a
  narrowly scoped deployment identity. Do not expose production credentials to
  PR jobs or commit secrets. Confirm any environment protections are available
  under the repository's GitHub plan.
- Decide how production configuration and secret-version references are managed,
  including frontend build arguments, cookies, CORS, and proxy configuration.
- Preserve known-good digest-pinned images and revisions. Existing tag-only
  production references require owner-approved migration, not blind resolution
  of `latest`.
- Provide durable recovery records for revisions, traffic weights, release image
  digests, and relevant configuration references, without storing secret values.
- Configure readiness checks, monitoring, alerts, and a documented emergency
  disable/recovery procedure with an assigned owner.
- Establish backward-compatible database changes and a strategy for active
  games, WebSocket connections, session persistence, and draining old revisions.

These are external setup tasks, not side effects of merging this PR.

## Acceptance criteria before production automation

This deployment implementation must remain disabled by default until the
deployment owner approves activation and all of the following are demonstrated:

1. The exact merged commit produces a recorded, immutable five-image release.
2. Staging tests exercise authentication/session continuity, lessons/progress,
   frontend routing, Socket.IO, engine moves, and session cleanup.
3. Production candidate revisions are validated before receiving user traffic;
   startup/background side effects are controlled.
4. Old and new service versions can coexist during promotion and recovery. Five
   independent apps do not switch atomically.
5. Failed checks or unavailable monitoring stop promotion. Deployments are
   serialized, and stale releases cannot overwrite a newer release.
6. A failed candidate and a partial deployment are rehearsed, with restoration
   of the saved revision/traffic configuration and functional recovery verified.
7. Interrupted deployments have a recovery path independent of the original
   runner, and failures alert an authorized owner.
8. The first owner-approved production release passes real gameplay checks
   before automatic deployment is enabled.

Container rollback does not reverse incompatible database changes or undo data
loss. Neither passing CI nor merging this PR guarantees production
readiness or zero downtime.

## Completion and handoff

After this PR merges, application checks, release-tool tests, and non-publishing
Docker validation run in CI. With enable variables unset, no registry publishing,
Azure login, staging deployment, or production deployment runs.

Operational completion requires external setup, real staging/deployment/recovery
evidence, and an explicit owner decision to enable production. Unit tests with a
mocked Azure adapter are not evidence that the live Azure configuration is ready.

## Deployment target

Set `DEPLOY_TARGET=container-apps` for Container Apps. For existing Azure VMs, see [VM deployment](vm-deployment.md).
