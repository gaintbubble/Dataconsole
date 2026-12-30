"use client";

import React, { useState, useRef, useEffect, useMemo, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  FolderOpen,
  Files,
  Trash2,
  CheckCircle2,
  AlertCircle,
  FileCode2,
  RefreshCw,
  Database,
  ArrowRight,
  X,
  Search,
  Check,
  LineChart,
  Download,
  Copy,
  Sparkles,
  Wand2,
} from "lucide-react";
import {
  type ParsedQcfData,
  type QcfSessionFilter,
  buildQcfOutputText,
  calculateRawStats,
  detectQcLevelFromLotNumber,
  getParamMeta,
  getQcfSessionCounts,
  matchMasterInstrument,
  mergeParsedQcfData,
  parseQcfFileText,
  runAutoCorrection,
} from "../qcEditorUtils";
import type {
  QcInstrument,
  QcLevel,
  QcParameterMaster,
  SavedQcFileMeta,
  SavedQcFileRecord,
} from "../qcTypes";

const SUPPORTED_EXTENSIONS = [".qcf", ".txt"] as const;

type QueueFilter = "all" | "imported" | "unimported";
type ImportLevelMode = "AUTO" | QcLevel;

interface SkippedItemInfo {
  fileName: string;
  folderName: string;
  reason: string;
}

interface WebkitFileSystemEntry {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  fullPath: string;
}

interface WebkitFileSystemFileEntry extends WebkitFileSystemEntry {
  file: (
    successCallback: (file: File) => void,
    errorCallback?: (error: DOMException) => void
  ) => void;
}

interface WebkitFileSystemDirectoryReader {
  readEntries: (
    successCallback: (entries: WebkitFileSystemEntry[]) => void,
    errorCallback?: (error: DOMException) => void
  ) => void;
}

interface WebkitFileSystemDirectoryEntry extends WebkitFileSystemEntry {
  createReader: () => WebkitFileSystemDirectoryReader;
}

function getExtension(fileName: string): string {
  const idx = fileName.lastIndexOf(".");
  return idx >= 0 ? fileName.slice(idx).toLowerCase() : "";
}

function isSupportedQcFile(fileName: string): boolean {
  const ext = getExtension(fileName);
  return SUPPORTED_EXTENSIONS.includes(ext as (typeof SUPPORTED_EXTENSIONS)[number]);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function extractFolderLabel(relativePath: string, fileName: string): string {
  const clean = relativePath.replace(/^\/+/, "");
  if (!clean || clean === fileName) return "Root";
  const lastSlash = clean.lastIndexOf("/");
  if (lastSlash <= 0) return "Root";
  return clean.slice(0, lastSlash);
}

function parseQcfTimestamp(rawDate: string): { runDate: string; runTime: string } {
  const clean = String(rawDate || "").trim();
  const match = clean.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s]+(\d{1,2}):(\d{1,2}))?/);
  if (match) {
    return {
      runDate: `${match[1]}-${match[2].padStart(2, "0")}-${match[3].padStart(2, "0")}`,
      runTime: `${(match[4] || "08").padStart(2, "0")}:${(match[5] || "00").padStart(2, "0")}`,
    };
  }
  const dt = new Date(clean);
  if (!Number.isNaN(dt.getTime())) {
    const iso = dt.toISOString();
    return { runDate: iso.slice(0, 10), runTime: iso.slice(11, 16) };
  }
  return { runDate: new Date().toISOString().slice(0, 10), runTime: "08:00" };
}

async function readAllDirectoryEntries(
  reader: WebkitFileSystemDirectoryReader
): Promise<WebkitFileSystemEntry[]> {
  const entries: WebkitFileSystemEntry[] = [];
  while (true) {
    const batch = await new Promise<WebkitFileSystemEntry[]>((resolve, reject) => {
      reader.readEntries(resolve, reject);
    });
    if (!batch || batch.length === 0) break;
    entries.push(...batch);
  }
  return entries;
}

async function collectFilesFromEntry(
  entry: WebkitFileSystemEntry
): Promise<Array<{ file: File; relativePath: string }>> {
  if (entry.isFile) {
    const fileEntry = entry as WebkitFileSystemFileEntry;
    const file = await new Promise<File>((resolve, reject) => {
      fileEntry.file(resolve, reject);
    });
    const relPath = entry.fullPath ? entry.fullPath.replace(/^\/+/, "") : file.name;
    return [{ file, relativePath: relPath }];
  }

  if (entry.isDirectory) {
    const dirEntry = entry as WebkitFileSystemDirectoryEntry;
    const reader = dirEntry.createReader();
    const children = await readAllDirectoryEntries(reader);
    const nested = await Promise.all(children.map((child) => collectFilesFromEntry(child)));
    return nested.flat();
  }

  return [];
}

