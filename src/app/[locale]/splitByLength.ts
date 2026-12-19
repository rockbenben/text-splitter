/** Split at the last permitted boundary in each chunk, keeping UTF-16 pairs together. */
export function splitByLength(source: string, limit: number, symbols: readonly string[]): string[] {
  const text = source.replace(/[\r\n]+/g, " ");
  const size = Math.max(1, Math.ceil(limit));
  const chunks: string[] = [];
  for (let start = 0; start < text.length;) {
    let end = Math.min(start + size, text.length);
    if (end < text.length) {
      if (symbols.length) {
        for (let pos = end; pos > start; pos--) {
          if (symbols.some((symbol) => symbol.length > 0 && pos - symbol.length >= start && text.endsWith(symbol, pos))) {
            end = pos;
            break;
          }
        }
      }
      const last = text.charCodeAt(end - 1);
      if (last >= 0xd800 && last <= 0xdbff) end += end - start > 1 ? -1 : 1;
    }
    chunks.push(text.slice(start, end));
    start = end;
  }
  return chunks;
}
