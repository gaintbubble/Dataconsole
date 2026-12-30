"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import {
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Cpu,
  RefreshCw,
  LineChart,
  ClipboardPlus,
  ArrowUpRight,
  Layers,
} from "lucide-react";
import type {
  QcDashboardSummary,
  QcInstrument,
  QcLotConfig,
  QcRunEntry,
  WestgardRuleCode,
} from "./qcTypes";
import { WESTGARD_RULE_INFO, calculateRunStatistics } from "./qcEngine";

export default function QualityControlDashboardPage() {
  const [summary, setSummary] = useState<QcDashboardSummary | null>(null);
  const [instruments, setInstruments] = useState<QcInstrument[]>([]);
  const [lots, setLots] = useState<QcLotConfig[]>([]);
  const [runs, setRuns] = useState<QcRunEntry[]>([]);
  const [selectedInstrumentId, setSelectedInstrumentId] = useState<string>("all");
  const [isLoading, setIsLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const qs =
        selectedInstrumentId && selectedInstrumentId !== "all"
          ? `?instrumentId=${encodeURIComponent(selectedInstrumentId)}`
          : "";
      const res = await fetch(`/api/quality-control${qs}`, { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load QC dashboard");
      const data = await res.json();
      setSummary(data.summary);
      setInstruments(data.instruments || []);
      setLots(data.lots || []);
      setRuns(data.runs || []);
    } catch (err) {
      console.error(err);
      setBanner({ type: "error", text: "Unable to load Quality Control metrics." });
    } finally {
      setIsLoading(false);
    }
  }, [selectedInstrumentId]);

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

  const instrumentMap = useMemo(() => {
    const map = new Map<string, QcInstrument>();
    instruments.forEach((i) => map.set(i.id, i));
    return map;
  }, [instruments]);

  const filteredLots = useMemo(() => {
    return selectedInstrumentId === "all"
      ? lots
      : lots.filter((l) => l.instrumentId === selectedInstrumentId);
  }, [lots, selectedInstrumentId]);

  const lotPerformanceRows = useMemo(() => {
    const runsByLot = new Map<string, QcRunEntry[]>();
    for (const r of runs) {
      const list = runsByLot.get(r.lotId) || [];
      list.push(r);
      runsByLot.set(r.lotId, list);
    }

    return filteredLots.map((lot) => {
      const lotRuns = runsByLot.get(lot.id) || [];
      const stats = calculateRunStatistics(lotRuns);
      const latestRun = lotRuns[0] || null; // API returns descending chronological order
      const targetCv =
        lot.targetMean > 0 ? Number(((lot.targetSd / lot.targetMean) * 100).toFixed(2)) : 0;
      return {
        lot,
        instrument: instrumentMap.get(lot.instrumentId),
        stats,
        latestRun,
        targetCv,
      };
    });
  }, [filteredLots, runs, instrumentMap]);

  const recentAlerts = useMemo(() => {
    return runs.filter((r) => r.westgardStatus !== "PASS").slice(0, 8);
  }, [runs]);

  const viewStats = useMemo(() => calculateRunStatistics(runs), [runs]);

  const ruleCodes: WestgardRuleCode[] = ["1-3s", "2-2s", "R-4s", "4-1s", "10x", "1-2s"];

  return (
    <div className="p-3 sm:p-4 max-w-full space-y-3">
      {banner && (
        <div
          className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center justify-between ${
            banner.type === "success"
              ? "bg-emerald-600 text-white"
              : "bg-rose-600 text-white"
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="underline text-[10px]">
            Dismiss
          </button>
        </div>
      )}

      {/* TOP FILTER & ACTION BAR */}
      <div className="bg-white rounded-lg border border-slate-200 shadow-2xs px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="h-7 w-7 rounded-md bg-violet-600/10 border border-violet-600/20 flex items-center justify-center text-violet-600 shrink-0">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <div>
            <h1 className="text-xs sm:text-sm font-black text-slate-900 leading-none">
              Internal Quality Control Overview
            </h1>
            <p className="text-[10px] text-slate-500 mt-0.5">
              Multi-rule Westgard evaluation, Levey-Jennings performance &amp; lot precision tracking
            </p>
          </div>

          <select
            value={selectedInstrumentId}
            onChange={(e) => setSelectedInstrumentId(e.target.value)}
            className="ml-2 px-2 py-1 bg-slate-50 border border-slate-200 rounded-md text-[10.5px] font-bold text-slate-800 outline-none focus:border-violet-500"
          >
            <option value="all">All Analyzers ({instruments.length})</option>
            {instruments.map((inst) => (
              <option key={inst.id} value={inst.id}>
                {inst.code} — {inst.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1.5">
          <Link
            href="/quality-control/daily-entry"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-violet-600 hover:bg-violet-700 text-white text-[10px] font-bold shadow-2xs"
          >
            <ClipboardPlus className="h-3.5 w-3.5" />
            <span>Enter Daily QC</span>
          </Link>
          <Link
            href="/quality-control/levey-jennings"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 text-[10px] font-bold"
          >
            <LineChart className="h-3.5 w-3.5 text-violet-600" />
            <span>L-J Charts</span>
          </Link>
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={isLoading}
            className="p-1.5 rounded-md bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700"
            title="Refresh"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin text-violet-600" : ""}`} />
          </button>
        </div>
      </div>

      {/* KPI STRIP */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="bg-white rounded-lg border border-slate-200 p-3 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[9.5px] font-extrabold uppercase tracking-wider text-slate-500">
              QC Acceptance Rate
            </span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-1 text-2xl font-black text-emerald-700 tabular-nums">
            {viewStats.acceptRatePct}%
          </div>
          <div className="mt-1 text-[10px] text-slate-500 font-semibold">
            {viewStats.passCount} Pass · {viewStats.warnCount} Warn · {viewStats.rejectCount} Reject
          </div>
        </div>

        <div className="bg-white rounded-lg border border-slate-200 p-3 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[9.5px] font-extrabold uppercase tracking-wider text-slate-500">
              Total Evaluated Runs
            </span>
            <Layers className="h-4 w-4 text-violet-600" />
          </div>
          <div className="mt-1 text-2xl font-black text-slate-900 tabular-nums">
            {viewStats.count.toLocaleString()}
          </div>
          <div className="mt-1 text-[10px] text-slate-500 font-semibold">
            Across {filteredLots.length} active control lot(s)
          </div>
        </div>

        <div className="bg-white rounded-lg border border-slate-200 p-3 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[9.5px] font-extrabold uppercase tracking-wider text-slate-500">
              Open Westgard Alerts
            </span>
            <AlertTriangle className="h-4 w-4 text-rose-600" />
          </div>
          <div className="mt-1 text-2xl font-black text-rose-700 tabular-nums">
            {summary?.unreviewedAlerts ?? 0}
          </div>
          <div className="mt-1 flex items-center justify-between text-[10px]">
            <span className="text-slate-500 font-semibold">Awaiting CAPA review</span>
            <Link
              href="/quality-control/alerts"
              className="font-bold text-violet-700 hover:underline inline-flex items-center gap-0.5"
            >
              Review <ArrowUpRight className="h-3 w-3" />
            </Link>
          </div>
        </div>

        <div className="bg-white rounded-lg border border-slate-200 p-3 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[9.5px] font-extrabold uppercase tracking-wider text-slate-500">
              Analyzers &amp; Control Lots
            </span>
            <Cpu className="h-4 w-4 text-indigo-600" />
          </div>
          <div className="mt-1 text-2xl font-black text-indigo-700 tabular-nums">
            {summary?.activeInstruments ?? instruments.length} / {summary?.activeLots ?? lots.length}
          </div>
          <div className="mt-1 flex items-center justify-between text-[10px]">
            <span className="text-slate-500 font-semibold">
              {summary?.expiringSoonLots ? `${summary.expiringSoonLots} lot(s) expiring <30d` : "All lots valid"}
            </span>
            <Link
              href="/quality-control/masters"
              className="font-bold text-indigo-700 hover:underline inline-flex items-center gap-0.5"
            >
              Manage <ArrowUpRight className="h-3 w-3" />
            </Link>
          </div>
        </div>
      </div>

      {/* WESTGARD RULE BREAKDOWN STRIP */}
      <div className="bg-white rounded-lg border border-slate-200 shadow-2xs p-2.5">
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-[10.5px] font-black uppercase tracking-wider text-slate-800">
            Westgard Rule Status Breakdown
          </h2>
          <Link
            href="/quality-control/alerts"
            className="text-[10px] font-bold text-violet-700 hover:underline"
          >
            View All Alerts &rarr;
          </Link>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {ruleCodes.map((code) => {
            const info = WESTGARD_RULE_INFO[code];
            const count = summary?.ruleBreakdown?.[code] ?? 0;
            const isWarn = info.severity === "WARN";
            return (
              <div
                key={code}
                title={info.description}
                className={`rounded-md border px-2.5 py-2 ${
                  count > 0
                    ? isWarn
                      ? "bg-amber-50/70 border-amber-200"
                      : "bg-rose-50/70 border-rose-200"
                    : "bg-slate-50 border-slate-200"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-slate-900">{code}</span>
                  <span
                    className={`px-1.5 py-0 rounded text-[8px] font-black ${
                      isWarn ? "bg-amber-200 text-amber-900" : "bg-rose-200 text-rose-900"
                    }`}
                  >
                    {info.severity}
                  </span>
                </div>
                <div className="text-lg font-black text-slate-900 mt-0.5 tabular-nums">{count}</div>
                <div className="text-[9px] text-slate-500 font-semibold truncate">{info.errorType}</div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
        {/* ACTIVE PARAMETER / LOT PERFORMANCE MATRIX */}
        <div className="xl:col-span-8 bg-white rounded-lg border border-slate-200 shadow-2xs overflow-hidden flex flex-col">
          <div className="px-3 py-2 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
            <h2 className="text-[11px] font-black uppercase tracking-wide text-slate-800">
              Parameter &amp; Control Lot Precision Matrix ({lotPerformanceRows.length})
            </h2>
            <span className="text-[9.5px] font-semibold text-slate-500">
              Click L-J to inspect full curve
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[10px]">
              <thead className="bg-slate-900 text-slate-100 uppercase tracking-wider text-[8.5px]">
                <tr>
                  <th className="py-2 px-2.5">Analyzer / Parameter</th>
                  <th className="py-2 px-2">Level &amp; Lot</th>
                  <th className="py-2 px-2 text-right">Target Mean ± SD</th>
                  <th className="py-2 px-2 text-right">Obs Mean / CV%</th>
                  <th className="py-2 px-2 text-right">Last Run</th>
                  <th className="py-2 px-2 text-center">Status</th>
                  <th className="py-2 px-2 text-center">Chart</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80">
                {lotPerformanceRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-slate-400">
                      No active QC lots configured.
                    </td>
                  </tr>
                ) : (
                  lotPerformanceRows.map(({ lot, instrument, stats, latestRun, targetCv }) => (
                    <tr key={lot.id} className="hover:bg-slate-50">
                      <td className="py-1.5 px-2.5">
                        <div className="font-bold text-slate-900">{lot.parameterName}</div>
                        <div className="text-[9px] text-slate-500">
                          {instrument?.code || "Analyzer"} · {lot.serviceGroup}
                        </div>
                      </td>
                      <td className="py-1.5 px-2">
                        <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 font-black text-[9px] mr-1">
                          {lot.level}
                        </span>
                        <span className="font-mono text-[9.5px] text-slate-600">{lot.lotNumber}</span>
                      </td>
                      <td className="py-1.5 px-2 text-right tabular-nums text-slate-700 font-semibold">
                        {lot.targetMean} ± {lot.targetSd} {lot.unit}
                        <div className="text-[8.5px] text-slate-400">Target CV: {targetCv}%</div>
                      </td>
                      <td className="py-1.5 px-2 text-right tabular-nums">
                        {stats.count > 0 ? (
                          <>
                            <span className="font-bold text-slate-900">{stats.observedMean}</span>{" "}
                            <span className="text-slate-500">({stats.observedCvPercent}%)</span>
                            <div className="text-[8.5px] text-slate-400">N={stats.count} runs</div>
                          </>
                        ) : (
                          <span className="text-slate-400">No runs</span>
                        )}
                      </td>
                      <td className="py-1.5 px-2 text-right tabular-nums">
                        {latestRun ? (
                          <>
                            <div className="font-bold text-slate-900">
                              {latestRun.value} {lot.unit}
                            </div>
                            <div className="text-[8.5px] text-slate-400">
                              {latestRun.runDate} ({latestRun.zScore > 0 ? "+" : ""}
                              {latestRun.zScore}z)
                            </div>
                          </>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-1.5 px-2 text-center">
                        {!latestRun ? (
                          <span className="text-slate-400 text-[9px]">Pending</span>
                        ) : latestRun.westgardStatus === "PASS" ? (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-black text-[8.5px]">
                            PASS
                          </span>
                        ) : latestRun.westgardStatus === "WARN" ? (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-black text-[8.5px]">
                            WARN ({latestRun.violatedRules.join(", ")})
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 font-black text-[8.5px]">
                            REJECT ({latestRun.violatedRules.join(", ")})
                          </span>
                        )}
                      </td>
                      <td className="py-1.5 px-2 text-center">
                        <Link
                          href={`/quality-control/levey-jennings?instrumentId=${encodeURIComponent(
                            lot.instrumentId
                          )}&parameter=${encodeURIComponent(lot.parameterName)}`}
                          className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded bg-violet-50 hover:bg-violet-100 text-violet-800 border border-violet-200 font-bold text-[9px]"
                        >
                          <LineChart className="h-3 w-3" />
                          <span>L-J</span>
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* RECENT WESTGARD ALERTS PANEL */}
        <div className="xl:col-span-4 bg-white rounded-lg border border-slate-200 shadow-2xs overflow-hidden flex flex-col">
          <div className="px-3 py-2 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <XCircle className="h-3.5 w-3.5 text-rose-600" />
              <h2 className="text-[11px] font-black uppercase tracking-wide text-slate-800">
                Recent Rule Exceptions
              </h2>
            </div>
            <Link
              href="/quality-control/alerts"
              className="text-[9.5px] font-bold text-violet-700 hover:underline"
            >
              Manage CAPA &rarr;
            </Link>
          </div>

          <div className="divide-y divide-slate-200/70 flex-1 overflow-y-auto max-h-[420px]">
            {recentAlerts.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                All QC runs are currently within control limits.
              </div>
            ) : (
              recentAlerts.map((alert) => {
                const inst = instrumentMap.get(alert.instrumentId);
                const isReject = alert.westgardStatus === "REJECT";
                return (
                  <div key={alert.id} className="p-2.5 hover:bg-slate-50 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-xs text-slate-900 truncate">
                        {alert.parameterName} ({alert.level})
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[8.5px] font-black shrink-0 ${
                          isReject
                            ? "bg-rose-100 text-rose-800"
                            : "bg-amber-100 text-amber-900"
                        }`}
                      >
                        {alert.violatedRules.join(", ")}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-slate-600">
                      <span>
                        {inst?.code || "Analyzer"} · Value:{" "}
                        <strong className="text-slate-900">{alert.value}</strong> ({alert.zScore > 0 ? "+" : ""}
                        {alert.zScore} SD)
                      </span>
                      <span className="font-mono text-[9px] text-slate-400">{alert.runDate}</span>
                    </div>
                    {alert.reviewedBy ? (
                      <div className="text-[9.5px] text-emerald-700 font-semibold bg-emerald-50 border border-emerald-200 rounded px-2 py-0.5">
                        CAPA Signed ({alert.reviewedBy}): {alert.correctiveAction || "Reviewed"}
                      </div>
                    ) : (
                      <div className="text-[9.5px] text-rose-700 font-semibold">
                        Pending supervisor review &amp; corrective action
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
