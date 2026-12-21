<h1 align="center">
✂️ Text Splitter
</h1>
<p align="center">
    <em>Split overlong text by length or by sentence boundaries in multiple languages, to feed models with a character cap</em>
</p>

<p align="center">
    <b>English</b> · <a href="./README.zh.md">简体中文</a>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-yellow.svg" alt="License: MIT"></a>
  <a href="https://tools.newzone.top/en/text-splitter"><img src="https://img.shields.io/badge/Live%20Demo-text--splitter-blue" alt="Live Demo"></a>
</p>

**Text Splitter** cuts one overlong piece of text into chunks you can feed in one at a time — useful for ChatGPT, DeepSeek, Claude and other models with a per-message character cap, and equally for splitting documents or long social posts. Four modes — by symbol, by length, Chinese paragraph, sentence — with delimiter-aware cut points (escapes like `\n` and `\t` supported); download the chunks one by one or as a ZIP. Everything runs entirely in your browser — no servers, no uploads.

👉 **Try it online**: <https://tools.newzone.top/en/text-splitter>

![Text Splitter interface](./public/img/text-splitter-en.webp "Text Splitter interface")

## Key Features

- **Four Splitting Modes**: By Symbol, By Length, Chinese Paragraph, and By Sentence, switched with a Segmented control that only shows the active mode's settings
- **Delimiter-Aware Boundaries**: in By Length mode the optional alignment-delimiter field snaps cuts to sentence boundaries so text isn't cut mid-sentence; in By Symbol mode the delimiter field itself decides where to cut
- **Quick Delimiter Presets**: One-click "CJK (Chinese/Japanese/Korean)" (`。 ？ ！`) and "English/Latin" (`. ? !`) buttons
- **Escape Character Support**: `\n` (newline), `\r` (carriage return), `\t` (tab), `\s` (space), `\\` (backslash)
- **Separate files** — save individual segments or bundle them in a ZIP.
- **Single file** — choose TXT, Markdown, JSON, CSV or TSV.
- **Quick Copy**: One-click copy of any segment, with a checkmark confirmation
- **Performance Friendly**: Preview auto-hides above 500 segments to keep the page responsive (export still works)
- **Fully Local**: Runs entirely in your browser, so even million-character files stay private

## How to Use

1. Paste or upload your long text (drag in a text file).
2. Pick a **mode**:
   - Split at delimiters (the default) → **By Symbol**
   - Fixed-size chunks (for AI input) → **Length**
   - Long Chinese text by paragraph → **Chinese prose**
   - Group sentences in multilingual text → **By sentence**
3. To align cuts to delimiters (`. ? !` etc.), fill in the alignment-delimiter field in By Length mode; in By Symbol mode the delimiter field decides the cut points.
4. Split the text, review the segments, then copy or export the result.

## Four Splitting Modes

Modes are picked via the Segmented control at the top of the Configuration card. Each mode shows only its own settings, so the panel stays focused.

### 1. By Symbol

Splits on delimiters alone — every Nth delimiter starts a new segment (default 1 = one segment per separator, 2 = merge every two). The **delimiter** field is pre-filled per locale (`。 ？ ！` for Chinese, `. ? !` for Latin) and accepts:

- Manual entry, e.g. `。 ？ ！` (separate multiple delimiters with a space)
- Click **CJK** to fill `。 ？ ！`
- Click **Latin** to fill `. ? !`
- Escape sequences: `\n`, `\r`, `\t`, `\s`, `\\`

Delimiter splits keep the delimiter at the end of each segment.

### 2. By Length

Chunks text into blocks of a given character count (default 5000 — the per-request cap of the free Google Translate / DeepL tiers, and a comfortable size for LLM context windows). The optional **alignment delimiter** field snaps chunk boundaries to the nearest delimiter so sentences aren't cut mid-way; leave it empty and the text is hard-chunked by length. The character count can never be 0 — it falls back to the default.

### 3. Chinese Paragraph

Detects Chinese paragraph boundaries using punctuation and line-break rules; paragraph interiors are preserved. Designed for Chinese articles, blog posts, and other content where paragraph integrity matters.

### 4. By Sentence

Sentence detection works automatically, including in mixed-language text. Set **Sentences per paragraph** to 9 to group a transcript nine sentences at a time. Changing the count updates the preview immediately. The last group can be shorter.

- **Join lines** ignores all line breaks, including blank lines.
- **Split at blank lines** joins wrapped lines within each paragraph and restarts the count after a blank line.
- **Split at each line** restarts the count on every line. Long lines still split by sentence count.

## Shared Settings

All modes share these:

- **Hide Results**: when there are many segments (auto-triggers above 500), enable this to hide the preview and keep the page responsive. Export still works regardless of visibility.
- **Filename** defaults to the uploaded name. In Auto mode, a typed extension takes priority. Otherwise Markdown uploads use `.md` and other input uses `.txt`.

## Export and Copy Functions

- **Copy full text** and single-file TXT or Markdown exports join segments with a blank line by default. Change the merge separator to customize this.
- **Structured exports** save segments as a JSON array or one row per segment in CSV or TSV.
- **Individual segments** have their own copy and download buttons.

## Common Patterns

- **LLM Context Prep**: length 2000–4000 with the alignment delimiter `。 ？ ！` or `. ? !` — boundaries auto-snap to sentence ends
- **Sentence-Level Split**: use **By Symbol** mode with delimiters `。 ？ ！` (or `. ? !`) — one split at each delimiter
- **Paragraph-Level Split**: use Chinese Paragraph for Chinese layout rules, or By Sentence to group a fixed number of sentences
- **Code / Markdown Split**: By Length mode with the alignment delimiter `\n\n` (literal `\n` supported)

## FAQ

**How do I choose a mode?** Use Symbol for explicit delimiters, Length for a character limit, Chinese prose for dialogue and lists, and By sentence for a fixed number of sentences per group.

**Do the two delimiter fields do the same thing?** No — each mode has its own field and they are independent. **By Symbol** uses the *delimiter* to decide where to cut (every Nth one). **By Length** uses the optional *alignment delimiter* only to snap the boundaries of a length-based chunk; leave it empty and the text is hard-chunked.

**When do I get a ZIP?** Use **By sentence** for multilingual input and set how many sentences go in each segment. For example, enter 9 to group a transcript in sets of nine. Export one combined file or one per segment in TXT, Markdown, JSON, CSV or TSV. ZIP is optional for two or three separate segments and automatic from four. After a failure, **Save remaining segments** skips files you already saved.

**Why does the preview hide automatically sometimes?** When the result exceeds 500 segments, the preview is auto-hidden to keep the page responsive. Click "Show Anyway" to render it, or just use the export buttons (which work regardless of visibility). You can also force-hide via the "Hide results" toggle in the config.

**Is anything uploaded?** No. The tool runs entirely in your browser — no servers, no uploads. Process even million-character files without bandwidth concerns.

## Documentation & Deployment

For detailed usage instructions and deployment guides, see the **[Official Documentation](https://docs.newzone.top/en/guide/text/text-splitter.html)**.

## Contributing

Contributions are welcome! Feel free to open issues and pull requests.