export default function QcFileUploaderPage() {
  const router = useRouter();
  const filesInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  const [savedFiles, setSavedFiles] = useState<SavedQcFileMeta[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [skippedItems, setSkippedItems] = useState<SkippedItemInfo[]>([]);

  const [isLoadingList, setIsLoadingList] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const [isSavingFiles, setIsSavingFiles] = useState(false);
  const [savingLabel, setSavingLabel] = useState("");
  const [isImportingPortal, setIsImportingPortal] = useState(false);
  const [isGeneratingQcf, setIsGeneratingQcf] = useState(false);
  const [isAutoCorrecting, setIsAutoCorrecting] = useState(false);
  const [generatedQcfModal, setGeneratedQcfModal] = useState<{
    ids: string[];
    title: string;
    baseFilePrefix: string;
    suggestedFileName: string;
    analyzerId: string;
    lotNumber: string;
    sessionFilter: QcfSessionFilter;
    sessionCounts: { all: number; morning: number; evening: number };
    runsCount: number;
    parsedData: ParsedQcfData;
    code: string;
  } | null>(null);
  const [copiedGeneratedQcf, setCopiedGeneratedQcf] = useState(false);

  const [importLevel, setImportLevel] = useState<ImportLevelMode>("AUTO");
  const [queueFilter, setQueueFilter] = useState<QueueFilter>("all");
  const [instrumentFilter, setInstrumentFilter] = useState<string>("all");
  const [instruments, setInstruments] = useState<QcInstrument[]>([]);
  const [parameterMasters, setParameterMasters] = useState<QcParameterMaster[]>([]);
  const [queueSearch, setQueueSearch] = useState("");
  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
    showPortalLinks?: boolean;
  } | null>(null);

  // Set webkitdirectory attributes safely via ref so TypeScript JSX stays clean
  useEffect(() => {
    if (folderInputRef.current) {
      folderInputRef.current.setAttribute("webkitdirectory", "");
      folderInputRef.current.setAttribute("directory", "");
    }
  }, []);

  const loadSavedFiles = useCallback(async () => {
    setIsLoadingList(true);
    try {
      const [filesRes, qcRes] = await Promise.all([
        fetch("/api/quality-control/files", { cache: "no-store" }),
        fetch("/api/quality-control", { cache: "no-store" }),
      ]);
      if (!filesRes.ok) throw new Error("Failed to load saved QC files.");
      const data = await filesRes.json();
      setSavedFiles(Array.isArray(data.files) ? data.files : []);
      if (qcRes.ok) {
        const qcJson = await qcRes.json();
        setInstruments(Array.isArray(qcJson.instruments) ? qcJson.instruments : []);
        setParameterMasters(
          Array.isArray(qcJson.parameterMasters) ? qcJson.parameterMasters : []
        );
      }
    } catch (err) {
      console.error(err);
      setBanner({ type: "error", text: "Failed to load saved QC files." });
    } finally {
      setIsLoadingList(false);
    }
  }, []);

  useEffect(() => {
    let ignore = false;
    const init = async () => {
      await Promise.resolve();
      if (!ignore) await loadSavedFiles();
    };
    void init();
    const refresh = () => void loadSavedFiles();
    window.addEventListener("qc-data-updated", refresh);
    return () => {
      ignore = true;
      window.removeEventListener("qc-data-updated", refresh);
    };
  }, [loadSavedFiles]);

  // Parses collected files/folders and persists valid QCF/TXT files immediately to server storage
  const ingestAndSaveFiles = useCallback(
    async (collected: Array<{ file: File; relativePath: string }>) => {
      if (collected.length === 0) return;

      setIsSavingFiles(true);
      setBanner(null);
      setSavingLabel(`Reading ${collected.length} file(s)...`);

      const validPayloads: Array<Omit<SavedQcFileRecord, "id" | "uploadedAt">> = [];
      const localSkipped: SkippedItemInfo[] = [];

      try {
        for (let i = 0; i < collected.length; i++) {
          const { file, relativePath } = collected[i];
          const lowerName = file.name.toLowerCase();
          if (lowerName === ".ds_store" || lowerName === "thumbs.db" || lowerName === "desktop.ini") {
            continue;
          }

          const rel = relativePath || file.webkitRelativePath || file.name;
          const folderName = extractFolderLabel(rel, file.name);

          if (!isSupportedQcFile(file.name)) {
            localSkipped.push({
              fileName: file.name,
              folderName,
              reason: `Unsupported extension (${getExtension(file.name) || "none"})`,
            });
            continue;
          }

          setSavingLabel(`Parsing ${i + 1} / ${collected.length}: ${file.name}`);
          try {
            const rawText = await file.text();
            const parsed = parseQcfFileText(rawText);
            const runIds = Object.keys(parsed.samples).filter((rid) => Boolean(parsed.results[rid]));

            if (runIds.length === 0 || parsed.activeParamIds.length === 0) {
              localSkipped.push({
                fileName: file.name,
                folderName,
                reason: "No __QC_SAMPLE_TBL_DATA__ runs found",
              });
              continue;
            }

            const dates = runIds
              .map((rid) => parseQcfTimestamp(parsed.samples[rid].date).runDate)
              .sort();

            validPayloads.push({
              fileName: file.name,
              relativePath: rel,
              folderName,
              size: file.size,
              analyzerId: parsed.metadata.id || "SYSMEX-QC",
              lotNumber: parsed.metadata.lot || "",
              version: parsed.metadata.version || "",
              runsCount: runIds.length,
              paramsCount: parsed.activeParamIds.length,
              minDate: dates[0] || "",
              maxDate: dates[dates.length - 1] || "",
              rawText,
            });
          } catch (parseErr) {
            localSkipped.push({
              fileName: file.name,
              folderName,
              reason: parseErr instanceof Error ? parseErr.message : "Parse error",
            });
          }
        }

        setSkippedItems(localSkipped);

        if (validPayloads.length === 0) {
          setBanner({
            type: "error",
            text: `No valid Sysmex .qcf / .txt QC files found (${localSkipped.length} skipped).`,
          });
          return;
        }

        setSavingLabel(`Saving ${validPayloads.length} QC file(s) permanently...`);
        const res = await fetch("/api/quality-control/files", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "save_files",
            files: validPayloads,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Failed to save uploaded QC files.");
        }

        setSavedFiles(Array.isArray(data.files) ? data.files : []);
        if (Array.isArray(data.savedIds)) {
          setSelectedIds((prev) => {
            const next = new Set(prev);
            (data.savedIds as string[]).forEach((id) => next.add(id));
            return next;
          });
        }

        setBanner({
          type: "success",
          text:
            (data.message || `Saved ${validPayloads.length} QC file(s).`) +
            (localSkipped.length > 0 ? ` (${localSkipped.length} non-QCF/empty file(s) skipped)` : ""),
        });
      } catch (err: unknown) {
        setBanner({
          type: "error",
          text: err instanceof Error ? err.message : "Failed to save uploaded files.",
        });
      } finally {
        setIsSavingFiles(false);
        setSavingLabel("");
      }
    },
    []
  );

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const collected = Array.from(fileList).map((file) => ({
      file,
      relativePath: file.webkitRelativePath || file.name,
    }));
    void ingestAndSaveFiles(collected);
    e.target.value = "";
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    const items = e.dataTransfer.items;
    if (items && items.length > 0) {
      setIsSavingFiles(true);
      setSavingLabel("Scanning dropped folders...");
      try {
        const entryGetters: WebkitFileSystemEntry[] = [];
        for (let i = 0; i < items.length; i++) {
          const item = items[i] as DataTransferItem & {
            webkitGetAsEntry?: () => WebkitFileSystemEntry | null;
          };
          const fsEntry = item.webkitGetAsEntry?.();
          if (fsEntry) entryGetters.push(fsEntry);
        }

        if (entryGetters.length > 0) {
          const nested = await Promise.all(entryGetters.map((ent) => collectFilesFromEntry(ent)));
          await ingestAndSaveFiles(nested.flat());
          return;
        }
      } catch (err) {
        console.error("Folder drag-drop scan error:", err);
        setIsSavingFiles(false);
        setSavingLabel("");
      }
    }

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const fallback = Array.from(e.dataTransfer.files).map((file) => ({
        file,
        relativePath: file.webkitRelativePath || file.name,
      }));
      await ingestAndSaveFiles(fallback);
    }
  };

  const handleDeleteSavedFile = async (fileMeta: SavedQcFileMeta) => {
    if (!confirm(`Remove saved file "${fileMeta.fileName}"?`)) return;
    try {
      const res = await fetch("/api/quality-control/files", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete_files", ids: [fileMeta.id] }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Delete failed");
      setSavedFiles(Array.isArray(data.files) ? data.files : []);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(fileMeta.id);
        return next;
      });
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to remove saved file.",
      });
    }
  };

  const handleClearAllSaved = async () => {
    if (!confirm("Delete all saved QC files from the QC File Uploader storage?")) return;
    try {
      const res = await fetch("/api/quality-control/files", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "clear_all" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Clear failed");
      setSavedFiles([]);
      setSelectedIds(new Set());
      setSkippedItems([]);
      setBanner({ type: "success", text: data.message || "Cleared saved QC files." });
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to clear saved files.",
      });
    }
  };

  const handleDownloadSavedFile = async (fileMeta: SavedQcFileMeta) => {
    try {
      const res = await fetch("/api/quality-control/files", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "get_contents", ids: [fileMeta.id] }),
      });
      const data = await res.json();
      const record = (data.files as SavedQcFileRecord[] | undefined)?.[0];
      if (!res.ok || !record) throw new Error("Saved file content not found.");

      const blob = new Blob([record.rawText], { type: "text/plain" });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = record.fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to download file.",
      });
    }
  };

  const openFilesInQcEditor = (ids: string[]) => {
    if (ids.length === 0) {
      setBanner({ type: "error", text: "Select at least one saved QC file to open in QC Editor." });
      return;
    }
    router.push(`/quality-control/qc-editor?fileIds=${encodeURIComponent(ids.join(","))}`);
  };

  const handleGenerateQcfForIds = async (ids: string[]) => {
    if (ids.length === 0) {
      setBanner({ type: "error", text: "Select at least one saved QC file to generate QCF code." });
      return;
    }

    setIsGeneratingQcf(true);
    setCopiedGeneratedQcf(false);
    try {
      const res = await fetch("/api/quality-control/files", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "get_contents", ids }),
      });
      const data = await res.json();
      const records = Array.isArray(data.files) ? (data.files as SavedQcFileRecord[]) : [];
      if (!res.ok || records.length === 0) {
        throw new Error(data.error || "Saved QC file content not found.");
      }

      const parsedList = records.map((r) => parseQcfFileText(r.rawText));
      const merged = mergeParsedQcfData(parsedList);
      const sessionCounts = getQcfSessionCounts(merged.samples);
      const initialSession: QcfSessionFilter = "all";
      const output = buildQcfOutputText({
        originalLines: merged.originalLines,
        samples: merged.samples,
        results: merged.results,
        sessionFilter: initialSession,
      });

      const baseName = records[0].fileName.replace(/\.[^.]+$/, "");
      const baseFilePrefix =
        records.length === 1
          ? baseName
          : `merged_qc_${records.length}files_${new Date().toISOString().slice(0, 10)}`;

      setGeneratedQcfModal({
        ids,
        title:
          records.length === 1
            ? records[0].fileName
            : `${records.length} files merged (${Object.keys(merged.samples).length} runs)`,
        baseFilePrefix,
        suggestedFileName: `${baseFilePrefix}.qcf`,
        analyzerId: merged.metadata.id || records[0].analyzerId || "—",
        lotNumber: merged.metadata.lot || records[0].lotNumber || "—",
        sessionFilter: initialSession,
        sessionCounts,
        runsCount: sessionCounts.all,
        parsedData: merged,
        code: output,
      });
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to generate QCF code.",
      });
    } finally {
      setIsGeneratingQcf(false);
    }
  };

  const handleAutoCorrectForIds = async (ids: string[]) => {
    if (ids.length === 0) {
      setBanner({ type: "error", text: "Select at least one saved QC file to auto-correct." });
      return;
    }

    setIsAutoCorrecting(true);
    setBanner(null);

    try {
      const contentRes = await fetch("/api/quality-control/files", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "get_contents", ids }),
      });
      const contentJson = await contentRes.json();
      if (!contentRes.ok || !Array.isArray(contentJson.files)) {
        throw new Error(contentJson.error || "Failed to load saved QC file contents.");
      }

      const records = contentJson.files as SavedQcFileRecord[];
      if (records.length === 0) {
        throw new Error("Selected QC file(s) were not found.");
      }

      let totalAddedAm = 0;
      let totalAddedPm = 0;
      let totalAdjusted = 0;
      let totalParamsCorrected = 0;
      let totalMasterUsed = 0;

      for (const rec of records) {
        const parsed = parseQcfFileText(rec.rawText);
        const summary = runAutoCorrection({
          qcfData: parsed,
          parameterMasters,
          instruments,
        });

        const updatedText = buildQcfOutputText({
          originalLines: parsed.originalLines,
          samples: summary.updatedSamples,
          results: summary.updatedResults,
        });

        const runIds = Object.keys(summary.updatedSamples).filter((rid) =>
          Boolean(summary.updatedResults[rid])
        );
        const dates = runIds
          .map((rid) => String(summary.updatedSamples[rid].date || "").slice(0, 10))
          .filter(Boolean)
          .sort();
        const sizeBytes = new TextEncoder().encode(updatedText).length;

        const saveRes = await fetch("/api/quality-control/files", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "update_saved_file",
            id: rec.id,
            rawText: updatedText,
            size: sizeBytes,
            analyzerId: parsed.metadata.id || rec.analyzerId || "SYSMEX-QC",
            lotNumber: parsed.metadata.lot || rec.lotNumber || "",
            version: parsed.metadata.version || rec.version || "",
            runsCount: runIds.length,
            paramsCount: parsed.activeParamIds.length,
            minDate: dates[0] || rec.minDate || "",
            maxDate: dates[dates.length - 1] || rec.maxDate || "",
          }),
        });
        const saveJson = await saveRes.json();
        if (!saveRes.ok) {
          throw new Error(saveJson.error || `Failed saving corrected file ${rec.fileName}.`);
        }

        totalAddedAm += summary.addedMorningCount;
        totalAddedPm += summary.addedEveningCount;
        totalAdjusted += summary.adjustedTimestampsCount;
        totalParamsCorrected += summary.correctedParamsCount;
        totalMasterUsed += summary.usedMasterCount;
      }

      await loadSavedFiles();
      window.dispatchEvent(new Event("qc-data-updated"));
      setBanner({
        type: "success",
        text: `Auto-corrected ${records.length} file(s): ${totalParamsCorrected} param-sets (${totalMasterUsed} master rules) | +${totalAddedAm} AM, +${totalAddedPm} PM runs | ${totalAdjusted} timestamps shifted into AM 06–07 & PM 16–17.`,
      });
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Auto correction failed.",
      });
    } finally {
      setIsAutoCorrecting(false);
    }
  };

  const handleChangeModalSession = (nextSession: QcfSessionFilter) => {
    setCopiedGeneratedQcf(false);
    setGeneratedQcfModal((prev) => {
      if (!prev) return prev;
      const code = buildQcfOutputText({
        originalLines: prev.parsedData.originalLines,
        samples: prev.parsedData.samples,
        results: prev.parsedData.results,
        sessionFilter: nextSession,
      });
      const suffix = nextSession === "all" ? "" : `_${nextSession}`;
      const runsCount =
        nextSession === "all"
          ? prev.sessionCounts.all
          : nextSession === "morning"
          ? prev.sessionCounts.morning
          : prev.sessionCounts.evening;
      return {
        ...prev,
        sessionFilter: nextSession,
        runsCount,
        suggestedFileName: `${prev.baseFilePrefix}${suffix}.qcf`,
        code,
      };
    });
  };

  const handleDownloadGeneratedQcf = () => {
    if (!generatedQcfModal) return;
    const blob = new Blob([generatedQcfModal.code], { type: "text/plain" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = generatedQcfModal.suggestedFileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
  };

  const handleCopyGeneratedQcf = async () => {
    if (!generatedQcfModal) return;
    try {
      await navigator.clipboard.writeText(generatedQcfModal.code);
      setCopiedGeneratedQcf(true);
      setTimeout(() => setCopiedGeneratedQcf(false), 2000);
    } catch {
      setBanner({ type: "error", text: "Unable to copy QCF code to clipboard." });
    }
  };

  const handleImportSelectedToIqc = async () => {
    const idsToImport = Array.from(selectedIds).filter((id) =>
      savedFiles.some((f) => f.id === id)
    );
    if (idsToImport.length === 0) {
      setBanner({ type: "error", text: "Select at least one saved QC file to sync to IQC Portal." });
      return;
    }

    setIsImportingPortal(true);
    setBanner(null);

    try {
      const contentRes = await fetch("/api/quality-control/files", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "get_contents", ids: idsToImport }),
      });
      const contentJson = await contentRes.json();
      if (!contentRes.ok || !Array.isArray(contentJson.files)) {
        throw new Error(contentJson.error || "Failed to read saved QC file contents.");
      }

      const records = contentJson.files as SavedQcFileRecord[];
      const groupMap = new Map<
        string,
        {
          instrumentCode: string;
          instrumentName: string;
          department: string;
          serviceGroup: string;
          lotNumber: string;
          parameterName: string;
          unit: string;
          level: QcLevel;
          targetMean: number;
          targetSd: number;
          rawValuesForFallback: number[];
          runs: Array<{ runDate: string; runTime: string; value: number; comment: string }>;
        }
      >();

      for (const rec of records) {
        const qcf: ParsedQcfData = parseQcfFileText(rec.rawText);
        const instrumentCode = (qcf.metadata.id || rec.analyzerId || "SYSMEX-QC").trim();
        const lotNumber = (qcf.metadata.lot || rec.lotNumber || `LOT-${rec.fileName}`).trim();
        const resolvedLevel: QcLevel =
          importLevel === "AUTO" ? detectQcLevelFromLotNumber(lotNumber, "L1") : importLevel;

        for (const pid of qcf.activeParamIds) {
          const meta = getParamMeta(pid);
          const groupKey = `${instrumentCode}||${lotNumber}||${meta.name}||${resolvedLevel}`;

          if (!groupMap.has(groupKey)) {
            const ft = qcf.fileTargets[pid];
            const scaledMean = ft ? ft.target / meta.factor : 0;
            const scaledSd = ft && ft.limit > 0 ? ft.limit / meta.factor / 2 : 0;
            groupMap.set(groupKey, {
              instrumentCode,
              instrumentName: instrumentCode,
              department: "Haematology",
              serviceGroup: "HAEMATOLOGY",
              lotNumber,
              parameterName: meta.name,
              unit: meta.name.includes("%") ? "%" : "idx",
              level: resolvedLevel,
              targetMean: scaledMean,
              targetSd: scaledSd,
              rawValuesForFallback: [],
              runs: [],
            });
          }

          const bucket = groupMap.get(groupKey)!;
          Object.entries(qcf.samples).forEach(([runId, sample]) => {
            const cell = qcf.results[runId]?.[pid];
            if (!cell) return;
            const scaledValue = Number((cell.raw / meta.factor).toFixed(meta.decimals));
            const { runDate, runTime } = parseQcfTimestamp(sample.date);
            bucket.rawValuesForFallback.push(scaledValue);
            bucket.runs.push({
              runDate,
              runTime,
              value: scaledValue,
              comment: `QCF Upload (${rec.fileName}, Run #${runId})`,
            });
          });
        }
      }

      const payloadGroups = Array.from(groupMap.values()).map((g) => {
        let finalMean = g.targetMean;
        let finalSd = g.targetSd;
        if (finalMean <= 0 || finalSd <= 0) {
          const stats = calculateRawStats(g.rawValuesForFallback);
          if (finalMean <= 0) finalMean = stats.mean || 1;
          if (finalSd <= 0) finalSd = stats.sd > 0 ? stats.sd : Math.max(finalMean * 0.02, 0.01);
        }
        return {
          instrumentCode: g.instrumentCode,
          instrumentName: g.instrumentName,
          department: g.department,
          serviceGroup: g.serviceGroup,
          lotNumber: g.lotNumber,
          parameterName: g.parameterName,
          unit: g.unit,
          level: g.level,
          targetMean: finalMean,
          targetSd: finalSd,
          runs: g.runs,
        };
      });

      const res = await fetch("/api/quality-control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "import_qcf_runs",
          groups: payloadGroups,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to import runs to IQC Portal.");

      const markRes = await fetch("/api/quality-control/files", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "mark_imported", ids: idsToImport }),
      });
      if (markRes.ok) {
        const markJson = await markRes.json();
        if (Array.isArray(markJson.files)) setSavedFiles(markJson.files);
      }

      window.dispatchEvent(new Event("qc-data-updated"));
      setBanner({
        type: "success",
        text:
          json.message ||
          `Imported ${json.addedRunsCount ?? 0} QC run(s) from ${records.length} saved file(s).`,
        showPortalLinks: true,
      });
    } catch (err: unknown) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed importing files into IQC Portal.",
      });
    } finally {
      setIsImportingPortal(false);
    }
  };

  const summary = useMemo(() => {
    let totalRuns = 0;
    let selectedRuns = 0;
    let importedCount = 0;
    let unimportedCount = 0;
    const folders = new Set<string>();
    const analyzers = new Set<string>();
    const lots = new Set<string>();
    const dates: string[] = [];

    savedFiles.forEach((f) => {
      if (f.folderName && f.folderName !== "Root") folders.add(f.folderName);
      if (f.analyzerId) analyzers.add(f.analyzerId);
      if (f.lotNumber) lots.add(f.lotNumber);
      if (f.minDate) dates.push(f.minDate);
      if (f.maxDate) dates.push(f.maxDate);
      totalRuns += f.runsCount;
      if (f.importedToIqc) importedCount++;
      else unimportedCount++;
      if (selectedIds.has(f.id)) selectedRuns += f.runsCount;
    });

    const sortedDates = [...dates].sort();
    return {
      totalFiles: savedFiles.length,
      importedCount,
      unimportedCount,
      totalRuns,
      selectedCount: selectedIds.size,
      selectedRuns,
      foldersCount: folders.size,
      analyzersCount: analyzers.size,
      lotsCount: lots.size,
      dateSpan:
        sortedDates.length > 0
          ? sortedDates[0] === sortedDates[sortedDates.length - 1]
            ? sortedDates[0]
            : `${sortedDates[0]} to ${sortedDates[sortedDates.length - 1]}`
          : "",
    };
  }, [savedFiles, selectedIds]);

  const instrumentFilterOptions = useMemo(() => {
    const opts: Array<{ value: string; label: string }> = [];
    const seen = new Set<string>();
    for (const inst of instruments) {
      if (!inst.enabled) continue;
      opts.push({ value: `inst:${inst.id}`, label: `${inst.name} (${inst.code})` });
      seen.add(inst.code.trim().toLowerCase());
    }
    for (const f of savedFiles) {
      if (!f.analyzerId) continue;
      const matched = matchMasterInstrument(f.analyzerId, instruments);
      if (!matched && !seen.has(f.analyzerId.trim().toLowerCase())) {
        seen.add(f.analyzerId.trim().toLowerCase());
        opts.push({ value: `code:${f.analyzerId}`, label: f.analyzerId });
      }
    }
    return opts;
  }, [instruments, savedFiles]);

  const filteredFiles = useMemo(() => {
    const q = queueSearch.trim().toLowerCase();
    return savedFiles.filter((item) => {
      if (queueFilter === "imported" && !item.importedToIqc) return false;
      if (queueFilter === "unimported" && item.importedToIqc) return false;
      if (instrumentFilter !== "all") {
        if (instrumentFilter.startsWith("inst:")) {
          const targetId = instrumentFilter.slice(5);
          const matched = matchMasterInstrument(item.analyzerId, instruments);
          if (!matched || matched.id !== targetId) return false;
        } else if (instrumentFilter.startsWith("code:")) {
          if (item.analyzerId !== instrumentFilter.slice(5)) return false;
        }
      }
      if (!q) return true;
      const matched = matchMasterInstrument(item.analyzerId, instruments);
      const lvl = detectQcLevelFromLotNumber(item.lotNumber, "L1");
      const lvlSearch =
        lvl === "L1" ? "l1 level 1" : lvl === "L2" ? "l2 level 2" : "l3 level 3";
      return (
        item.fileName.toLowerCase().includes(q) ||
        item.folderName.toLowerCase().includes(q) ||
        item.analyzerId.toLowerCase().includes(q) ||
        (matched?.name.toLowerCase().includes(q) ?? false) ||
        item.lotNumber.toLowerCase().includes(q) ||
        lvlSearch.includes(q)
      );
    });
  }, [savedFiles, queueFilter, instrumentFilter, instruments, queueSearch]);

  const toggleSelectFile = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllFiltered = (checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      filteredFiles.forEach((f) => {
        if (checked) next.add(f.id);
        else next.delete(f.id);
      });
      return next;
    });
  };

  const selectedIdArray = Array.from(selectedIds).filter((id) =>
    savedFiles.some((f) => f.id === id)
  );

  return (
    <div className="p-2.5 sm:p-4 flex flex-col gap-2.5 h-full overflow-y-auto no-scrollbar bg-slate-50/70">
      {/* Hidden Multi-File & Folder Inputs */}
      <input
        ref={filesInputRef}
        type="file"
        multiple
        accept=".qcf,.txt"
        onChange={handleInputChange}
        className="hidden"
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        accept=".qcf,.txt"
        onChange={handleInputChange}
        className="hidden"
      />

      {/* SINGLE-ROW UNIFIED HEADER TOOLBAR */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs px-2.5 py-1.5 min-h-[40px] flex items-center justify-between gap-1.5 flex-nowrap overflow-x-auto no-scrollbar shrink-0">
        {/* Left: Files, Folder, Clear & Filters */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => filesInputRef.current?.click()}
            disabled={isSavingFiles || isImportingPortal}
            title="Select multiple QC files (.qcf / .txt)"
            aria-label="Files"
            className="inline-flex items-center justify-center h-7 w-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-violet-700 border border-slate-300 transition-colors disabled:opacity-50 cursor-pointer shrink-0"
          >
            <Files className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => folderInputRef.current?.click()}
            disabled={isSavingFiles || isImportingPortal}
            title="Select folder containing QC files"
            aria-label="Folder"
            className="inline-flex items-center justify-center h-7 w-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-amber-600 border border-slate-300 transition-colors disabled:opacity-50 cursor-pointer shrink-0"
          >
            <FolderOpen className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={handleClearAllSaved}
            disabled={savedFiles.length === 0 || isSavingFiles || isImportingPortal}
            title="Clear all saved QC files"
            aria-label="Clear Saved"
            className="inline-flex items-center justify-center h-7 w-7 rounded-lg bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 transition-colors disabled:opacity-40 cursor-pointer shrink-0"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>

          <div className="h-4 w-px bg-slate-200 mx-0.5 shrink-0" />

          <div className="h-7 flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-[10px] font-bold shrink-0">
            {(
              [
                { id: "all", label: `All (${savedFiles.length})` },
                { id: "unimported", label: `Saved (${summary.unimportedCount})` },
                { id: "imported", label: `Synced (${summary.importedCount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setQueueFilter(tab.id)}
                className={`px-2 py-0.5 rounded transition-colors cursor-pointer whitespace-nowrap ${
                  queueFilter === tab.id
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <select
            value={instrumentFilter}
            onChange={(e) => setInstrumentFilter(e.target.value)}
            title="Filter by Instrument"
            className="h-7 px-2 text-[10px] font-semibold bg-slate-50 border border-slate-200 rounded-lg text-slate-700 max-w-[150px] shrink-0"
          >
            <option value="all">Instruments ({instrumentFilterOptions.length})</option>
            {instrumentFilterOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <div className="h-7 flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg px-2 w-36 sm:w-44 shrink-0">
            <Search className="h-3 w-3 text-slate-400 shrink-0" />
            <input
              type="text"
              value={queueSearch}
              onChange={(e) => setQueueSearch(e.target.value)}
              placeholder="Search file, ID, lot..."
              className="bg-transparent border-none outline-none text-[10px] w-full text-slate-700 placeholder-slate-400"
            />
          </div>
        </div>

        {/* Right: Level & Uniform Icon Action Buttons */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="h-7 flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg px-1.5 shrink-0">
            <span className="text-[10px] font-bold text-slate-600">Level</span>
            {(["AUTO", "L1", "L2", "L3"] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setImportLevel(lvl)}
                title={
                  lvl === "AUTO"
                    ? "Auto-detect Level 1 / 2 / 3 from ending digit of Lot No"
                    : `Force ${lvl}`
                }
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold transition-colors border cursor-pointer whitespace-nowrap ${
                  importLevel === lvl
                    ? "bg-violet-600 text-white border-violet-600"
                    : "bg-white text-slate-600 border-slate-300 hover:bg-slate-100"
                }`}
              >
                {lvl === "AUTO" ? "Auto" : lvl}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => openFilesInQcEditor(selectedIdArray)}
            disabled={selectedIdArray.length === 0 || isSavingFiles || isImportingPortal}
            title={
              selectedIdArray.length > 1
                ? `Merge & Open ${selectedIdArray.length} files in QC Editor`
                : "Open selected file in QC Editor"
            }
            aria-label="Open in QC Editor"
            className="inline-flex items-center justify-center h-7 w-7 rounded-lg bg-violet-600 hover:bg-violet-700 text-white shadow-2xs transition-colors disabled:opacity-50 cursor-pointer shrink-0"
          >
            <FileCode2 className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => void handleAutoCorrectForIds(selectedIdArray)}
            disabled={
              selectedIdArray.length === 0 ||
              isSavingFiles ||
              isImportingPortal ||
              isGeneratingQcf ||
              isAutoCorrecting
            }
            title="Auto-correct selected files (CV%/±SD limits + Morning 06–07 & Evening 16–17 runs)"
            aria-label="Auto Correct Files"
            className="inline-flex items-center justify-center h-7 w-7 rounded-lg bg-orange-500 hover:bg-orange-600 text-white shadow-2xs transition-colors disabled:opacity-50 cursor-pointer shrink-0"
          >
            {isAutoCorrecting ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Wand2 className="h-3.5 w-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => void handleGenerateQcfForIds(selectedIdArray)}
            disabled={
              selectedIdArray.length === 0 || isSavingFiles || isImportingPortal || isGeneratingQcf
            }
            title="Generate QCF code and .qcf file for selected files"
            aria-label="Generate QCF Code and File"
            className="inline-flex items-center justify-center h-7 w-7 rounded-lg bg-amber-600 hover:bg-amber-700 text-white shadow-2xs transition-colors disabled:opacity-50 cursor-pointer shrink-0"
          >
            {isGeneratingQcf ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={handleImportSelectedToIqc}
            disabled={selectedIdArray.length === 0 || isSavingFiles || isImportingPortal}
            title={
              isImportingPortal
                ? "Importing to IQC Portal..."
                : `Import ${summary.selectedRuns.toLocaleString()} selected run(s) to IQC Portal`
            }
            aria-label="Import to IQC Portal"
            className="inline-flex items-center justify-center h-7 w-7 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs transition-colors disabled:opacity-50 cursor-pointer shrink-0"
          >
            {isImportingPortal ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Database className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* SAVING PROGRESS / BANNERS */}
      {isSavingFiles && (
        <div className="bg-violet-50 border border-violet-200 text-violet-900 rounded-xl px-3 py-2 text-xs font-bold flex items-center gap-2 shrink-0">
          <RefreshCw className="h-4 w-4 animate-spin text-violet-600 shrink-0" />
          <span>{savingLabel || "Saving QC files..."}</span>
        </div>
      )}

      {banner && (
        <div
          className={`rounded-xl border px-3 py-2 text-xs font-semibold flex flex-col gap-1.5 shrink-0 ${
            banner.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              {banner.type === "success" ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
              )}
              <span>{banner.text}</span>
            </span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="text-slate-500 hover:text-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {banner.showPortalLinks && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-emerald-200/70">
              <span className="text-[10px] font-bold text-emerald-800 mr-1">Go to IQC View:</span>
              {[
                { label: "QC Dashboard", href: "/quality-control" },
                { label: "Levey-Jennings", href: "/quality-control/levey-jennings" },
                { label: "Westgard Alerts", href: "/quality-control/alerts" },
                { label: "Analyzers & Lots", href: "/quality-control/masters" },
              ].map((linkItem) => (
                <Link
                  key={linkItem.href}
                  href={linkItem.href}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white hover:bg-emerald-100 border border-emerald-200 text-[10px] font-bold text-emerald-800"
                >
                  <span>{linkItem.label}</span>
                  <ArrowRight className="h-2.5 w-2.5" />
                </Link>
              ))}
            </div>
          )}
        </div>
      )}

      {skippedItems.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-3 py-2 text-[11px] flex items-center justify-between gap-2 shrink-0">
          <div className="truncate">
            <strong className="font-extrabold">Skipped {skippedItems.length} file(s): </strong>
            <span className="text-amber-800">
              {skippedItems
                .slice(0, 4)
                .map((s) => `${s.fileName} (${s.reason})`)
                .join(", ")}
              {skippedItems.length > 4 ? ` +${skippedItems.length - 4} more` : ""}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setSkippedItems([])}
            className="text-amber-700 hover:text-amber-950 shrink-0"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* PERSISTENT SAVED QC FILES TABLE (also supports file/folder drop) */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!isDragging) setIsDragging(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragging(false);
        }}
        onDrop={(e) => {
          void handleDrop(e);
        }}
        className={`bg-white rounded-xl border shadow-2xs flex flex-col flex-1 min-h-[260px] overflow-hidden transition-colors ${
          isDragging ? "border-violet-500 ring-2 ring-violet-300/60" : "border-slate-200"
        }`}
      >

        {isLoadingList ? (
          <div className="flex-1 flex items-center justify-center p-8 text-xs text-slate-500 gap-2">
            <RefreshCw className="h-4 w-4 animate-spin text-violet-600" />
            <span>Loading saved QC files...</span>
          </div>
        ) : savedFiles.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-400">
            <LineChart className="h-9 w-9 text-slate-300 mb-2" />
            <p className="text-xs font-bold text-slate-600">No QC files saved yet</p>
            <p className="text-[10.5px] text-slate-400 mt-1 max-w-sm">
              Select files or a folder of Sysmex <code>.qcf</code> / <code>.txt</code> files above —
              they will save here automatically and stay available across sessions.
            </p>
          </div>
        ) : (
          <div className="flex-1 overflow-auto thin-scrollbar">
            <table className="w-full text-left border-collapse text-[11px] whitespace-nowrap">
              <thead className="sticky top-0 z-10 bg-slate-100 text-slate-700 border-b border-slate-200 text-[10px] uppercase tracking-wider">
                <tr>
                  <th className="px-2 py-2 w-8 text-center">#</th>
                  <th className="px-2 py-2 w-9 text-center">
                    <input
                      type="checkbox"
                      checked={
                        filteredFiles.length > 0 &&
                        filteredFiles.every((f) => selectedIds.has(f.id))
                      }
                      onChange={(e) => toggleSelectAllFiltered(e.target.checked)}
                      className="accent-violet-600 h-3.5 w-3.5 cursor-pointer"
                      title="Select/deselect all visible files"
                    />
                  </th>
                  <th className="px-2.5 py-2 text-left">Actions</th>
                  <th className="px-2.5 py-2">File Name</th>
                  <th className="px-2.5 py-2">Analyzer ID</th>
                  <th className="px-2.5 py-2">Lot #</th>
                  <th className="px-2 py-2 w-16 text-center">Level</th>
                  <th className="px-2.5 py-2 w-16 text-right">Runs</th>
                  <th className="px-2.5 py-2 w-16 text-right">Params</th>
                  <th className="px-2.5 py-2">Date Span</th>
                  <th className="px-2.5 py-2">Storage Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredFiles.map((item, idx) => {
                  const detectedLevel = detectQcLevelFromLotNumber(item.lotNumber, "L1");
                  return (
                  <tr key={item.id} className="hover:bg-slate-50/90 transition-colors">
                    <td className="px-2 py-1.5 text-center text-slate-400 font-mono text-[10px]">
                      {idx + 1}
                    </td>
                    <td className="px-2 py-1.5 text-center">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(item.id)}
                        onChange={() => toggleSelectFile(item.id)}
                        className="accent-violet-600 h-3.5 w-3.5 cursor-pointer"
                      />
                    </td>
                    <td className="px-2.5 py-1.5 text-left whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openFilesInQcEditor([item.id])}
                          className="px-2 py-0.5 rounded bg-violet-50 hover:bg-violet-100 text-violet-700 border border-violet-200 text-[10px] font-bold transition-colors cursor-pointer"
                          title="Open in QC Editor"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleAutoCorrectForIds([item.id])}
                          disabled={isAutoCorrecting || isImportingPortal}
                          className="px-2 py-0.5 rounded bg-orange-50 hover:bg-orange-100 text-orange-800 border border-orange-200 text-[10px] font-bold transition-colors cursor-pointer disabled:opacity-50 inline-flex items-center gap-0.5"
                          title="Auto-correct CV%/±SD and ensure Morning (06–07) & Evening (16–17) runs"
                        >
                          <Wand2 className="h-2.5 w-2.5" />
                          Auto
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleGenerateQcfForIds([item.id])}
                          disabled={isGeneratingQcf}
                          className="px-2 py-0.5 rounded bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-bold transition-colors cursor-pointer disabled:opacity-50"
                          title="Generate QCF code & .qcf file"
                        >
                          QCF
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadSavedFile(item)}
                          className="p-1 text-slate-500 hover:text-sky-600 rounded transition-colors cursor-pointer"
                          title="Download saved .qcf file"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSavedFile(item)}
                          disabled={isImportingPortal}
                          className="p-1 text-slate-400 hover:text-rose-600 rounded transition-colors disabled:opacity-40 cursor-pointer"
                          title="Delete saved file"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                    <td className="px-2.5 py-1.5 font-semibold text-slate-800 whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <FileCode2 className="h-3.5 w-3.5 text-violet-600 shrink-0" />
                        <span title={item.relativePath || item.fileName}>{item.fileName}</span>
                        <span className="text-[9px] text-slate-400 font-normal">
                          {formatBytes(item.size)}
                        </span>
                      </div>
                    </td>
                    <td className="px-2.5 py-1.5 font-mono text-[10.5px] text-slate-700">
                      {(() => {
                        const matched = matchMasterInstrument(item.analyzerId, instruments);
                        return matched ? (
                          <span
                            title={`Matched by Serial/Code from ${item.analyzerId}`}
                            className="inline-flex items-center gap-1.5 font-sans"
                          >
                            <span className="font-bold text-slate-900">{matched.name}</span>
                            <span className="px-1.5 py-0 rounded bg-violet-50 text-violet-700 border border-violet-200 font-mono text-[9px] font-bold">
                              {matched.serialNo ? `SN: ${matched.serialNo}` : item.analyzerId}
                            </span>
                          </span>
                        ) : (
                          item.analyzerId || "—"
                        );
                      })()}
                    </td>
                    <td className="px-2.5 py-1.5 font-mono text-[10.5px] text-slate-700">
                      {item.lotNumber || "—"}
                    </td>
                    <td className="px-2 py-1.5 text-center">
                      <span
                        className={`inline-flex items-center px-1.5 py-0.5 rounded text-[9.5px] font-extrabold border ${
                          detectedLevel === "L1"
                            ? "bg-sky-50 text-sky-700 border-sky-200"
                            : detectedLevel === "L2"
                            ? "bg-amber-50 text-amber-800 border-amber-200"
                            : "bg-violet-50 text-violet-700 border-violet-200"
                        }`}
                      >
                        {detectedLevel === "L1"
                          ? "Level 1"
                          : detectedLevel === "L2"
                          ? "Level 2"
                          : "Level 3"}
                      </span>
                    </td>
                    <td className="px-2.5 py-1.5 text-right font-bold text-slate-800">
                      {item.runsCount}
                    </td>
                    <td className="px-2.5 py-1.5 text-right font-semibold text-slate-700">
                      {item.paramsCount}
                    </td>
                    <td className="px-2.5 py-1.5 text-[10px] text-slate-600 whitespace-nowrap">
                      {item.minDate
                        ? item.minDate === item.maxDate
                          ? item.minDate
                          : `${item.minDate} to ${item.maxDate}`
                        : "—"}
                    </td>
                    <td className="px-2.5 py-1.5 whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-violet-50 text-violet-700 border border-violet-200 text-[10px] font-bold">
                          <Check className="h-2.5 w-2.5" /> Saved
                        </span>
                        {item.importedToIqc && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                            Synced
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* GENERATED QCF CODE & FILE MODAL */}
      {generatedQcfModal && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setGeneratedQcfModal(null);
          }}
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
        >
          <div className="bg-white w-full max-w-3xl h-[82vh] rounded-xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0 flex items-center gap-2 flex-wrap">
                <span className="text-xs font-extrabold text-slate-900 truncate">
                  Generated QCF — {generatedQcfModal.title}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200 text-[10px] font-bold">
                  ID: {generatedQcfModal.analyzerId}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-violet-50 text-violet-700 border border-violet-200 text-[10px] font-bold">
                  Lot: {generatedQcfModal.lotNumber}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold">
                  Runs: {generatedQcfModal.runsCount}
                </span>

                <div className="flex items-center bg-slate-200/70 p-0.5 rounded-lg text-[10px] font-bold">
                  {(
                    [
                      { id: "all", label: `All (${generatedQcfModal.sessionCounts.all})` },
                      {
                        id: "morning",
                        label: `Morning (${generatedQcfModal.sessionCounts.morning})`,
                      },
                      {
                        id: "evening",
                        label: `Evening (${generatedQcfModal.sessionCounts.evening})`,
                      },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleChangeModalSession(opt.id)}
                      className={`px-2 py-0.5 rounded transition-colors cursor-pointer whitespace-nowrap ${
                        generatedQcfModal.sessionFilter === opt.id
                          ? "bg-white text-slate-900 shadow-2xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGeneratedQcfModal(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
                title="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 p-3 flex flex-col min-h-0">
              <textarea
                value={generatedQcfModal.code}
                onChange={(e) =>
                  setGeneratedQcfModal((prev) => (prev ? { ...prev, code: e.target.value } : prev))
                }
                className="flex-1 w-full font-mono text-[11px] text-slate-900 border border-slate-300 rounded-lg resize-none bg-slate-50 p-2.5 outline-none focus:border-violet-500 thin-scrollbar"
              />
            </div>

            <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 flex-wrap shrink-0">
              <button
                type="button"
                onClick={() => {
                  const ids = generatedQcfModal.ids;
                  setGeneratedQcfModal(null);
                  openFilesInQcEditor(ids);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-bold cursor-pointer"
              >
                <FileCode2 className="h-3.5 w-3.5" />
                <span>Open in QC Editor</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyGeneratedQcf()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-[11px] font-bold cursor-pointer"
                >
                  {copiedGeneratedQcf ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copiedGeneratedQcf ? "Copied" : "Copy Code"}</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadGeneratedQcf}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-bold cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download .qcf File</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
