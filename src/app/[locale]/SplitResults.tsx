import { useId, useMemo, useState } from "react";
import { Alert, App, Button, Segmented, Select, Tooltip, Typography } from "antd";
import {
  CheckOutlined,
  CopyOutlined,
  DownOutlined,
  DownloadOutlined,
  FileZipOutlined,
  FileTextOutlined,
  LoadingOutlined,
  UpOutlined,
} from "@ant-design/icons";
import { useTranslations } from "next-intl";
import { runOutput } from "@/app/lib/output";
import { shouldExportInWorker, getTextPreview, MAX_SPLIT_CARDS, MAX_CHAR_LENGTH, PREVIEW_CHARS } from "@/app/lib/largeTextPolicy";
import { truncate } from "@/app/utils/textUtils";
import { useCopyToClipboard } from "@/app/hooks/useCopyToClipboard";
import { useLocalStorage } from "@/app/hooks/useLocalStorage";
import { AUTO_ZIP_COUNT, buildBatchZip } from "@/app/lib/buildBatchZip";
import { describeExport, downloadFile } from "@/app/utils";
import type { groupSentences } from "./splitSentences";
import { encodeSplitExport, type resolveSplitExport, SPLITTER_FORMATS, type SplitterFormat } from "./splitterExport";
import styles from "./textSplitter.module.css";

const { Paragraph } = Typography;
export const ZIP_THRESHOLD = AUTO_ZIP_COUNT - 1;

type ViewMode = "full" | "grid" | "list";
export type ExportTarget = "merged" | "batch" | "zip" | number;
type Props = {
  exporting: ExportTarget | null;
  setExporting: (target: ExportTarget | null) => void;
  segments: string[];
  grouped: ReturnType<typeof groupSentences> | null;
  separator: string;
  hideResults: boolean;
  onShow: () => void;
  exportFile: ReturnType<typeof resolveSplitExport>;
  exportChoice: SplitterFormat | "auto";
  onFormatChange: (value: SplitterFormat | "auto") => void;
};

