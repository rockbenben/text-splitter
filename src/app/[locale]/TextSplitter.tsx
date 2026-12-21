"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { App, Button, Input, InputNumber, Spin, Switch, Tooltip } from "antd";
import { QuestionCircleOutlined, ScissorOutlined } from "@ant-design/icons";
import { useLockExportFolder } from "@/app/components/ExportFolder";
import SplitResults, { type ExportTarget } from "./SplitResults";
import { resolveSplitExport, type SplitterFormat } from "./splitterExport";
import { useLocale, useTranslations } from "next-intl";
import UploadSourceCard from "@/app/components/UploadSourceCard";
import useFileUpload from "@/app/hooks/useFileUpload";
import { useLocalStorage } from "@/app/hooks/useLocalStorage";
import { useResetOnSourceChange } from "@/app/hooks/useResetOnSourceChange";
import { useTextStats } from "@/app/hooks/useTextStats";
import { getFileTypePresetConfig, parseEscapeChars, parseSpaceSeparatedItems, splitChineseParagraph } from "@/app/utils";
import { splitByLength } from "./splitByLength";
import { detectSentences, groupSentences, type LineMode } from "./splitSentences";
import { CJK_SPLIT_SYMBOLS, LATIN_SPLIT_SYMBOLS, getDefaultSplitSymbols, splitBySymbolsOnly } from "./splitBySymbols";
import styles from "./textSplitter.module.css";

const uploadFileTypes = getFileTypePresetConfig("richText");

const DEFAULT_MERGE_SEPARATOR = "\\n\\n";
const EMPTY_SEGMENTS: string[] = [];
const DEFAULT_LIMIT = 5000;
const LENGTH_PRESETS = [1000, 2000, 5000, 10000] as const;
const LINE_HINTS: Record<LineMode, string> = { merge: "lineMergeHint", paragraph: "lineParagraphHint", line: "lineEachHint" };
const SENTENCE_PRESETS = [1, 3, 5, 9, 10] as const;
export { ZIP_THRESHOLD } from "./SplitResults";

type SplitMode = "symbol" | "count" | "en-paragraph" | "cn-paragraph";

const SPLIT_MODES: { value: SplitMode; labelKey: string; hintKey: string; actionKey: string }[] = [
  { value: "symbol", labelKey: "modeSymbol", hintKey: "splitBySymbolHint", actionKey: "splitBySymbol" },
  { value: "count", labelKey: "modeLength", hintKey: "splitByLengthHint", actionKey: "splitText" },
  { value: "en-paragraph", labelKey: "modeSentences", hintKey: "splitBySentenceHint", actionKey: "splitBySentence" },
  { value: "cn-paragraph", labelKey: "modeChinese", hintKey: "splitByChineseParagraphTooltip", actionKey: "splitByChineseParagraph" },
];

