const express = require('express');
const { VALID_BUCKETS, isOverLocked, getLeaderboard } = require('../services/predictions');

function createPredictionsRouter({ db, authMiddleware }) {
  const router = express.Router({ mergeParams: true });

  router.post('/:id/predictions', authMiddleware.requireAuth, (req, res) => {
    const match = db.prepare('SELECT * FROM matches WHERE id = ?').get(req.params.id);
    if (!match) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const innings = Number(req.body?.innings);
    const over = Number(req.body?.over);
    const bucket = req.body?.bucket;

    if (![1, 2].includes(innings)) {
      return res.status(400).json({ error: 'innings must be 1 or 2' });
    }
    if (!Number.isInteger(over) || over < 1 || over > (match.overs_limit || 20)) {
      return res.status(400).json({ error: `over must be an integer between 1 and ${match.overs_limit || 20}` });
    }
    if (!VALID_BUCKETS.includes(bucket)) {
      return res.status(400).json({ error: 'bucket must be one of: 0-5, 6-10, 11+' });
    }

    if (isOverLocked(db, match, innings, over)) {
      return res.status(409).json({ error: `Predictions for innings ${innings}, over ${over} are locked` });
    }

    const existing = db
      .prepare(
        'SELECT id FROM predictions WHERE match_id = ? AND user_id = ? AND innings = ? AND over_num = ?'
      )
      .get(match.id, req.user.id, innings, over);

    if (existing) {
      return res.status(409).json({ error: 'You have already predicted this over' });
    }

    const now = new Date().toISOString();
    const info = db
      .prepare(
        'INSERT INTO predictions (match_id, user_id, innings, over_num, bucket, created_at) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(match.id, req.user.id, innings, over, bucket, now);

    return res.status(201).json({
      prediction: {
        id: Number(info.lastInsertRowid),
        matchId: match.id,
        userId: req.user.id,
        innings,
        over,
        bucket,
        points: null,
        createdAt: now,
      },
    });
  });

  router.get('/:id/predictions', authMiddleware.requireAuth, (req, res) => {
    const match = db.prepare('SELECT id FROM matches WHERE id = ?').get(req.params.id);
    if (!match) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const rows = db
      .prepare(
        'SELECT id, innings, over_num AS over, bucket, points, actual_runs AS actualRuns, actual_bucket AS actualBucket, created_at AS createdAt FROM predictions WHERE match_id = ? AND user_id = ? ORDER BY innings DESC, over_num DESC'
      )
      .all(match.id, req.user.id);

    return res.json({ predictions: rows });
  });

  router.get('/:id/leaderboard', (req, res) => {
    const match = db.prepare('SELECT id FROM matches WHERE id = ?').get(req.params.id);
    if (!match) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const leaderboard = getLeaderboard(db, match.id);
    return res.json({ leaderboard });
  });

  return router;
}

module.exports = { createPredictionsRouter };
