import React, { useState } from 'react';

function badgeLabel(ball) {
  if (ball.is_wicket) return 'W';
  if (ball.extra_type === 'wd') return ball.total_runs > 1 ? `${ball.total_runs}wd` : 'wd';
  if (ball.extra_type === 'nb') return ball.total_runs > 1 ? `${ball.total_runs}nb` : 'nb';
  if (ball.extra_type === 'b') return `${ball.total_runs}b`;
  if (ball.extra_type === 'lb') return `${ball.total_runs}lb`;
  return String(ball.runs_off_bat);
}

export function CommentaryFeed({ balls, scorecard }) {
  const [tab, setTab] = useState('commentary');
  const orderedBalls = [...balls].reverse();
  const active = scorecard?.active;

  return (
    <section className="card" aria-label="Match feed and full scorecard">
      <div className="card-header" style={{ paddingBottom: 8 }}>
        <div className="tabs-bar" role="tablist" style={{ width: '100%', marginBottom: 0 }}>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'commentary'}
            className={`tab-btn ${tab === 'commentary' ? 'active' : ''}`}
            onClick={() => setTab('commentary')}
          >
            Ball-by-Ball ({balls.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'scorecard'}
            className={`tab-btn ${tab === 'scorecard' ? 'active' : ''}`}
            onClick={() => setTab('scorecard')}
          >
            Full Scorecard
          </button>
        </div>
      </div>

      <div className="card-body">
        {tab === 'commentary' ? (
          orderedBalls.length === 0 ? (
            <div className="empty-state">Waiting for the first delivery...</div>
          ) : (
            <div className="feed-list" aria-live="polite">
              {orderedBalls.slice(0, 60).map((b) => {
                const isBoundary = b.runs_off_bat === 4 || b.runs_off_bat === 6;
                return (
                  <article
                    key={b.seq}
                    className={`feed-item ${b.is_wicket ? 'wicket' : isBoundary ? 'boundary' : ''}`}
                  >
                    <div>
                      <span
                        className={`ball-chip mono ${
                          b.is_wicket ? 'wicket' : isBoundary ? 'boundary' : ''
                        }`}
                      >
                        {badgeLabel(b)}
                      </span>
                      <div className="feed-over mono">
                        {b.over_num - 1}.{b.ball_num}
                      </div>
                    </div>
                    <div>
                      <div className="feed-commentary">{b.commentary}</div>
                      <div className="feed-meta">
                        Inn {b.innings} • {b.bowler} to {b.batsman} • Seq #{b.seq}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )
        ) : !active ? (
          <div className="empty-state">Scorecard unavailable.</div>
        ) : (
          <div>
            <h3 style={{ margin: '0 0 8px', fontSize: '0.88rem' }}>Batting — {active.team}</h3>
            <div style={{ overflowX: 'auto' }}>
              <table className="stats-table">
                <thead>
                  <tr>
                    <th>Batter</th>
                    <th className="num">R</th>
                    <th className="num">B</th>
                    <th className="num">4s</th>
                    <th className="num">6s</th>
                    <th className="num">SR</th>
                  </tr>
                </thead>
                <tbody>
                  {active.batsmen.map((bat) => {
                    const sr = bat.balls > 0 ? ((bat.runs / bat.balls) * 100).toFixed(1) : '0.0';
                    return (
                      <tr key={bat.name}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{bat.name}</div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                            {bat.dismissal}
                          </div>
                        </td>
                        <td className="num mono" style={{ fontWeight: 700 }}>
                          {bat.runs}
                        </td>
                        <td className="num mono">{bat.balls}</td>
                        <td className="num mono">{bat.fours}</td>
                        <td className="num mono">{bat.sixes}</td>
                        <td className="num mono">{sr}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <h3 style={{ margin: '16px 0 8px', fontSize: '0.88rem' }}>Bowling</h3>
            <div style={{ overflowX: 'auto' }}>
              <table className="stats-table">
                <thead>
                  <tr>
                    <th>Bowler</th>
                    <th className="num">O</th>
                    <th className="num">R</th>
                    <th className="num">W</th>
                    <th className="num">Econ</th>
                  </tr>
                </thead>
                <tbody>
                  {active.bowlers.map((bw) => (
                    <tr key={bw.name}>
                      <td style={{ fontWeight: 600 }}>{bw.name}</td>
                      <td className="num mono">{bw.overs}</td>
                      <td className="num mono">{bw.runs}</td>
                      <td className="num mono" style={{ fontWeight: 700 }}>
                        {bw.wickets}
                      </td>
                      <td className="num mono">{bw.economy.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
