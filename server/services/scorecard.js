function formatOvers(legalBalls) {
  const completed = Math.floor(legalBalls / 6);
  const rem = legalBalls % 6;
  return `${completed}.${rem}`;
}

function getBucket(runs) {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

function formatBallBadge(ball) {
  if (ball.is_wicket) return 'W';
  if (ball.extra_type === 'wd') return ball.total_runs > 1 ? `${ball.total_runs}wd` : 'wd';
  if (ball.extra_type === 'nb') return ball.total_runs > 1 ? `${ball.total_runs}nb` : 'nb';
  if (ball.extra_type === 'b') return `${ball.total_runs}b`;
  if (ball.extra_type === 'lb') return `${ball.total_runs}lb`;
  return String(ball.runs_off_bat);
}

function computeInningsStats(balls, teamName) {
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  const extras = { total: 0, wd: 0, nb: 0, b: 0, lb: 0 };
  const batsmenMap = new Map();
  const bowlersMap = new Map();
  const overMap = new Map();
  const fallOfWickets = [];

  const ensureBatsman = (name) => {
    if (!batsmenMap.has(name)) {
      batsmenMap.set(name, {
        name,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        out: false,
        dismissal: 'not out',
      });
    }
    return batsmenMap.get(name);
  };

  const ensureBowler = (name) => {
    if (!bowlersMap.has(name)) {
      bowlersMap.set(name, {
        name,
        legalBalls: 0,
        overs: '0.0',
        runs: 0,
        wickets: 0,
        economy: 0,
      });
    }
    return bowlersMap.get(name);
  };

  for (const ball of balls) {
    runs += ball.total_runs;
    if (ball.is_legal) {
      legalBalls += 1;
    }

    if (ball.extras > 0) {
      extras.total += ball.extras;
      if (ball.extra_type && Object.prototype.hasOwnProperty.call(extras, ball.extra_type)) {
        extras[ball.extra_type] += ball.extras;
      }
    }

    const batter = ensureBatsman(ball.batsman);
    ensureBatsman(ball.non_striker);
    if (ball.extra_type !== 'wd') {
      batter.balls += 1;
    }
    batter.runs += ball.runs_off_bat;
    if (ball.runs_off_bat === 4) batter.fours += 1;
    if (ball.runs_off_bat === 6) batter.sixes += 1;

    const bowler = ensureBowler(ball.bowler);
    if (ball.is_legal) {
      bowler.legalBalls += 1;
    }
    // Byes and leg-byes do not count against bowler runs
    const bowlerRuns =
      ball.extra_type === 'b' || ball.extra_type === 'lb' ? 0 : ball.total_runs;
    bowler.runs += bowlerRuns;

    if (ball.is_wicket) {
      wickets += 1;
      const dismissed = ensureBatsman(ball.dismissed_player || ball.batsman);
      dismissed.out = true;
      dismissed.dismissal =
        ball.wicket_type === 'run out'
          ? 'run out'
          : `${ball.wicket_type || 'out'} b ${ball.bowler}`;
      if (ball.wicket_type !== 'run out') {
        bowler.wickets += 1;
      }
      fallOfWickets.push({
        wicket: wickets,
        score: runs,
        over: formatOvers(legalBalls),
        batsman: dismissed.name,
      });
    }

    if (!overMap.has(ball.over_num)) {
      overMap.set(ball.over_num, {
        over: ball.over_num,
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        isComplete: false,
      });
    }
    const overEntry = overMap.get(ball.over_num);
    overEntry.runs += ball.total_runs;
    if (ball.is_wicket) overEntry.wickets += 1;
    if (ball.is_legal) overEntry.legalBalls += 1;
    if (overEntry.legalBalls >= 6) overEntry.isComplete = true;
  }

  for (const bowler of bowlersMap.values()) {
    bowler.overs = formatOvers(bowler.legalBalls);
    bowler.economy =
      bowler.legalBalls > 0 ? Number(((bowler.runs * 6) / bowler.legalBalls).toFixed(2)) : 0;
  }

  const completedOvers = Math.floor(legalBalls / 6);
  const ballsInCurrentOver = legalBalls % 6;
  const runRate = legalBalls > 0 ? Number(((runs * 6) / legalBalls).toFixed(2)) : 0;

  const lastBall = balls[balls.length - 1] || null;
  const recentBalls = balls.slice(-12).map((b) => ({
    seq: b.seq,
    over: b.over_num,
    ball: b.ball_num,
    label: formatBallBadge(b),
    isWicket: Boolean(b.is_wicket),
    isBoundary: b.runs_off_bat === 4 || b.runs_off_bat === 6,
    runs: b.total_runs,
  }));

  return {
    team: teamName,
    runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    completedOvers,
    ballsInCurrentOver,
    runRate,
    extras,
    batsmen: Array.from(batsmenMap.values()),
    bowlers: Array.from(bowlersMap.values()),
    fallOfWickets,
    oversSummary: Array.from(overMap.values()),
    recentBalls,
    currentStriker: lastBall ? lastBall.batsman : null,
    currentNonStriker: lastBall ? lastBall.non_striker : null,
    currentBowler: lastBall ? lastBall.bowler : null,
  };
}

function computeScorecard(match, balls) {
  const inn1Balls = balls.filter((b) => b.innings === 1);
  const inn2Balls = balls.filter((b) => b.innings === 2);

  const innings1 = computeInningsStats(inn1Balls, match.innings_1_team);
  const innings2 = computeInningsStats(inn2Balls, match.innings_2_team);

  const activeInningsNum = match.current_innings || 1;
  const active = activeInningsNum === 2 ? innings2 : innings1;

  // An over is locked as soon as any ball in that over has been bowled
  const startedOvers = new Set(
    balls.filter((b) => b.innings === activeInningsNum).map((b) => b.over_num)
  );
  const currentOverNum =
    active.ballsInCurrentOver === 0
      ? active.completedOvers + 1
      : active.completedOvers + 1;
  const nextPredictableOver = startedOvers.has(currentOverNum)
    ? currentOverNum + 1
    : currentOverNum;

  let chase = null;
  if (activeInningsNum === 2 && match.target) {
    const remainingRuns = Math.max(0, match.target - innings2.runs);
    const totalBalls = (match.overs_limit || 20) * 6;
    const remainingBalls = Math.max(0, totalBalls - innings2.legalBalls);
    const requiredRunRate =
      remainingBalls > 0 ? Number(((remainingRuns * 6) / remainingBalls).toFixed(2)) : 0;
    chase = {
      target: match.target,
      remainingRuns,
      remainingBalls,
      requiredRunRate,
    };
  }

  const lastBall = balls[balls.length - 1] || null;

  return {
    matchId: match.id,
    title: match.title,
    format: match.format,
    venue: match.venue,
    status: match.status,
    currentInnings: activeInningsNum,
    oversLimit: match.overs_limit,
    target: match.target,
    lastSeq: lastBall ? lastBall.seq : 0,
    nextPredictableOver,
    chase,
    innings: {
      1: innings1,
      2: innings2,
    },
    active,
  };
}

module.exports = {
  computeScorecard,
  computeInningsStats,
  formatOvers,
  formatBallBadge,
  getBucket,
};
