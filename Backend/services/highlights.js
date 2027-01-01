const Content = require('../models/Content');
const Note = require('../models/Note');

const DAY = 24 * 60 * 60 * 1000;
const MAX_QUOTE = 280;

const highlighted = (note) => note.marks.filter((mark) => mark.level === 'highlight').map((mark) => mark.quote.replace(/\s+/g, ' ').trim());
const shorten = (quote) => (quote.length > MAX_QUOTE ? `${quote.slice(0, MAX_QUOTE - 1)}…` : quote);
/** One that says something by itself, if there is one: not a single word, not a whole page. */
const best = (quotes) => shorten(quotes.find((q) => q.length >= 25 && q.length <= MAX_QUOTE) ?? quotes[0]);

/** For a list of items: `highlight` and `highlightCount` by content id, for those the person marked. */
exports.highlightsOf = async (contentIds, userId) => {
  const notes = await Note.find({ content: { $in: contentIds }, user: userId, 'marks.level': 'highlight' }, 'content marks').lean();
  return new Map(notes.map((note) => {
    const quotes = highlighted(note);
    return [String(note.content), { highlight: best(quotes), highlightCount: quotes.length }];
  }));
};

/** One of the person's highlights, another one each day. */
exports.pickHighlight = async (userId) => {
  const notes = await Note.find({ user: userId, 'marks.level': 'highlight' }, '_id').sort({ _id: 1 }).lean();
  if (!notes.length) return null;
  const today = Math.floor(Date.now() / DAY);
  const note = await Note.findById(notes[today % notes.length]._id).lean();
  const content = note && await Content.findOne({ _id: note.content, user: userId, status: 'ready' }, 'title contentType fileType').lean();
  if (!content) return null;
  const quotes = highlighted(note);
  // The same note comes back after `notes.length` days, then with its next highlight.
  const quote = quotes[Math.floor(today / notes.length) % quotes.length];
  return quote ? { ...content, quote: shorten(quote) } : null;
};
