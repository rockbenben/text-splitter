import { ALL_LOCALES, type AppLocale } from "@/i18n/locales";

// Only repair titles with known continuations for the selected text language.
const TITLE_END: Partial<Record<AppLocale, RegExp>> = {
  en: /(?:^|[^\p{L}])(?:mr|mrs|ms|mx|dr|prof)\.\s*$/iu,
  fr: /(?:^|[^\p{L}])(?:m|mme|mlle|dr|pr)\.\s*$/iu,
  es: /(?:^|[^\p{L}])(?:sr|sra|srta|dr|dra)\.\s*$/iu,
};
const NAME_START = /^\p{Lu}/u;

const CJK_START = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}、。！？：；，（）「」『』]/u;
const CJK_END = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}、。！？：；，（）「」『』]$/u;
const THAI_START = /^\p{Script=Thai}/u;
const THAI_END = /\p{Script=Thai}$/u;

export function resolveSentenceLocale(value: unknown): AppLocale {
  return (ALL_LOCALES as readonly unknown[]).includes(value) ? (value as AppLocale) : "en";
}

/** Rejoin soft transcript wraps without inserting spaces inside unspaced scripts. */
function unwrapTranscript(source: string, locale: AppLocale): string {
  const lines = source.split(/\r\n?|\n/).map((line) => line.trim()).filter(Boolean);
  const cjk = locale === "zh" || locale === "zh-hant" || locale === "ja";
  return lines.map((line, i) => {
    const previous = lines[i - 1];
    if (!previous || (cjk && CJK_END.test(previous) && CJK_START.test(line))
      || (locale === "th" && THAI_END.test(previous) && THAI_START.test(line))) return line;
    return " " + line;
  }).join("");
}

/** Group detected sentences without rewriting their punctuation or capitalization. */
export function splitSentences(source: string, sentencesPerSegment = 1, sentenceLocale: AppLocale = "en"): string[] {
  const locale = resolveSentenceLocale(sentenceLocale);
  const text = unwrapTranscript(source, locale);
  if (!text) return [];

  const size = Number.isSafeInteger(sentencesPerSegment) && sentencesPerSegment > 0 ? sentencesPerSegment : 1;
  const titleEnd = TITLE_END[locale];
  const result: string[] = [];
  let start = 0;
  let count = 0;
  let previous: string | undefined;

  for (const { index, segment } of new Intl.Segmenter(locale, { granularity: "sentence" }).segment(text)) {
    if (previous !== undefined && !(titleEnd?.test(previous) && NAME_START.test(segment))) {
      if (++count === size) {
        result.push(text.slice(start, index).trim());
        start = index;
        count = 0;
      }
    }
    previous = segment;
  }

  result.push(text.slice(start).trim());
  return result;
}
