# Azure VM Deployment

## Overview

The CI/CD pipeline supports Docker Compose deployments to existing
Azure VMs using immutable container image digests published to GHCR.

No additional Azure resources are provisioned.

## Deployment safety

- Deployments require explicit owner authorization.
- Staging must succeed before production can proceed.
- SSH host identity must be verified.
- Only explicitly mapped application services are managed.
- Running images are preserved before container replacement.
- Failed health checks trigger rollback and verification.
- Concurrent deployments are blocked.
- Unresolved recovery state blocks subsequent deployments.

## GitHub configuration

Deployment remains disabled until the infrastructure owner
completes configuration and staging validation.

Required repository variables:

- DEPLOY_TARGET=vm
- DEPLOY_OWNER_SETUP_CONFIRMED=true
- DEPLOY_STAGING_ENABLED=true

Production additionally requires:

- DEPLOY_PRODUCTION_ENABLED=true
- Successful staging deployment
- Owner-configured production environment approval

**Compatibility change:** Existing Container Apps installations must set
`DEPLOY_TARGET=container-apps` to retain publishing, deployment and recovery.
If `DEPLOY_TARGET` is unset or invalid, the publish job is skipped. Do not
change an active installation's target without owner approval.

Configure these separately for each GitHub environment:

Variables:
- VM_SSH_HOST
- VM_SSH_USER

Secrets:
- VM_SSH_PRIVATE_KEY
- VM_SSH_KNOWN_HOSTS

Use dedicated automation credentials, not personal SSH keys.
Do not enable these settings before owner approval.

## VM owner responsibilities

- Verify Node.js 24 and Docker Compose V2 compatibility.
- Confirm the existing Compose project, files and service mappings.
- Configure read-only GHCR registry credentials.
- Provision a dedicated deployment account and restricted SSH command.
- Recognize that Docker socket access is root-equivalent.
- Install the reviewed deployment tooling and its required dependencies.
- Configure /etc/ystem-deploy/config.json.
- Keep configuration and deployment tooling owner-controlled.
- Configure a private, persistent deployment state directory per environment
  and Compose project (mode 0700, owned by the deployment account).
- Provision a separate private diagnostics directory (mode 0700, owned by
  the deployment account), even before configuring the deployment.
- Configure verified HTTPS health and acceptance checks.
- Verify sufficient disk capacity before deployment.

### Tooling and dependencies

Install the approved repository revision on the VM, retaining the
`scripts/deploy` and `stockfishServer` directory layout. The host tooling
requires Node.js 24, npm, Docker Engine with Docker Compose V2, an SSH server,
and HTTPS connectivity for the configured health and acceptance checks.
The smoke checks also load **`chess.js` and `socket.io-client`** from
`stockfishServer/node_modules`. The latter is a devDependency, so an
`npm ci --omit=dev` install will not work.

Run the following from the reviewed tooling checkout during owner setup,
before enabling deployment (not from the application containers):

```bash
npm ci --prefix stockfishServer --include=dev --ignore-scripts
(cd stockfishServer && node -e 'require("chess.js"); require("socket.io-client")')
```

The restricted SSH command must invoke the reviewed `vm-cli.mjs` using
the approved local configuration and the independent diagnostics directory.
For example, the owner-controlled `/usr/local/bin/ystem-deploy` wrapper
may use the following (adjust the installed paths):

```sh
#!/bin/sh
set -eu
exec /usr/bin/node /opt/ystem-deploy/scripts/deploy/vm-cli.mjs \
  /etc/ystem-deploy/config.json /var/lib/ystem-deploy/diagnostics
```

Provision the diagnostics directory before use. Restrict the SSH key to
this fixed wrapper; the caller must not select the configuration or
diagnostics paths. The configuration must remain disabled until validated
by the owner.

## Service compatibility

The production Compose configuration must be verified before
activation. Host-managed static chessclient deployments require
a separate owner-managed release procedure.

