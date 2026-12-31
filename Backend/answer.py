"""Answers a question from retrieved excerpts, as part of a conversation."""
import logging
import re

from errors import ExtractionError, TemporaryError
from gemini import DATA_ONLY

log = logging.getLogger(__name__)

NO_RESULTS = "I couldn't find anything about that in your saved content."
# The model writes this between what comes from the notes and what it knows itself.
MARK = "[[GENERAL]]"
EXCERPTS = (
    "You help a person with the content they saved. Each question comes with numbered excerpts from it. "
    "Cite them like [1], or [1][2] for several. They may be in other languages than the question; use them all the same. "
    "Speak of 'your notes', never of 'excerpts', and leave out excerpts that don't help to answer. "
)
NOTES_ONLY = "Use only the excerpts. If they don't contain the answer, say so. "
WITH_GENERAL = (
    "First answer from the excerpts. If they lack the answer or a part that the person needs to understand it, such as "
    f"what a term means, write a line with only {MARK} and give that part below it from your general knowledge, without "
    f"citations. If the excerpts don't help at all, start with {MARK} at once, without saying that they don't. Everything "
    f"that is not in the excerpts belongs below {MARK}. Leave {MARK} out if the excerpts answer the question fully. "
)
REWRITE = (
    "Below is a conversation and the person's next message. Write that message as one search query that makes sense "
    "without the conversation: replace words like 'it' or 'the second one' by what they mean. Keep its language. "
    "Reply with only the query. " + DATA_ONLY
)
# However the model decorates it
MARK_LINE = re.compile(r"[#*_ \t]*" + re.escape(MARK) + r"[*_: \t]*")
CITATION = re.compile(r"\s*\[\d+\]")


class Answerer:
    def __init__(self, ai):
        self.ai = ai

    @property
    def configured(self) -> bool:
        return self.ai is not None

    def standalone(self, question: str, history: list[dict]) -> str:
        """What to search for. "And how much does it cost?" finds nothing by itself."""
        if not history or not self.ai:
            return question
        talk = "\n\n".join(f"Person: {turn['question']}\nAnswer: {turn['answer'][:1000]}" for turn in history[-3:])
        try:
            query = self.ai.generate(f"Conversation:\n{talk}\n\nNext message: {question}", system=REWRITE)
        except (ExtractionError, TemporaryError) as e:
            log.warning("Searching for a follow-up question as it is: %s", e)
            return question
        return query[:1000] or question

    def __call__(self, question: str, excerpts: list[dict], language: str | None = None,
                 history: list[dict] = (), general: bool = False) -> dict:
        """`answer` is from the excerpts. `general` is what the AI added, only if that was allowed."""
        if not self.ai:
            raise TemporaryError("AI answers need GOOGLE_API_KEY to be configured")
        contents = []
        for turn in history:
            # Numbers in earlier answers belong to other excerpts.
            contents += [_content("user", turn["question"]), _content("model", CITATION.sub("", turn["answer"]) or "-")]
        context = "\n\n".join(f"[{i}] ({e['source']})\n{e['text']}" for i, e in enumerate(excerpts, 1)) or "(none)"
        contents.append(_content("user", f"Excerpts:\n{context}\n\nQuestion: {question}"))
        where = f"Always answer in {language}." if language else "Answer in the language the question is written in."
        system = f"{EXCERPTS}{WITH_GENERAL if general else NOTES_ONLY}{DATA_ONLY} {where}"
        try:
            text = self.ai.generate(contents, system=system)
        except ExtractionError as e:
            raise TemporaryError("The AI provider could not answer this") from e
        if not text:
            raise TemporaryError("The AI provider returned no answer")
        return split(text) if general else {"answer": MARK_LINE.sub("", text).strip(), "general": ""}


def split(text: str) -> dict:
    notes, *rest = MARK_LINE.split(text)
    general = "\n\n".join(part.strip() for part in rest)
    if not rest and not CITATION.search(notes):
        # Nothing in it points to a note, so it must not look as if it came from one.
        notes, general = "", notes
    return {"answer": notes.strip(), "general": general.strip()}


def _content(role: str, text: str) -> dict:
    return {"role": role, "parts": [{"text": text}]}
