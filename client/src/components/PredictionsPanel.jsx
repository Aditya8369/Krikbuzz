import React, { useState } from 'react';
import { Trophy, Target } from 'lucide-react';
import { apiRequest } from '../utils/api';

const BUCKETS = [
  { id: '0-5', label: '0 – 5', sub: 'Tight over' },
  { id: '6-10', label: '6 – 10', sub: 'Balanced' },
  { id: '11+', label: '11+', sub: 'Big over!' },
];

export function PredictionsPanel({
  matchId,
  scorecard,
  user,
  myPredictions,
  leaderboard,
  onPredicted,
  onOpenAuth,
}) {
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const innings = scorecard?.currentInnings || 1;
  const targetOver = scorecard?.nextPredictableOver || 1;
  const oversLimit = scorecard?.oversLimit || 20;
  const canPredictOver = targetOver <= oversLimit;

  const existingForTarget = myPredictions.find(
    (p) => p.innings === innings && p.over === targetOver
  );

  async function submitBucket(bucket) {
    if (!user) {
      onOpenAuth();
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const data = await apiRequest(`/api/matches/${matchId}/predictions`, {
        method: 'POST',
        body: { innings, over: targetOver, bucket },
      });
      onPredicted(data.prediction);
      setFeedback({ type: 'success', text: `Locked in ${bucket} runs for Over ${targetOver}!` });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="card" aria-label="Over predictions and leaderboard">
      <div className="card-header">
        <h2 className="card-title">
          <Target size={16} color="var(--accent-live)" aria-hidden="true" />
          Over Predictor
        </h2>
        <span className="mono" style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
          10 pts exact • 3 pts adjacent
        </span>
      </div>

      <div className="card-body">
        {feedback && (
          <div className={`alert ${feedback.type === 'error' ? 'alert-error' : 'alert-success'}`}>
            {feedback.text}
          </div>
        )}

        {canPredictOver ? (
          <div>
            <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              Predict runs in <strong style={{ color: 'var(--text-primary)' }}>Innings {innings}, Over {targetOver}</strong>
            </div>

            <div className="bucket-grid">
              {BUCKETS.map((b) => {
                const isSelected = existingForTarget?.bucket === b.id;
                return (
                  <button
                    key={b.id}
                    type="button"
                    className={`bucket-btn ${isSelected ? 'selected' : ''}`}
                    disabled={submitting || Boolean(existingForTarget)}
                    onClick={() => submitBucket(b.id)}
                  >
                    <span className="bucket-title mono">{b.label}</span>
                    <span className="bucket-sub">{isSelected ? 'Locked' : b.sub}</span>
                  </button>
                );
              })}
            </div>

            {!user && (
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                Sign in to lock your prediction before Over {targetOver} begins.
              </div>
            )}
          </div>
        ) : (
          <div className="empty-state">All overs in this innings have started.</div>
        )}

        {myPredictions.length > 0 && (
          <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
            <div style={{ fontSize: '0.78rem', fontWeight: 700, marginBottom: 6 }}>
              Your Predictions
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {myPredictions.slice(0, 6).map((p) => (
                <span key={p.id} className="rate-pill mono" style={{ fontSize: '0.72rem' }}>
                  Inn{p.innings} Ov{p.over}: <strong>{p.bucket}</strong>
                  {p.points !== null && p.points !== undefined
                    ? ` → +${p.points}pt (${p.actualRuns}r)`
                    : ' (live)'}
                </span>
              ))}
            </div>
          </div>
        )}

        <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              fontSize: '0.84rem',
              fontWeight: 700,
              marginBottom: 8,
            }}
          >
            <Trophy size={15} color="var(--accent-gold)" aria-hidden="true" />
            Live Leaderboard
          </div>

          {leaderboard.length === 0 ? (
            <div className="empty-state" style={{ padding: '12px 0' }}>
              No predictions scored yet. Be the first!
            </div>
          ) : (
            <table className="stats-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Fan</th>
                  <th className="num">Exact</th>
                  <th className="num">Pts</th>
                </tr>
              </thead>
              <tbody>
                {leaderboard.slice(0, 8).map((row) => (
                  <tr key={row.userId}>
                    <td className="mono">{row.rank}</td>
                    <td style={{ fontWeight: row.userId === user?.id ? 700 : 500 }}>{row.name}</td>
                    <td className="num mono">{row.exactHits}</td>
                    <td className="num mono" style={{ fontWeight: 700, color: 'var(--accent-live)' }}>
                      {row.points}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </section>
  );
}
