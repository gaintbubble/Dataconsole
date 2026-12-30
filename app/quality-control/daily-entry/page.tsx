"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  ClipboardPlus,
  Check,
  Save,
  Trash2,
  Download,
  RefreshCw,
  AlertTriangle,
  Search,
} from "lucide-react";
import * as XLSX from "xlsx";
import type { QcInstrument, QcLotConfig, QcRunEntry } from "../qcTypes";
import { computeZScore } from "../qcEngine";

export default function DailyQcEntryPage() {
  const [instruments, setInstruments] = useState<QcInstrument[]>([]);
  const [lots, setLots] = useState<QcLotConfig[]>([]);
  const [runs, setRuns] = useState<QcRunEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const [selectedInstrumentId, setSelectedInstrumentId] = useState<string>("");
  const [runDate, setRunDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [runTime, setRunTime] = useState<string>(() => new Date().toTimeString().slice(0, 5));
  const [operatorName, setOperatorName] = useState<string>("Lab Technician");
  const [entryValues, setEntryValues] = useState<Record<string, string>>({});
  const [entryComments, setEntryComments] = useState<Record<string, string>>({});

  const [historySearch, setHistorySearch] = useState("");
  const [historyDateFilter, setHistoryDateFilter] = useState("");
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const showBanner = (type: "success" | "error", text: string) => {
    setBanner({ type, text });
    setTimeout(() => setBanner(null), 4500);
  };

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/quality-control", { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load QC store");
      const data = await res.json();
      const insts: QcInstrument[] = data.instruments || [];
      setInstruments(insts);
      setLots(data.lots || []);
      setRuns(data.runs || []);
      setSelectedInstrumentId((curr) => curr || insts[0]?.id || "");
    } catch (err) {
      console.error(err);
      showBanner("error", "Failed to load Quality Control data.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let ignore = false;
    const init = async () => {
      await Promise.resolve();
      if (!ignore) await loadData();
    };
    void init();
    return () => {
      ignore = true;
    };
  }, [loadData]);

  const instrumentLotsByParam = useMemo(() => {
    const activeLots = lots.filter(
      (l) => l.enabled && (!selectedInstrumentId || l.instrumentId === selectedInstrumentId)
    );
    const grouped = new Map<string, QcLotConfig[]>();
    for (const l of activeLots) {
      const key = l.parameterName;
      const list = grouped.get(key) || [];
      list.push(l);
      grouped.set(key, list);
    }
    const levelOrder = { L1: 1, L2: 2, L3: 3 };
    return Array.from(grouped.entries()).map(([parameterName, paramLots]) => ({
      parameterName,
      lots: [...paramLots].sort((a, b) => levelOrder[a.level] - levelOrder[b.level]),
    }));
  }, [lots, selectedInstrumentId]);

  const filledCount = useMemo(() => {
    return Object.values(entryValues).filter((v) => v.trim() !== "" && Number.isFinite(Number(v))).length;
  }, [entryValues]);

  const handleSaveBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    const entries: Array<{
      lotId: string;
      runDate: string;
      runTime: string;
      value: number;
      operatorName: string;
      comment: string;
    }> = [];

    for (const [lotId, rawVal] of Object.entries(entryValues)) {
      if (!rawVal.trim()) continue;
      const numVal = Number(rawVal);
      if (!Number.isFinite(numVal)) continue;
      entries.push({
        lotId,
        runDate,
        runTime,
        value: numVal,
        operatorName: operatorName.trim() || "Lab Technician",
        comment: (entryComments[lotId] || "").trim(),
      });
    }

    if (entries.length === 0) {
      showBanner("error", "Enter at least one valid numeric QC result before saving.");
      return;
    }

    setIsSaving(true);
    try {
      const res = await fetch("/api/quality-control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "add_runs_batch", entries }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save QC batch");

      const added: QcRunEntry[] = data.addedRuns || [];
      const rejectCnt = added.filter((r) => r.westgardStatus === "REJECT").length;
      const warnCnt = added.filter((r) => r.westgardStatus === "WARN").length;
      const suffix =
        rejectCnt > 0
          ? ` (${rejectCnt} REJECT alert(s) detected!)`
          : warnCnt > 0
          ? ` (${warnCnt} 1-2s warning(s) flagged)`
          : " — all within control limits.";

      showBanner("success", `Saved ${entries.length} QC measurement(s)${suffix}`);
      setEntryValues({});
      setEntryComments({});
      window.dispatchEvent(new Event("qc-data-updated"));
      await loadData();
    } catch (err: unknown) {
      showBanner("error", err instanceof Error ? err.message : "Error saving QC entries");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteRun = async (id: string) => {
    if (!confirm("Delete this QC measurement record?")) return;
    try {
      const res = await fetch("/api/quality-control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete_run", id }),
      });
      if (!res.ok) throw new Error("Failed to delete run");
      showBanner("success", "Deleted QC run.");
      window.dispatchEvent(new Event("qc-data-updated"));
      await loadData();
    } catch {
      showBanner("error", "Failed to delete QC run.");
    }
  };

  const instrumentMap = useMemo(() => new Map(instruments.map((i) => [i.id, i])), [instruments]);
  const lotMap = useMemo(() => new Map(lots.map((l) => [l.id, l])), [lots]);

  const filteredRuns = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return runs.filter((r) => {
      if (selectedInstrumentId && r.instrumentId !== selectedInstrumentId) return false;
      if (historyDateFilter && r.runDate !== historyDateFilter) return false;
      if (!q) return true;
      return (
        r.parameterName.toLowerCase().includes(q) ||
        r.level.toLowerCase().includes(q) ||
        (r.operatorName || "").toLowerCase().includes(q) ||
        r.violatedRules.some((code) => code.toLowerCase().includes(q))
      );
    });
  }, [runs, selectedInstrumentId, historyDateFilter, historySearch]);

  const handleExportRuns = () => {
    if (filteredRuns.length === 0) return;
    const rows = filteredRuns.map((r, idx) => {
      const inst = instrumentMap.get(r.instrumentId);
      const lot = lotMap.get(r.lotId);
      return {
        "S.No": idx + 1,
        Date: r.runDate,
        Time: r.runTime,
        Analyzer: inst ? `${inst.code} (${inst.name})` : r.instrumentId,
        Parameter: r.parameterName,
        Level: r.level,
        "Lot No": lot?.lotNumber || "",
        Value: r.value,
        Unit: lot?.unit || "",
        "Target Mean": lot?.targetMean ?? "",
        "Target SD": lot?.targetSd ?? "",
        "Z-Score": r.zScore,
        "Westgard Status": r.westgardStatus,
        "Rule Flags": r.violatedRules.join(", "),
        Operator: r.operatorName || "",
        "Corrective Action": r.correctiveAction || "",
      };
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "QC_Run_Log");
    XLSX.writeFile(wb, `QC_Run_Log_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  return (
    <div className="p-3 sm:p-4 max-w-full space-y-3">
      {banner && (
        <div
          className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center justify-between ${
            banner.type === "success" ? "bg-emerald-600 text-white" : "bg-rose-600 text-white"
          }`}
        >
          <span className="flex items-center gap-1.5">
            {banner.type === "success" ? <Check className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
            {banner.text}
          </span>
          <button type="button" onClick={() => setBanner(null)} className="underline text-[10px]">
            Dismiss
          </button>
        </div>
      )}

      {/* BENCHTOP ENTRY CARD */}
      <form onSubmit={handleSaveBatch} className="bg-white rounded-lg border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ClipboardPlus className="h-4 w-4 text-violet-600" />
            <div>
              <h1 className="text-xs font-black text-slate-900 uppercase tracking-wide">
                Daily Benchtop IQC Measurement Entry
              </h1>
              <p className="text-[10px] text-slate-500">
                Enter L1 / L2 / L3 control values for live Z-score preview &amp; automated Westgard validation
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedInstrumentId}
              onChange={(e) => setSelectedInstrumentId(e.target.value)}
              className="px-2 py-1 bg-white border border-slate-300 rounded-md text-[10.5px] font-bold text-slate-900 outline-none focus:border-violet-500"
            >
              {instruments.map((inst) => (
                <option key={inst.id} value={inst.id}>
                  {inst.code} — {inst.name}
                </option>
              ))}
            </select>

            <input
              type="date"
              value={runDate}
              onChange={(e) => setRunDate(e.target.value)}
              className="px-2 py-1 bg-white border border-slate-300 rounded-md text-[10.5px] font-bold text-slate-900 outline-none focus:border-violet-500"
              required
            />

            <input
              type="time"
              value={runTime}
              onChange={(e) => setRunTime(e.target.value)}
              className="px-2 py-1 bg-white border border-slate-300 rounded-md text-[10.5px] font-bold text-slate-900 outline-none focus:border-violet-500"
              required
            />

            <input
              type="text"
              value={operatorName}
              onChange={(e) => setOperatorName(e.target.value)}
              placeholder="Operator Name"
              className="px-2 py-1 bg-white border border-slate-300 rounded-md text-[10.5px] font-semibold text-slate-900 placeholder:text-slate-400 outline-none focus:border-violet-500 w-32"
            />

            <button
              type="submit"
              disabled={isSaving || filledCount === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-violet-600 hover:bg-violet-700 text-white text-[10.5px] font-bold shadow-2xs disabled:opacity-50"
            >
              {isSaving ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              <span>Save {filledCount > 0 ? `${filledCount} Run(s)` : "QC Batch"}</span>
            </button>
          </div>
        </div>

        <div className="p-3 space-y-2.5">
          {instrumentLotsByParam.length === 0 ? (
            <div className="text-center py-6 text-xs text-slate-400">
              No active QC lots configured for this analyzer. Configure lots under Analyzers &amp; Lots.
            </div>
          ) : (
            instrumentLotsByParam.map(({ parameterName, lots: paramLots }) => (
              <div key={parameterName} className="rounded-lg border border-slate-200 bg-slate-50/50 p-2.5">
                <div className="text-xs font-black text-slate-900 mb-2 flex items-center justify-between">
                  <span>{parameterName}</span>
                  <span className="text-[9.5px] font-semibold text-slate-500">
                    {paramLots.length} Control Level(s)
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                  {paramLots.map((lot) => {
                    const rawVal = entryValues[lot.id] || "";
                    const parsedVal = rawVal.trim() !== "" ? Number(rawVal) : NaN;
                    const hasVal = Number.isFinite(parsedVal);
                    const liveZ = hasVal ? computeZScore(parsedVal, lot.targetMean, lot.targetSd) : 0;
                    const absZ = Math.abs(liveZ);
                    const liveStatus = !hasVal
                      ? null
                      : absZ > 3
                      ? "REJECT (1-3s)"
                      : absZ > 2
                      ? "WARN (1-2s)"
                      : "PASS";

                    return (
                      <div
                        key={lot.id}
                        className={`rounded-md border p-2 bg-white space-y-1.5 ${
                          liveStatus?.startsWith("REJECT")
                            ? "border-rose-400 ring-1 ring-rose-200"
                            : liveStatus?.startsWith("WARN")
                            ? "border-amber-400 ring-1 ring-amber-200"
                            : "border-slate-200"
                        }`}
                      >
                        <div className="flex items-center justify-between text-[10px]">
                          <div className="flex items-center gap-1.5">
                            <span className="px-1.5 py-0 rounded bg-indigo-100 text-indigo-900 font-black">
                              {lot.level}
                            </span>
                            <span className="font-mono text-slate-500">{lot.lotNumber}</span>
                          </div>
                          <span className="text-[9px] font-semibold text-slate-500 tabular-nums">
                            {lot.targetMean} ± {lot.targetSd} {lot.unit}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            step="any"
                            placeholder={`Enter ${lot.level} (${lot.unit})`}
                            value={rawVal}
                            onChange={(e) =>
                              setEntryValues((prev) => ({ ...prev, [lot.id]: e.target.value }))
                            }
                            className="flex-1 px-2 py-1 bg-slate-50 border border-slate-200 rounded text-xs font-bold text-slate-900 placeholder:text-slate-400 outline-none focus:border-violet-500 focus:bg-white"
                          />
                          {hasVal && (
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9px] font-black whitespace-nowrap tabular-nums ${
                                liveStatus?.startsWith("REJECT")
                                  ? "bg-rose-100 text-rose-800"
                                  : liveStatus?.startsWith("WARN")
                                  ? "bg-amber-100 text-amber-900"
                                  : "bg-emerald-100 text-emerald-800"
                              }`}
                            >
                              {liveZ > 0 ? `+${liveZ}` : liveZ} SD · {liveStatus}
                            </span>
                          )}
                        </div>

                        <input
                          type="text"
                          placeholder="Optional note / comment..."
                          value={entryComments[lot.id] || ""}
                          onChange={(e) =>
                            setEntryComments((prev) => ({ ...prev, [lot.id]: e.target.value }))
                          }
                          className="w-full px-2 py-0.5 bg-slate-50/70 border border-slate-200 rounded text-[10px] text-slate-800 placeholder:text-slate-400 outline-none focus:border-violet-400"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </form>

      {/* RUN LOG HISTORY TABLE */}
      <div className="bg-white rounded-lg border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[11px] font-black uppercase tracking-wide text-slate-800">
            QC Measurement History ({filteredRuns.length})
          </h2>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex items-center gap-1 bg-white rounded-md px-2 py-1 border border-slate-200 w-44">
              <Search className="h-3 w-3 text-slate-400" />
              <input
                type="text"
                placeholder="Search parameter, rule..."
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                className="bg-transparent border-none outline-none text-[10px] w-full text-slate-900 placeholder:text-slate-400 font-medium"
              />
            </div>

            <input
              type="date"
              value={historyDateFilter}
              onChange={(e) => setHistoryDateFilter(e.target.value)}
              className="px-2 py-1 bg-white border border-slate-200 rounded-md text-[10px] font-semibold text-slate-800"
              title="Filter by run date"
            />
            {historyDateFilter && (
              <button
                type="button"
                onClick={() => setHistoryDateFilter("")}
                className="px-1.5 py-0.5 text-[9.5px] font-bold text-slate-600 hover:text-slate-900 bg-slate-100 rounded"
              >
                Clear Date
              </button>
            )}

            <button
              type="button"
              onClick={handleExportRuns}
              className="inline-flex items-center gap-1 px-2 py-1 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md text-[10px] font-bold text-slate-700"
              title="Export filtered runs to Excel"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[420px]">
          <table className="w-full text-left border-collapse text-[10px]">
            <thead className="sticky top-0 bg-slate-900 text-slate-100 uppercase tracking-wider text-[8.5px]">
              <tr>
                <th className="py-1.5 px-2.5">Date &amp; Time</th>
                <th className="py-1.5 px-2">Parameter</th>
                <th className="py-1.5 px-2 text-center">Level</th>
                <th className="py-1.5 px-2 text-right">Measured</th>
                <th className="py-1.5 px-2 text-right">Target Mean ± SD</th>
                <th className="py-1.5 px-2 text-right">Z-Score (SDI)</th>
                <th className="py-1.5 px-2 text-center">Westgard</th>
                <th className="py-1.5 px-2">Operator / Note</th>
                <th className="py-1.5 px-2 text-center">Delete</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70">
              {isLoading && filteredRuns.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-6 text-center text-slate-400">
                    Loading QC measurements...
                  </td>
                </tr>
              ) : filteredRuns.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-6 text-center text-slate-400">
                    No QC measurements match your filter.
                  </td>
                </tr>
              ) : (
                filteredRuns.slice(0, 150).map((r) => {
                  const lot = lotMap.get(r.lotId);
                  return (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <td className="py-1 px-2.5 font-mono text-[9.5px] text-slate-700 whitespace-nowrap">
                        {r.runDate} <span className="text-slate-400">{r.runTime}</span>
                      </td>
                      <td className="py-1 px-2 font-bold text-slate-900">{r.parameterName}</td>
                      <td className="py-1 px-2 text-center">
                        <span className="px-1.5 py-0 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 font-black text-[9px]">
                          {r.level}
                        </span>
                      </td>
                      <td className="py-1 px-2 text-right font-bold text-slate-900 tabular-nums">
                        {r.value} {lot?.unit || ""}
                      </td>
                      <td className="py-1 px-2 text-right text-slate-500 tabular-nums">
                        {lot ? `${lot.targetMean} ± ${lot.targetSd}` : "—"}
                      </td>
                      <td
                        className={`py-1 px-2 text-right font-bold tabular-nums ${
                          Math.abs(r.zScore) > 3
                            ? "text-rose-700"
                            : Math.abs(r.zScore) > 2
                            ? "text-amber-700"
                            : "text-slate-700"
                        }`}
                      >
                        {r.zScore > 0 ? `+${r.zScore}` : r.zScore}
                      </td>
                      <td className="py-1 px-2 text-center">
                        {r.westgardStatus === "PASS" ? (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-black text-[8.5px]">
                            PASS
                          </span>
                        ) : r.westgardStatus === "WARN" ? (
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-black text-[8.5px]">
                            {r.violatedRules.join(", ")}
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 font-black text-[8.5px]">
                            {r.violatedRules.join(", ")}
                          </span>
                        )}
                      </td>
                      <td className="py-1 px-2 text-slate-600 max-w-[200px] truncate" title={r.correctiveAction || r.comment}>
                        {r.operatorName || "Lab Tech"}
                        {r.comment ? ` · ${r.comment}` : ""}
                      </td>
                      <td className="py-1 px-2 text-center">
                        <button
                          type="button"
                          onClick={() => void handleDeleteRun(r.id)}
                          className="p-1 text-slate-400 hover:text-rose-600 rounded"
                          title="Delete run"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
