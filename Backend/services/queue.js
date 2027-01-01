const crypto = require('crypto');
const Job = require('../models/Job');
const Content = require('../models/Content');
const User = require('../models/User');
const { languageName } = require('../utils/language');
const uploads = require('./uploads');
const Note = require('../models/Note');
const { forgetItems } = require('../controllers/notebookController');
const ml = require('./mlService');
const { worker: config } = require('../config/env');

const sleep = (ms, signal) => new Promise((resolve) => {
  if (signal.aborted) return resolve();
  const done = () => { clearTimeout(timer); signal.removeEventListener('abort', done); resolve(); };
  const timer = setTimeout(done, ms);
  signal.addEventListener('abort', done);
});

/** Make sure a worker will look at this content item. Safe to call repeatedly. */
async function enqueue(contentId) {
  try {
    await Job.create({ content: contentId });
  } catch (error) {
    if (error.code !== 11000) throw error;
    // Already has a live job. If it is waiting out a retry delay, start it now. If it
    // is running, finish() below notices the new status.
    await Job.updateOne({ content: contentId, active: true, status: 'queued' }, { runAt: new Date(), attempts: 0 });
  }
}

const claim = () => {
  const now = new Date();
  return Job.findOneAndUpdate(
    { active: true, $or: [{ status: 'queued', runAt: { $lte: now } }, { status: 'running', leaseUntil: { $lt: now } }] },
    {
      $set: { status: 'running', lockToken: crypto.randomUUID(), leaseUntil: new Date(now.getTime() + config.leaseMs) },
      $inc: { attempts: 1 },
    },
    { sort: { runAt: 1 }, returnDocument: 'after' }
  );
};

const mine = (job) => ({ _id: job._id, lockToken: job.lockToken });

async function finish(job) {
  const { modifiedCount } = await Job.updateOne(mine(job), {
    $set: { status: 'done', active: false, finishedAt: new Date() }, $unset: { lockToken: 1, leaseUntil: 1 },
  });
  // A cancel, delete or retry that arrived while we held the job couldn't add its own.
  if (modifiedCount && await Content.exists({ _id: job.content, status: { $in: Content.UNSETTLED } })) {
    await enqueue(job.content);
  }
}

const requeue = (job, delayMs, extra = {}) => Job.updateOne(mine(job), {
  $set: { status: 'queued', runAt: new Date(Date.now() + delayMs), ...extra }, $unset: { lockToken: 1, leaseUntil: 1 },
});

const backoff = (attempts) => Math.min(config.retryBaseMs * 4 ** (attempts - 1), 10 * 60 * 1000);

/** Renew the lease, and abort `controller` when the attempt should stop. */
function heartbeat(job, attempt, controller) {
  let leaseUntil = job.leaseUntil.getTime();
  let busy = false;
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      const next = Date.now() + config.leaseMs;
      const { matchedCount } = await Job.updateOne(mine(job), { leaseUntil: new Date(next) });
      if (!matchedCount) return controller.abort('lost');
      leaseUntil = next;
      const { _id, status, generation } = attempt;
      const content = await Content.findOne({ _id, status, generation }, 'stage').lean();
      if (!content) return controller.abort('changed');
      if (status !== 'processing') return;
      const { stage } = await ml.stage(attempt).catch(() => ({})); // only to show, so it may fail
      if (stage && stage !== content.stage) await Content.updateOne({ _id, status, generation }, { stage }, { timestamps: false });
    } catch (error) {
      if (Date.now() > leaseUntil) controller.abort('lost');
    } finally {
      busy = false;
    }
  }, config.heartbeatMs);
  return () => clearInterval(timer);
}

/** Start an attempt, provided the content still has one of the expected statuses. */
const begin = (contentId, from, to) => Content.findOneAndUpdate(
  { _id: contentId, status: { $in: from } },
  { $set: { status: to }, $inc: { generation: 1 } },
  { returnDocument: 'after' }
);

const current = ({ _id, status, generation }) => ({ _id, status, generation });

