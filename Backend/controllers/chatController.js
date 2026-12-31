const Chat = require('../models/Chat');
const { ask, checkItem, readQuestion } = require('../services/ask');
const { HttpError, str, id } = require('../utils/http');

const MAX_MESSAGES = 200;
const LISTED = 200;

const messageView = ({ _id, question, answer, general, sources, createdAt }) => ({
  _id, question, answer, general, sources, createdAt,
});
const view = ({ _id, title, about, messages, createdAt, updatedAt }) => ({
  _id, title, about: about ?? null, messages: messages.map(messageView), createdAt, updatedAt,
});

async function findOwned(req) {
  const chat = await Chat.findOne({ _id: id(req.params.id), user: req.user._id });
  if (!chat) throw new HttpError(404, 'Chat not found');
  return chat;
}

exports.listChats = async (req, res) => {
  const chats = await Chat.find({ user: req.user._id }, 'title about createdAt updatedAt')
    .sort({ updatedAt: -1 }).limit(LISTED).lean();
  res.json({
    success: true,
    data: chats.map(({ _id, title, about, createdAt, updatedAt }) => ({ _id, title, about: about ?? null, createdAt, updatedAt })),
  });
};

/** A chat begins with its first question, so there are no empty ones. */
exports.startChat = async (req, res) => {
  const question = readQuestion(req.body, req.user);
  const about = req.body.about ? id(req.body.about, 'about') : undefined;
  if (about) await checkItem(about, req.user);
  const result = await ask(req.user, question, { contentId: about });
  const title = question.query.replace(/\s+/g, ' ');
  const chat = await Chat.create({
    user: req.user._id,
    about,
    title: title.length > 80 ? `${title.slice(0, 79)}…` : title,
    messages: [{ question: question.query, ...result }],
  });
  res.status(201).json({ success: true, data: view(chat) });
};

exports.getChat = async (req, res) => {
  res.json({ success: true, data: view(await findOwned(req)) });
};

exports.addMessage = async (req, res) => {
  const question = readQuestion(req.body, req.user);
  const chat = await findOwned(req);
  if (chat.messages.length >= MAX_MESSAGES) throw new HttpError(409, 'This chat is full. Start a new one.');
  if (chat.about) await checkItem(chat.about, req.user);
  const result = await ask(req.user, question, { contentId: chat.about, messages: chat.messages });
  const updated = await Chat.findOneAndUpdate(
    { _id: chat._id }, { $push: { messages: { question: question.query, ...result } } }, { returnDocument: 'after' }
  );
  if (!updated) throw new HttpError(404, 'Chat not found');
  res.status(201).json({ success: true, data: messageView(updated.messages.at(-1)) });
};

exports.renameChat = async (req, res) => {
  const chat = await findOwned(req);
  chat.title = str(req.body.title, 'Title', { required: true, max: 200 });
  await chat.save({ timestamps: false }); // it keeps its place in the list
  res.json({ success: true, data: { _id: chat._id, title: chat.title } });
};

exports.deleteChat = async (req, res) => {
  await (await findOwned(req)).deleteOne();
  res.json({ success: true });
};
