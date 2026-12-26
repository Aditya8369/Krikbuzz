const { computeScorecard } = require('./scorecard');
const { scoreOverPredictions, getLeaderboard } = require('./predictions');

const TEAMS = {
  IND: {
    batters: [
      'Rohit Sharma',
      'Yashasvi Jaiswal',
      'Virat Kohli',
      'Suryakumar Yadav',
      'Rishabh Pant',
      'Hardik Pandya',
      'Ravindra Jadeja',
      'Axar Patel',
      'Arshdeep Singh',
      'Jasprit Bumrah',
      'Mohammed Siraj',
    ],
    bowlers: [
      'Jasprit Bumrah',
      'Arshdeep Singh',
      'Mohammed Siraj',
      'Hardik Pandya',
      'Axar Patel',
      'Ravindra Jadeja',
    ],
  },
  AUS: {
    batters: [
      'Travis Head',
      'Mitchell Marsh',
      'Steve Smith',
      'Glenn Maxwell',
      'Marcus Stoinis',
      'Tim David',
      'Matthew Wade',
      'Pat Cummins',
      'Mitchell Starc',
      'Adam Zampa',
      'Josh Hazlewood',
    ],
    bowlers: [
      'Mitchell Starc',
      'Josh Hazlewood',
      'Pat Cummins',
      'Adam Zampa',
      'Glenn Maxwell',
      'Marcus Stoinis',
    ],
  },
  MI: {
    batters: [
      'Rohit Sharma',
      'Ishan Kishan',
      'Suryakumar Yadav',
      'Tilak Varma',
      'Hardik Pandya',
      'Tim David',
      'Nehal Wadhera',
      'Gerald Coetzee',
      'Piyush Chawla',
      'Jasprit Bumrah',
      'Nuwan Thushara',
    ],
    bowlers: [
      'Jasprit Bumrah',
      'Gerald Coetzee',
      'Nuwan Thushara',
      'Hardik Pandya',
      'Piyush Chawla',
    ],
  },
  CSK: {
    batters: [
      'Ruturaj Gaikwad',
      'Rachin Ravindra',
      'Ajinkya Rahane',
      'Daryl Mitchell',
      'Shivam Dube',
      'Ravindra Jadeja',
      'MS Dhoni',
      'Shardul Thakur',
      'Deepak Chahar',
      'Tushar Deshpande',
      'Matheesha Pathirana',
    ],
    bowlers: [
      'Deepak Chahar',
      'Tushar Deshpande',
      'Matheesha Pathirana',
      'Ravindra Jadeja',
      'Shardul Thakur',
    ],
  },
};

const WICKET_TYPES = ['caught', 'bowled', 'lbw', 'caught', 'run out', 'stumped'];

function pickWeightedOutcome() {
  const r = Math.random();
  if (r < 0.30) return { runsOffBat: 0, extras: 0, extraType: null, isWicket: false };
  if (r < 0.62) return { runsOffBat: 1, extras: 0, extraType: null, isWicket: false };
  if (r < 0.72) return { runsOffBat: 2, extras: 0, extraType: null, isWicket: false };
  if (r < 0.74) return { runsOffBat: 3, extras: 0, extraType: null, isWicket: false };
  if (r < 0.86) return { runsOffBat: 4, extras: 0, extraType: null, isWicket: false };
  if (r < 0.92) return { runsOffBat: 6, extras: 0, extraType: null, isWicket: false };
  if (r < 0.95) return { runsOffBat: 0, extras: 1, extraType: 'wd', isWicket: false };
  if (r < 0.965) return { runsOffBat: 1, extras: 1, extraType: 'nb', isWicket: false };
  return {
    runsOffBat: 0,
    extras: 0,
    extraType: null,
    isWicket: true,
    wicketType: WICKET_TYPES[Math.floor(Math.random() * WICKET_TYPES.length)],
  };
}

