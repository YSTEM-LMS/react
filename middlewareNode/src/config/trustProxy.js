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

const DEFAULT_SAMPLE_SIZE = 50;

function countEntries(header) {
  return String(header)
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean).length;
}

/**
 * Express middleware that samples the X-Forwarded-For entry count of the
 * first `sampleSize` proxied requests, then logs once, next to the
 * configured TRUST_PROXY_HOPS, the smallest count and how many requests
 * arrived with each count. Only counts are logged, never addresses.
 * Requests without the header (health probes, direct calls) are skipped.
 *
 * Why the minimum: a client can add entries but never remove the ones the
 * proxies append, so the real hop count is at most the smallest count seen.
 * A configured value above that minimum is provably too high (spoofable), so
 * that is the only case it warns about and suggests a value for. A larger
 * count is never suggested, since any client can produce one.
 *
 * Counts that differ across honest requests mean requests reach the
 * middleware by more than one route (for example its own public ingress as
 * well as through the frontend nginx). No single TRUST_PROXY_HOPS is right
 * for both, so the log says so instead of picking one.
 */
function reportForwardedHops({ sampleSize = DEFAULT_SAMPLE_SIZE, logger = console } = {}) {
  const counts = new Map();
  let sampled = 0;
  let reported = false;

  return (req, res, next) => {
    if (!reported) {
      const header = req.headers["x-forwarded-for"];
      if (header) {
        const seen = countEntries(header);
        counts.set(seen, (counts.get(seen) || 0) + 1);
        sampled += 1;
        if (sampled >= sampleSize) {
          reported = true;
          report(counts, sampled, logger);
        }
      }
    }
    next();
  };
}

function report(counts, sampled, logger) {
  const hops = trustProxyHops();
  const sorted = [...counts.keys()].sort((a, b) => a - b);
  const min = sorted[0];
  const breakdown = sorted.map((n) => `${n}: ${counts.get(n)}`).join(", ");
  const summary =
    `[trust proxy] TRUST_PROXY_HOPS=${hops}. Across the first ${sampled} proxied ` +
    `requests the smallest X-Forwarded-For entry count was ${min} ` +
    `(entries: requests = ${breakdown}).`;
  const mixedRoutes =
    sorted.length > 1
      ? " Counts differ, so requests may arrive by more than one route " +
        "(e.g. the middleware's own public ingress as well as the frontend); " +
        "no single value fits both, so make the backend reachable one way first."
      : "";

  if (hops > min) {
    logger.warn(
      `${summary} TRUST_PROXY_HOPS is higher than the smallest count, so ` +
        `clients on that route can choose their own req.ip and bypass the ` +
        `rate limiters. Lower it to ${min}.${mixedRoutes}`
    );
  } else if (hops < min) {
    // Not a suggestion to raise it: any client can add entries.
    logger.log(
      `${summary} The configured value is below the smallest count. Raise it ` +
        `only after confirming the proxy chain itself, since clients can add ` +
        `entries.${mixedRoutes}`
    );
  } else {
    logger.log(`${summary}${mixedRoutes}`);
  }
}

module.exports = { trustProxyHops, reportForwardedHops };