const TextSplitter = () => {
  const tSplitter = useTranslations("TextSplitter");
  const t = useTranslations("common");
  const locale = useLocale();
  const { message } = App.useApp();
  const fieldId = useId();

  const [run, setRun] = useState<string[] | "sentences" | null>(null);
  const [limit, setLimit] = useLocalStorage<number | null>("text-splitter-limit", DEFAULT_LIMIT);
  const [customFileName, setCustomFileName] = useLocalStorage("text-splitter-customFileName", "");

  const defaultSplitSymbols = getDefaultSplitSymbols(locale);
  const [splitSymbols, setSplitSymbols] = useLocalStorage("text-splitter-splitSymbols", defaultSplitSymbols);
  const [alignSymbols, setAlignSymbols] = useLocalStorage("text-splitter-alignSymbols", "");
  const [mergeSeparator, setMergeSeparator] = useLocalStorage("text-splitter-mergeSeparator", DEFAULT_MERGE_SEPARATOR);
  const [hideResults, setHideResults] = useLocalStorage("text-splitter-hideResults", false);
  const [mode, setMode] = useLocalStorage<SplitMode>("text-splitter-mode", "symbol");
  const activeMode: SplitMode = SPLIT_MODES.some((m) => m.value === mode) ? mode : "symbol";
  const [symbolInterval, setSymbolInterval] = useLocalStorage<number | null>("text-splitter-symbolInterval", 1);
  const [sentencesPerSegment, setSentencesPerSegment] = useLocalStorage<number | null>("text-splitter-sentencesPerSegment", 1);
  const [lineMode, setLineMode] = useLocalStorage<LineMode>("text-splitter-lineMode", "merge");
  const [exporting, setExporting] = useState<ExportTarget | null>(null);
  useLockExportFolder(exporting !== null);
  const [exportChoice, setExportChoice] = useState<SplitterFormat | "auto">("auto");

  const upload = useFileUpload();
  const { isFileProcessing, multipleFiles, sourceText } = upload;
  const sourceStats = useTextStats(sourceText);

  const [revealTick, setRevealTick] = useState(0);
  const resultRef = useRef<HTMLDivElement>(null);

  const clearResults = () => setRun(null);
  useResetOnSourceChange(sourceText, clearResults);
  const splitKey =
    activeMode === "symbol" ? [activeMode, splitSymbols, symbolInterval] :
    activeMode === "count" ? [activeMode, limit, alignSymbols] : [activeMode];
  useResetOnSourceChange(JSON.stringify(splitKey), clearResults);

  const sentenceSource = run === "sentences" ? sourceText : "";
  const detected = useMemo(() => sentenceSource ? detectSentences(sentenceSource, lineMode) : null, [sentenceSource, lineMode]);
  const activeSentences = sentencesPerSegment ?? 1;
  const grouped = useMemo(() => detected && groupSentences(detected, activeSentences), [detected, activeSentences]);
  const segments = grouped?.texts ?? (Array.isArray(run) ? run : EMPTY_SEGMENTS);
  const exportFile = resolveSplitExport(customFileName, multipleFiles[0]?.name, exportChoice);

  useEffect(() => {
    if (revealTick === 0) return;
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
  }, [revealTick]);

  const updateResults = (result: string[] | "sentences", noMatch = false) => {
    setRun(result);
    setRevealTick((tick) => tick + 1);
    if (noMatch) message.warning(tSplitter("symbolNoMatch"), 8);
    else message.success(tSplitter("textSplit"));
  };

  const handleRunSplit = () => {
    if (locked) return;
    if (!sourceText.trim()) {
      clearResults();
      message.warning(t("noSourceText"));
      return;
    }

    if (activeMode === "symbol") {
      const symbols = parseSpaceSeparatedItems(splitSymbols || defaultSplitSymbols);
      const units = splitBySymbolsOnly(sourceText, symbols, symbolInterval ?? 1);
      updateResults(units, !symbols.some((symbol) => sourceText.includes(symbol)));
      return;
    }

    if (activeMode === "count") {
      updateResults(splitByLength(sourceText, limit || DEFAULT_LIMIT, parseSpaceSeparatedItems(alignSymbols)));
      return;
    }

    if (activeMode === "en-paragraph") {
      updateResults("sentences");
      return;
    }

    updateResults(
      splitChineseParagraph(sourceText)
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
    );
  };

  const activeModeMeta = SPLIT_MODES.find((m) => m.value === activeMode) ?? SPLIT_MODES[0];
  const locked = isFileProcessing || exporting !== null;
  const activeLimit = limit ?? DEFAULT_LIMIT;
  const renderSymbolsField = (value: string, onChange: (next: string) => void, placeholder?: string) => {
    const inputId = `${fieldId}-symbols`;
    return (
      <div className={`${styles.fieldGroup} ${styles.fieldGrow}`}>
        <div className={styles.fieldLabelRow}>
          <label htmlFor={inputId}>{tSplitter("customSplitSymbol")}</label>
          <Tooltip title={t("supportEscapeChars")}>
            <QuestionCircleOutlined className={styles.fieldHelpIcon} aria-hidden />
          </Tooltip>
        </div>
        <div className={styles.fieldControlRow}>
          <Input
            id={inputId}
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
  };

  return (
    <Spin spinning={isFileProcessing} description={t("pleaseWait")} size="large">
      <div className={styles.workspace}>
        <UploadSourceCard
          upload={upload}
          stats={sourceStats}
          fileTypes={uploadFileTypes}
          formatsHint={uploadFileTypes.formatLabel({ maxVisible: 5 })}
          textDirection="auto"
          locked={locked}
          onClear={clearResults}
          onSourceChange={clearResults}
        />

        <section className={styles.hub} aria-label={t("configuration")}>
          <div className={styles.hubModes}>
            <div className={styles.modePills}>
              {SPLIT_MODES.map((item) => {
                const active = activeMode === item.value;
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

          <div className={styles.hubParams}>
            {activeMode !== "cn-paragraph" && (
              <div className={styles.paramFields} data-sentences={activeMode === "en-paragraph"}>
                {activeMode === "symbol" && (
                  <>
                    {renderSymbolsField(splitSymbols, setSplitSymbols, defaultSplitSymbols)}
                    <div className={`${styles.fieldGroup} ${styles.fieldCompact}`}>
                      <div className={styles.fieldLabelRow}>
                        <label htmlFor={`${fieldId}-interval`}>{tSplitter("symbolInterval")}</label>
                        <Tooltip title={tSplitter("symbolIntervalHint")}>
                          <QuestionCircleOutlined className={styles.fieldHelpIcon} aria-hidden />
                        </Tooltip>
                      </div>
                      <InputNumber
                        id={`${fieldId}-interval`}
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

                {activeMode === "en-paragraph" && (
                  <>
                    <div className={`${styles.fieldGroup} ${styles.fieldGrow}`}>
                      <div className={styles.fieldLabelRow}>
                        <label htmlFor={`${fieldId}-sentence-count`}>{tSplitter("sentencesPerSegment")}</label>
                      </div>
                      <div className={styles.fieldControlRow}>
                        <InputNumber
                          id={`${fieldId}-sentence-count`}
                          min={1}
                          precision={0}
                          disabled={locked}
                          value={sentencesPerSegment}
                          onChange={setSentencesPerSegment}
                          placeholder="1"
                          className="w-32"
                        />
                        <div className={styles.presetPills}>
                          {SENTENCE_PRESETS.map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              disabled={locked}
                              aria-pressed={activeSentences === preset}
                              className={`${styles.presetPill} ${activeSentences === preset ? styles.presetPillActive : ""}`}
                              onClick={() => setSentencesPerSegment(preset)}>
                              {String(preset)}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                    <div className={`${styles.fieldGroup} ${styles.fieldGrow}`}>
                      <span className={styles.fieldLabelRow}>{tSplitter("lineMode")}</span>
                      <div className={styles.lineChoices} role="group" aria-describedby={`${fieldId}-line-mode-hint`} aria-label={tSplitter("lineMode")}>
                        {([["merge", "lineMerge"], ["paragraph", "lineParagraph"], ["line", "lineEach"]] as const).map(([value, label]) => (
                          <button
                            key={value}
                            type="button"
                            disabled={locked}
                            aria-pressed={lineMode === value}
                            className={`${styles.presetPill} ${lineMode === value ? styles.presetPillActive : ""}`}
                            onClick={() => setLineMode(value)}>
                            {tSplitter(label)}
                          </button>
                        ))}
                      </div>
                      <p className={styles.exportHint} id={`${fieldId}-line-mode-hint`} aria-live="polite">
                        {tSplitter(LINE_HINTS[lineMode] ?? LINE_HINTS.merge)}
                      </p>
                    </div>
                  </>
                )}

                {activeMode === "count" && (
                  <>
                    <div className={`${styles.fieldGroup} ${styles.fieldGrow}`}>
                      <div className={styles.fieldLabelRow}>
                        <label htmlFor={`${fieldId}-limit`}>{tSplitter("splitCharacterCount")}</label>
                      </div>
                      <div className={styles.fieldControlRow}>
                        <InputNumber
                          id={`${fieldId}-limit`}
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
                disabled={locked}
                icon={<ScissorOutlined aria-hidden />}
                aria-label={tSplitter(activeModeMeta.actionKey)}
                onClick={handleRunSplit}>
                {tSplitter(activeModeMeta.actionKey)}
              </Button>
            </div>
          </div>

          <details className={styles.settings}>
            <summary>{t("advancedSettings")}</summary>
            <div className={styles.hubFooter}>
              <Tooltip title={`${tSplitter("mergeSeparatorHint")} (${t("supportEscapeChars")})`}>
                <div className={styles.footerItem}>
                  <label htmlFor={`${fieldId}-merge-sep`} className={styles.footerLabel}>{tSplitter("mergeSeparator")}</label>
                  <Input
                    id={`${fieldId}-merge-sep`}
                    size="small"
                    className={`${styles.footerInput} ${styles.mono}`}
                    disabled={locked}
                    dir="ltr"
                    value={mergeSeparator}
                    onChange={(e) => setMergeSeparator(e.target.value)}
                    placeholder={DEFAULT_MERGE_SEPARATOR}
                    aria-label={tSplitter("mergeSeparator")}
                    allowClear
                  />
                </div>
              </Tooltip>

              <div className={styles.footerItem}>
                <label htmlFor={`${fieldId}-filename`} className={styles.footerLabel}>{tSplitter("exportFileName")}</label>
                <Input
                  id={`${fieldId}-filename`}
                  size="small"
                  className={styles.footerFilename}
                  disabled={locked}
                  dir="auto"
                  value={customFileName}
                  onChange={(e) => setCustomFileName(e.target.value)}
                  placeholder={exportFile.base || "split_text"}
                  aria-label={tSplitter("exportFileName")}
                  allowClear
                />
              </div>

              <span className={styles.footerSpacer} />

              <Tooltip title={t("hideResultsTooltip")}>
                <label className={styles.inlineToggle}>
                  <Switch size="small" checked={hideResults} onChange={setHideResults} aria-label={t("hideResults")} />
                  <span>{t("hideResults")}</span>
                </label>
              </Tooltip>
            </div>
          </details>
        </section>

        {segments.length > 0 && (
          <section ref={resultRef} className={styles.resultSection} aria-label={t("result")}>
            <SplitResults
              key={grouped ? [revealTick, lineMode, activeSentences].join("-") : revealTick}
              segments={segments}
              grouped={grouped}
              separator={parseEscapeChars(mergeSeparator || DEFAULT_MERGE_SEPARATOR)}
              hideResults={hideResults}
              onShow={() => setHideResults(false)}
              exporting={exporting}
              setExporting={setExporting}
              exportFile={exportFile}
              exportChoice={exportChoice}
              onFormatChange={setExportChoice}
            />
          </section>
        )}
      </div>
    </Spin>
  );
};

export default TextSplitter;
