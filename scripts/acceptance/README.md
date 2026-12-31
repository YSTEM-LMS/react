# Staging Acceptance Service

## Status

Initial implementation for review. Not deployment-ready.

This module provides the foundation for a staging-only
acceptance service without modifying the existing
deployment pipeline.

## Implemented

- Bearer token authentication for acceptance requests.
- Strict staging target validation.
- Deployment request and phase validation.
- Synthetic account login and JWT validation.
- Authenticated user identity verification.
- Preliminary lesson content and progress response checks.
- Combined authentication and lesson verification.
- Bounded request and API response parsing.
- Request timeouts and redirect rejection.
- Fail-closed HTTP endpoint.
- Automated tests using the Node.js test runner.

## Testing

Run from the repository root using Node.js 24:

    node --test scripts/acceptance/*.test.mjs
    node --test scripts/deploy/vm-cli.test.mjs

Verified locally:

- 43 acceptance tests passed.
- 6 existing VM CLI tests passed.

Acceptance checks use mocked API responses.
HTTP endpoint tests use a temporary loopback server.
These tests do not establish live staging readiness.

## Security

- No real credentials are stored in source code.
- Production targets are rejected.
- JWTs are not returned in acceptance results.
- Outbound redirects are rejected.
- Incoming request bodies are limited to 16 KiB.
- API JSON responses are limited to 1 MiB.
- The endpoint intentionally returns HTTP 503
  for otherwise valid acceptance requests.

Do not run the local development account seeder
against staging or production databases.

## Outstanding Requirements

Before operational activation:

- Provision dedicated staging synthetic accounts.
- Confirm live authentication and lesson API contracts.
- Verify authenticated progress against an owner-provisioned\n  synthetic account with known nonzero progress.\n- Confirm lesson content against the expected schema.
- Verify candidate-specific targets and release identity.
- Verify deployment phase compatibility.
- Integrate user journey checks into the HTTP endpoint.
- Implement browser, cookie and CORS verification.
- Implement gameplay and Socket.IO session verification.
- Establish monitoring thresholds and incident policy.
- Configure secure HTTPS hosting and token management.
- Complete live staging acceptance and rollback tests.
- Obtain explicit owner authorization.

## Deployment Safety

This implementation does not enable automated deployment,
modify staging infrastructure, or change production.

The HTTP endpoint must remain fail-closed until all
mandatory acceptance requirements are implemented
and verified.


The preliminary lesson check rejects zero progress because
the guest fallback can return zero. A positive response
alone does not establish authenticated progress.
The lessonProgress result remains false until full
identity and expected-progress verification is implemented.
