const { createApp } = require('./app');

const instance = createApp();
const { server, simulator, config, pubsub, close } = instance;

server.listen(config.port, () => {
  // eslint-disable-next-line no-console
  console.log(`Krikbuzz Live server listening on http://localhost:${config.port} (pubsub=${pubsub.mode})`);
  simulator.startMatchLoop('demo', config.simulatorIntervalMs);
  simulator.startMatchLoop('mi-vs-csk', Math.max(config.simulatorIntervalMs, 3500));
});

function shutdown() {
  close().finally(() => process.exit(0));
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
