const express = require('express');
const { createChatRateLimiter } = require('../middleware/rateLimit');

function createChatRouter({ db, authMiddleware, ai, wsHub }) {
  const router = express.Router({ mergeParams: true });
  const rateLimiter = createChatRateLimiter({ maxMessages: 5, windowMs: 10000 });

  router.get('/:id/chat', (req, res) => {
    const match = db.prepare('SELECT id FROM matches WHERE id = ?').get(req.params.id);
    if (!match) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const messages = db
      .prepare(
        'SELECT id, match_id AS matchId, user_id AS userId, user_name AS userName, text, created_at AS createdAt FROM chat_messages WHERE match_id = ? ORDER BY id DESC LIMIT 50'
      )
      .all(match.id)
      .reverse();

    return res.json({ messages });
  });

  router.post('/:id/chat', authMiddleware.requireAuth, rateLimiter.middleware, async (req, res, next) => {
    try {
      const match = db.prepare('SELECT id FROM matches WHERE id = ?').get(req.params.id);
      if (!match) {
        return res.status(404).json({ error: 'Match not found' });
      }

      const text = String(req.body?.text || '').trim();
      const moderation = await ai.moderateChatMessage(text);
      if (!moderation.allowed) {
        return res.status(422).json({ error: moderation.reason || 'Message blocked by moderation' });
      }

      rateLimiter.record(req);

      const now = new Date().toISOString();
      const info = db
        .prepare(
          'INSERT INTO chat_messages (match_id, user_id, user_name, text, created_at) VALUES (?, ?, ?, ?, ?)'
        )
        .run(match.id, req.user.id, req.user.name, text, now);

      const message = {
        id: Number(info.lastInsertRowid),
        matchId: match.id,
        userId: req.user.id,
        userName: req.user.name,
        text,
        createdAt: now,
      };

      wsHub.broadcast(match.id, {
        type: 'chat',
        message,
      });

      return res.status(201).json({ message });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

module.exports = { createChatRouter };
