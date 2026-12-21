"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Alert, App, Button, Input, InputNumber, Segmented, Select, Space, Spin, Switch, Tooltip, Typography } from "antd";
import {
  AppstoreOutlined,
  CheckOutlined,
  CopyOutlined,
  DownloadOutlined,
  FileTextOutlined,
  QuestionCircleOutlined,
  ScissorOutlined,
  UnorderedListOutlined,
} from "@ant-design/icons";
import { useLocale, useTranslations } from "next-intl";
import UploadSourceCard from "@/app/components/UploadSourceCard";
import { useCopyToClipboard } from "@/app/hooks/useCopyToClipboard";
import useFileUpload from "@/app/hooks/useFileUpload";
import { useLocalStorage } from "@/app/hooks/useLocalStorage";
import { useResetOnSourceChange } from "@/app/hooks/useResetOnSourceChange";
import { useTextStats } from "@/app/hooks/useTextStats";
import { lazyImport } from "@/app/lib/autoReload";
import { downloadFile, getErrorMessage, getFileTypePresetConfig, parseEscapeChars, parseSpaceSeparatedItems, splitFileName, splitParagraph } from "@/app/utils";
import { splitByLength } from "./splitByLength";
import { ALL_LOCALES, type AppLocale } from "@/i18n/locales";
import { resolveSentenceLocale, splitSentences } from "./splitSentences";
import { CJK_SPLIT_SYMBOLS, LATIN_SPLIT_SYMBOLS, getDefaultSplitSymbols, splitBySymbolsOnly } from "./splitBySymbols";
import styles from "./textSplitter.module.css";

const { Paragraph } = Typography;

const uploadFileTypes = getFileTypePresetConfig("richText");

// 合并各段的默认连接符（字面转义串，用时才解转义）。输入框留空即回落到它。
const DEFAULT_MERGE_SEPARATOR = "\\n\\n";
// 长度模式的默认块大小。取 5000 = Google Translate / DeepL 免费版单次 5000 字符上限。
const DEFAULT_LIMIT = 5000;
const LENGTH_PRESETS = [1000, 2000, 5000, 10000] as const;
// 分段导出超过这个段数就打 ZIP。
export const ZIP_THRESHOLD = 3;

// Keep the persisted value of the former English mode for existing settings.
type SplitMode = "symbol" | "count" | "cn-paragraph" | "en-paragraph";

const SPLIT_MODES: { value: SplitMode; labelKey: string; hintKey: string; actionKey: string }[] = [
  { value: "symbol", labelKey: "modeSymbol", hintKey: "splitBySymbolHint", actionKey: "splitBySymbol" },
  { value: "count", labelKey: "modeLength", hintKey: "splitByLengthHint", actionKey: "splitText" },
  { value: "cn-paragraph", labelKey: "modeChinese", hintKey: "splitByChineseParagraphTooltip", actionKey: "splitByChineseParagraph" },
  { value: "en-paragraph", labelKey: "modeSentences", hintKey: "splitBySentenceHint", actionKey: "splitBySentence" },
];

