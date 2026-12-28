const mongoose = require('mongoose');
const { mongoUri } = require('./env');
const migrate = require('../migrations');

module.exports = async function connectDB() {
  // Indexes are built by migrate(), so a failed build stops startup instead of
  // being reported in the background.
  mongoose.set('autoIndex', false);
  await mongoose.connect(mongoUri);
  await migrate();
};
