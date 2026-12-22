import { parseSpaceSeparatedItems, splitChineseParagraph } from "@/app/utils/textUtils";
import { splitByLength } from "./splitByLength";
import { detectSentences, groupSentences, type LineMode } from "./splitSentences";
import { splitBySymbolsOnly } from "./splitBySymbols";

export type SplitMode = "symbol" | "count" | "en-paragraph" | "cn-paragraph";

interface Request {
  source: string;
  mode: SplitMode;
  symbols: string;
  interval: number;
  limit: number;
  alignSymbols: string;
  lineMode: LineMode;
  activeSentences: number;
}

export function run({ source, mode, symbols, interval, limit, alignSymbols, lineMode, activeSentences }: Request) {
  if (!source) return { segments: [], grouped: null, noMatch: false };
  if (mode === "symbol") {
    const delimiters = parseSpaceSeparatedItems(symbols);
    const segments = splitBySymbolsOnly(source, delimiters, interval);
    return { segments, grouped: null, noMatch: !delimiters.some((symbol) => source.includes(symbol)) };
  }
  if (mode === "en-paragraph") {
    const grouped = groupSentences(detectSentences(source, lineMode), activeSentences);
    return { segments: grouped.texts, grouped, noMatch: false };
  }
  const segments = mode === "count"
    ? splitByLength(source, limit, parseSpaceSeparatedItems(alignSymbols))
    : splitChineseParagraph(source).split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  return { segments, grouped: null, noMatch: false };
}