const TextSplitter = () => {
  const tSplitter = useTranslations("TextSplitter");
  const t = useTranslations("common");
  const tClipboard = useTranslations("CopyToClipboard");
  const locale = useLocale();
  const { copyToClipboard } = useCopyToClipboard();
  const { message } = App.useApp();

  const [splittedTexts, setSplittedTexts] = useState<string[]>([]);
  const [copiedIndexes, setCopiedIndexes] = useState<Set<number>>(new Set());
  const [limit, setLimit] = useLocalStorage<number | null>("text-splitter-limit", DEFAULT_LIMIT);
  const [customFileName, setCustomFileName] = useLocalStorage("text-splitter-customFileName", "");

  // 切分符号（symbol 模式的切分依据）与对齐分隔符（count 模式的可选切点吸附）保持独立键。
  const defaultSplitSymbols = getDefaultSplitSymbols(locale);
  const [splitSymbols, setSplitSymbols] = useLocalStorage("text-splitter-splitSymbols", defaultSplitSymbols);
  const [alignSymbols, setAlignSymbols] = useLocalStorage("text-splitter-alignSymbols", "");
  // 合并形态的连接符，存字面转义串，用时才解转义。
  const [mergeSeparator, setMergeSeparator] = useLocalStorage("text-splitter-mergeSeparator", DEFAULT_MERGE_SEPARATOR);
  const [hideResults, setHideResults] = useLocalStorage("text-splitter-hideResults", false);
  const [mode, setMode] = useLocalStorage<SplitMode>("text-splitter-mode", "symbol");
  const [symbolInterval, setSymbolInterval] = useLocalStorage<number | null>("text-splitter-symbolInterval", 1);
  const [sentencesPerSegment, setSentencesPerSegment] = useLocalStorage<number | null>("text-splitter-sentencesPerSegment", 1);
  const [sentenceLocale, setSentenceLocale] = useLocalStorage<AppLocale>("text-splitter-sentenceLocale", "en");
  const sentenceLanguageOptions = useMemo(() => {
    const names = new Intl.DisplayNames(locale, { type: "language" });
    return ALL_LOCALES.map((value) => ({ value, label: names.of(value) ?? value }));
  }, [locale]);
  const [viewMode, setViewMode] = useLocalStorage<"grid" | "list">("text-splitter-viewMode", "grid");

  const upload = useFileUpload();
  const { isFileProcessing, multipleFiles, sourceText } = upload;
  const sourceStats = useTextStats(sourceText);

  const [autoHide, setAutoHide] = useState(false);
  const [splitting, setSplitting] = useState(false);
  const [revealTick, setRevealTick] = useState(0);
  const resultRef = useRef<HTMLDivElement>(null);

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // 分段模式异步请求序号，防止过期的异步结果覆盖更新后的源文本状态。
  const splitSeq = useRef(0);

  const clearResults = () => {
    splitSeq.current++;
    setSplitting(false);
    setSplittedTexts([]);
    setCopiedIndexes(new Set());
    setAutoHide(false);
  };

  useResetOnSourceChange(sourceText, clearResults);

  useEffect(() => {
    if (revealTick === 0 || splittedTexts.length === 0) return;
    const frame = requestAnimationFrame(() => {
      const el = resultRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.bottom <= 0 || rect.top >= window.innerHeight) {
        const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        el.scrollIntoView?.({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [revealTick, splittedTexts.length]);

  const segmentStats = useMemo(() => {
    if (splittedTexts.length === 0) return null;
    let min = Infinity;
    let max = 0;
    let total = 0;
    for (const item of splittedTexts) {
      const len = item.length;
      if (len < min) min = len;
      if (len > max) max = len;
      total += len;
    }
    return {
      min,
      max,
      avg: Math.round(total / splittedTexts.length),
    };
  }, [splittedTexts]);

  const updateResults = (texts: string[]) => {
    setSplittedTexts(texts);
    setCopiedIndexes(new Set());
    setRevealTick((tick) => tick + 1);
    if (texts.length > 500) {
      setAutoHide(true);
      message.warning(tSplitter("resultTooLarge"));
    } else {
      setAutoHide(false);
      message.success(tSplitter("textSplit"));
    }
  };

  // 按中文/英文语义段落切分
  const splitByParagraph = async (method: "cn" | "en" = "cn") => {
    setSplittedTexts([]);
    if (!sourceText.trim()) {
      message.warning(t("noSourceText"));
      return;
    }

    const seq = ++splitSeq.current;
    setSplitting(true);
    try {
      const paragraphs = method === "en"
        ? splitSentences(sourceText, sentencesPerSegment ?? 1, sentenceLocale)
        : (await splitParagraph(sourceText, "cn")).split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
      if (!mounted.current || seq !== splitSeq.current) return;

      updateResults(paragraphs);
    } catch (error: unknown) {
      if (!mounted.current || seq !== splitSeq.current) return;
      console.error("Split by paragraph failed:", error);
      message.error(tSplitter("processTextError", { error: getErrorMessage(error) }), 10);
    } finally {
      if (mounted.current && seq === splitSeq.current) {
        setSplitting(false);
      }
    }
  };

  // 按分隔符切分：每累计 symbolInterval 个分隔符切一刀
  const splitBySymbolMode = () => {
    setSplittedTexts([]);
    if (!sourceText.trim()) {
      message.warning(t("noSourceText"));
      return;
    }
    const symbols = parseSpaceSeparatedItems(splitSymbols || defaultSplitSymbols);
    splitSeq.current++;
    const units = splitBySymbolsOnly(sourceText, symbols, symbolInterval ?? 1);
    if (!symbols.some((symbol) => sourceText.includes(symbol))) {
      setSplittedTexts(units);
      setCopiedIndexes(new Set());
      setAutoHide(false);
      setRevealTick((tick) => tick + 1);
      message.warning(tSplitter("symbolNoMatch"), 8);
      return;
    }
    updateResults(units);
  };

  // 按长度切块；若填了对齐分隔符则自动吸附到边界，同时保护 UTF-16 代理对不从中间劈开
  const splitText = () => {
    setSplittedTexts([]);
    if (!sourceText.trim()) {
      message.warning(t("noSourceText"));
      return;
    }

    const alignSymbolList = parseSpaceSeparatedItems(alignSymbols);
    splitSeq.current++;
    updateResults(splitByLength(sourceText, limit || DEFAULT_LIMIT, alignSymbolList));
  };

  const handleRunSplit = () => {
    if (splitting || isFileProcessing) return;
    if (mode === "symbol") splitBySymbolMode();
    else if (mode === "count") splitText();
    else if (mode === "cn-paragraph") void splitByParagraph("cn");
    else void splitByParagraph("en");
  };

  const handleCopy = async (text: string, index: number) => {
    await copyToClipboard(text, `#${index + 1} `);
    setCopiedIndexes((prevIndexes) => {
      const newIndexes = new Set(prevIndexes);
      newIndexes.add(index);
      return newIndexes;
    });
  };

  const getMergedText = () => splittedTexts.join(parseEscapeChars(mergeSeparator || DEFAULT_MERGE_SEPARATOR));

  const handleCopyMergedText = () => {
    if (splittedTexts.length === 0) {
      message.error(tSplitter("noExportableText"));
      return;
    }
    void copyToClipboard(getMergedText());
  };

  const resolveExportName = (fallback: string) => {
    if (customFileName) return splitFileName(customFileName);
    const uploaded = multipleFiles[0]?.name;
    return { nameWithoutExt: uploaded ? splitFileName(uploaded).nameWithoutExt : fallback, ext: ".txt" };
  };

  const handleExportFullText = async () => {
    if (splittedTexts.length === 0) {
      message.error(tSplitter("noExportableText"));
      return;
    }
    const { nameWithoutExt, ext } = resolveExportName("split_text_all");
    try {
      await downloadFile(getMergedText(), `${nameWithoutExt}${ext}`);
      message.success(tSplitter("exportedMergedText"));
    } catch (error: unknown) {
      console.error("Merged export failed: ", error);
      message.error(tSplitter("processTextError", { error: getErrorMessage(error) }), 10);
    }
  };

  const handleExportSegment = async (text: string, index: number) => {
    const { nameWithoutExt, ext } = resolveExportName("split_text");
    try {
      await downloadFile(text, `${nameWithoutExt}_${index + 1}${ext}`);
      message.success(t("exportedFile"));
    } catch (error: unknown) {
      console.error("Segment export failed: ", error);
      message.error(tSplitter("processTextError", { error: getErrorMessage(error) }), 10);
    }
  };

  const exportAsZip = async (texts: string[], nameWithoutExt: string, ext: string) => {
    try {
      const JSZip = (await lazyImport(() => import("jszip"))).default;
      const zip = new JSZip();
      texts.forEach((text, index) => {
        zip.file(`${nameWithoutExt}_${index + 1}${ext}`, text);
      });
      const zipContent = await zip.generateAsync({ type: "blob" });
      const written = await downloadFile(zipContent, `${nameWithoutExt}_split_files.zip`);
      message.success(tSplitter("zipExported", { count: texts.length, fileName: written.fileName }), 5);
    } catch (error: unknown) {
      console.error("ZIP export failed: ", error);
      message.error(t("zipExportFailed", { error: getErrorMessage(error) }), 10);
    }
  };

  const handleBatchExport = async () => {
    if (splittedTexts.length === 0) {
      message.error(tSplitter("noExportableText"));
      return;
    }
    const { nameWithoutExt, ext } = resolveExportName("split_text");
    if (splittedTexts.length > ZIP_THRESHOLD) {
      await exportAsZip(splittedTexts, nameWithoutExt, ext);
    } else {
      try {
        for (const [index, text] of splittedTexts.entries()) {
          await downloadFile(text, `${nameWithoutExt}_${index + 1}${ext}`);
        }
        message.success(`${tSplitter("allSegmentsExported")}: ${splittedTexts.length}`, 5);
      } catch (error: unknown) {
        console.error("Segment export failed: ", error);
        message.error(tSplitter("processTextError", { error: getErrorMessage(error) }), 10);
      }
    }
  };

  const activeModeMeta = SPLIT_MODES.find((m) => m.value === mode) ?? SPLIT_MODES[0];
  const locked = splitting || isFileProcessing;
  const activeLimit = limit ?? DEFAULT_LIMIT;

  const renderSymbolsField = (value: string, onChange: (next: string) => void, placeholder?: string) => (
    <div className={`${styles.fieldGroup} ${styles.fieldGrow}`}>
      <div className={styles.fieldLabelRow}>
        <span>{tSplitter("customSplitSymbol")}</span>
        <Tooltip title={t("supportEscapeChars")}>
          <QuestionCircleOutlined className={styles.fieldHelpIcon} aria-hidden />
        </Tooltip>
      </div>
      <div className={styles.fieldControlRow}>
        <Input
          className={`${styles.mono} ${styles.symbolInput}`}
          disabled={locked}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          aria-label={tSplitter("customSplitSymbol")}
          allowClear
        />
        <div className={styles.presetPills}>
          <button
            type="button"
            disabled={locked}
            aria-pressed={value === CJK_SPLIT_SYMBOLS}
            className={`${styles.presetPill} ${value === CJK_SPLIT_SYMBOLS ? styles.presetPillActive : ""}`}
            onClick={() => onChange(CJK_SPLIT_SYMBOLS)}>
            {tSplitter("chineseEndingSymbol")}
          </button>
          <button
            type="button"
            disabled={locked}
            aria-pressed={value === LATIN_SPLIT_SYMBOLS}
            className={`${styles.presetPill} ${value === LATIN_SPLIT_SYMBOLS ? styles.presetPillActive : ""}`}
            onClick={() => onChange(LATIN_SPLIT_SYMBOLS)}>
            {tSplitter("englishEndingSymbol")}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <Spin spinning={isFileProcessing} description={t("pleaseWait")} size="large">
      <div className={styles.workspace}>
        {/* ── Tier 1: Full-width Input Area ────────────────────────────────────── */}
        <UploadSourceCard
          upload={upload}
          stats={sourceStats}
          fileTypes={uploadFileTypes}
          formatsHint={uploadFileTypes.formatLabel({ maxVisible: 5 })}
          textDirection="auto"
          locked={isFileProcessing}
          onClear={clearResults}
          onSourceChange={clearResults}
        />

        {/* ── Tier 2: Full-width Control Hub ───────────────────────────────────── */}
        <section className={styles.hub} aria-label={t("configuration")}>
          {/* Row 1: Mode pills + live active explanation */}
          <div className={styles.hubModes}>
            <div className={styles.modePills}>
              {SPLIT_MODES.map((item) => {
                const active = mode === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    disabled={locked}
                    aria-pressed={active}
                    className={`${styles.modePill} ${active ? styles.modePillActive : ""}`}
                    onClick={() => setMode(item.value)}>
                    {tSplitter(item.labelKey)}
                  </button>
                );
              })}
            </div>
            <p className={styles.modeDesc}>{tSplitter(activeModeMeta.hintKey)}</p>
          </div>

          {/* Row 2: Mode parameters + quick presets + primary split CTA */}
          <div className={styles.hubParams}>
            {mode !== "cn-paragraph" && (
              <div className={styles.paramFields}>
                {mode === "symbol" && (
                  <>
                    {renderSymbolsField(splitSymbols, setSplitSymbols, defaultSplitSymbols)}
                    <div className={`${styles.fieldGroup} ${styles.fieldCompact}`}>
                      <div className={styles.fieldLabelRow}>
                        <span>{tSplitter("symbolInterval")}</span>
                        <Tooltip title={tSplitter("symbolIntervalHint")}>
                          <QuestionCircleOutlined className={styles.fieldHelpIcon} aria-hidden />
                        </Tooltip>
                      </div>
                      <InputNumber
                        min={1}
                        precision={0}
                        disabled={locked}
                        value={symbolInterval}
                        onChange={setSymbolInterval}
                        placeholder="1"
                        className="!w-full"
                        aria-label={tSplitter("symbolInterval")}
                      />
                    </div>
                  </>
                )}

                {mode === "en-paragraph" && (
                  <>
                    <div className={`${styles.fieldGroup} ${styles.fieldCompact}`}>
                      <div className={styles.fieldLabelRow}>
                        <label htmlFor="text-splitter-sentence-language">{tSplitter("sentenceLanguage")}</label>
                      </div>
                      <Select
                        id="text-splitter-sentence-language"
                        value={resolveSentenceLocale(sentenceLocale)}
                        onChange={setSentenceLocale}
                        options={sentenceLanguageOptions}
                        disabled={locked}
                      />
                    </div>
                    <div className={`${styles.fieldGroup} ${styles.fieldCompact}`}>
                      <div className={styles.fieldLabelRow}>
                        <label htmlFor="text-splitter-sentence-count">{tSplitter("sentencesPerSegment")}</label>
                      </div>
                      <InputNumber
                        id="text-splitter-sentence-count"
                        min={1}
                        precision={0}
                        disabled={locked}
                        value={sentencesPerSegment}
                        onChange={setSentencesPerSegment}
                        placeholder="1"
                        className="!w-full"
                      />
                    </div>
                  </>
                )}

                {mode === "count" && (
                  <>
                    <div className={`${styles.fieldGroup} ${styles.fieldGrow}`}>
                      <div className={styles.fieldLabelRow}>
                        <span>{tSplitter("splitCharacterCount")}</span>
                      </div>
                      <div className={styles.fieldControlRow}>
                        <InputNumber
                          min={1}
                          disabled={locked}
                          value={limit}
                          onChange={setLimit}
                          placeholder={String(DEFAULT_LIMIT)}
                          suffix={t("charLabel")}
                          className="w-36"
                          aria-label={tSplitter("splitCharacterCount")}
                        />
                        <div className={styles.presetPills}>
                          {LENGTH_PRESETS.map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              disabled={locked}
                              aria-pressed={activeLimit === preset}
                              className={`${styles.presetPill} ${activeLimit === preset ? styles.presetPillActive : ""}`}
                              onClick={() => setLimit(preset)}>
                              {String(preset)}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                    {renderSymbolsField(alignSymbols, setAlignSymbols)}
                  </>
                )}
              </div>
            )}

            <div className={styles.hubAction}>
              <Button
                type="primary"
                size="large"
                className={styles.runBtn}
                loading={splitting}
                disabled={isFileProcessing || undefined}
                icon={<ScissorOutlined aria-hidden />}
                aria-label={tSplitter(activeModeMeta.actionKey)}
                onClick={handleRunSplit}>
                {tSplitter(activeModeMeta.actionKey)}
              </Button>
            </div>
          </div>

          {/* Row 3: Compact output settings strip */}
          <div className={styles.hubFooter}>
            <Tooltip title={`${tSplitter("mergeSeparatorHint")} (${t("supportEscapeChars")})`}>
              <div className={styles.footerItem}>
                <span className={styles.footerLabel}>{tSplitter("mergeSeparator")}</span>
                <Input
                  size="small"
                  className={`${styles.footerInput} ${styles.mono}`}
                  disabled={locked}
                  value={mergeSeparator}
                  onChange={(e) => setMergeSeparator(e.target.value)}
                  placeholder={DEFAULT_MERGE_SEPARATOR}
                  aria-label={tSplitter("mergeSeparator")}
                  allowClear
                />
              </div>
            </Tooltip>

            <div className={styles.footerItem}>
              <span className={styles.footerLabel}>{tSplitter("exportFileName")}</span>
              <Space.Compact size="small" className={styles.footerFilename}>
                <Input
                  disabled={locked}
                  value={customFileName}
                  onChange={(e) => setCustomFileName(e.target.value)}
                  placeholder="split_text"
                  aria-label={tSplitter("exportFileName")}
                  allowClear
                />
                <Space.Addon>.txt</Space.Addon>
              </Space.Compact>
            </div>

            <span className={styles.footerSpacer} />

            <Tooltip title={t("hideResultsTooltip")}>
              <label className={styles.inlineToggle}>
                <Switch size="small" checked={hideResults} onChange={setHideResults} aria-label={t("hideResults")} />
                <span>{t("hideResults")}</span>
              </label>
            </Tooltip>
          </div>
        </section>

        {/* ── Tier 3: Full-width Result Workbench ──────────────────────────────── */}
        {splittedTexts.length > 0 && (
          <section ref={resultRef} className={styles.resultSection} aria-label={t("result")}>
            <div className={styles.resultHeaderCard}>
              <div className={styles.resultSummary}>
                <span className={styles.accentDot} aria-hidden />
                <h2 className={styles.resultTitle}>{t("result")}</h2>
                <span className={styles.countBadge}>
                  {splittedTexts.length} {tSplitter("segment")}
                </span>
                {segmentStats && (
                  <span className={styles.statPill}>
                    {tSplitter("segmentLengthStats", {
                      min: segmentStats.min,
                      avg: segmentStats.avg,
                      max: segmentStats.max,
                    })}
                  </span>
                )}
                {copiedIndexes.size > 0 && (
                  <span className={styles.copiedPill}>
                    <CheckOutlined aria-hidden />
                    {tSplitter("copiedProgress", {
                      copied: copiedIndexes.size,
                      total: splittedTexts.length,
                    })}
                  </span>
                )}
              </div>

              <div className={styles.resultToolbar}>
                {!hideResults && !autoHide && (
                  <Segmented
                    size="small"
                    value={viewMode}
                    onChange={(v) => setViewMode(v as "grid" | "list")}
                    options={[
                      { value: "grid", label: tSplitter("viewGrid"), icon: <AppstoreOutlined aria-hidden /> },
                      { value: "list", label: tSplitter("viewList"), icon: <UnorderedListOutlined aria-hidden /> },
                    ]}
                  />
                )}
                <Tooltip title={tSplitter("copyMergedTextTooltip")}>
                  <Button size="small" icon={<CopyOutlined aria-hidden />} onClick={handleCopyMergedText}>
                    {tSplitter("copyMergedText")}
                  </Button>
                </Tooltip>
                <Tooltip title={tSplitter("mergeText")}>
                  <Button size="small" icon={<FileTextOutlined aria-hidden />} onClick={handleExportFullText}>
                    {tSplitter("exportMergedText")}
                  </Button>
                </Tooltip>
                <Tooltip title={tSplitter("exportIndividualFiles", { zipThreshold: ZIP_THRESHOLD })}>
                  <Button type="primary" size="small" icon={<DownloadOutlined aria-hidden />} onClick={handleBatchExport}>
                    {tSplitter("batchExport")} ({splittedTexts.length})
                  </Button>
                </Tooltip>
              </div>
            </div>

            {hideResults ? (
              <Alert
                type="info"
                showIcon
                title={tSplitter("previewHiddenHint")}
                action={
                  <Button size="small" type="text" onClick={() => setHideResults(false)}>
                    {tSplitter("showAnyway")}
                  </Button>
                }
              />
            ) : autoHide ? (
              <Alert
                type="warning"
                showIcon
                title={tSplitter("resultTooLarge")}
                action={
                  <Button size="small" type="text" onClick={() => setAutoHide(false)}>
                    {tSplitter("showAnyway")}
                  </Button>
                }
              />
            ) : (
              <div data-view={viewMode} className={viewMode === "list" ? styles.segList : styles.segGrid}>
                {splittedTexts.map((text, index) => {
                  const isCopied = copiedIndexes.has(index);
                  return (
                    <article key={index} className={`${styles.segCard} ${isCopied ? styles.segCardCopied : ""}`}>
                      <header className={styles.segHead}>
                        <div className={styles.segMeta}>
                          <span className={styles.segIndex}>{`#${index + 1}`}</span>
                          <span className={styles.segLen}>
                            {text.length} {t("charLabel")}
                          </span>
                          {isCopied && (
                            <span className={styles.copiedTag}>
                              <CheckOutlined aria-hidden />
                              {tClipboard("success")}
                            </span>
                          )}
                        </div>
                        <div className={styles.segActions}>
                          <Tooltip title={tSplitter("downloadSegment")}>
                            <Button
                              type="text"
                              size="small"
                              icon={<DownloadOutlined aria-hidden />}
                              aria-label={`${tSplitter("downloadSegment")} #${index + 1}`}
                              onClick={() => void handleExportSegment(text, index)}
                            />
                          </Tooltip>
                          <Tooltip title={t("copy")}>
                            <Button
                              type="text"
                              size="small"
                              icon={isCopied ? <CheckOutlined className={styles.copiedIcon} aria-hidden /> : <CopyOutlined aria-hidden />}
                              aria-label={`${t("copy")} #${index + 1}`}
                              onClick={() => void handleCopy(text, index)}
                            />
                          </Tooltip>
                        </div>
                      </header>
                      <div className={styles.segBody}>
                        <Paragraph
                          dir="auto"
                          style={{ unicodeBidi: "plaintext" }}
                          ellipsis={{ rows: viewMode === "list" ? 4 : 6, expandable: true, symbol: t("expand") }}
                          className={styles.segText}>
                          {text}
                        </Paragraph>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>
    </Spin>
  );
};

export default TextSplitter;
