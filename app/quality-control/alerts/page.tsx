"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  X,
  RefreshCw,
  LineChart,
  ShieldAlert,
} from "lucide-react";
import type { QcInstrument, QcLotConfig, QcRunEntry } from "../qcTypes";
import { WESTGARD_RULE_INFO } from "../qcEngine";

const PRESET_CAPAS = [
  "Repeated QC run with fresh aliquot — passed within ±2 SD.",
  "Recalibrated assay and re-verified L1/L2 QC within limits.",
  "Replaced deteriorated reagent / control vial and repeated run.",
  "Performed probe wash / prime maintenance and re-ran QC successfully.",
];

export default function WestgardAlertsPage() {
  const [instruments, setInstruments] = useState<QcInstrument[]>([]);
  const [lots, setLots] = useState<QcLotConfig[]>([]);
  const [runs, setRuns] = useState<QcRunEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [reviewFilter, setReviewFilter] = useState<"open" | "all" | "reviewed">("open");
  const [severityFilter, setSeverityFilter] = useState<"ALL" | "REJECT" | "WARN">("ALL");
  const [instrumentFilter, setInstrumentFilter] = useState("all");

  const [reviewingRun, setReviewingRun] = useState<QcRunEntry | null>(null);
  const [capaText, setCapaText] = useState("");
  const [reviewerName, setReviewerName] = useState("QC Supervisor");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const showBanner = (type: "success" | "error", text: string) => {
    setBanner({ type, text });
    setTimeout(() => setBanner(null), 4000);
  };

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/quality-control?status=ALERT", { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load alerts");
      const data = await res.json();
      setInstruments(data.instruments || []);
      setLots(data.lots || []);
      setRuns(data.runs || []);
    } catch (err) {
      console.error(err);
      showBanner("error", "Unable to load Westgard alerts.");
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
  const lotMap = useMemo(() => new Map(lots.map((l) => [l.id, l])), [lots]);

  const filteredAlerts = useMemo(() => {
    return runs.filter((r) => {
      if (instrumentFilter !== "all" && r.instrumentId !== instrumentFilter) return false;
      if (severityFilter !== "ALL" && r.westgardStatus !== severityFilter) return false;
      const isReviewed = Boolean(r.reviewedBy && r.reviewedBy.trim());
      if (reviewFilter === "open" && isReviewed) return false;
      if (reviewFilter === "reviewed" && !isReviewed) return false;
      return true;
    });
  }, [runs, instrumentFilter, severityFilter, reviewFilter]);

  const openModalForRun = (run: QcRunEntry) => {
    setReviewingRun(run);
    setCapaText(run.correctiveAction || "");
    setReviewerName(run.reviewedBy || "QC Supervisor");
  };

  const handleSaveCapa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewingRun || !capaText.trim()) return;
    setIsSubmitting(true);
    try {
      const res = await fetch("/api/quality-control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "review_violation",
          id: reviewingRun.id,
          correctiveAction: capaText.trim(),
          reviewedBy: reviewerName.trim() || "QC Supervisor",
        }),
      });
      if (!res.ok) throw new Error("Failed to save CAPA sign-off");
      showBanner("success", `Signed CAPA for ${reviewingRun.parameterName} (${reviewingRun.level})`);
      setReviewingRun(null);
      window.dispatchEvent(new Event("qc-data-updated"));
      await loadData();
    } catch {
      showBanner("error", "Failed to save corrective action.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="p-3 sm:p-4 max-w-full space-y-3">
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

      {/* FILTER BAR */}
      <div className="bg-white rounded-lg border border-slate-200 shadow-2xs px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <ShieldAlert className="h-4 w-4 text-rose-600" />
          <h1 className="text-xs sm:text-sm font-black text-slate-900">
            Westgard Rule Violations &amp; CAPA Register
          </h1>

          <div className="flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200 text-[9.5px] font-bold">
            {(
              [
                { id: "open", label: "Open Alerts" },
                { id: "reviewed", label: "CAPA Signed" },
                { id: "all", label: "All Exceptions" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setReviewFilter(tab.id)}
                className={`px-2 py-0.5 rounded transition-all ${
                  reviewFilter === tab.id
                    ? "bg-white text-violet-800 shadow-2xs font-black"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200 text-[9.5px] font-bold">
            {(["ALL", "REJECT", "WARN"] as const).map((sev) => (
              <button
                key={sev}
                type="button"
                onClick={() => setSeverityFilter(sev)}
                className={`px-2 py-0.5 rounded transition-all ${
                  severityFilter === sev
                    ? "bg-white text-slate-900 shadow-2xs font-black"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {sev}
              </button>
            ))}
          </div>

          <select
            value={instrumentFilter}
            onChange={(e) => setInstrumentFilter(e.target.value)}
            className="px-2 py-1 bg-slate-50 border border-slate-200 rounded-md text-[10px] font-bold text-slate-800 outline-none"
          >
            <option value="all">All Analyzers</option>
            {instruments.map((inst) => (
              <option key={inst.id} value={inst.id}>
                {inst.code} — {inst.name}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => void loadData()}
          disabled={isLoading}
          className="p-1.5 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md text-slate-700"
          title="Refresh"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin text-violet-600" : ""}`} />
        </button>
      </div>

      {/* ALERTS TABLE */}
      <div className="bg-white rounded-lg border border-slate-200 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[10px]">
            <thead className="bg-slate-900 text-slate-100 uppercase tracking-wider text-[8.5px]">
              <tr>
                <th className="py-2 px-2.5">Date</th>
                <th className="py-2 px-2">Analyzer / Parameter</th>
                <th className="py-2 px-2 text-center">Level &amp; Lot</th>
                <th className="py-2 px-2 text-right">Measured (Z-Score)</th>
                <th className="py-2 px-2">Rule Triggered</th>
                <th className="py-2 px-2">CAPA / Corrective Action</th>
                <th className="py-2 px-2.5 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80">
              {filteredAlerts.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    No Westgard rule alerts match this view.
                  </td>
                </tr>
              ) : (
                filteredAlerts.map((r) => {
                  const inst = instrumentMap.get(r.instrumentId);
                  const lot = lotMap.get(r.lotId);
                  const isReject = r.westgardStatus === "REJECT";
                  const primaryRule = r.violatedRules[0];
                  const ruleInfo = primaryRule ? WESTGARD_RULE_INFO[primaryRule] : null;
                  return (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <td className="py-2 px-2.5 font-mono text-slate-700 whitespace-nowrap">
                        {r.runDate} <div className="text-[8.5px] text-slate-400">{r.runTime}</div>
                      </td>
                      <td className="py-2 px-2">
                        <div className="font-bold text-slate-900">{r.parameterName}</div>
                        <div className="text-[9px] text-slate-500">{inst?.name || "Analyzer"}</div>
                      </td>
                      <td className="py-2 px-2 text-center">
                        <span className="px-1.5 py-0 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 font-black text-[9px]">
                          {r.level}
                        </span>
                        <div className="text-[8.5px] font-mono text-slate-500 mt-0.5">
                          {lot?.lotNumber || ""}
                        </div>
                      </td>
                      <td className="py-2 px-2 text-right tabular-nums">
                        <div className="font-black text-slate-900">
                          {r.value} {lot?.unit || ""}
                        </div>
                        <div className={`text-[9px] font-bold ${isReject ? "text-rose-700" : "text-amber-700"}`}>
                          {r.zScore > 0 ? `+${r.zScore}` : r.zScore} SD
                        </div>
                      </td>
                      <td className="py-2 px-2">
                        <span
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-black text-[8.5px] ${
                            isReject
                              ? "bg-rose-100 text-rose-800"
                              : "bg-amber-100 text-amber-900"
                          }`}
                        >
                          <AlertTriangle className="h-2.5 w-2.5" />
                          {r.violatedRules.join(", ")} ({r.westgardStatus})
                        </span>
                        {ruleInfo && (
                          <div className="text-[9px] text-slate-500 mt-0.5 max-w-[220px]">
                            {ruleInfo.description}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-2 max-w-[240px]">
                        {r.reviewedBy ? (
                          <div className="bg-emerald-50 border border-emerald-200 rounded p-1.5 text-[9.5px] text-emerald-900">
                            <div className="font-bold flex items-center gap-1 text-emerald-800">
                              <CheckCircle2 className="h-3 w-3" />
                              Signed by {r.reviewedBy}
                            </div>
                            <div className="mt-0.5">{r.correctiveAction}</div>
                          </div>
                        ) : (
                          <span className="text-[9.5px] font-semibold text-rose-700">
                            Open — Action required before patient release
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-2.5 text-center space-y-1">
                        <button
                          type="button"
                          onClick={() => openModalForRun(r)}
                          className="w-full px-2 py-1 rounded bg-violet-600 hover:bg-violet-700 text-white text-[9px] font-bold shadow-2xs"
                        >
                          {r.reviewedBy ? "Edit CAPA" : "Log CAPA"}
                        </button>
                        <Link
                          href={`/quality-control/levey-jennings?instrumentId=${encodeURIComponent(
                            r.instrumentId
                          )}&parameter=${encodeURIComponent(r.parameterName)}`}
                          className="w-full inline-flex items-center justify-center gap-1 px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-[9px] font-bold"
                        >
                          <LineChart className="h-3 w-3" /> L-J
                        </Link>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* CAPA SIGN-OFF MODAL */}
      {reviewingRun && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black text-slate-900">
                  Corrective Action &amp; Supervisor Sign-Off
                </h3>
                <p className="text-[10px] text-slate-500">
                  {reviewingRun.parameterName} ({reviewingRun.level}) · {reviewingRun.runDate} ·{" "}
                  {reviewingRun.violatedRules.join(", ")}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReviewingRun(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCapa} className="p-4 space-y-3 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Quick CAPA Templates
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {PRESET_CAPAS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setCapaText(preset)}
                      className="px-2 py-1 rounded bg-slate-100 hover:bg-violet-50 border border-slate-200 hover:border-violet-200 text-[10px] text-slate-700 text-left"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Root Cause &amp; Corrective Action <span className="text-rose-500">*</span>
                </label>
                <textarea
                  rows={3}
                  required
                  value={capaText}
                  onChange={(e) => setCapaText(e.target.value)}
                  placeholder="Describe investigation steps, troubleshooting, and repeat QC verification..."
                  className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-violet-500 focus:bg-white resize-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Reviewed / Signed By <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={reviewerName}
                  onChange={(e) => setReviewerName(e.target.value)}
                  className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-violet-500 focus:bg-white"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setReviewingRun(null)}
                  className="px-3 py-1.5 border border-slate-300 text-slate-700 rounded-lg text-xs font-semibold hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || !capaText.trim()}
                  className="px-4 py-1.5 bg-violet-600 text-white rounded-lg text-xs font-bold hover:bg-violet-700 disabled:opacity-50"
                >
                  {isSubmitting ? "Saving..." : "Sign Off CAPA"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
