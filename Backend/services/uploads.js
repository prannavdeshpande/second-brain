const { setTimeout: sleep } = require('timers/promises');
const mongoose = require('mongoose');

/** Uploads wait in GridFS, so any worker can read them and restarts don't lose them. */
const bucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'uploads' });

exports.write = (filename) => bucket().openUploadStream(filename);
exports.read = (fileId) => bucket().openDownloadStream(fileId);

/**
 * Gives up on an unfinished upload. Pieces already on their way to the database arrive
 * after `abort` has cleaned up, so it is cleaned again once they are all there.
 */
exports.discard = async (upload) => {
  await upload.abort().catch(() => {}); // already finished, or given up before
  if (upload.state.streamEnd) return;
  const deadline = Date.now() + 30000;
  while (upload.state.outstandingRequests > 0 && Date.now() < deadline) await sleep(20);
  await mongoose.connection.collection('uploads.chunks').deleteMany({ files_id: upload.id });
};

exports.remove = async (fileId) => {
  if (!fileId) return;
  try {
    await bucket().delete(fileId);
  } catch (error) {
    if (!/not found/i.test(error.message)) throw error;
  }
};

exports.olderThan = (date) => bucket().find({ uploadDate: { $lt: date } });
