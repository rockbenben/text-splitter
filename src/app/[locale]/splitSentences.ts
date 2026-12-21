const UNSPACED =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}\p{Script=Tibetan}\u3000-\u303F\uFE10-\uFE1F\uFE30-\uFE6F\uFF01-\uFF65]/u;
const TRAIL_WRAP = /[\p{Pe}\p{Pf}"'—…]+$/u;
const LEAD_WRAP = /^[\p{Ps}\p{Pi}"'—…]+/u;

const LIST_MARKER = /^\s*[\p{Ps}\p{Pi}"']*\d+\.\s*$/u;
const UPPER_CONTINUATION = /^['"“‘«([\s]*\p{Lu}/u;
const UNAMBIGUOUS_TITLE_END =
  /(?:^|[^\p{L}.])(?:mr|mrs|ms|mx|dr|dra|prof|profa|rev|hon|mme|mlle|mgr|sr|sra|srta|sig|dott|vs|cf)\.\s*$/iu;
const CAPITALIZED_TITLE_END = /(?:^|[\s([{"'«“‘])(?:M|Pr|St|Ste|Mt|Ft|Hr|Hrn|Fr|Bpk|Sdr|Sdri|Jl)\.\s*$/u;

function unwrapTranscript(source: string): string {
  const lines = source
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  return lines
    .map((next, i) => {
      const previous = lines[i - 1];
      if (!previous) return next;
      const prevCore = (previous.replace(TRAIL_WRAP, "") || previous).match(/[\s\S]$/u)?.[0] ?? "";
      const nextCore = (next.replace(LEAD_WRAP, "") || next).match(/^[\s\S]/u)?.[0] ?? "";
      return UNSPACED.test(prevCore) && UNSPACED.test(nextCore) ? next : " " + next;
    })
    .join("");
}

function isNonSentenceBreak(previous: string, segment: string): boolean {
  if (LIST_MARKER.test(previous)) return true;
  if (!UPPER_CONTINUATION.test(segment)) return false;
  if (/\bU\.S\.\s*$/u.test(previous) && /^(?:Army|Navy|Air Force|Marine Corps|Congress|Senate|Supreme Court|Department)\b/u.test(segment)) return true;
  return UNAMBIGUOUS_TITLE_END.test(previous) || CAPITALIZED_TITLE_END.test(previous);
}

// UAX #29 treats opening quotes and brackets as Close after STerm, attaching the next sentence's opener to unspaced CJK segments; U+201C and U+2018 close German low-9 quotes.
function trailingOpenLength(previous: string, openQuotes: Set<string>): number {
  if (/[。！？]["']+$/u.test(previous)) {
    return openQuotes.has(previous.slice(-1)) ? 1 : 0;
  }
  const openTail = /[„‚]/.test(previous) ? /\p{Ps}+$/u : /[\p{Ps}“‘]+$/u;
  return previous.match(openTail)?.[0].length ?? 0;
}

export type LineMode = "merge" | "paragraph" | "line";
type SentenceBlock = { text: string; ends: number[] };

const LOWERCASE_BREAK = /(?<![\p{L}.])([a-zA-Z]+)\.\s+(?=[a-z])/gu;
const ABBREVIATION = /^(?:[a-z]|jr|st|mt|ft|etc|usw|bzw|ca|incl|ex|approx|fig|no|vol|inc|ltd|dept|min|sec|hr|oz|lb)$/i;

function sentenceEnds(text: string, segmenter: Intl.Segmenter): number[] {
  const ends: number[] = [];
  const openQuotes = new Set<string>();
  let previous = "";
  for (const { index, segment } of segmenter.segment(text)) {
    if (previous && !isNonSentenceBreak(previous, segment)) ends.push(index - trailingOpenLength(previous, openQuotes));
    for (const [quote] of segment.matchAll(/"|(?<![a-z])'|'(?![a-z])/gi)) {
      if (openQuotes.has(quote)) openQuotes.delete(quote);
      else openQuotes.add(quote);
    }
    for (const match of segment.matchAll(LOWERCASE_BREAK)) {
      if (ABBREVIATION.test(match[1]) || UNAMBIGUOUS_TITLE_END.test(match[0]) || CAPITALIZED_TITLE_END.test(match[0])) continue;
      ends.push(index + match.index + match[0].length);
    }
    previous = segment;
  }
  ends.push(text.length);
  return ends;
}

export function detectSentences(source: string, mode: LineMode = "merge"): SentenceBlock[] {
  const normalized = source.replace(/\r\n?/g, "\n");
  const blocks = mode === "line" ? normalized.split("\n") : mode === "paragraph" ? normalized.split(/\n[^\S\n]*\n/u) : [normalized];
  const segmenter = new Intl.Segmenter("und", { granularity: "sentence" });
  return blocks
    .map(unwrapTranscript)
    .filter(Boolean)
    .map((text) => ({ text, ends: sentenceEnds(text, segmenter) }));
}

export function groupSentences(blocks: SentenceBlock[], sentencesPerSegment: number) {
  const size = Number.isSafeInteger(sentencesPerSegment) && sentencesPerSegment > 0 ? sentencesPerSegment : 1;
  const texts: string[] = [];
  const counts: number[] = [];
  let total = 0;
  for (const { text, ends } of blocks) {
    total += ends.length;
    let start = 0;
    for (let i = 0; i < ends.length; i += size) {
      const count = Math.min(size, ends.length - i);
      const end = ends[i + count - 1];
      texts.push(text.slice(start, end).trim());
      counts.push(count);
      start = end;
    }
  }
  return { texts, counts, total };
}

export function splitSentences(source: string, sentencesPerSegment = 1): string[] {
  return groupSentences(detectSentences(source), sentencesPerSegment).texts;
}