async function ingest(job, content) {
  if (job.attempts > config.maxAttempts) {
    // Only reachable when workers died mid-attempt; errors are counted below.
    await Content.updateOne({ _id: content._id, status: { $in: ['queued', 'processing'] } },
      { status: 'failed', error: 'Processing stopped unexpectedly several times' });
    return finish(job);
  }
  const attempt = await begin(content._id, ['queued', 'processing'], 'processing');
  if (!attempt) return finish(job);

  await run(job, attempt, async (signal) => {
    const owner = await User.findById(attempt.user, 'language').lean();
    const file = attempt.stagedFile && uploads.read(attempt.stagedFile);
    let result;
    try {
      result = await ml.ingest(attempt, { file, signal, language: languageName(owner?.language) });
    } finally {
      file?.destroy();
    }
    const { modifiedCount } = await Content.updateOne(current(attempt), {
      $set: {
        status: 'ready', contentType: result.type, isPartial: Boolean(result.partial),
        ...(result.image && { image: result.image }),
        ...(result.excerpt && { excerpt: result.excerpt }),
        ...(result.summary && { aiSummary: result.summary }),
        ...(result.s3_path && { s3Path: result.s3_path }),
      },
      $unset: { stagedFile: 1, error: 1, stage: 1 },
    });
    if (modifiedCount) await uploads.remove(attempt.stagedFile);
  }, async (error) => {
    const final = error.permanent || job.attempts >= config.maxAttempts;
    await Content.updateOne(current(attempt), { status: final ? 'failed' : 'queued', error: error.message, $unset: { stage: 1 } });
    return final;
  });
}

async function purge(job, content) {
  const attempt = await begin(content._id, [content.status], content.status);
  if (!attempt) return finish(job);

  await run(job, attempt, async (signal) => {
    await ml.purge(attempt, { signal });
    if (attempt.status === 'cancelling') {
      await Content.updateOne(current(attempt), { status: 'cancelled' });
    } else {
      await uploads.remove(attempt.stagedFile);
      await Note.deleteOne({ content: attempt._id });
      await forgetItems([attempt._id]);
      await Content.deleteOne(current(attempt));
    }
  }, async () => false); // Never give up on removing user data.
}

async function run(job, attempt, work, onError) {
  const controller = new AbortController();
  const stop = heartbeat(job, attempt, controller);
  running.add(controller);
  if (stopping.signal.aborted) controller.abort('shutdown');
  try {
    await work(controller.signal);
    await finish(job);
  } catch (error) {
    const reason = controller.signal.reason;
    if (reason === 'lost') return; // Another worker has the job now.
    if (reason === 'changed') return await finish(job); // Re-enqueues for the new status.
    if (reason === 'shutdown') {
      if (attempt.status === 'processing') await Content.updateOne(current(attempt), { status: 'queued' });
      return await requeue(job, 0, { attempts: job.attempts - 1 });
    }
    if (!(error instanceof ml.MlError)) console.error(`Job for content ${attempt._id} failed:`, error);
    if (await onError(error)) await finish(job);
    else await requeue(job, backoff(job.attempts));
  } finally {
    stop();
    running.delete(controller);
  }
}

async function processJob(job) {
  const content = await Content.findById(job.content);
  if (['queued', 'processing'].includes(content?.status)) return ingest(job, content);
  if (['cancelling', 'deleting'].includes(content?.status)) return purge(job, content);
  return finish(job);
}

/** Repair what a crash between two writes can leave behind. */
async function sweep() {
  const stale = new Date(Date.now() - config.sweepMs);
  const waiting = Content.find({ status: { $in: Content.UNSETTLED }, updatedAt: { $lt: stale } }, '_id').cursor();
  for await (const { _id } of waiting) {
    if (!await Job.exists({ content: _id, active: true })) await enqueue(_id);
  }
  for await (const { _id } of uploads.olderThan(new Date(Date.now() - 60 * 60 * 1000))) {
    if (!await Content.exists({ stagedFile: _id })) await uploads.remove(_id);
  }
}

let stopping = new AbortController();
const running = new Set();
let loops = [];

function start() {
  stopping = new AbortController();
  const { signal } = stopping;
  const repeat = async (step, idleMs) => {
    while (!signal.aborted) {
      let worked = false;
      try {
        worked = await step();
      } catch (error) {
        console.error('Worker error:', error);
      }
      if (!worked) await sleep(idleMs, signal);
    }
  };
  const step = async () => {
    const job = await claim();
    if (job) await processJob(job);
    return Boolean(job);
  };
  loops = Array.from({ length: config.concurrency }, () => repeat(step, config.pollMs));
  loops.push(repeat(sweep, config.sweepMs));
}

/** Stop claiming work and hand unfinished jobs back to the queue. */
async function stop() {
  stopping.abort();
  for (const controller of running) controller.abort('shutdown');
  await Promise.all(loops);
}

module.exports = { enqueue, start, stop, sweep };
