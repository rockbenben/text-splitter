import { splitFileName } from "@/app/utils/fileUtils";

export const SPLITTER_FORMATS = {
  txt: "text/plain;charset=utf-8",
  md: "text/markdown;charset=utf-8",
  json: "application/json",
  csv: "text/csv;charset=utf-8",
  tsv: "text/tab-separated-values;charset=utf-8",
} as const;

export type SplitterFormat = keyof typeof SPLITTER_FORMATS;

export function resolveSplitExport(customName: string, uploadedName: string | undefined, choice: SplitterFormat | "auto") {
  const custom = customName.trim();
  const name = (custom || uploadedName || "").replace(/[\p{Cc}<>:"/\\|?*]/gu, "_").replace(/[. ]+$/, "");
  const { nameWithoutExt, ext: suffix } = splitFileName(name, "");
  const autoExt = (custom && suffix.slice(1)) || (/\.(md|markdown)$/i.test(uploadedName ?? "") ? "md" : "txt");
  const ext = choice === "auto" ? autoExt : choice;
  const key = ext.toLowerCase();
  const format = Object.hasOwn(SPLITTER_FORMATS, key) ? (key as SplitterFormat) : key === "markdown" ? "md" : "txt";
  return { base: nameWithoutExt.replace(/[. ]+$/, ""), ext, format, autoExt };
}

export function encodeSplitExport(texts: string[], format: SplitterFormat, separator: string): string {
  if (format === "json") return JSON.stringify(texts, null, 2);
  if (format === "txt" || format === "md") return texts.join(separator);

  const delimiter = format === "csv" ? "," : "\t";
  return texts
    .map((value) => (!value || value.includes(delimiter) || /["\r\n]/.test(value) ? '"' + value.replaceAll('"', '""') + '"' : value))
    .join("\r\n");
}