function createSimulator({ db, wsHub, ai }) {
  const timers = new Map();
  // Track monotonic seq even across demo match loop resets
  const seqFloor = new Map();

  function getNextSeq(matchId) {
    const row = db.prepare('SELECT COALESCE(MAX(seq), 0) AS maxSeq FROM balls WHERE match_id = ?').get(matchId);
    const dbMax = row ? row.maxSeq : 0;
    const floor = seqFloor.get(matchId) || 0;
    const next = Math.max(dbMax, floor) + 1;
    seqFloor.set(matchId, next);
    return next;
  }

  function deliverBall(matchId, override = {}) {
    const match = db.prepare('SELECT * FROM matches WHERE id = ?').get(matchId);
    if (!match) {
      throw new Error(`Match ${matchId} not found`);
    }

    let currentBalls = db
      .prepare('SELECT * FROM balls WHERE match_id = ? ORDER BY seq ASC')
      .all(matchId);
    let scorecard = computeScorecard(match, currentBalls);

    // Check if current match/innings needs transition or loop reset
    const activeInnings = match.current_innings || 1;
    const activeStats = scorecard.active;
    const maxLegalBalls = (match.overs_limit || 20) * 6;
    const isInningsDone =
      activeStats.wickets >= 10 ||
      activeStats.legalBalls >= maxLegalBalls ||
      (activeInnings === 2 && match.target && activeStats.runs >= match.target);

    if (isInningsDone) {
      if (activeInnings === 1) {
        const target = scorecard.innings[1].runs + 1;
        db.prepare(
          'UPDATE matches SET current_innings = 2, target = ?, updated_at = ? WHERE id = ?'
        ).run(target, new Date().toISOString(), matchId);
        match.current_innings = 2;
        match.target = target;
      } else {
        // Loop the match for continuous always-live experience
        const lastSeqRow = db
          .prepare('SELECT COALESCE(MAX(seq), 0) AS maxSeq FROM balls WHERE match_id = ?')
          .get(matchId);
        const currentMax = Math.max(lastSeqRow?.maxSeq || 0, seqFloor.get(matchId) || 0);
        seqFloor.set(matchId, currentMax);

        db.prepare('DELETE FROM balls WHERE match_id = ?').run(matchId);
        db.prepare('DELETE FROM innings_summaries WHERE match_id = ?').run(matchId);
        db.prepare('DELETE FROM predictions WHERE match_id = ?').run(matchId);
        db.prepare(
          'UPDATE matches SET current_innings = 1, target = NULL, status = ?, cycle = cycle + 1, updated_at = ? WHERE id = ?'
        ).run('live', new Date().toISOString(), matchId);
        match.current_innings = 1;
        match.target = null;
        currentBalls = [];
        scorecard = computeScorecard(match, currentBalls);
      }
    }

    const inningsNum = match.current_innings || 1;
    const battingTeamCode = inningsNum === 1 ? match.innings_1_team : match.innings_2_team;
    const bowlingTeamCode = inningsNum === 1 ? match.innings_2_team : match.innings_1_team;
    const battingRoster = (TEAMS[battingTeamCode] || TEAMS.IND).batters;
    const bowlingRoster = (TEAMS[bowlingTeamCode] || TEAMS.AUS).bowlers;

    const innStats = inningsNum === 2 ? scorecard.innings[2] : scorecard.innings[1];
    const completedOvers = Math.floor(innStats.legalBalls / 6);
    const ballsInOver = innStats.legalBalls % 6;
    const overNum = completedOvers + 1;

    // Determine striker, non-striker, bowler
    const outPlayers = new Set(innStats.batsmen.filter((b) => b.out).map((b) => b.name));
    const availableBatters = battingRoster.filter((p) => !outPlayers.has(p));

    let striker = innStats.currentStriker;
    let nonStriker = innStats.currentNonStriker;
    const lastInnBall = currentBalls.filter((b) => b.innings === inningsNum).slice(-1)[0];

    if (!striker || outPlayers.has(striker)) {
      striker = availableBatters.find((p) => p !== nonStriker) || battingRoster[0];
    }
    if (!nonStriker || outPlayers.has(nonStriker) || nonStriker === striker) {
      nonStriker = availableBatters.find((p) => p !== striker) || battingRoster[1];
    }

    // Rotate strike if previous ball had odd runs off bat or end of over
    if (lastInnBall) {
      const prevOdd = lastInnBall.runs_off_bat % 2 === 1;
      const newOverJustStarted = ballsInOver === 0 && lastInnBall.is_legal === 1;
      if (prevOdd !== newOverJustStarted) {
        [striker, nonStriker] = [nonStriker, striker];
      }
    }

    const bowler = override.bowler || bowlingRoster[(overNum - 1) % bowlingRoster.length];
    const outcome =
      override.runsOffBat !== undefined || override.isWicket !== undefined || override.extraType !== undefined
        ? {
            runsOffBat: Number(override.runsOffBat || 0),
            extras: Number(override.extras || (override.extraType === 'wd' || override.extraType === 'nb' ? 1 : 0)),
            extraType: override.extraType || null,
            isWicket: Boolean(override.isWicket),
            wicketType: override.wicketType || (override.isWicket ? 'caught' : null),
          }
        : pickWeightedOutcome();

    const isLegal = outcome.extraType === 'wd' || outcome.extraType === 'nb' ? 0 : 1;
    const ballNum = isLegal ? ballsInOver + 1 : Math.max(1, ballsInOver);
    const totalRuns = outcome.runsOffBat + outcome.extras;
    const dismissedPlayer = outcome.isWicket ? striker : null;

    const seq = getNextSeq(matchId);
    const now = new Date().toISOString();

    const draftBall = {
      match_id: matchId,
      seq,
      innings: inningsNum,
      over_num: overNum,
      ball_num: ballNum,
      is_legal: isLegal,
      batsman: override.batsman || striker,
      non_striker: nonStriker,
      bowler,
      runs_off_bat: outcome.runsOffBat,
      extras: outcome.extras,
      extra_type: outcome.extraType,
      total_runs: totalRuns,
      is_wicket: outcome.isWicket ? 1 : 0,
      wicket_type: outcome.isWicket ? outcome.wicketType : null,
      dismissed_player: dismissedPlayer,
      commentary: '',
      created_at: now,
    };

    draftBall.commentary = ai.generateDeterministicCommentary(draftBall);

    const info = db
      .prepare(`
        INSERT INTO balls (
          match_id, seq, innings, over_num, ball_num, is_legal,
          batsman, non_striker, bowler, runs_off_bat, extras, extra_type,
          total_runs, is_wicket, wicket_type, dismissed_player, commentary, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        draftBall.match_id,
        draftBall.seq,
        draftBall.innings,
        draftBall.over_num,
        draftBall.ball_num,
        draftBall.is_legal,
        draftBall.batsman,
        draftBall.non_striker,
        draftBall.bowler,
        draftBall.runs_off_bat,
        draftBall.extras,
        draftBall.extra_type,
        draftBall.total_runs,
        draftBall.is_wicket,
        draftBall.wicket_type,
        draftBall.dismissed_player,
        draftBall.commentary,
        draftBall.created_at
      );

    const savedBall = { id: Number(info.lastInsertRowid), ...draftBall };

    // Recompute scorecard after this ball
    const updatedBalls = [...currentBalls, savedBall];
    const updatedScorecard = computeScorecard(match, updatedBalls);

    // Check if over just completed (6 legal balls in this over) or innings just ended
    const updatedInnings = updatedScorecard.innings[inningsNum];
    const overFinished = isLegal === 1 && updatedInnings.ballsInCurrentOver === 0;
    const inningsJustEnded =
      updatedInnings.wickets >= 10 ||
      updatedInnings.legalBalls >= maxLegalBalls ||
      (inningsNum === 2 && match.target && updatedInnings.runs >= match.target);

    if (inningsJustEnded && inningsNum === 1) {
      const target = updatedInnings.runs + 1;
      db.prepare(
        'UPDATE matches SET current_innings = 2, target = ?, updated_at = ? WHERE id = ?'
      ).run(target, now, matchId);
      updatedScorecard.currentInnings = 2;
      updatedScorecard.target = target;
    } else if (inningsJustEnded && inningsNum === 2) {
      db.prepare('UPDATE matches SET status = ?, updated_at = ? WHERE id = ?').run(
        'completed',
        now,
        matchId
      );
      updatedScorecard.status = 'completed';
    }

    // Immediate non-blocking WebSocket fan-out
    wsHub.broadcast(matchId, {
      type: 'ball',
      seq: savedBall.seq,
      ball: savedBall,
      scorecard: updatedScorecard,
    });

    // Score predictions when over completes or innings ends
    if (overFinished || inningsJustEnded) {
      const scored = scoreOverPredictions(db, matchId, inningsNum, overNum);
      if (scored.length > 0) {
        const leaderboard = getLeaderboard(db, matchId);
        wsHub.broadcast(matchId, {
          type: 'prediction_scored',
          innings: inningsNum,
          over: overNum,
          scored,
          leaderboard,
        });
      }
    }

    // Non-blocking AI commentary enrichment (when LLM key is configured)
    if (ai.hasLlmKey()) {
      ai.generateLlmCommentary(savedBall)
        .then((llmCommentary) => {
          if (llmCommentary) {
            db.prepare('UPDATE balls SET commentary = ? WHERE id = ?').run(
              llmCommentary,
              savedBall.id
            );
            wsHub.broadcast(matchId, {
              type: 'commentary',
              seq: savedBall.seq,
              commentary: llmCommentary,
            });
          }
        })
        .catch(() => {});
    }

    // G2: Non-blocking AI innings summary with 3 highlights when innings ends
    if (inningsJustEnded) {
      ai.generateInningsSummary(updatedInnings, match)
        .then((summary) => {
          db.prepare(
            'INSERT OR REPLACE INTO innings_summaries (match_id, innings, summary_json, created_at) VALUES (?, ?, ?, ?)'
          ).run(matchId, inningsNum, JSON.stringify(summary), new Date().toISOString());
          wsHub.broadcast(matchId, {
            type: 'innings_summary',
            innings: inningsNum,
            summary,
          });
        })
        .catch(() => {});
    }

    return { ball: savedBall, scorecard: updatedScorecard };
  }

  function startMatchLoop(matchId, intervalMs = 2500) {
    if (timers.has(matchId)) return;
    // Deliver an initial ball immediately if the match has 0 balls so demo is always live
    const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM balls WHERE match_id = ?').get(matchId);
    if (!countRow || countRow.cnt === 0) {
      try {
        deliverBall(matchId);
      } catch {
        // ignore startup error
      }
    }
    const timer = setInterval(() => {
      try {
        deliverBall(matchId);
      } catch {
        // keep loop resilient
      }
    }, intervalMs);
    timer.unref();
    timers.set(matchId, timer);
  }

  function stopAll() {
    for (const timer of timers.values()) {
      clearInterval(timer);
    }
    timers.clear();
  }

  return { deliverBall, startMatchLoop, stopAll };
}

module.exports = { createSimulator };
