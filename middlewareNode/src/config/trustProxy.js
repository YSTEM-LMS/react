/**
 * How many proxies in front of this process Express should trust.
 *
 * Each proxy appends the address it received the request from to
 * X-Forwarded-For, so with N proxies a client's request arrives with N
 * entries, and Express needs `trust proxy` = N for req.ip to be the client.
 * Too low, and every user shares a proxy's address (one rate-limit bucket for
 * everyone). Too high, and a client can prepend X-Forwarded-For to pick its
 * own req.ip and dodge the rate limiters.
 *
 * Set per environment with TRUST_PROXY_HOPS. Defaults to 1 (a single ingress).
 */
function trustProxyHops() {
  const hops = parseInt(process.env.TRUST_PROXY_HOPS, 10);
  return Number.isInteger(hops) && hops > 0 ? hops : 1;
}

/**
 * Express middleware that logs, once per process, how many X-Forwarded-For
 * entries the first proxied request carried, next to the configured hop
 * count. That count is the real number of proxies (unless that client added
 * its own header), so one log line after a deploy shows whether
 * TRUST_PROXY_HOPS is right. Only the count is logged, never addresses.
 * Requests without the header (health probes, direct calls) are skipped.
 */
function logForwardedHopsOnce(logger = console) {
  let logged = false;
  return (req, res, next) => {
    if (!logged) {
      const header = req.headers["x-forwarded-for"];
      if (header) {
        logged = true;
        const seen = String(header)
          .split(",")
          .map((part) => part.trim())
          .filter(Boolean).length;
        const hops = trustProxyHops();
        const message =
          `[trust proxy] TRUST_PROXY_HOPS=${hops}; the first proxied request ` +
          `carried ${seen} X-Forwarded-For entr${seen === 1 ? "y" : "ies"}.`;
        if (seen === hops) {
          logger.log(message);
        } else {
          logger.warn(
            `${message} If that client did not send its own header, ` +
              `set TRUST_PROXY_HOPS=${seen}.`
          );
        }
      }
    }
    next();
  };
}

module.exports = { trustProxyHops, logForwardedHopsOnce };
