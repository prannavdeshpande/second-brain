exports.name = '001-owned-content-and-providers';

exports.up = async ({ db }) => {
  const users = db.collection('users');

  // Logins are now looked up by lower-case email.
  for await (const user of users.find({ email: /[A-Z]|^\s|\s$/ })) {
    const email = user.email.trim().toLowerCase();
    if (await users.findOne({ email, _id: { $ne: user._id } })) {
      console.warn(`User ${user._id} not migrated: another account has the same email in lower case`);
    } else {
      await users.updateOne({ _id: user._id }, { $set: { email } });
    }
  }

  // One provider per user becomes one field per provider.
  for (const provider of ['google', 'github']) {
    await users.updateMany(
      { authProvider: provider, providerId: { $type: 'string' }, [`${provider}Id`]: { $exists: false } },
      [{ $set: { [`${provider}Id`]: '$providerId' } }]
    );
  }

  // Older vectors don't record an owner, so they can't be searched safely.
  await db.collection('contents').updateMany({ status: { $exists: false } }, {
    $set: { status: 'failed', error: 'Saved before the search upgrade. Retry links; upload files again.', generation: 0 },
  });
};
