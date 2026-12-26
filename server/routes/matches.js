const express = require('express');
const { computeScorecard } = require('../services/scorecard');

function createMatchesRouter({ db, authMiddleware, simulator }) {
  const router = express.Router();

  router.get('/', (_req, res) => {
    const matches = db.prepare('SELECT * FROM matches ORDER BY id = ? DESC, updated_at DESC').all('demo');
    const enriched = matches.map((m) => {
      const balls = db
        .prepare('SELECT * FROM balls WHERE match_id = ? ORDER BY seq ASC')
        .all(m.id);
      const scorecard = computeScorecard(m, balls);
      return {
        id: m.id,
        title: m.title,
        format: m.format,
        teamA: m.team_a,
        teamB: m.team_b,
        teamAShort: m.team_a_short,
        teamBShort: m.team_b_short,
        venue: m.venue,
        status: m.status,
        currentInnings: m.current_innings,
        oversLimit: m.overs_limit,
        target: m.target,
        scorecard,
      };
    });
    res.json({ matches: enriched });
  });

  router.get('/:id', (req, res) => {
    const match = db.prepare('SELECT * FROM matches WHERE id = ?').get(req.params.id);
    if (!match) {
      return res.status(404).json({ error: 'Match not found' });
    }
    const balls = db
      .prepare('SELECT * FROM balls WHERE match_id = ? ORDER BY seq ASC')
      .all(match.id);
    const scorecard = computeScorecard(match, balls);
    const summaries = db
      .prepare('SELECT innings, summary_json FROM innings_summaries WHERE match_id = ? ORDER BY innings ASC')
      .all(match.id)
      .map((r) => ({ innings: r.innings, ...JSON.parse(r.summary_json) }));

    return res.json({ match, scorecard, summaries });
  });

  router.get('/:id/balls', (req, res) => {
    const match = db.prepare('SELECT id FROM matches WHERE id = ?').get(req.params.id);
    if (!match) {
      return res.status(404).json({ error: 'Match not found' });
    }
    const since = Math.max(0, Number.parseInt(req.query.since ?? '0', 10) || 0);
    const balls = db
      .prepare('SELECT * FROM balls WHERE match_id = ? AND seq > ? ORDER BY seq ASC')
      .all(req.params.id, since);

    return res.json({ balls });
  });

  router.post(
    '/:id/simulate',
    authMiddleware.requireAuth,
    authMiddleware.requireAdmin,
    (req, res) => {
      const match = db.prepare('SELECT id FROM matches WHERE id = ?').get(req.params.id);
      if (!match) {
        return res.status(404).json({ error: 'Match not found' });
      }
      const result = simulator.deliverBall(req.params.id, req.body || {});
      return res.status(201).json(result);
    }
  );

  return router;
}

module.exports = { createMatchesRouter };
