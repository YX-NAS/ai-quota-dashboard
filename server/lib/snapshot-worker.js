'use strict';

const { parentPort } = require('node:worker_threads');
const { buildSnapshot } = require('./snapshot');

parentPort.on('message', async () => {
  try {
    parentPort.postMessage({ snapshot: await buildSnapshot() });
  } catch (error) {
    parentPort.postMessage({ error: error.message });
  }
});