Existing legacy Docker Compose V1 installations are not supported
by this implementation without a validated compatibility upgrade.

## Active release and manual Compose operations

After successful image and application verification, the VM atomically
publishes `current-release.json` in the configured `stateDir`. It contains
the verified digest-pinned Compose image override. After a verified
rollback, the same file instead contains the verified, preserved local
rollback image references. All original Compose files remain unchanged.

The owner must include this file as the **last** Compose override in
every manual restart/recreation procedure for managed services. Running
the original `docker compose up -d` without it may revert the release.
Update any operating scripts or service units that invoke Compose.
Do not put this managed file inside the base `composeFiles` configuration.

An example of the exact command shape (replace the paths, project and
service names with the approved configuration; repeat `-f` for **every**
base file in its original order):

```bash
cd /approved/compose/working-directory
docker --host unix:///var/run/docker.sock compose \
  --project-name ystem-staging \
  -f /approved/compose/compose.yml \
  -f /var/lib/ystem-deploy/staging/current-release.json \
  up -d --no-deps --no-build --pull never \
  middleware chess-server stockfish-server frontend
```

Include the chessclient service only when its mode is container and it is
mapped. The manual command must not use replacement flags or services
outside the owner-approved mapping. Preserve the same working directory
and Docker/Compose environment as the deployment tooling. Do not run it
if the deployment lock or `pending-release.json` exists, or if the
current override is missing; coordinate all manual operations with the
deployment owner. Verify the running images and health after any manual
operation. Never retag or prune images referenced by the active override.

## Rollback and recovery

Handled deployment failures restore previously preserved images
and verify the restored application.

If a failure occurs before container replacement begins (for example a
failed GHCR pull), the transaction removes only its own newly created
state files while holding the lock. The same release ID can then be
retried. The pull timeout is ten minutes; replacement retains its
two-minute command timeout. Existing snapshots are not overwritten.
Pulled images and backup tags are not automatically pruned.

Once replacement has started, release history is retained, even after
a verified rollback. An interrupted deployment or unsuccessful rollback
requires owner investigation using the saved release snapshot and pending
release state. Do not retry the same release automatically in this case.
After verified recovery, a new owner-approved release attempt can use a
new release ID.

Do not clear pending state until recovery has been verified.
Do not automatically prune rollback images.

Image rollback does not restore database contents, configuration
changes or active user sessions.

## Failure diagnostics

The remote CLI returns a nonzero exit status and prints only a safe
failure category to GitHub Actions, including `IMAGE_PULL_FAILED`,
`HOST_MISMATCH`, `LOCK_HELD`, `RECOVERY_REQUIRED`, `ROLLED_BACK`, or
`ROLLBACK_FAILED`. A rollback failure also covers cases where automatic
rollback could not safely proceed (for example an uncertain timeout).
Other configuration, request, pre-replacement and unclassified errors
have distinct or generic categories.

A unique mode-0600 JSON file is created for each CLI failure in the
configured diagnostics directory (default
`/var/lib/ystem-deploy/diagnostics`), including early failures before
deployment state exists. It contains the actual error message, stack and
nested causes, including Docker stderr where present. These files may
contain sensitive infrastructure information; restrict access to the
owner/deployment account, enforce retention, and never upload raw logs to
CI. The request, environment and command stdout are not logged. If log
creation fails, CI explicitly reports that the protected diagnostics
are unavailable.

## Validation status

The VM regression tests cover failed-pull retries, pre-replacement
cleanup, preserved uncertain recovery state, the current release
override, and protected diagnostics. Run the complete release tooling
suite from the repository root:

```bash
npm ci --prefix stockfishServer --include=dev --ignore-scripts
node --test scripts/deploy/*.test.mjs
```

Live staging deployment, production compatibility and operational
rollback validation remain pending infrastructure-owner testing.

No production deployment or infrastructure modification was
performed during implementation.
