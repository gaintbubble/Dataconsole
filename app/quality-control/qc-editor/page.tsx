"use client";

import React, { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import {
  FolderOpen,
  Play,
  Plus,
  LineChart,
  Save,
  X,
  CheckCircle2,
  AlertCircle,
  SlidersHorizontal,
  Sparkles,
  CalendarPlus,
  ShieldCheck,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Wand2,
} from "lucide-react";
import {
  type ParsedQcfData,
  QC_EDITOR_IMPORT_STORAGE_KEY,
  buildQcfOutputText,
  calculateRawStats,
  detectQcLevelFromLotNumber,
  getParamMeta,
  matchMasterInstrument,
  mergeParsedQcfData,
  parseQcfFileText,
  resolveParameterMaster,
  runAutoCorrection,
  runParameterSimulation,
} from "../qcEditorUtils";
import type {
  QcInstrument,
  QcParameterMaster,
  SavedQcFileRecord,
} from "../qcTypes";

export default function QcEditorPage() {
  const [qcfData, setQcfData] = useState<ParsedQcfData | null>(null);
  const [statusText, setStatusText] = useState("Waiting...");
  const [selectedPid, setSelectedPid] = useState<string>("");
  const [simCVMin, setSimCVMin] = useState("1.0");
  const [simCVMax, setSimCVMax] = useState("1.5");
  const [simSDLimit, setSimSDLimit] = useState("2.0");
  const [parameterMasters, setParameterMasters] = useState<QcParameterMaster[]>([]);
  const [instruments, setInstruments] = useState<QcInstrument[]>([]);

  const [newRunDate, setNewRunDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [newRunTime, setNewRunTime] = useState<string>("08:00");

  const [editedCells, setEditedCells] = useState<Set<string>>(new Set());
  const [editingCell, setEditingCell] = useState<{ runId: string; pid: number; draft: string } | null>(null);
  const [isEditorPanelOpen, setIsEditorPanelOpen] = useState(true);

  const [isChartModalOpen, setIsChartModalOpen] = useState(false);
  const [isSavingFile, setIsSavingFile] = useState(false);
  const [loadedFileMeta, setLoadedFileMeta] = useState<{
    ids: string[];
    fileName: string;
    relativePath: string;
    folderName: string;
  } | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Load saved files via ?fileIds=... (or fallback staged localStorage import) from QC File Uploader
  useEffect(() => {
    let ignore = false;
    const loadFromUploader = async () => {
      await Promise.resolve();
      if (ignore || typeof window === "undefined") return;

      const params = new URLSearchParams(window.location.search);
      const fileIdsParam = params.get("fileIds");
      if (fileIdsParam) {
        setStatusText("Loading saved files...");
        try {
          const res = await fetch(
            `/api/quality-control/files?ids=${encodeURIComponent(fileIdsParam)}`,
            { cache: "no-store" }
          );
          if (res.ok) {
            const json = await res.json();
            const records = Array.isArray(json.files) ? (json.files as SavedQcFileRecord[]) : [];
            if (!ignore && records.length > 0) {
              const parsedList = records.map((r) => parseQcfFileText(r.rawText));
              const merged = mergeParsedQcfData(parsedList);
              setQcfData(merged);
              setSelectedPid("");
              setEditedCells(new Set());
              setLoadedFileMeta({
                ids: records.map((r) => r.id),
                fileName:
                  records.length === 1
                    ? records[0].fileName
                    : `${records[0].fileName.replace(/\.[^.]+$/, "")}_merged.qcf`,
                relativePath: records.length === 1 ? records[0].relativePath : records[0].fileName,
                folderName: records.length === 1 ? records[0].folderName : "Root",
              });
              const label =
                records.length === 1
                  ? records[0].fileName
                  : `${records.length} files (${Object.keys(merged.samples).length} runs)`;
              setStatusText(label);
              return;
            }
          }
        } catch {
          if (!ignore) setStatusText("Failed to load");
        }
      }

      const raw = window.localStorage.getItem(QC_EDITOR_IMPORT_STORAGE_KEY);
      if (!raw) return;
      try {
        const parsedPayload = JSON.parse(raw) as { label?: string; data?: ParsedQcfData };
        if (!ignore && parsedPayload?.data) {
          setQcfData(parsedPayload.data);
          setSelectedPid("");
          setEditedCells(new Set());
          setStatusText(parsedPayload.label || "Uploaded Batch");
        }
      } catch {
        // ignore invalid staged payload
      } finally {
        window.localStorage.removeItem(QC_EDITOR_IMPORT_STORAGE_KEY);
      }
    };
    void loadFromUploader();
    return () => {
      ignore = true;
    };
  }, []);

  useEffect(() => {
    let ignore = false;
    const loadMasters = async () => {
      try {
        const res = await fetch("/api/quality-control", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (!ignore) {
          setParameterMasters(Array.isArray(data.parameterMasters) ? data.parameterMasters : []);
          setInstruments(Array.isArray(data.instruments) ? data.instruments : []);
        }
      } catch {
        // ignore master load errors
      }
    };
    void loadMasters();
    const refresh = () => void loadMasters();
    window.addEventListener("qc-data-updated", refresh);
    return () => {
      ignore = true;
      window.removeEventListener("qc-data-updated", refresh);
    };
  }, []);

  const activeMaster = useMemo(() => {
    if (!selectedPid) return undefined;
    const pidNum = parseInt(selectedPid, 10);
    if (Number.isNaN(pidNum)) return undefined;
    const meta = getParamMeta(pidNum);
    return resolveParameterMaster(meta.name, qcfData?.metadata.id, parameterMasters, instruments);
  }, [selectedPid, qcfData, parameterMasters, instruments]);

  const matchedMasterInstrument = useMemo(
    () => matchMasterInstrument(qcfData?.metadata.id, instruments),
    [qcfData, instruments]
  );

  const handleSelectSimulatorParam = (pidValue: string) => {
    setSelectedPid(pidValue);
    const pidNum = parseInt(pidValue, 10);
    if (Number.isNaN(pidNum)) return;
    const meta = getParamMeta(pidNum);
    const master = resolveParameterMaster(meta.name, qcfData?.metadata.id, parameterMasters, instruments);
    if (master) {
      setSimCVMin(String(master.cvMin));
      setSimCVMax(String(master.cvMax));
      setSimSDLimit(String(master.sdLimit));
    }
  };

  const showNotice = (type: "success" | "error", text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 5000);
  };

  // Calculated stats per parameter ID
  const paramStats = useMemo(() => {
    const statsMap: Record<number, { mean: number; sd: number; cv: number }> = {};
    if (!qcfData) return statsMap;

    qcfData.activeParamIds.forEach((pid) => {
      const values: number[] = [];
      Object.values(qcfData.results).forEach((runObj) => {
        if (runObj[pid]) values.push(runObj[pid].raw);
      });
      statsMap[pid] = calculateRawStats(values);
    });
    return statsMap;
  }, [qcfData]);

  // Current Mean & CV auto-detected for Simulator
  const currentParamSummary = useMemo(() => {
    if (!qcfData || !selectedPid) return { mean: "-", cv: "-" };
    const pid = parseInt(selectedPid, 10);
    if (Number.isNaN(pid) || !paramStats[pid]) return { mean: "-", cv: "-" };
    const meta = getParamMeta(pid);
    return {
      mean: (paramStats[pid].mean / meta.factor).toFixed(meta.decimals),
      cv: `${paramStats[pid].cv.toFixed(2)}%`,
    };
  }, [qcfData, selectedPid, paramStats]);

  // Sorted Run IDs (newest first in Pivot Table, matching HTML)
  const sortedRunIdsDesc = useMemo(() => {
    if (!qcfData) return [];
    return Object.keys(qcfData.samples)
      .filter((runId) => Boolean(qcfData.results[runId]))
      .sort(
        (a, b) =>
          new Date(qcfData.samples[b].date).getTime() -
          new Date(qcfData.samples[a].date).getTime()
      );
  }, [qcfData]);

  // Sorted Run IDs (chronological oldest first for L-J Charts)
  const sortedRunIdsAsc = useMemo(() => {
    if (!qcfData) return [];
    return Object.keys(qcfData.samples).sort(
      (a, b) =>
        new Date(qcfData.samples[a].date).getTime() -
        new Date(qcfData.samples[b].date).getTime()
    );
  }, [qcfData]);

  // --- Simulate Data Action ---
  const handleSimulateData = () => {
    if (!qcfData) {
      showNotice("error", "Please load a .qcf or .txt file first.");
      return;
    }
    const pid = parseInt(selectedPid, 10);
    const cvMin = parseFloat(simCVMin);
    const cvMax = parseFloat(simCVMax);
    const maxSD = parseFloat(simSDLimit) || 2.0;

    if (Number.isNaN(pid) || Number.isNaN(cvMin) || Number.isNaN(cvMax) || cvMin > cvMax) {
      showNotice("error", "Please select a parameter and enter valid Min/Max CV range.");
      return;
    }

    const hasValues = Object.values(qcfData.results).some((r) => Boolean(r[pid]));
    if (!hasValues) {
      showNotice("error", "No data found to calculate Mean.");
      return;
    }

    const sim = runParameterSimulation({
      pid,
      cvMin,
      cvMax,
      maxSD,
      samples: qcfData.samples,
      results: qcfData.results,
    });

    setQcfData((prev) => (prev ? { ...prev, results: sim.updatedResults } : prev));
    showNotice(
      "success",
      `Simulation Complete — Target CV: ${sim.targetCV.toFixed(2)}% | Achieved CV: ${sim.achievedCV.toFixed(
        2
      )}% | Limit: ±${maxSD} SD (Buffer: ±${(maxSD * 0.9).toFixed(2)} SD)`
    );
  };

  // --- Auto Correction (All Params CV/SD + Morning 06–07 & Evening 16–17) ---
  const handleAutoCorrection = () => {
    if (!qcfData) {
      showNotice("error", "Please open a .qcf or .txt file from QC File Uploader first.");
      return;
    }

    const parsedCvMin = parseFloat(simCVMin);
    const parsedCvMax = parseFloat(simCVMax);
    const parsedSd = parseFloat(simSDLimit);

    const summary = runAutoCorrection({
      qcfData,
      parameterMasters,
      instruments,
      fallbackCvMin: Number.isFinite(parsedCvMin) && parsedCvMin > 0 ? parsedCvMin : 0.8,
      fallbackCvMax:
        Number.isFinite(parsedCvMax) && parsedCvMax > 0
          ? parsedCvMax
          : Math.max(parsedCvMin || 0.8, 1.5),
      fallbackSdLimit: Number.isFinite(parsedSd) && parsedSd > 0 ? parsedSd : 2.0,
    });

    setQcfData((prev) =>
      prev
        ? {
            ...prev,
            samples: summary.updatedSamples,
            results: summary.updatedResults,
          }
        : prev
    );

    const changedKeys = new Set<string>();
    Object.keys(summary.updatedSamples).forEach((rid) => {
      qcfData.activeParamIds.forEach((pid) => {
        const beforeRaw = qcfData.results[rid]?.[pid]?.raw;
        const afterRaw = summary.updatedResults[rid]?.[pid]?.raw;
        if (beforeRaw !== afterRaw) changedKeys.add(`${rid}::${pid}`);
      });
    });
    setEditedCells(changedKeys);

    showNotice(
      "success",
      `Auto Correction done: ${summary.correctedParamsCount} params (${summary.usedMasterCount} master) | +${summary.addedMorningCount} AM, +${summary.addedEveningCount} PM | ${summary.adjustedTimestampsCount} times set (AM 06–07: ${summary.totalMorningRuns}, PM 16–17: ${summary.totalEveningRuns}).`
    );
  };

  // --- Add New Run Action ---
  const handleAddRun = () => {
    if (!qcfData) {
      showNotice("error", "Please load a .qcf or .txt file first.");
      return;
    }
    if (!newRunDate) {
      showNotice("error", "Please select a date.");
      return;
    }

    const existingIds = Object.keys(qcfData.samples)
      .map((id) => parseInt(id, 10))
      .filter((n) => !Number.isNaN(n));
    const newId = existingIds.length > 0 ? String(Math.max(...existingIds) + 1) : "10000";
    const timestamp = `${newRunDate} ${newRunTime}:00.000`;

    const instrId = qcfData.metadata.id || "XN-10^00000";
    const lIndex = qcfData.lotIndex || "00";
    const newLine = `${instrId}\t${lIndex}\t${newId}\t1\t1\t${timestamp}\t\t0`;

    // Calculate baseline means from file targets or existing positive raw values
    const means: Record<number, number> = {};
    qcfData.activeParamIds.forEach((pid) => {
      let meanVal = 0;
      if (qcfData.fileTargets[pid]) {
        meanVal = qcfData.fileTargets[pid].target;
      } else {
        const values: number[] = [];
        Object.values(qcfData.results).forEach((r) => {
          if (r[pid] && r[pid].raw > 0) values.push(r[pid].raw);
        });
        if (values.length > 0) {
          meanVal = values.reduce((a, b) => a + b, 0) / values.length;
        }
      }

      if (meanVal <= 0) {
        for (const rId of Object.keys(qcfData.results)) {
          if (qcfData.results[rId][pid] && qcfData.results[rId][pid].raw > 0) {
            meanVal = qcfData.results[rId][pid].raw;
            break;
          }
        }
      }

      means[pid] = meanVal > 0 ? meanVal : 100;
    });

    const newRunCells: Record<number, { raw: number; flag: string }> = {};
    qcfData.activeParamIds.forEach((pid) => {
      const meanVal = means[pid];
      const variance = Math.max(meanVal * 0.01, 1);
      const noise = (Math.random() - 0.5) * variance;
      let newVal = Math.round(meanVal + noise);
      if (newVal <= 0) newVal = Math.round(meanVal);
      newRunCells[pid] = { raw: newVal, flag: "1" };
    });

    setQcfData((prev) =>
      prev
        ? {
            ...prev,
            samples: {
              ...prev.samples,
              [newId]: { date: timestamp, fullLine: newLine },
            },
            results: {
              ...prev.results,
              [newId]: newRunCells,
            },
          }
        : prev
    );

    showNotice(
      "success",
      `New run added! Run ID: ${newId} | Date: ${timestamp} | Populated ${qcfData.activeParamIds.length} parameters.`
    );
  };

  // --- Inline Cell Commit ---
  const commitCellEdit = (runId: string, pid: number, rawInputText: string) => {
    setEditingCell(null);
    if (!qcfData) return;
    const val = parseFloat(rawInputText);
    if (Number.isNaN(val)) return;

    const meta = getParamMeta(pid);
    const nextRaw = Math.round(val * meta.factor);
    const currRaw = qcfData.results[runId]?.[pid]?.raw;
    if (currRaw === nextRaw) return;

    setQcfData((prev) => {
      if (!prev) return prev;
      const runMap = { ...(prev.results[runId] || {}) };
      const existingFlag = runMap[pid]?.flag || "1";
      runMap[pid] = { raw: nextRaw, flag: existingFlag };
      return {
        ...prev,
        results: {
          ...prev.results,
          [runId]: runMap,
        },
      };
    });

    setEditedCells((prev) => {
      const next = new Set(prev);
      next.add(`${runId}::${pid}`);
      return next;
    });
  };

  // --- Save Modifications Back to QC File Uploader ---
  const handleSaveToUploader = async () => {
    if (!qcfData) {
      showNotice("error", "Open a file from QC File Uploader first.");
      return;
    }

    setIsSavingFile(true);
    try {
      const updatedText = buildQcfOutputText({
        originalLines: qcfData.originalLines,
        samples: qcfData.samples,
        results: qcfData.results,
      });

      const runIds = Object.keys(qcfData.samples).filter((rid) => Boolean(qcfData.results[rid]));
      const dates = runIds
        .map((rid) => String(qcfData.samples[rid].date || "").slice(0, 10))
        .filter(Boolean)
        .sort();
      const sizeBytes = new TextEncoder().encode(updatedText).length;
      const analyzerId = qcfData.metadata.id || "SYSMEX-QC";
      const lotNumber = qcfData.metadata.lot || "";
      const version = qcfData.metadata.version || "";
      const minDate = dates[0] || "";
      const maxDate = dates[dates.length - 1] || "";

      if (loadedFileMeta && loadedFileMeta.ids.length === 1) {
        const res = await fetch("/api/quality-control/files", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "update_saved_file",
            id: loadedFileMeta.ids[0],
            rawText: updatedText,
            size: sizeBytes,
            analyzerId,
            lotNumber,
            version,
            runsCount: runIds.length,
            paramsCount: qcfData.activeParamIds.length,
            minDate,
            maxDate,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to update saved file.");
        setEditedCells(new Set());
        setStatusText(`Saved (${loadedFileMeta.fileName})`);
        showNotice("success", data.message || `Saved changes to ${loadedFileMeta.fileName} in QC File Uploader.`);
      } else {
        const targetFileName =
          loadedFileMeta?.fileName || `qc_${lotNumber || analyzerId || "edited"}.qcf`;
        const res = await fetch("/api/quality-control/files", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "save_files",
            files: [
              {
                fileName: targetFileName,
                relativePath: loadedFileMeta?.relativePath || targetFileName,
                folderName: loadedFileMeta?.folderName || "Root",
                size: sizeBytes,
                analyzerId,
                lotNumber,
                version,
                runsCount: runIds.length,
                paramsCount: qcfData.activeParamIds.length,
                minDate,
                maxDate,
                rawText: updatedText,
              },
            ],
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to save file.");
        if (Array.isArray(data.savedIds) && data.savedIds.length > 0) {
          setLoadedFileMeta({
            ids: [data.savedIds[0]],
            fileName: targetFileName,
            relativePath: loadedFileMeta?.relativePath || targetFileName,
            folderName: loadedFileMeta?.folderName || "Root",
          });
        }
        setEditedCells(new Set());
        setStatusText(`Saved (${targetFileName})`);
        showNotice("success", `Saved ${targetFileName} to QC File Uploader.`);
      }
    } catch (err) {
      showNotice("error", err instanceof Error ? err.message : "Failed saving modified file.");
    } finally {
      setIsSavingFile(false);
    }
  };

  return (
    <div className="flex flex-1 min-h-0 h-full overflow-hidden bg-slate-100">
      {/* LEFT QC EDITOR WORKBENCH SIDEBAR */}
      {isEditorPanelOpen ? (
        <aside className="w-[188px] xl:w-[196px] bg-slate-900 text-slate-100 border-r border-slate-800 flex flex-col shrink-0 shadow-lg overflow-hidden">
          {/* Top Panel Header */}
          <div className="px-2.5 py-2 bg-slate-950/90 border-b border-slate-800 flex items-center justify-between gap-1.5 shrink-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <div className="h-5 w-5 rounded bg-violet-600/20 border border-violet-500/40 flex items-center justify-center text-violet-300 shrink-0">
                <SlidersHorizontal className="h-3 w-3" />
              </div>
              <div className="min-w-0">
                <h2 className="text-[11px] font-black tracking-wide text-white leading-none truncate">
                  QC Editor
                </h2>
                <span className="text-[8.5px] font-medium text-slate-400 block truncate">
                  Sysmex QCF
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <span
                className={`inline-flex items-center gap-1 px-1 py-0.5 rounded-full text-[8px] font-bold border ${
                  qcfData
                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                    : "bg-slate-800 text-slate-400 border-slate-700"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    qcfData ? "bg-emerald-400" : "bg-slate-500"
                  }`}
                />
                {qcfData ? "Loaded" : "Idle"}
              </span>
              <button
                type="button"
                onClick={() => setIsEditorPanelOpen(false)}
                className="p-0.5 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                title="Collapse QC Editor controls"
              >
                <PanelLeftClose className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Control Cards */}
          <div className="flex-1 overflow-y-auto no-scrollbar p-1.5 space-y-1.5">
            {/* 1. Data Simulator Card */}
            <div className="rounded-md bg-slate-800/70 border border-slate-700/80 p-1.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 text-[8.5px] font-black uppercase tracking-wider text-sky-300">
                  <Sparkles className="h-2.5 w-2.5" />
                  1. Simulator
                </span>
                <span className="px-1 py-0 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 text-[7.5px] font-bold">
                  {activeMaster ? "Master Target" : "Auto-CV"}
                </span>
              </div>

              <select
                value={selectedPid}
                onChange={(e) => handleSelectSimulatorParam(e.target.value)}
                disabled={!qcfData}
                aria-label="Target Parameter"
                className="w-full px-1.5 py-1 rounded bg-slate-950/80 border border-slate-700 text-slate-100 text-[10px] font-bold outline-none focus:border-violet-400 disabled:opacity-50"
              >
                <option value="">Target Parameter...</option>
                {qcfData?.activeParamIds.map((pid) => (
                  <option key={pid} value={pid}>
                    {getParamMeta(pid).name}
                  </option>
                ))}
              </select>

              {/* Auto-detected Mean & Current CV Pill */}
              <div className="grid grid-cols-2 gap-1 bg-slate-950/70 border border-slate-700/70 rounded px-1.5 py-1">
                <div className="flex items-baseline justify-between gap-1">
                  <span className="text-[8px] uppercase font-bold text-slate-400">Mean</span>
                  <span className="font-mono font-black text-[11px] text-emerald-300 truncate">
                    {currentParamSummary.mean}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-1 border-l border-slate-800 pl-1.5">
                  <span className="text-[8px] uppercase font-bold text-slate-400">CV%</span>
                  <span className="font-mono font-black text-[11px] text-sky-300 truncate">
                    {currentParamSummary.cv}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1">
                <div className="space-y-0.5">
                  <label className="block text-[8px] font-semibold text-slate-300 truncate">CV Min</label>
                  <input
                    type="number"
                    step="0.1"
                    value={simCVMin}
                    onChange={(e) => setSimCVMin(e.target.value)}
                    placeholder="1.0"
                    className="w-full px-1.5 py-0.5 rounded bg-slate-950/80 border border-slate-700 text-slate-100 text-[10px] font-bold font-mono outline-none focus:border-violet-400"
                  />
                </div>
                <div className="space-y-0.5">
                  <label className="block text-[8px] font-semibold text-slate-300 truncate">CV Max</label>
                  <input
                    type="number"
                    step="0.1"
                    value={simCVMax}
                    onChange={(e) => setSimCVMax(e.target.value)}
                    placeholder="1.5"
                    className="w-full px-1.5 py-0.5 rounded bg-slate-950/80 border border-slate-700 text-slate-100 text-[10px] font-bold font-mono outline-none focus:border-violet-400"
                  />
                </div>
                <div className="space-y-0.5">
                  <label className="block text-[8px] font-semibold text-slate-300 truncate">± SD</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    value={simSDLimit}
                    onChange={(e) => setSimSDLimit(e.target.value)}
                    className="w-full px-1.5 py-0.5 rounded bg-slate-950/80 border border-slate-700 text-slate-100 text-[10px] font-bold font-mono outline-none focus:border-violet-400"
                  />
                </div>
              </div>

              <div className="rounded bg-amber-500/10 border border-amber-500/25 px-1.5 py-0.5 text-[8.5px] text-amber-200/90 flex items-center justify-between gap-1">
                <span className="inline-flex items-center gap-0.5 font-bold text-amber-300 truncate">
                  <ShieldCheck className="h-2.5 w-2.5 shrink-0" />
                  ±{((parseFloat(simSDLimit) || 2) * 0.9).toFixed(2)} SD buf
                </span>
                <span className="text-amber-200/80 shrink-0">≤2 trend</span>
              </div>

              <button
                type="button"
                onClick={handleSimulateData}
                className="w-full py-1 px-2 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10.5px] font-bold flex items-center justify-center gap-1 shadow-sm transition-colors cursor-pointer"
              >
                <Play className="h-3 w-3" />
                <span>Simulate Data</span>
              </button>
            </div>

            {/* 2. Auto Correction Card */}
            <div className="rounded-md bg-gradient-to-br from-amber-500/15 to-violet-500/15 border border-amber-400/40 p-1.5 space-y-1">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 text-[8.5px] font-black uppercase tracking-wider text-amber-300">
                  <Wand2 className="h-2.5 w-2.5" />
                  Auto Correction
                </span>
                <span className="px-1 py-0 rounded bg-amber-500/20 text-amber-200 border border-amber-400/30 text-[7px] font-bold">
                  1-Click
                </span>
              </div>
              <p className="text-[8px] text-slate-300 leading-tight">
                Auto-sets CV% &amp; ±SD for all params and ensures daily runs:{" "}
                <strong className="text-amber-200">AM 06–07</strong> &amp;{" "}
                <strong className="text-violet-200">PM 16–17</strong>.
              </p>
              <button
                type="button"
                onClick={handleAutoCorrection}
                disabled={!qcfData}
                className="w-full py-1 px-2 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 text-[10.5px] font-extrabold flex items-center justify-center gap-1 shadow-sm transition-colors cursor-pointer disabled:opacity-50"
              >
                <Wand2 className="h-3 w-3" />
                <span>Auto Correct File</span>
              </button>
            </div>

            {/* 3. Manage Runs Card */}
            <div className="rounded-md bg-slate-800/70 border border-slate-700/80 p-1.5 space-y-1">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 text-[8.5px] font-black uppercase tracking-wider text-blue-300">
                  <CalendarPlus className="h-2.5 w-2.5" />
                  2. Manage Runs
                </span>
                {qcfData && (
                  <span className="text-[8.5px] font-semibold text-slate-400">
                    {sortedRunIdsDesc.length} runs
                  </span>
                )}
              </div>

              <div className="grid grid-cols-12 gap-1">
                <input
                  type="date"
                  value={newRunDate}
                  onChange={(e) => setNewRunDate(e.target.value)}
                  className="col-span-7 min-w-0 px-1 py-0.5 rounded bg-slate-950/80 border border-slate-700 text-slate-100 text-[9.5px] font-bold outline-none focus:border-blue-400"
                />
                <input
                  type="time"
                  value={newRunTime}
                  onChange={(e) => setNewRunTime(e.target.value)}
                  className="col-span-5 min-w-0 px-1 py-0.5 rounded bg-slate-950/80 border border-slate-700 text-slate-100 text-[9.5px] font-bold outline-none focus:border-blue-400"
                />
              </div>

              <button
                type="button"
                onClick={handleAddRun}
                className="w-full py-1 px-2 rounded bg-blue-600 hover:bg-blue-500 text-white text-[10.5px] font-bold flex items-center justify-center gap-1 shadow-sm transition-colors cursor-pointer"
              >
                <Plus className="h-3 w-3" />
                <span>Add Run</span>
              </button>
            </div>
          </div>

          {/* Bottom Pinned Preview & Save Dock */}
          <div className="p-1.5 bg-slate-950/90 border-t border-slate-800 space-y-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (!qcfData || sortedRunIdsAsc.length === 0) {
                  showNotice("error", "Open a QCF file from QC File Uploader first.");
                  return;
                }
                setIsChartModalOpen(true);
              }}
              className="w-full py-1 px-2 rounded bg-violet-600 hover:bg-violet-500 text-white text-[10.5px] font-bold flex items-center justify-center gap-1 shadow-sm transition-colors cursor-pointer"
            >
              <LineChart className="h-3 w-3" />
              <span>Preview LJ Charts</span>
            </button>

            <button
              type="button"
              onClick={() => void handleSaveToUploader()}
              disabled={!qcfData || isSavingFile}
              className="w-full py-1.5 px-2 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10.5px] font-bold flex items-center justify-center gap-1 shadow-sm transition-colors cursor-pointer disabled:opacity-50"
            >
              {isSavingFile ? (
                <RefreshCw className="h-3 w-3 animate-spin" />
              ) : (
                <Save className="h-3 w-3" />
              )}
              <span>{isSavingFile ? "Saving..." : "Save to Uploader"}</span>
            </button>

            <Link
              href="/quality-control/file-uploader"
              className="w-full py-1 px-2 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-semibold flex items-center justify-center gap-1 transition-colors"
            >
              <FolderOpen className="h-3 w-3" />
              <span>QC File Uploader</span>
            </Link>
          </div>
        </aside>
      ) : (
        <div className="w-9 bg-slate-900 border-r border-slate-800 flex flex-col items-center py-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setIsEditorPanelOpen(true)}
            className="p-1 rounded-md bg-slate-800 hover:bg-violet-600 text-slate-200 transition-colors"
            title="Expand QC Editor Controls"
          >
            <PanelLeftOpen className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* MAIN PIVOT WORKSPACE */}
      <div className="flex-1 flex flex-col p-3 sm:p-4 overflow-hidden min-w-0 relative">
        {notice && (
          <div
            className={`fixed top-14 right-4 z-50 max-w-md px-3 py-1.5 rounded-md text-xs font-bold flex items-center justify-between gap-3 shadow-lg ${
              notice.type === "success" ? "bg-emerald-600 text-white" : "bg-rose-600 text-white"
            }`}
          >
            <span className="flex items-center gap-1.5">
              {notice.type === "success" ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : (
                <AlertCircle className="h-3.5 w-3.5" />
              )}
              {notice.text}
            </span>
            <button type="button" onClick={() => setNotice(null)} className="underline text-[10px]">
              Dismiss
            </button>
          </div>
        )}

        {/* Header Bar */}
        <div className="bg-white px-4 py-3 rounded-lg mb-3 shadow-xs border border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <h1 className="text-base sm:text-lg font-bold text-[#2c3e50] m-0 shrink-0">QC Viewer</h1>
            {qcfData && (
              <span className="text-xs text-slate-500 font-semibold truncate" title={statusText}>
                — {statusText}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {qcfData ? (
              <>
                <span className="bg-[#e3f2fd] text-[#2980b9] px-2 py-1 rounded text-xs font-bold">
                  {matchedMasterInstrument
                    ? `${matchedMasterInstrument.name} (${qcfData.metadata.id || matchedMasterInstrument.code})`
                    : `ID: ${qcfData.metadata.id || "—"}`}
                </span>
                <span className="bg-[#e3f2fd] text-[#2980b9] px-2 py-1 rounded text-xs font-bold">
                  Lot: {qcfData.metadata.lot || "—"}
                </span>
                <span className="bg-violet-50 text-violet-700 border border-violet-200 px-2 py-1 rounded text-xs font-bold">
                  {detectQcLevelFromLotNumber(qcfData.metadata.lot, "L1") === "L1"
                    ? "Level 1"
                    : detectQcLevelFromLotNumber(qcfData.metadata.lot, "L1") === "L2"
                    ? "Level 2"
                    : "Level 3"}
                </span>
                <span className="bg-slate-100 text-slate-700 px-2 py-1 rounded text-xs font-bold">
                  Runs: {sortedRunIdsDesc.length}
                </span>
                {editedCells.size > 0 && (
                  <span className="bg-amber-100 text-amber-800 px-2 py-1 rounded text-xs font-bold">
                    Edited: {editedCells.size}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => void handleSaveToUploader()}
                  disabled={isSavingFile}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-2xs transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isSavingFile ? (
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  <span>{isSavingFile ? "Saving..." : "Save"}</span>
                </button>
              </>
            ) : (
              <Link
                href="/quality-control/file-uploader"
                className="text-xs text-violet-600 hover:underline font-bold"
              >
                Open from QC File Uploader &rarr;
              </Link>
            )}
          </div>
        </div>

        {/* Workspace Pivot Table */}
        <div className="flex flex-1 overflow-hidden min-h-0">
          <div className="flex-1 bg-white rounded-lg overflow-auto border border-slate-300 relative shadow-xs">
            {!qcfData ? (
              <div className="h-full flex flex-col items-center justify-center p-8 text-center text-slate-400">
                <FolderOpen className="h-10 w-10 mb-2 text-slate-300" />
                <div className="text-sm font-bold text-slate-600">No QCF File Opened</div>
                <p className="text-xs max-w-sm mt-1">
                  Go to{" "}
                  <Link
                    href="/quality-control/file-uploader"
                    className="text-violet-600 hover:underline font-bold"
                  >
                    QC File Uploader
                  </Link>{" "}
                  and click <strong>Edit</strong> on any saved file to open and modify it here.
                </p>
              </div>
            ) : (
              <table className="border-separate border-spacing-0 text-xs min-w-full whitespace-nowrap">
                <thead className="sticky top-0 z-20 bg-white">
                  {/* Main Column Headers */}
                  <tr>
                    <th className="sticky left-0 z-30 bg-[#2c3e50] text-white py-2.5 px-2 text-center border-r border-[#455a64] border-b border-slate-300 w-[140px] min-w-[140px]">
                      Date Time
                    </th>
                    <th className="sticky left-[140px] z-30 bg-[#2c3e50] text-white py-2.5 px-2 text-center border-r border-[#455a64] border-b border-slate-300 w-[80px] min-w-[80px]">
                      Run ID
                    </th>
                    {qcfData.activeParamIds.map((pid) => (
                      <th
                        key={pid}
                        className="bg-[#2c3e50] text-white py-2.5 px-2 text-center border-r border-[#455a64] border-b border-slate-300"
                      >
                        {getParamMeta(pid).name}
                      </th>
                    ))}
                  </tr>

                  {/* Target Limit Rows */}
                  {(
                    [
                      {
                        label: "Target",
                        getValue: (pid: number) => {
                          const ft = qcfData.fileTargets[pid];
                          const meta = getParamMeta(pid);
                          return ft ? (ft.target / meta.factor).toFixed(meta.decimals) : "";
                        },
                      },
                      {
                        label: "Limit Range (±)",
                        getValue: (pid: number) => {
                          const ft = qcfData.fileTargets[pid];
                          const meta = getParamMeta(pid);
                          return ft ? (ft.limit / meta.factor).toFixed(meta.decimals) : "";
                        },
                      },
                      {
                        label: "Lower Limit",
                        getValue: (pid: number) => {
                          const ft = qcfData.fileTargets[pid];
                          const meta = getParamMeta(pid);
                          return ft
                            ? ((ft.target - ft.limit) / meta.factor).toFixed(meta.decimals)
                            : "";
                        },
                      },
                      {
                        label: "Upper Limit",
                        getValue: (pid: number) => {
                          const ft = qcfData.fileTargets[pid];
                          const meta = getParamMeta(pid);
                          return ft
                            ? ((ft.target + ft.limit) / meta.factor).toFixed(meta.decimals)
                            : "";
                        },
                      },
                    ] as const
                  ).map((rowDef) => (
                    <tr key={rowDef.label}>
                      <th
                        colSpan={2}
                        className="sticky left-0 z-30 text-left bg-[#ecf0f1] text-[#2c3e50] font-bold py-1.5 px-2.5 border-r-2 border-slate-300 border-b border-slate-200 text-[11px]"
                      >
                        {rowDef.label}
                      </th>
                      {qcfData.activeParamIds.map((pid) => (
                        <td
                          key={pid}
                          className="bg-[#fff3e0] text-[#e65100] font-bold font-mono text-right py-1.5 px-2 border-r border-slate-200 border-b border-slate-200 text-[11px]"
                        >
                          {rowDef.getValue(pid)}
                        </td>
                      ))}
                    </tr>
                  ))}

                  {/* Calculated Stat Rows */}
                  {(
                    [
                      {
                        label: "Mean",
                        getValue: (pid: number) => {
                          const s = paramStats[pid];
                          const meta = getParamMeta(pid);
                          return s ? (s.mean / meta.factor).toFixed(meta.decimals) : "";
                        },
                      },
                      {
                        label: "SD",
                        getValue: (pid: number) => {
                          const s = paramStats[pid];
                          const meta = getParamMeta(pid);
                          return s ? (s.sd / meta.factor).toFixed(meta.decimals + 1) : "";
                        },
                      },
                      {
                        label: "CV%",
                        getValue: (pid: number) => {
                          const s = paramStats[pid];
                          return s ? s.cv.toFixed(2) : "";
                        },
                      },
                    ] as const
                  ).map((rowDef) => (
                    <tr key={rowDef.label}>
                      <th
                        colSpan={2}
                        className="sticky left-0 z-30 text-left bg-[#ecf0f1] text-[#2c3e50] font-bold py-1.5 px-2.5 border-r-2 border-slate-300 border-b border-slate-200 text-[11px]"
                      >
                        {rowDef.label}
                      </th>
                      {qcfData.activeParamIds.map((pid) => (
                        <td
                          key={pid}
                          className="bg-[#e8f5e9] text-[#1b5e20] font-bold font-mono text-right py-1.5 px-2 border-r border-slate-200 border-b border-slate-200 text-[11px]"
                        >
                          {rowDef.getValue(pid)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </thead>

                <tbody>
                  {sortedRunIdsDesc.map((runId, rIdx) => {
                    const evenBg = rIdx % 2 === 1 ? "bg-[#f9f9f9]" : "bg-white";
                    return (
                      <tr key={runId} className={rIdx % 2 === 1 ? "bg-[#fcfcfc]" : "bg-white"}>
                        <td
                          className={`sticky left-0 z-10 ${evenBg} text-slate-600 font-medium py-1.5 px-2 border-b border-slate-100 border-r-2 border-r-slate-300 w-[140px] min-w-[140px]`}
                        >
                          {qcfData.samples[runId].date}
                        </td>
                        <td
                          className={`sticky left-[140px] z-10 ${evenBg} text-slate-600 font-medium py-1.5 px-2 border-b border-slate-100 border-r-2 border-r-slate-300 w-[80px] min-w-[80px]`}
                        >
                          {runId}
                        </td>
                        {qcfData.activeParamIds.map((pid) => {
                          const cellData = qcfData.results[runId]?.[pid];
                          const meta = getParamMeta(pid);
                          const displayVal = cellData
                            ? (cellData.raw / meta.factor).toFixed(meta.decimals)
                            : "";
                          const isEditing =
                            editingCell?.runId === runId && editingCell.pid === pid;
                          const isEdited = editedCells.has(`${runId}::${pid}`);

                          return (
                            <td
                              key={pid}
                              onClick={() => {
                                if (!cellData || isEditing) return;
                                setEditingCell({ runId, pid, draft: displayVal });
                              }}
                              className={`py-1 px-2 border-b border-slate-100 border-r border-slate-100 font-mono text-right cursor-cell hover:bg-[#fffde7] ${
                                isEdited ? "bg-[#fff3e0] text-[#d35400] font-bold" : "text-slate-800"
                              }`}
                            >
                              {isEditing ? (
                                <input
                                  type="text"
                                  autoFocus
                                  value={editingCell.draft}
                                  onChange={(e) =>
                                    setEditingCell((curr) =>
                                      curr ? { ...curr, draft: e.target.value } : curr
                                    )
                                  }
                                  onBlur={() =>
                                    commitCellEdit(runId, pid, editingCell.draft)
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      commitCellEdit(runId, pid, editingCell.draft);
                                    } else if (e.key === "Escape") {
                                      setEditingCell(null);
                                    }
                                  }}
                                  className="w-16 text-right font-mono text-xs bg-white text-slate-900 border border-blue-500 rounded px-1 outline-none"
                                />
                              ) : (
                                displayVal
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>

      {/* LEVEY-JENNINGS CHARTS PREVIEW MODAL */}
      {isChartModalOpen && qcfData && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsChartModalOpen(false);
          }}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-[#fefefe] w-full max-w-[1400px] max-h-[90vh] rounded-lg shadow-2xl border border-slate-300 p-5 flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h2 className="text-lg font-bold text-[#2c3e50] m-0">
                Levey-Jennings Charts Preview
              </h2>
              <button
                type="button"
                onClick={() => setIsChartModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-900"
              >
                <X className="h-6 w-6" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 overflow-y-auto pt-3 pr-1">
              {qcfData.activeParamIds.map((pid) => {
                const values = sortedRunIdsAsc.map((runId) => {
                  const run = qcfData.results[runId];
                  return run && run[pid] ? run[pid].raw : null;
                });
                const cleanValues = values.filter((v): v is number => v !== null);
                if (cleanValues.length < 2) return null;

                const stats = calculateRawStats(cleanValues);
                const meta = getParamMeta(pid);
                const scaledMean = (stats.mean / meta.factor).toFixed(meta.decimals);
                const scaledSD = (stats.sd / meta.factor).toFixed(meta.decimals + 1);
                const cvDisp = stats.cv.toFixed(2);

                const w = 350;
                const h = 150;
                const yMax = stats.mean + 3 * stats.sd;
                const yMin = stats.mean - 3 * stats.sd;
                const yRange = yMax - yMin || 1;
                const getY = (val: number) => h - ((val - yMin) / yRange) * h;
                const getX = (idx: number) =>
                  values.length <= 1 ? w / 2 : (idx / (values.length - 1)) * w;

                let pathD = "";
                values.forEach((v, i) => {
                  if (v !== null) {
                    const x = getX(i);
                    const y = getY(v);
                    pathD += `${pathD === "" ? "M" : "L"}${x},${y} `;
                  }
                });

                const yMean = getY(stats.mean);
                const yPlus2 = getY(stats.mean + 2 * stats.sd);
                const yMinus2 = getY(stats.mean - 2 * stats.sd);

                return (
                  <div
                    key={pid}
                    className="bg-white border border-slate-200 rounded-md p-2.5 shadow-2xs"
                  >
                    <div className="font-bold text-[#2c3e50] mb-0.5 flex justify-between text-xs">
                      <span>{meta.name}</span>
                      <span>CV: {cvDisp}%</span>
                    </div>
                    <div className="text-[11px] text-[#7f8c8d] mb-1.5">
                      Mean: {scaledMean} | SD: {scaledSD}
                    </div>
                    <svg
                      viewBox={`0 0 ${w} ${h}`}
                      className="w-full h-[150px] bg-white border border-slate-100"
                    >
                      <line x1={0} y1={yMean} x2={w} y2={yMean} stroke="green" strokeWidth={1.5} />
                      <line
                        x1={0}
                        y1={yPlus2}
                        x2={w}
                        y2={yPlus2}
                        stroke="red"
                        strokeWidth={1}
                        strokeDasharray="4"
                      />
                      <line
                        x1={0}
                        y1={yMinus2}
                        x2={w}
                        y2={yMinus2}
                        stroke="red"
                        strokeWidth={1}
                        strokeDasharray="4"
                      />
                      <path d={pathD} fill="none" stroke="#2196f3" strokeWidth={1.5} />
                      {values.map((v, i) =>
                        v !== null ? (
                          <circle key={i} cx={getX(i)} cy={getY(v)} r={2} fill="#2196f3" />
                        ) : null
                      )}
                    </svg>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
