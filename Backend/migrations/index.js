const mongoose = require('mongoose');

// Applied in order, once each. Migrations must be safe to run twice, because two
// instances can start at the same time.
const migrations = [require('./001-owned-content-and-providers')];

module.exports = async function migrate() {
  const applied = mongoose.connection.collection('migrations');
  for (const { name, up } of migrations) {
    if (await applied.findOne({ _id: name })) continue;
    await up(mongoose.connection);
    await applied.updateOne({ _id: name }, { $set: { appliedAt: new Date() } }, { upsert: true });
    console.log(`Applied migration ${name}`);
  }
  for (const model of ['User', 'Content', 'Job', 'Folder', 'Activity', 'Subscription', 'Note', 'Notebook']) {
    await require(`../models/${model}`).createIndexes();
  }
};
