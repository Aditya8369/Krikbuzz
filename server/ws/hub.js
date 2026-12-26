const { WebSocketServer, WebSocket } = require('ws');

function createWsHub({ server, db, pubsub }) {
  const wss = new WebSocketServer({ noServer: true });
  // matchId -> Set<clientState>
  const rooms = new Map();

  function getRoom(matchId) {
    if (!rooms.has(matchId)) {
      rooms.set(matchId, new Set());
    }
    return rooms.get(matchId);
  }

  function safeSend(ws, data) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(data));
    }
  }

  // Subscribe to match events from pubsub (works across 1 or N instances)
  const unsubscribe = pubsub.subscribe('krikbuzz:match_events', (event) => {
    const room = rooms.get(event.matchId);
    if (!room || room.size === 0) return;

    for (const client of room) {
      if (!client.ready) {
        client.pendingLive.push(event);
        continue;
      }
      if (event.type === 'ball') {
        if (event.seq <= client.lastSentSeq) continue;
        client.lastSentSeq = event.seq;
      }
      safeSend(client.ws, event);
    }
  });

  server.on('upgrade', (req, socket, head) => {
    let parsedUrl;
    try {
      parsedUrl = new URL(req.url, 'http://localhost');
    } catch {
      socket.destroy();
      return;
    }

    if (parsedUrl.pathname !== '/ws') {
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req, parsedUrl);
    });
  });

  wss.on('connection', (ws, _req, parsedUrl) => {
    const matchId = parsedUrl.searchParams.get('matchId') || 'demo';
    const sinceParam = parsedUrl.searchParams.get('since');
    const hasSince = sinceParam !== null && sinceParam !== '';
    const since = hasSince ? Math.max(0, Number.parseInt(sinceParam, 10) || 0) : null;

    const client = {
      ws,
      matchId,
      ready: false,
      lastSentSeq: since ?? 0,
      pendingLive: [],
    };

    const room = getRoom(matchId);
    room.add(client);

    // Replay missed balls in strict seq order before flushing live events
    if (hasSince) {
      const missedBalls = db
        .prepare('SELECT * FROM balls WHERE match_id = ? AND seq > ? ORDER BY seq ASC')
        .all(matchId, since);

      for (const ball of missedBalls) {
        safeSend(ws, {
          type: 'ball',
          matchId,
          seq: ball.seq,
          ball,
        });
        client.lastSentSeq = ball.seq;
      }
    }

    // Flush any live events that arrived during replay, preserving order & deduplicating
    for (const event of client.pendingLive) {
      if (event.type === 'ball') {
        if (event.seq <= client.lastSentSeq) continue;
        client.lastSentSeq = event.seq;
      }
      safeSend(ws, event);
    }
    client.pendingLive = [];
    client.ready = true;

    ws.on('close', () => {
      room.delete(client);
      if (room.size === 0) {
        rooms.delete(matchId);
      }
    });

    ws.on('error', () => {
      room.delete(client);
    });
  });

  function broadcast(matchId, event) {
    return pubsub.publish('krikbuzz:match_events', { ...event, matchId });
  }

  function getClientCount(matchId) {
    if (matchId) {
      return rooms.get(matchId)?.size || 0;
    }
    let total = 0;
    for (const room of rooms.values()) total += room.size;
    return total;
  }

  function close() {
    unsubscribe();
    for (const client of wss.clients) {
      client.terminate();
    }
    wss.close();
  }

  return { broadcast, getClientCount, close };
}

module.exports = { createWsHub };
