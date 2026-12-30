const { HttpError, str } = require('./http');

const names = new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' });

/** A language code such as `hi` or `pt-BR`. `null` or `""` means no fixed language. */
function readLanguage(value) {
  const code = str(value, 'Language', { max: 20 });
  if (!code) return null;
  if (!languageName(code)) throw new HttpError(400, 'Language must be a language code, such as en or hi');
  return code;
}

/** The English name, which is what the AI is told. Undefined for an unknown code. */
function languageName(code) {
  try {
    // Names can hold letters the ML service does not accept, as in "Norwegian Bokm\u00e5l".
    return code ? names.of(code)?.normalize('NFD').replace(/\p{M}/gu, '').replace(/[^A-Za-z() ,-]/g, '') : undefined;
  } catch {
    return undefined;
  }
}

module.exports = { readLanguage, languageName };