export default function SplitResults({
  segments, grouped, separator, hideResults, onShow, exportFile, exportChoice, onFormatChange, exporting, setExporting,
}: Props) {
  const tSplitter = useTranslations("TextSplitter");
  const t = useTranslations("common");
  const { message } = App.useApp();
  const tClipboard = useTranslations("CopyToClipboard");
  const { copyToClipboard } = useCopyToClipboard();
  const [savedView, setViewMode] = useLocalStorage<ViewMode | null>("text-splitter-viewMode", null);
  const viewMode = savedView ?? (grouped ? "full" : "grid");
  const [copiedIndexes, setCopiedIndexes] = useState<Set<number>>(new Set());
  const [showExport, setShowExport] = useState(false);
  const exportId = useId();
  const [showLarge, setShowLarge] = useState(false);
  const autoHide = segments.length > MAX_SPLIT_CARDS && !showLarge;

  const segmentStats = useMemo(() => {
    if (segments.length === 0) return null;
    let min = Infinity;
    let max = 0;
    let total = 0;
    for (const item of segments) {
      const len = item.length;
      if (len < min) min = len;
      if (len > max) max = len;
      total += len;
    }
    return {
      min,
      max,
      total,
      avg: Math.round(total / segments.length),
    };
  }, [segments]);

  // A small number of very long segments bypasses the 500-card guard.
  const longSegments = (segmentStats?.total ?? 0) > MAX_CHAR_LENGTH;
  const cardLimit = Math.min(PREVIEW_CHARS, Math.floor(MAX_CHAR_LENGTH / Math.max(1, segments.length)));
  const cardPreviews = useMemo(() => {
    if (hideResults || autoHide || viewMode === "full") return null;
    return segments.map((text) => {
      const { displayText } = getTextPreview(text);
      return longSegments ? truncate(displayText, cardLimit) : displayText;
    });
  }, [hideResults, autoHide, viewMode, segments, longSegments, cardLimit]);
  const fullPreview = useMemo(() => {
    if (hideResults || autoHide || viewMode !== "full") return null;
    // One character past the limit is sufficient to detect truncation.
    const parts: string[] = [];
    let remaining = MAX_CHAR_LENGTH + 1;
    for (const text of segments) {
      if (parts.length) {
        parts.push(separator.slice(0, remaining));
        remaining -= separator.length;
        if (remaining <= 0) break;
      }
      parts.push(text.slice(0, remaining));
      remaining -= text.length;
      if (remaining <= 0) break;
    }
    return getTextPreview(parts.join(""));
  }, [hideResults, autoHide, viewMode, segments, separator]);

  const handleCopy = async (text: string, index: number) => {
    await copyToClipboard(text, `#${index + 1} `);
    setCopiedIndexes((prev) => new Set(prev).add(index));
  };

  const { base, ext, format, autoExt } = exportFile;
  const large = shouldExportInWorker((segmentStats?.total ?? 0) + Math.max(0, segments.length - 1) * separator.length, segments.length);
  const saveTexts = async (texts: string[], name: string) => {
    const type = SPLITTER_FORMATS[format];
    const background = texts === segments ? large : shouldExportInWorker(texts[0].length);
    const content = background
      ? await runOutput({ name: "encode", texts, format, separator, type })
      : encodeSplitExport(texts, format, separator);
    return downloadFile(content, name, type);
  };
  const mergedName = `${base || "split_text_all"}.${ext}`;
  const zipName = `${base || "split_text"}_split_files.zip`;
  const segmentName = (index: number) =>
    `${base || "split_text"}_${String(index + 1).padStart(String(segments.length).length, "0")}.${ext}`;
  const autoZip = segments.length > ZIP_THRESHOLD;
  const busy = exporting !== null;
  const firstName = segmentName(0);
  const [retry, setRetry] = useState<{ firstName: string; zipFailed: boolean; pending?: number[] } | null>(null);
  const { zipFailed = false, pending } = retry?.firstName === firstName ? retry : {};
  const remainingIndexes = () => pending ?? segments.map((_, i) => i);
  const describe = (written: Awaited<ReturnType<typeof downloadFile>>) =>
    written.dir ? describeExport(t, written) : t("browserDownloadRequested", { fileName: written.fileName });
  const saveSegment = (index: number) => saveTexts([segments[index]], segmentName(index));

  const handleExport = async (target: ExportTarget) => {
    if (busy) return;
    setExporting(target);
    try {
      if (target === "zip") {
        const blob = await buildBatchZip(segments.map((text, index) => ({ name: segmentName(index), content: text })), format);
        const written = await downloadFile(blob, zipName);
        setRetry(null);
        message.success(describe(written), 5);
      } else if (target === "batch") {
        const saved: string[] = [];
        const indexes = remainingIndexes();
        for (const [position, i] of indexes.entries()) {
          try {
            saved.push(describe(await saveSegment(i)));
          } catch {
            const remaining = indexes.slice(position);
            setRetry({ firstName, zipFailed, pending: remaining });
            message.error(tSplitter("partialExport", {
              done: segments.length - remaining.length, total: segments.length, fileName: segmentName(i),
            }), 10);
            return;
          }
        }
        setRetry(null);
        message.success(<div>{saved.map((label, i) => <div key={i}>{label}</div>)}</div>, 5);
      } else {
        const written = target === "merged"
          ? await saveTexts(segments, mergedName)
          : await saveSegment(target);
        if (typeof target === "number" && (pending || zipFailed)) {
          const indexes = remainingIndexes().filter((i) => i !== target);
          setRetry(indexes.length ? { firstName, zipFailed, pending: indexes } : null);
        }
        message.success(describe(written));
      }
    } catch {
      if (target === "zip") setRetry({ firstName, zipFailed: true, pending });
      else {
        const fileName = typeof target === "number" ? segmentName(target) : target === "merged" ? mergedName : firstName;
        message.error(t("exportFailed", { fileName }), 10);
      }
    } finally {
      setExporting(null);
    }
  };

  const exportAction = (target: "merged" | "batch" | "zip", label: string, filename: string, icon: React.ReactNode) => {
    const active = exporting === target;
    return (
      <button
        type="button"
        className={styles.exportAction}
        disabled={busy}
        aria-busy={active || undefined}
        onClick={() => void handleExport(target)}
        aria-label={label}
        aria-describedby={`${exportId}-${target}`}>
        {active ? <LoadingOutlined aria-hidden /> : icon}
        <span className={styles.exportActionBody}>
          {label}
          <bdi id={`${exportId}-${target}`} dir="ltr">{filename}</bdi>
        </span>
      </button>
    );
  };

  return (
    <>
      <div className={styles.resultHeaderCard}>
        <div className={styles.resultSummary} aria-live="polite">
          <span className={styles.accentDot} aria-hidden />
          <h2 className={styles.resultTitle}>{t("result")}</h2>
          <span className={styles.countBadge}>
            {tSplitter("segmentCount", { count: segments.length })}
          </span>
          {grouped && <span className={styles.countBadge}>{tSplitter("sentenceCount", { count: grouped.total })}</span>}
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
                total: segments.length,
              })}
            </span>
          )}
        </div>

        <div className={styles.resultToolbar}>
          {!hideResults && !autoHide && (
            <Segmented
              size="small"
              value={viewMode}
              onChange={(v) => setViewMode(v as ViewMode)}
              options={[
                { value: "full", label: tSplitter("viewFull") },
                { value: "grid", label: tSplitter("viewGrid") },
                { value: "list", label: tSplitter("viewList") },
              ]}
            />
          )}
          <Tooltip title={tSplitter("copyMergedTextTooltip")}>
            <Button size="small" icon={<CopyOutlined aria-hidden />} onClick={() => void copyToClipboard(large ? { texts: segments, separator } : segments.join(separator))}>
              {tSplitter("copyMergedText")}
            </Button>
          </Tooltip>
          <Button
            type="primary"
            size="small"
            aria-label={t("exportFile")}
            aria-expanded={showExport}
            aria-controls={exportId}
            aria-describedby={`${exportId}-ext`}
            loading={busy}
            icon={<DownloadOutlined aria-hidden />}
            onClick={() => setShowExport(!showExport)}>
            {t("exportFile")}
            <bdi id={`${exportId}-ext`} className={styles.extension} dir="ltr">.{ext}</bdi>
            {showExport ? <UpOutlined aria-hidden /> : <DownOutlined aria-hidden />}
          </Button>
        </div>
        <div id={exportId} hidden={!showExport} className={styles.exportPanel}>
          {showExport && (
            <>
              <div className={styles.formatField}>
                <label htmlFor={`${exportId}-format`}>{t("exportFormat")}</label>
                <Select<SplitterFormat | "auto">
                  id={`${exportId}-format`}
                  className={styles.format}
                  aria-label={t("exportFormat")}
                  value={exportChoice}
                  disabled={busy}
                  onChange={(value) => {
                    setRetry(null);
                    onFormatChange(value);
                  }}
                  options={[
                    { value: "auto", label: tSplitter("exportFormatAuto", { ext: autoExt }) },
                    ...(Object.keys(SPLITTER_FORMATS) as SplitterFormat[]).map((value) => ({ value, label: <bdi dir="ltr">.{value}</bdi> })),
                  ]}
                />
              </div>
              <div className={styles.exportActions}>
                {exportAction("merged", tSplitter("exportMergedText"), mergedName, <FileTextOutlined aria-hidden />)}
                {autoZip && !zipFailed ? (
                  exportAction("zip", `${tSplitter("batchExport")} · ZIP`, `${zipName} · ${segmentName(0)} …`, <FileZipOutlined aria-hidden />)
                ) : (
                  <>
                    {exportAction(
                      "batch",
                      pending ? tSplitter("resumeExport", { count: pending.length }) : tSplitter(segments.length === 1 ? "downloadSegment" : "batchExport"),
                      segmentName(pending?.[0] ?? 0) + ((pending?.length ?? segments.length) > 1 ? " …" : ""),
                      <DownloadOutlined aria-hidden />
                    )}
                    {!autoZip && segments.length > 1 && exportAction("zip", tSplitter("zipAction"), zipName, <FileZipOutlined aria-hidden />)}
                  </>
                )}
              </div>
              {format !== "txt" && format !== "md" && <p className={styles.exportHint}>{tSplitter("structuredHint")}</p>}
            </>
          )}
        </div>
      </div>

      {zipFailed && (
        <Alert
          type="error"
          showIcon
          title={t("exportFailed", { fileName: zipName })}
          action={<Button size="small" disabled={busy} onClick={() => void handleExport("zip")}>{tSplitter("retryZip")}</Button>}
        />
      )}
      {grouped?.total === 1 && segments[0].length > 100 && (
        <Alert type="info" showIcon title={tSplitter("singleSentenceHint")} />
      )}
      {!hideResults && !autoHide && (fullPreview?.isTooLong ?? cardPreviews?.some((text, index) => text !== segments[index])) && (
        <Alert type="info" showIcon title={t("readOnlyModeTooltip")} />
      )}
      {hideResults ? (
        <Alert
          type="info"
          showIcon
          title={tSplitter("previewHiddenHint")}
          action={
            <Button size="small" type="text" onClick={onShow}>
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
            <Button size="small" type="text" onClick={() => setShowLarge(true)}>
              {tSplitter("showAnyway")}
            </Button>
          }
        />
      ) : viewMode === "full" ? (
        <div data-view="full" dir="auto" className={styles.fullText}>{fullPreview?.displayText}</div>
      ) : (
        <div data-view={viewMode} className={viewMode === "list" ? styles.segList : styles.segGrid}>
          {segments.map((text, index) => {
            const isCopied = copiedIndexes.has(index);
            return (
              <article key={index} className={`${styles.segCard} ${isCopied ? styles.segCardCopied : ""}`}>
                <header className={styles.segHead}>
                  <div className={styles.segMeta}>
                    <span className={styles.segIndex}>{`#${index + 1}`}</span>
                    <span className={styles.segLen}>
                      {text.length} {t("charLabel")}
                    </span>
                    {grouped && <span className={styles.segLen}>{tSplitter("sentenceCount", { count: grouped.counts[index] })}</span>}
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
                        disabled={busy}
                        loading={exporting === index}
                        onClick={() => void handleExport(index)}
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
                    {cardPreviews?.[index]}
                  </Paragraph>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}
