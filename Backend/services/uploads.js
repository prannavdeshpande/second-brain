const mongoose = require('mongoose');

/** Uploads wait in GridFS, so any worker can read them and restarts don't lose them. */
const bucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'uploads' });

exports.write = (filename) => bucket().openUploadStream(filename);
exports.read = (fileId) => bucket().openDownloadStream(fileId);

exports.remove = async (fileId) => {
  if (!fileId) return;
  try {
    await bucket().delete(fileId);
  } catch (error) {
    if (!/not found/i.test(error.message)) throw error;
  }
};

exports.olderThan = (date) => bucket().find({ uploadDate: { $lt: date } });
