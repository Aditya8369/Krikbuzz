import React from 'react';
import { Activity, MapPin } from 'lucide-react';

export function Scoreboard({ scorecard, summaries }) {
  if (!scorecard) {
    return (
      <section className="scoreboard-hero" aria-label="Match scoreboard">
        <div className="empty-state">Loading live scoreboard...</div>
      </section>
    );
  }

  const active = scorecard.active;
  const striker = active.batsmen.find((b) => b.name === active.currentStriker);
  const nonStriker = active.batsmen.find((b) => b.name === active.currentNonStriker);
  const bowler = active.bowlers.find((b) => b.name === active.currentBowler);

  return (
    <section className="scoreboard-hero" aria-label="Live scoreboard" aria-live="polite">
      <div className="score-top-meta">
        <span>
          <Activity size={13} style={{ verticalAlign: 'middle', marginRight: 5 }} />
          {scorecard.title} • {scorecard.format}
        </span>
        <span>
          <MapPin size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
          {scorecard.venue}
        </span>
      </div>

      <div className="score-main-row">
        <div>
          <div className="team-badge">
            <span>{active.team}</span>
            <span>• Innings {scorecard.currentInnings}</span>
          </div>
          <div className="big-score mono">
            {active.runs}/{active.wickets}
            <span className="overs-text">({active.overs} ov)</span>
          </div>
        </div>

        <div className="rate-pills">
          <div className="rate-pill mono">
            <span>CRR</span>
            <strong>{active.runRate.toFixed(2)}</strong>
          </div>
          {scorecard.chase && (
            <>
              <div className="rate-pill mono">
                <span>TARGET</span>
                <strong>{scorecard.chase.target}</strong>
              </div>
              <div className="rate-pill mono">
                <span>NEED</span>
                <strong>
                  {scorecard.chase.remainingRuns} off {scorecard.chase.remainingBalls}b
                </strong>
              </div>
              <div className="rate-pill mono">
                <span>RRR</span>
                <strong>{scorecard.chase.requiredRunRate.toFixed(2)}</strong>
              </div>
            </>
          )}
        </div>
      </div>

      {scorecard.currentInnings === 2 && scorecard.innings?.[1] && (
        <div style={{ marginTop: 8, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
          1st Innings: {scorecard.innings[1].team} {scorecard.innings[1].runs}/
          {scorecard.innings[1].wickets} ({scorecard.innings[1].overs} ov)
        </div>
      )}

      <div className="crease-grid">
        <div className="crease-box">
          <div className="crease-label">Striker *</div>
          <div className="crease-name">{striker ? striker.name : '—'}</div>
          <div className="crease-stat mono">
            {striker ? `${striker.runs} (${striker.balls}) • ${striker.fours}x4 ${striker.sixes}x6` : 'Waiting'}
          </div>
        </div>

        <div className="crease-box">
          <div className="crease-label">Non-Striker</div>
          <div className="crease-name">{nonStriker ? nonStriker.name : '—'}</div>
          <div className="crease-stat mono">
            {nonStriker
              ? `${nonStriker.runs} (${nonStriker.balls}) • ${nonStriker.fours}x4 ${nonStriker.sixes}x6`
              : 'Waiting'}
          </div>
        </div>

        <div className="crease-box">
          <div className="crease-label">Bowler</div>
          <div className="crease-name">{bowler ? bowler.name : '—'}</div>
          <div className="crease-stat mono">
            {bowler ? `${bowler.wickets}-${bowler.runs} (${bowler.overs} ov, ER ${bowler.economy})` : 'Waiting'}
          </div>
        </div>
      </div>

      {active.recentBalls?.length > 0 && (
        <div className="recent-balls-strip" aria-label="Recent deliveries">
          <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginRight: 4 }}>
            RECENT
          </span>
          {active.recentBalls.map((rb) => (
            <span
              key={rb.seq}
              className={`ball-chip mono ${rb.isWicket ? 'wicket' : rb.isBoundary ? 'boundary' : ''}`}
            >
              {rb.label}
            </span>
          ))}
        </div>
      )}

      {summaries?.length > 0 && (
        <div style={{ marginTop: 14 }}>
          {summaries.map((s) => (
            <div key={s.innings} className="summary-card">
              <strong style={{ fontSize: '0.84rem' }}>
                Innings {s.innings} AI Summary — {s.team} ({s.score} in {s.overs} ov)
              </strong>
              <ul>
                {s.highlights?.map((h, i) => (
                  <li key={i}>{h}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
