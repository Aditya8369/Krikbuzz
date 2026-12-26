function createChatRateLimiter({ maxMessages = 5, windowMs = 10000 } = {}) {
  const buckets = new Map();

  function getKey(req) {
    return req.user ? `${req.user.id}:${req.params.id || 'global'}` : req.ip;
  }

  function middleware(req, res, next) {
    const key = getKey(req);
    const now = Date.now();
    const timestamps = buckets.get(key) || [];
    const recent = timestamps.filter((ts) => now - ts < windowMs);
    buckets.set(key, recent);

    if (recent.length >= maxMessages) {
      const oldest = recent[0];
      const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
      res.set('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: `Rate limit exceeded. Maximum ${maxMessages} messages per ${windowMs / 1000} seconds.`,
        retryAfter: retryAfterSec,
      });
    }

    return next();
  }

  function record(req) {
    const key = getKey(req);
    const now = Date.now();
    const recent = (buckets.get(key) || []).filter((ts) => now - ts < windowMs);
    recent.push(now);
    buckets.set(key, recent);
  }

  return { middleware, record };
}

module.exports = { createChatRateLimiter };
