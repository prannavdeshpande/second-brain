const mongoose = require('mongoose');
const config = require('./config/env');
const connectDB = require('./config/db');
const queue = require('./services/queue');

// `node server.js --worker` runs only the background worker.
const workerOnly = process.argv.includes('--worker');

async function main() {
  await connectDB();
  const runWorker = workerOnly || config.worker.enabled;
  if (runWorker) queue.start();
  const server = workerOnly ? null : require('./app').listen(config.port, () => {
    console.log(`API listening on port ${config.port}${runWorker ? ' (with worker)' : ''}`);
    for (const line of require('./config/passport').describe()) console.log(line);
  });
  if (workerOnly) console.log('Worker started');

  let closing = false;
  const shutdown = async () => {
    if (closing) return;
    closing = true;
    setTimeout(() => process.exit(1), 15000).unref();
    if (server) {
      server.close();
      server.closeIdleConnections();
    }
    if (runWorker) await queue.stop();
    await mongoose.disconnect();
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((error) => {
  console.error('Startup failed:', error.message);
  process.exit(1);
});
