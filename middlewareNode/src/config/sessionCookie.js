const { isLocalEnvironment } = require("./validateEnvironment");

/**
 * Cookie options for express-session.
 *
 * Outside local environments the cookie is Secure. Express only treats a
 * request as HTTPS when the trusted proxy in front of it sends
 * `X-Forwarded-Proto: https`; without that header express-session silently
 * drops the Set-Cookie and nobody stays logged in. Every TLS-terminating
 * proxy that forwards to this service must set that header (see
 * deploy/prod/nginx.conf and tests/sessionCookie.test.js).
 */
function sessionCookieOptions() {
  return {
    // Local stacks run over plain HTTP, where a Secure cookie is never sent.
    secure: !isLocalEnvironment(),
  };
}

module.exports = { sessionCookieOptions };
