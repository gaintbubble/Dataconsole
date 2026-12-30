"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  Cpu,
  FlaskConical,
  Plus,
  Pencil,
  Trash2,
  X,
  RefreshCw,
  RotateCcw,
} from "lucide-react";
import type { QcInstrument, QcLevel, QcLotConfig } from "../qcTypes";
import { detectQcLevelFromLotNumber } from "../qcEditorUtils";
import {
  type TestListItem,
  collectComponentSuggestions,
} from "@/app/metrics/test-components";

export default function QcMastersPage() {
  const [instruments, setInstruments] = useState<QcInstrument[]>([]);
  const [lots, setLots] = useState<QcLotConfig[]>([]);
  const [testItems, setTestItems] = useState<TestListItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Instrument Modal
  const [instModalOpen, setInstModalOpen] = useState(false);
  const [editingInstId, setEditingInstId] = useState<string | null>(null);
  const [instName, setInstName] = useState("");
  const [instCode, setInstCode] = useState("");
  const [instDept, setInstDept] = useState("Clinical Biochemistry");
  const [instSg, setInstSg] = useState("BIOCHEMISTRY");
  const [instSerial, setInstSerial] = useState("");

  // Lot Modal
  const [lotModalOpen, setLotModalOpen] = useState(false);
  const [editingLotId, setEditingLotId] = useState<string | null>(null);
  const [lotInstId, setLotInstId] = useState("");
  const [lotParam, setLotParam] = useState("");
  const [lotSg, setLotSg] = useState("BIOCHEMISTRY");
  const [lotUnit, setLotUnit] = useState("mg/dL");
  const [lotNumber, setLotNumber] = useState("");
  const [lotExpiry, setLotExpiry] = useState("2027-06-30");
  const [lotLevel, setLotLevel] = useState<QcLevel>("L1");
  const [lotMean, setLotMean] = useState("");
  const [lotSd, setLotSd] = useState("");
  const [paramSuggestOpen, setParamSuggestOpen] = useState(false);

  const showBanner = (type: "success" | "error", text: string) => {
    setBanner({ type, text });
    setTimeout(() => setBanner(null), 4000);
  };

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [qcRes, tlRes] = await Promise.all([
        fetch("/api/quality-control", { cache: "no-store" }),
        fetch("/api/test-list", { cache: "no-store" }),
      ]);
      if (qcRes.ok) {
        const data = await qcRes.json();
        setInstruments(data.instruments || []);
        setLots(data.lots || []);
      }
      if (tlRes.ok) {
        const tlData = await tlRes.json();
        setTestItems(tlData.tests || []);
      }
    } catch (err) {
      console.error(err);
      showBanner("error", "Failed to load QC configuration.");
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

  const instrumentMap = useMemo(() => new Map(instruments.map((i) => [i.id, i])), [instruments]);

  const paramSuggestions = useMemo(() => {
    const all = collectComponentSuggestions(testItems, lotSg);
    const q = lotParam.trim().toLowerCase();
    const matched = q ? all.filter((s) => s.name.toLowerCase().includes(q)) : all;
    return matched.slice(0, 10);
  }, [testItems, lotSg, lotParam]);

  const openAddInstrument = () => {
    setEditingInstId(null);
    setInstName("");
    setInstCode("");
    setInstDept("Clinical Biochemistry");
    setInstSg("BIOCHEMISTRY");
    setInstSerial("");
    setInstModalOpen(true);
  };

  const openEditInstrument = (inst: QcInstrument) => {
    setEditingInstId(inst.id);
    setInstName(inst.name);
    setInstCode(inst.code);
    setInstDept(inst.department);
    setInstSg(inst.serviceGroup);
    setInstSerial(inst.serialNo || "");
    setInstModalOpen(true);
  };

  const handleSaveInstrument = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch("/api/quality-control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_instrument",
          id: editingInstId,
          name: instName,
          code: instCode,
          department: instDept,
          serviceGroup: instSg,
          serialNo: instSerial,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save analyzer");
      showBanner("success", data.message);
      setInstModalOpen(false);
      window.dispatchEvent(new Event("qc-data-updated"));
      await loadData();
    } catch (err: unknown) {
      showBanner("error", err instanceof Error ? err.message : "Failed to save analyzer");
    }
  };

  const handleDeleteInstrument = async (inst: QcInstrument) => {
    if (!confirm(`Delete analyzer "${inst.name}" and all linked QC lots/runs?`)) return;
    try {
      const res = await fetch("/api/quality-control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete_instrument", id: inst.id }),
      });
      if (!res.ok) throw new Error("Delete failed");
      showBanner("success", `Deleted "${inst.code}".`);
      window.dispatchEvent(new Event("qc-data-updated"));
      await loadData();
    } catch {
      showBanner("error", "Failed to delete analyzer.");
    }
  };

  const openAddLot = () => {
    setEditingLotId(null);
    setLotInstId(instruments[0]?.id || "");
    setLotParam("");
    setLotSg(instruments[0]?.serviceGroup || "BIOCHEMISTRY");
    setLotUnit("mg/dL");
    setLotNumber("");
    setLotExpiry("2027-06-30");
    setLotLevel("L1");
    setLotMean("");
    setLotSd("");
    setLotModalOpen(true);
  };

  const openEditLot = (lot: QcLotConfig) => {
    setEditingLotId(lot.id);
    setLotInstId(lot.instrumentId);
    setLotParam(lot.parameterName);
    setLotSg(lot.serviceGroup);
    setLotUnit(lot.unit);
    setLotNumber(lot.lotNumber);
    setLotExpiry(lot.expiryDate);
    setLotLevel(lot.level);
    setLotMean(String(lot.targetMean));
    setLotSd(String(lot.targetSd));
    setLotModalOpen(true);
  };

  const handleSaveLot = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch("/api/quality-control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_lot",
          id: editingLotId,
          instrumentId: lotInstId,
          parameterName: lotParam,
          serviceGroup: lotSg,
          unit: lotUnit,
          lotNumber,
          expiryDate: lotExpiry,
          level: lotLevel,
          targetMean: Number(lotMean),
          targetSd: Number(lotSd),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save QC lot");
      showBanner("success", data.message);
      setLotModalOpen(false);
      window.dispatchEvent(new Event("qc-data-updated"));
      await loadData();
    } catch (err: unknown) {
      showBanner("error", err instanceof Error ? err.message : "Failed to save QC lot");
    }
  };

  const handleDeleteLot = async (lot: QcLotConfig) => {
    if (!confirm(`Delete QC lot "${lot.parameterName} ${lot.level} (${lot.lotNumber})"?`)) return;
    try {
      const res = await fetch("/api/quality-control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete_lot", id: lot.id }),
      });
      if (!res.ok) throw new Error("Delete failed");
      showBanner("success", "Deleted QC lot.");
      window.dispatchEvent(new Event("qc-data-updated"));
      await loadData();
    } catch {
      showBanner("error", "Failed to delete QC lot.");
    }
  };

  const handleReseedSample = async () => {
    if (!confirm("Reset and load default sample analyzers, lots, and 15-day IQC runs?")) return;
    try {
      const res = await fetch("/api/quality-control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "seed_sample_data" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      showBanner("success", data.message);
      window.dispatchEvent(new Event("qc-data-updated"));
      await loadData();
    } catch {
      showBanner("error", "Failed to load sample dataset.");
    }
  };

  const meanNum = Number(lotMean);
  const sdNum = Number(lotSd);
  const previewCv =
    Number.isFinite(meanNum) && meanNum > 0 && Number.isFinite(sdNum) && sdNum > 0
      ? ((sdNum / meanNum) * 100).toFixed(2)
      : "—";

  const [expiryWarnThreshold] = useState(() =>
    new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)
  );

  return (
    <div className="p-2.5 sm:p-4 max-w-full space-y-2.5">
      {banner && (
        <div
          className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center justify-between ${
            banner.type === "success" ? "bg-emerald-600 text-white" : "bg-rose-600 text-white"
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="underline text-[10px]">
            Dismiss
          </button>
        </div>
      )}

      {/* TOP ACTIONS (Single Row) */}
      <div className="bg-white rounded-lg border border-slate-200 shadow-2xs px-2.5 py-1.5 flex flex-nowrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-xs font-black text-slate-900 truncate">
            QC Analyzers &amp; Control Lot Setup
          </h1>
          <p className="text-[10px] text-slate-500 truncate hidden md:block">
            Configure laboratory analyzers, reagent control lots, Target Mean, and Target SD limits
          </p>
        </div>
        <div className="flex flex-nowrap items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={openAddInstrument}
            title="Add Analyzer"
            aria-label="Add Analyzer"
            className="inline-flex items-center justify-center gap-1 h-7 w-7 lg:w-auto lg:px-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-md text-[10px] font-bold shrink-0 cursor-pointer"
          >
            <Plus className="h-3 w-3 shrink-0" />
            <span className="hidden lg:inline whitespace-nowrap">Analyzer</span>
          </button>
          <button
            type="button"
            onClick={openAddLot}
            disabled={instruments.length === 0}
            title="Add Control Lot"
            aria-label="Add Control Lot"
            className="inline-flex items-center justify-center gap-1 h-7 w-7 sm:w-auto sm:px-2 bg-violet-600 hover:bg-violet-700 text-white rounded-md text-[10px] font-bold disabled:opacity-40 shrink-0 cursor-pointer"
          >
            <Plus className="h-3 w-3 shrink-0" />
            <span className="hidden sm:inline whitespace-nowrap">Lot</span>
          </button>
          <button
            type="button"
            onClick={() => void handleReseedSample()}
            title="Reset Sample Data"
            aria-label="Reset Sample Data"
            className="inline-flex items-center justify-center gap-1 h-7 w-7 xl:w-auto xl:px-2 bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 rounded-md text-[10px] font-bold shrink-0 cursor-pointer"
          >
            <RotateCcw className="h-3 w-3 shrink-0" />
            <span className="hidden xl:inline whitespace-nowrap">Reset</span>
          </button>
          <button
            type="button"
            onClick={() => void loadData()}
            title="Refresh"
            aria-label="Refresh"
            className="h-7 w-7 inline-flex items-center justify-center bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md text-slate-700 shrink-0 cursor-pointer"
          >
            <RefreshCw className={`h-3 w-3 ${isLoading ? "animate-spin text-violet-600" : ""}`} />
          </button>
        </div>
      </div>

      {/* ANALYZERS GRID */}
      <div className="bg-white rounded-lg border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center gap-2">
          <Cpu className="h-4 w-4 text-indigo-600" />
          <h2 className="text-[11px] font-black uppercase tracking-wide text-slate-800">
            Laboratory Analyzers ({instruments.length})
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 p-3">
          {instruments.map((inst) => (
            <div
              key={inst.id}
              className="rounded-lg border border-slate-200 p-2.5 bg-slate-50/50 flex items-start justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="px-1.5 py-0 rounded bg-indigo-600 text-white text-[9px] font-black">
                    {inst.code}
                  </span>
                  <span className="font-bold text-xs text-slate-900 truncate">{inst.name}</span>
                </div>
                <div className="text-[10px] text-slate-600 mt-1">
                  {inst.department} · <span className="font-semibold">{inst.serviceGroup}</span>
                </div>
                {inst.serialNo && (
                  <div className="text-[9px] font-mono text-slate-400 mt-0.5">S/N: {inst.serialNo}</div>
                )}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => openEditInstrument(inst)}
                  className="p-1 text-slate-500 hover:text-indigo-700 rounded"
                  title="Edit analyzer"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteInstrument(inst)}
                  className="p-1 text-slate-400 hover:text-rose-600 rounded"
                  title="Delete analyzer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* CONTROL LOTS TABLE */}
      <div className="bg-white rounded-lg border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center gap-2">
          <FlaskConical className="h-4 w-4 text-violet-600" />
          <h2 className="text-[11px] font-black uppercase tracking-wide text-slate-800">
            Control Material Lots &amp; Target Ranges ({lots.length})
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[10px]">
            <thead className="bg-slate-900 text-slate-100 uppercase tracking-wider text-[8.5px]">
              <tr>
                <th className="py-2 px-2.5">Analyzer / Parameter</th>
                <th className="py-2 px-2 text-center">Level</th>
                <th className="py-2 px-2">Lot Number &amp; Expiry</th>
                <th className="py-2 px-2 text-right">Target Mean</th>
                <th className="py-2 px-2 text-right">Target SD (CV%)</th>
                <th className="py-2 px-2 text-right">±2 SD Warning</th>
                <th className="py-2 px-2 text-right">±3 SD Action</th>
                <th className="py-2 px-2 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70">
              {lots.map((lot) => {
                const inst = instrumentMap.get(lot.instrumentId);
                const cv = lot.targetMean > 0 ? ((lot.targetSd / lot.targetMean) * 100).toFixed(2) : "0";
                const dec = lot.targetSd < 0.2 ? 2 : 1;
                const low2 = (lot.targetMean - 2 * lot.targetSd).toFixed(dec);
                const high2 = (lot.targetMean + 2 * lot.targetSd).toFixed(dec);
                const low3 = (lot.targetMean - 3 * lot.targetSd).toFixed(dec);
                const high3 = (lot.targetMean + 3 * lot.targetSd).toFixed(dec);
                const isExpiring = Boolean(lot.expiryDate && lot.expiryDate <= expiryWarnThreshold);

                return (
                  <tr key={lot.id} className="hover:bg-slate-50">
                    <td className="py-1.5 px-2.5">
                      <div className="font-bold text-slate-900">{lot.parameterName}</div>
                      <div className="text-[9px] text-slate-500">
                        {inst?.code || "Analyzer"} · {lot.serviceGroup} ({lot.unit})
                      </div>
                    </td>
                    <td className="py-1.5 px-2 text-center">
                      <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 font-black text-[9px]">
                        {lot.level}
                      </span>
                    </td>
                    <td className="py-1.5 px-2">
                      <div className="font-mono font-bold text-slate-800">{lot.lotNumber}</div>
                      <div
                        className={`text-[9px] ${
                          isExpiring ? "text-rose-700 font-bold" : "text-slate-400"
                        }`}
                      >
                        Exp: {lot.expiryDate || "—"} {isExpiring ? "(Expiring)" : ""}
                      </div>
                    </td>
                    <td className="py-1.5 px-2 text-right font-black text-slate-900 tabular-nums">
                      {lot.targetMean} {lot.unit}
                    </td>
                    <td className="py-1.5 px-2 text-right tabular-nums text-slate-700 font-semibold">
                      ±{lot.targetSd} <span className="text-slate-400">({cv}%)</span>
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono text-[9px] text-amber-800 tabular-nums">
                      {low2} – {high2}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono text-[9px] text-rose-800 tabular-nums">
                      {low3} – {high3}
                    </td>
                    <td className="py-1.5 px-2 text-center">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditLot(lot)}
                          className="p-1 text-slate-500 hover:text-indigo-700 rounded"
                          title="Edit lot"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteLot(lot)}
                          className="p-1 text-slate-400 hover:text-rose-600 rounded"
                          title="Delete lot"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* ANALYZER MODAL */}
      {instModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900">
                {editingInstId ? "Edit Analyzer" : "Add Laboratory Analyzer"}
              </h3>
              <button
                type="button"
                onClick={() => setInstModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveInstrument} className="p-4 space-y-3 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Analyzer Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={instName}
                  onChange={(e) => setInstName(e.target.value)}
                  placeholder="e.g. ERBA XL-640 Automated Chemistry"
                  className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-indigo-500 focus:bg-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Short Code <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={instCode}
                    onChange={(e) => setInstCode(e.target.value)}
                    placeholder="e.g. XL-640"
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-indigo-500 focus:bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Service Group</label>
                  <input
                    type="text"
                    value={instSg}
                    onChange={(e) => setInstSg(e.target.value)}
                    placeholder="BIOCHEMISTRY"
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-indigo-500 focus:bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Department</label>
                  <input
                    type="text"
                    value={instDept}
                    onChange={(e) => setInstDept(e.target.value)}
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-indigo-500 focus:bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Serial Number</label>
                  <input
                    type="text"
                    value={instSerial}
                    onChange={(e) => setInstSerial(e.target.value)}
                    placeholder="Optional"
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-indigo-500 focus:bg-white"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setInstModalOpen(false)}
                  className="px-3 py-1.5 border border-slate-300 text-slate-700 rounded-lg font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-indigo-600 text-white rounded-lg font-bold hover:bg-indigo-700"
                >
                  Save Analyzer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* QC LOT MODAL */}
      {lotModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-visible">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 rounded-t-xl flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900">
                {editingLotId ? "Edit Control Lot" : "Add QC Control Lot"}
              </h3>
              <button
                type="button"
                onClick={() => setLotModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveLot} className="p-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Analyzer <span className="text-rose-500">*</span>
                  </label>
                  <select
                    required
                    value={lotInstId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setLotInstId(nextId);
                      const matched = instrumentMap.get(nextId);
                      if (matched) setLotSg(matched.serviceGroup);
                    }}
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-900 outline-none focus:border-violet-500 focus:bg-white"
                  >
                    {instruments.map((inst) => (
                      <option key={inst.id} value={inst.id}>
                        {inst.code} — {inst.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Control Level <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={lotLevel}
                    onChange={(e) => setLotLevel(e.target.value as QcLevel)}
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-900 outline-none focus:border-violet-500 focus:bg-white"
                  >
                    <option value="L1">Level 1 (Normal)</option>
                    <option value="L2">Level 2 (Abnormal / High)</option>
                    <option value="L3">Level 3 (Special)</option>
                  </select>
                </div>
              </div>

              {/* Parameter Name with Auto-Suggest */}
              <div className="relative">
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Parameter / Analyte Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={lotParam}
                  onFocus={() => setParamSuggestOpen(true)}
                  onBlur={() => setTimeout(() => setParamSuggestOpen(false), 120)}
                  onChange={(e) => {
                    setLotParam(e.target.value);
                    setParamSuggestOpen(true);
                  }}
                  placeholder="Type to search or enter parameter (e.g. Glucose, Creatinine, HB)..."
                  className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-violet-500 focus:bg-white"
                  autoComplete="off"
                />
                {paramSuggestOpen && paramSuggestions.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1 z-50 bg-white border border-slate-200 rounded-lg shadow-xl max-h-40 overflow-y-auto py-1">
                    {paramSuggestions.map((s) => (
                      <button
                        key={s.name}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setLotParam(s.name);
                          if (s.serviceGroup) setLotSg(s.serviceGroup);
                          setParamSuggestOpen(false);
                        }}
                        className="w-full px-2.5 py-1 text-left text-[11px] text-slate-800 hover:bg-violet-50 flex items-center justify-between"
                      >
                        <span className="font-semibold truncate">{s.name}</span>
                        <span className="text-[9px] text-slate-400">{s.serviceGroup}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Unit</label>
                  <input
                    type="text"
                    value={lotUnit}
                    onChange={(e) => setLotUnit(e.target.value)}
                    placeholder="mg/dL"
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-violet-500 focus:bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Lot No <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={lotNumber}
                    onChange={(e) => {
                      const val = e.target.value;
                      setLotNumber(val);
                      if (!editingLotId) {
                        setLotLevel(detectQcLevelFromLotNumber(val, lotLevel));
                      }
                    }}
                    placeholder="BIORAD-88101"
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-violet-500 focus:bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Expiry Date</label>
                  <input
                    type="date"
                    value={lotExpiry}
                    onChange={(e) => setLotExpiry(e.target.value)}
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 outline-none focus:border-violet-500 focus:bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Target Mean <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={lotMean}
                    onChange={(e) => setLotMean(e.target.value)}
                    placeholder="e.g. 92.0"
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-violet-500 focus:bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Target SD (&gt; 0) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={lotSd}
                    onChange={(e) => setLotSd(e.target.value)}
                    placeholder="e.g. 2.8"
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-violet-500 focus:bg-white"
                  />
                </div>
              </div>

              <div className="p-2 rounded bg-violet-50 border border-violet-200 text-[10.5px] text-violet-900 font-semibold">
                Target CV%: <strong>{previewCv}%</strong>
                {Number.isFinite(meanNum) && Number.isFinite(sdNum) && sdNum > 0 && (
                  <>
                    {" · "}±2 SD: {(meanNum - 2 * sdNum).toFixed(2)} – {(meanNum + 2 * sdNum).toFixed(2)}
                    {" · "}±3 SD: {(meanNum - 3 * sdNum).toFixed(2)} – {(meanNum + 3 * sdNum).toFixed(2)}
                  </>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setLotModalOpen(false)}
                  className="px-3 py-1.5 border border-slate-300 text-slate-700 rounded-lg font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-violet-600 text-white rounded-lg font-bold hover:bg-violet-700"
                >
                  Save QC Lot
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
