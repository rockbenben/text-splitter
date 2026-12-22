import { splitFileName } from "@/app/utils/fileUtils";

import { SPLITTER_FORMATS, type SplitterFormat } from "@/app/lib/outputEncoding";

export { encodeSplitExport, SPLITTER_FORMATS, type SplitterFormat } from "@/app/lib/outputEncoding";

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
