/** Offered in the pickers. The server accepts any language code. */
const CODES = [
  "en", "hi", "mr", "bn", "gu", "pa", "ta", "te", "kn", "ml", "or", "as", "ur", "ne", "si",
  "ar", "zh-CN", "zh-TW", "cs", "da", "nl", "fil", "fi", "fr", "de", "el", "he", "hu", "id", "it",
  "ja", "ko", "ms", "no", "fa", "pl", "pt", "ro", "ru", "es", "sw", "sv", "th", "tr", "uk", "vi",
];

export const LANGUAGES = CODES.map((code) => {
  const nameIn = (locale: string) => new Intl.DisplayNames([locale], { type: "language" }).of(code) ?? code;
  const [own, english] = [nameIn(code), nameIn("en")];
  return { code, label: own === english ? own : `${own} (${english})` };
});
