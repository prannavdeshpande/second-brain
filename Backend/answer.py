"""Answers a question from retrieved excerpts."""
from errors import ExtractionError, TemporaryError
from gemini import DATA_ONLY

NO_RESULTS = "I couldn't find anything about that in your saved content."
INSTRUCTIONS = (
    "Answer the question using only the numbered excerpts from the user's saved content. "
    "Cite excerpts like [1], or [1][2] for several. The excerpts may be in other languages than the question; use them all the same. "
    "If they don't contain the answer, say so. " + DATA_ONLY
)


class Answerer:
    def __init__(self, ai):
        self.ai = ai

    @property
    def configured(self) -> bool:
        return self.ai is not None

    def __call__(self, question: str, excerpts: list[dict], language: str | None = None) -> str:
        if not self.ai:
            raise TemporaryError("AI answers need GOOGLE_API_KEY to be configured")
        context = "\n\n".join(f"[{i}] ({e['source']})\n{e['text']}" for i, e in enumerate(excerpts, 1))
        where = f"Always answer in {language}." if language else "Answer in the language the question is written in."
        try:
            answer = self.ai.generate(f"Excerpts:\n{context}\n\nQuestion: {question}", system=f"{INSTRUCTIONS} {where}")
        except ExtractionError as e:
            raise TemporaryError("The AI provider could not answer this") from e
        if not answer:
            raise TemporaryError("The AI provider returned no answer")
        return answer
