const jwt = require('jsonwebtoken');

function createAuthMiddleware(jwtSecret) {
  function requireAuth(req, res, next) {
    const header = req.headers.authorization || '';
    const match = header.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    try {
      const payload = jwt.verify(match[1], jwtSecret);
      req.user = {
        id: payload.sub,
        email: payload.email,
        name: payload.name,
        role: payload.role,
      };
      return next();
    } catch {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }
  }

  function optionalAuth(req, _res, next) {
    const header = req.headers.authorization || '';
    const match = header.match(/^Bearer\s+(.+)$/i);
    if (match) {
      try {
        const payload = jwt.verify(match[1], jwtSecret);
        req.user = {
          id: payload.sub,
          email: payload.email,
          name: payload.name,
          role: payload.role,
        };
      } catch {
        // ignore invalid optional token
      }
    }
    return next();
  }

  function requireAdmin(req, res, next) {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Admin role required' });
    }
    return next();
  }

  return { requireAuth, optionalAuth, requireAdmin };
}

module.exports = { createAuthMiddleware };
