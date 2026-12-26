const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { computeScorecard, getBucket } = require('../services/scorecard');
const { scorePrediction } = require('../services/predictions');
const { createAiService } = require('../services/ai');

describe('Scorecard computation (M2)', () => {
  const match = {
    id: 'demo',
    title: 'IND vs AUS',
    format: 'T20I',
    venue: 'Mumbai',
    status: 'live',
    current_innings: 1,
    overs_limit: 20,
    target: null,
    innings_1_team: 'IND',
    innings_2_team: 'AUS',
  };

  it('counts only legal balls in overs and excludes wides from batter balls', () => {
    const balls = [
      {
        seq: 1,
        innings: 1,
        over_num: 1,
        ball_num: 1,
        is_legal: 1,
        batsman: 'Virat Kohli',
        non_striker: 'Rohit Sharma',
        bowler: 'Mitchell Starc',
        runs_off_bat: 4,
        extras: 0,
        extra_type: null,
        total_runs: 4,
        is_wicket: 0,
      },
      {
        seq: 2,
        innings: 1,
        over_num: 1,
        ball_num: 1,
        is_legal: 0,
        batsman: 'Virat Kohli',
        non_striker: 'Rohit Sharma',
        bowler: 'Mitchell Starc',
        runs_off_bat: 0,
        extras: 1,
        extra_type: 'wd',
        total_runs: 1,
        is_wicket: 0,
      },
      {
        seq: 3,
        innings: 1,
        over_num: 1,
        ball_num: 2,
        is_legal: 1,
        batsman: 'Virat Kohli',
        non_striker: 'Rohit Sharma',
        bowler: 'Mitchell Starc',
        runs_off_bat: 6,
        extras: 0,
        extra_type: null,
        total_runs: 6,
        is_wicket: 0,
      },
    ];

    const sc = computeScorecard(match, balls);
    assert.equal(sc.active.runs, 11);
    assert.equal(sc.active.wickets, 0);
    assert.equal(sc.active.overs, '0.2');
    assert.equal(sc.active.runRate, 33);
    const kohli = sc.active.batsmen.find((b) => b.name === 'Virat Kohli');
    assert.equal(kohli.runs, 10);
    assert.equal(kohli.balls, 2);
  });
});

describe('Prediction scoring (M4)', () => {
  it('scores 10 for exact, 3 for adjacent, and 0 for far bucket', () => {
    assert.equal(getBucket(4), '0-5');
    assert.equal(getBucket(8), '6-10');
    assert.equal(getBucket(15), '11+');

    assert.equal(scorePrediction('0-5', '0-5'), 10);
    assert.equal(scorePrediction('0-5', '6-10'), 3);
    assert.equal(scorePrediction('6-10', '11+'), 3);
    assert.equal(scorePrediction('0-5', '11+'), 0);
  });
});

describe('AI Grounding & Refusal (M6)', () => {
  const ai = createAiService({});
  const match = {
    id: 'demo',
    title: 'IND vs AUS',
    format: 'T20I',
    venue: 'Mumbai',
    status: 'live',
    current_innings: 1,
    overs_limit: 20,
    target: null,
    innings_1_team: 'IND',
    innings_2_team: 'AUS',
  };
  const balls = [
    {
      seq: 1,
      innings: 1,
      over_num: 1,
      ball_num: 1,
      is_legal: 1,
      batsman: 'Rohit Sharma',
      non_striker: 'Virat Kohli',
      bowler: 'Mitchell Starc',
      runs_off_bat: 6,
      extras: 0,
      extra_type: null,
      total_runs: 6,
      is_wicket: 0,
    },
  ];
  const scorecard = computeScorecard(match, balls);

  it('answers top scorer from stored match data', async () => {
    const answer = await ai.askMatch({ scorecard, balls, question: 'Who is the top scorer?' });
    assert.match(answer, /Rohit Sharma/);
    assert.match(answer, /6 run/);
  });

  it('refuses questions outside stored match data', async () => {
    const answer = await ai.askMatch({
      scorecard,
      balls,
      question: 'What is the weather forecast in Mumbai tomorrow?',
    });
    assert.match(answer, /cannot answer/i);
  });
});
