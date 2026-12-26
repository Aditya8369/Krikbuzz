const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { WebSocket } = require('ws');
const { createApp } = require('../app');

function connectWs(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const messages = [];
    ws.on('message', (raw) => {
      messages.push(JSON.parse(raw.toString()));
    });
    ws.on('open', () => resolve({ ws, messages }));
    ws.on('error', reject);
  });
}

function waitForCondition(predicate, timeoutMs = 2000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      if (predicate()) return resolve();
      if (Date.now() - start > timeoutMs) {
        return reject(new Error('Timed out waiting for condition'));
      }
      setTimeout(tick, 15);
    };
    tick();
  });
}

describe('Krikbuzz Live Contract & Realtime Tests', () => {
  let instance;
  let baseUrl;
  let wsBaseUrl;
  let fanToken;
  let adminToken;

  before(async () => {
    instance = createApp({
      dbPath: ':memory:',
      geminiApiKey: '',
      groqApiKey: '',
      openrouterApiKey: '',
      redisUrl: '',
    });
    await new Promise((resolve) => {
      instance.server.listen(0, '127.0.0.1', resolve);
    });
    const addr = instance.server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
    wsBaseUrl = `ws://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await instance.close();
  });

  it('GET /api/health returns { status: "ok" }', async () => {
    const res = await request(instance.app).get('/api/health').expect(200);
    assert.deepEqual(res.body, { status: 'ok' });
  });

  it('M1: signup, login, and role enforcement on /simulate', async () => {
    const signupRes = await request(instance.app)
      .post('/api/auth/signup')
      .send({ email: 'testfan@example.com', password: 'password123', name: 'Test Fan' })
      .expect(201);
    assert.ok(signupRes.body.token);
    assert.equal(signupRes.body.user.role, 'fan');
    fanToken = signupRes.body.token;

    const adminLogin = await request(instance.app)
      .post('/api/auth/login')
      .send({ email: instance.config.adminEmail, password: instance.config.adminPassword })
      .expect(200);
    assert.equal(adminLogin.body.user.role, 'admin');
    adminToken = adminLogin.body.token;

    // Unauthenticated -> 401
    await request(instance.app).post('/api/matches/demo/simulate').send({}).expect(401);

    // Fan -> 403
    await request(instance.app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({})
      .expect(403);

    // Admin -> 201
    const simRes = await request(instance.app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ runsOffBat: 4, batsman: 'Virat Kohli', bowler: 'Mitchell Starc' })
      .expect(201);
    assert.equal(simRes.body.ball.seq, 1);
  });

  it('M3: fans out to 50 WebSocket clients within 1s and replays missed balls on reconnect', async () => {
    // Connect 50 clients
    const clients = await Promise.all(
      Array.from({ length: 50 }, () => connectWs(`${wsBaseUrl}/ws?matchId=demo`))
    );

    const t0 = Date.now();
    await request(instance.app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ runsOffBat: 6 })
      .expect(201);

    await waitForCondition(
      () => clients.every((c) => c.messages.some((m) => m.type === 'ball' && m.seq === 2)),
      1000
    );
    const elapsed = Date.now() - t0;
    assert.ok(elapsed < 1000, `50-client fan-out took ${elapsed}ms`);

    for (const c of clients) c.ws.close();

    // Simulate 2 more balls while disconnected (seq 3 and 4)
    await request(instance.app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ runsOffBat: 1 })
      .expect(201);
    await request(instance.app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ runsOffBat: 2 })
      .expect(201);

    // Reconnect with since=2 -> should receive seq 3 and seq 4 in order
    const reconnected = await connectWs(`${wsBaseUrl}/ws?matchId=demo&since=2`);
    await waitForCondition(
      () => reconnected.messages.filter((m) => m.type === 'ball').length >= 2,
      1000
    );
    const seqs = reconnected.messages.filter((m) => m.type === 'ball').map((m) => m.seq);
    assert.deepEqual(seqs, [3, 4]);
    reconnected.ws.close();

    // REST replay check
    const ballsRes = await request(instance.app)
      .get('/api/matches/demo/balls?since=2')
      .expect(200);
    assert.deepEqual(
      ballsRes.body.balls.map((b) => b.seq),
      [3, 4]
    );
  });

  it('M4: predictions lock once over starts, reject duplicates, score on over completion', async () => {
    // Over 1 already started (4 balls bowled), so predicting over 1 must fail with 409
    await request(instance.app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 1, bucket: '6-10' })
      .expect(409);

    // Predict over 2 as '6-10' -> 201
    await request(instance.app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 2, bucket: '6-10' })
      .expect(201);

    // Duplicate prediction for over 2 -> 409
    await request(instance.app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 2, bucket: '11+' })
      .expect(409);

    // Finish over 1 (2 more balls) + bowl full over 2 (6 balls totaling 8 runs -> '6-10' exact match = 10 pts)
    await request(instance.app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ runsOffBat: 0 })
      .expect(201);
    await request(instance.app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ runsOffBat: 1 })
      .expect(201);

    const over2Runs = [1, 2, 1, 0, 4, 0]; // sum = 8 => '6-10'
    for (const r of over2Runs) {
      await request(instance.app)
        .post('/api/matches/demo/simulate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ runsOffBat: r })
        .expect(201);
    }

    const lbRes = await request(instance.app).get('/api/matches/demo/leaderboard').expect(200);
    assert.equal(lbRes.body.leaderboard.length, 1);
    assert.equal(lbRes.body.leaderboard[0].points, 10);
  });

  it('M5: chat blocks abuse with 422 and enforces 5 msg / 10s rate limit', async () => {
    // Abuse blocked -> 422
    await request(instance.app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ text: 'You are a fucking idiot' })
      .expect(422);

    // 5 valid messages succeed, 6th returns 429
    for (let i = 1; i <= 5; i += 1) {
      await request(instance.app)
        .post('/api/matches/demo/chat')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({ text: `Great shot #${i}!` })
        .expect(201);
    }

    await request(instance.app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ text: 'Message 6 should be rate limited' })
      .expect(429);
  });

  it('M6: Ask the match returns grounded stats and refuses unknown queries', async () => {
    const res1 = await request(instance.app)
      .post('/api/matches/demo/ask')
      .send({ question: 'Who is the top scorer?' })
      .expect(200);
    assert.ok(res1.body.answer.length > 5);

    const res2 = await request(instance.app)
      .post('/api/matches/demo/ask')
      .send({ question: 'What is the weather in Mumbai?' })
      .expect(200);
    assert.match(res2.body.answer, /cannot answer/i);
  });
});
