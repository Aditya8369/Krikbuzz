const { getBucket } = require('./scorecard');

const VALID_BUCKETS = ['0-5', '6-10', '11+'];

function scorePrediction(predictedBucket, actualBucket) {
  const predIdx = VALID_BUCKETS.indexOf(predictedBucket);
  const actualIdx = VALID_BUCKETS.indexOf(actualBucket);
  if (predIdx === -1 || actualIdx === -1) return 0;
  if (predIdx === actualIdx) return 10;
  if (Math.abs(predIdx - actualIdx) === 1) return 3;
  return 0;
}

function isOverLocked(db, match, innings, overNum) {
  if (innings < match.current_innings) return true;
  if (innings > match.current_innings) return false;
  const existingBall = db
    .prepare('SELECT 1 FROM balls WHERE match_id = ? AND innings = ? AND over_num = ? LIMIT 1')
    .get(match.id, innings, overNum);
  return Boolean(existingBall);
}

function scoreOverPredictions(db, matchId, innings, overNum) {
  const overBalls = db
    .prepare('SELECT total_runs, is_legal FROM balls WHERE match_id = ? AND innings = ? AND over_num = ?')
    .all(matchId, innings, overNum);

  if (overBalls.length === 0) return [];

  const actualRuns = overBalls.reduce((sum, b) => sum + b.total_runs, 0);
  const actualBucket = getBucket(actualRuns);

  const pending = db
    .prepare(
      'SELECT id, user_id, bucket FROM predictions WHERE match_id = ? AND innings = ? AND over_num = ? AND points IS NULL'
    )
    .all(matchId, innings, overNum);

  if (pending.length === 0) return [];

  const updateStmt = db.prepare(
    'UPDATE predictions SET points = ?, actual_runs = ?, actual_bucket = ? WHERE id = ?'
  );

  const scored = [];
  for (const pred of pending) {
    const pts = scorePrediction(pred.bucket, actualBucket);
    updateStmt.run(pts, actualRuns, actualBucket, pred.id);
    scored.push({
      id: pred.id,
      userId: pred.user_id,
      innings,
      over: overNum,
      bucket: pred.bucket,
      actualRuns,
      actualBucket,
      points: pts,
    });
  }

  return scored;
}

function getLeaderboard(db, matchId) {
  const rows = db
    .prepare(`
      SELECT
        u.id AS userId,
        u.name AS name,
        COALESCE(SUM(COALESCE(p.points, 0)), 0) AS points,
        COUNT(p.id) AS totalPredictions,
        SUM(CASE WHEN p.points = 10 THEN 1 ELSE 0 END) AS exactHits,
        SUM(CASE WHEN p.points = 3 THEN 1 ELSE 0 END) AS adjacentHits
      FROM predictions p
      JOIN users u ON u.id = p.user_id
      WHERE p.match_id = ?
      GROUP BY u.id, u.name
      ORDER BY points DESC, exactHits DESC, totalPredictions DESC, u.name ASC
      LIMIT 50
    `)
    .all(matchId);

  return rows.map((row, idx) => ({
    rank: idx + 1,
    userId: row.userId,
    name: row.name,
    points: Number(row.points || 0),
    totalPredictions: Number(row.totalPredictions || 0),
    exactHits: Number(row.exactHits || 0),
    adjacentHits: Number(row.adjacentHits || 0),
  }));
}

module.exports = {
  VALID_BUCKETS,
  scorePrediction,
  isOverLocked,
  scoreOverPredictions,
  getLeaderboard,
};
