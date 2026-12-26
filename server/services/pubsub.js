const { EventEmitter } = require('node:events');

function createPubSub(redisUrl) {
  const localEmitter = new EventEmitter();
  localEmitter.setMaxListeners(0);

  if (!redisUrl) {
    return {
      mode: 'memory',
      async publish(channel, payload) {
        localEmitter.emit(channel, payload);
      },
      subscribe(channel, handler) {
        localEmitter.on(channel, handler);
        return () => localEmitter.off(channel, handler);
      },
      async close() {},
    };
  }

  const Redis = require('ioredis');
  const pub = new Redis(redisUrl, { lazyConnect: true, maxRetriesPerRequest: 2 });
  const sub = new Redis(redisUrl, { lazyConnect: true, maxRetriesPerRequest: 2 });

  const handlers = new Map();

  sub.on('message', (channel, message) => {
    try {
      const parsed = JSON.parse(message);
      const set = handlers.get(channel);
      if (set) {
        for (const fn of set) fn(parsed);
      }
    } catch {
      // ignore malformed pubsub message
    }
  });

  let connected = false;
  async function ensureConnected() {
    if (!connected) {
      await Promise.all([pub.connect(), sub.connect()]);
      connected = true;
    }
  }

  return {
    mode: 'redis',
    async publish(channel, payload) {
      await ensureConnected();
      await pub.publish(channel, JSON.stringify(payload));
    },
    subscribe(channel, handler) {
      if (!handlers.has(channel)) {
        handlers.set(channel, new Set());
        ensureConnected()
          .then(() => sub.subscribe(channel))
          .catch(() => {});
      }
      handlers.get(channel).add(handler);
      return () => {
        const set = handlers.get(channel);
        if (set) set.delete(handler);
      };
    },
    async close() {
      await Promise.allSettled([pub.quit(), sub.quit()]);
    },
  };
}

module.exports = { createPubSub };
