const jwt = require('jsonwebtoken');

function createAuthMiddleware(jwtSecret, db = null) {
  function resolveUser(payload) {
    if (db) {
      const row = db
        .prepare('SELECT id, email, name, role FROM users WHERE id = ?')
        .get(payload.sub);
      if (!row) return null;
      return row;
    }
    return {
      id: payload.sub,
      email: payload.email,
      name: payload.name,
      role: payload.role,
    };
  }

  function requireAuth(req, res, next) {
    const header = req.headers.authorization || '';
    const match = header.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    try {
      const payload = jwt.verify(match[1], jwtSecret);
      const user = resolveUser(payload);
      if (!user) {
        return res.status(401).json({ error: 'Session expired. Please sign in again.' });
      }
      req.user = user;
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
        const user = resolveUser(payload);
        if (user) {
          req.user = user;
        }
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
