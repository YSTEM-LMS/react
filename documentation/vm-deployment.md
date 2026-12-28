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

The existing Container Apps deployment and recovery workflows
require DEPLOY_TARGET=container-apps.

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
- Configure a private, persistent deployment state directory.
- Configure verified HTTPS health and acceptance checks.
- Verify sufficient disk capacity before deployment.

The restricted SSH command must invoke the reviewed vm-cli.mjs
using the approved local configuration.

The configuration must remain disabled until validated by the owner.

## Service compatibility

The production Compose configuration must be verified before
activation. Host-managed static chessclient deployments require
a separate owner-managed release procedure.

Existing legacy Docker Compose V1 installations are not supported
by this implementation without a validated compatibility upgrade.

## Rollback and recovery

Handled deployment failures restore previously preserved images
and verify the restored application.

An interrupted deployment or unsuccessful rollback requires
owner investigation using the saved release snapshot and pending
release state.

Do not clear pending state until recovery has been verified.
Do not automatically prune rollback images.

Image rollback does not restore database contents, configuration
changes or active user sessions.

## Validation status

Automated release tooling tests: 72 passing.

Live staging deployment, production compatibility and operational
rollback validation remain pending infrastructure-owner testing.

No production deployment or infrastructure modification was
performed during implementation.
