const express = require('express');
const { computeScorecard } = require('../services/scorecard');

function createAskRouter({ db, ai }) {
  const router = express.Router({ mergeParams: true });

  router.post('/:id/ask', async (req, res, next) => {
    try {
      const match = db.prepare('SELECT * FROM matches WHERE id = ?').get(req.params.id);
      if (!match) {
        return res.status(404).json({ error: 'Match not found' });
      }

      const question = String(req.body?.question || '').trim();
      if (!question) {
        return res.status(400).json({ error: 'question is required' });
      }

      const balls = db
        .prepare('SELECT * FROM balls WHERE match_id = ? ORDER BY seq ASC')
        .all(match.id);
      const scorecard = computeScorecard(match, balls);

      const answer = await ai.askMatch({ scorecard, balls, question });
      return res.json({ answer });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

module.exports = { createAskRouter };
