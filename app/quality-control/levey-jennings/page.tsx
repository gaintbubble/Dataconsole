"use client";

import React, { Suspense, useState, useEffect, useCallback, useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, FileSpreadsheet, Printer, RefreshCw, Tag, X } from "lucide-react";
import type {
  QcInstrument,
  QcLevel,
  QcLotConfig,
  QcParameterMaster,
  QcRunEntry,
} from "../qcTypes";
import { calculateRunStatistics } from "../qcEngine";
import ExcelLjUploadModal from "../components/ExcelLjUploadModal";
import {
  DEFAULT_INSTITUTE_PROFILE,
  buildInstituteContactLine,
  type InstituteProfile,
} from "@/app/metrics/instituteProfile";

const LEVEL_COLORS: Record<QcLevel, { stroke: string; fill: string; badge: string; headerBg: string }> = {
  L1: {
    stroke: "#2563eb",
    fill: "#2563eb",
    badge: "bg-blue-100 text-blue-900 border-blue-200",
    headerBg: "bg-blue-50/70 border-blue-200",
  },
  L2: {
    stroke: "#7c3aed",
    fill: "#7c3aed",
    badge: "bg-violet-100 text-violet-900 border-violet-200",
    headerBg: "bg-violet-50/70 border-violet-200",
  },
  L3: {
    stroke: "#0d9488",
    fill: "#0d9488",
    badge: "bg-teal-100 text-teal-900 border-teal-200",
    headerBg: "bg-teal-50/70 border-teal-200",
  },
};

function formatExpiryDmy(iso: string): string {
  const clean = String(iso || "").trim().slice(0, 10);
  const parts = clean.split("-");
  if (parts.length !== 3) return clean || "—";
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

function getSmartDecimals(mean: number, sd: number): number {
  const absSd = Math.abs(sd);
  if (absSd > 0 && absSd < 0.05) return 3;
  if (absSd > 0 && absSd < 0.5) return 2;
  if (Math.abs(mean) >= 50) return 2;
  if (Math.abs(mean) >= 10) return 2;
  return 2;
}

function fmtVal(val: number, dec: number): string {
  if (!Number.isFinite(val)) return "—";
  return Number(val.toFixed(dec)).toString();
}

function extractUploadedLevelLabel(levelRuns: QcRunEntry[]): string {
  for (const r of levelRuns) {
    const m = (r.comment || "").match(/Uploaded as\s+(.+)$/i);
    if (m) return m[1].trim();
  }
  return "";
}

function IndividualLevelLjCard({
  lot,
  levelRuns,
  instrumentName,
  manufacturer,
  department,
  instituteProfile,
  pageNumber,
  totalPages,
  showViolationLabels,
  approvedByOverride,
}: {
  lot: QcLotConfig;
  levelRuns: QcRunEntry[];
  instrumentName: string;
  manufacturer: string;
  department: string;
  instituteProfile: InstituteProfile;
  pageNumber: number;
  totalPages: number;
  showViolationLabels: boolean;
  approvedByOverride?: string;
}) {
  const [hoverRun, setHoverRun] = useState<QcRunEntry | null>(null);
  const stats = useMemo(() => calculateRunStatistics(levelRuns), [levelRuns]);
  const color = LEVEL_COLORS[lot.level];
  const sourceLabel = useMemo(() => extractUploadedLevelLabel(levelRuns), [levelRuns]);

  const mean = lot.targetMean;
  const sd = lot.targetSd > 0 ? lot.targetSd : Math.max(stats.observedSd, 0.01);
  const dec = getSmartDecimals(mean, sd);
  const sdDec = Math.max(2, dec + (sd < 0.1 ? 1 : 0));
  const muPct = Number((stats.observedCvPercent * 2).toFixed(1));

  const sdLevels = [
    { z: 3, label: "+3SD", val: mean + 3 * sd, color: "#dc2626", bg: "bg-rose-50 border-rose-200 text-rose-800" },
    { z: 2, label: "+2SD", val: mean + 2 * sd, color: "#d97706", bg: "bg-amber-50 border-amber-200 text-amber-800" },
    { z: 1, label: "+1SD", val: mean + 1 * sd, color: "#64748b", bg: "bg-slate-50 border-slate-200 text-slate-700" },
    { z: 0, label: "Mean", val: mean, color: "#0f172a", bg: "bg-slate-900 border-slate-900 text-white" },
    { z: -1, label: "-1SD", val: mean - 1 * sd, color: "#64748b", bg: "bg-slate-50 border-slate-200 text-slate-700" },
    { z: -2, label: "-2SD", val: mean - 2 * sd, color: "#d97706", bg: "bg-amber-50 border-amber-200 text-amber-800" },
    { z: -3, label: "-3SD", val: mean - 3 * sd, color: "#dc2626", bg: "bg-rose-50 border-rose-200 text-rose-800" },
  ];

  // SVG Geometry — full Landscape A4 proportions (1 level per A4 sheet)
  const svgW = 900;
  const svgH = 290;
  const padL = 58;
  const padR = 48;
  const padT = 18;
  const padB = 28;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const yFromZ = (z: number) => {
    const clamped = Math.max(-4, Math.min(4, z));
    return padT + ((4 - clamped) / 8) * plotH;
  };

  const xFromIdx = (idx: number) => {
    if (levelRuns.length <= 1) return padL + plotW / 2;
    return padL + (idx / (levelRuns.length - 1)) * plotW;
  };

  const points = levelRuns.map((run, idx) => {
    const z = sd > 0 ? (run.value - mean) / sd : run.zScore;
    return { run, z, x: xFromIdx(idx), y: yFromZ(z) };
  });

  const polylinePts = points.map((p) => `${p.x},${p.y}`).join(" ");
  const showValueLabels = levelRuns.length <= 35;
  const displayLevel =
    sourceLabel && sourceLabel.toUpperCase() !== lot.level
      ? `${lot.level} (${sourceLabel})`
      : lot.level;

  const logRowClass =
    levelRuns.length > 26
      ? "h-[14.5px] leading-[14px] text-[7px]"
      : levelRuns.length > 18
        ? "h-[17px] leading-[16.5px] text-[8px]"
        : "h-[21px] leading-[20px] text-[8.5px]";
  const displayDept =
    instituteProfile.subHeading?.trim() ||
    (department ? `Department of ${department}` : "Department of Laboratory Medicine");

  return (
    <div className="bg-white rounded-xl border border-slate-300 shadow-2xs overflow-hidden break-inside-avoid print:border-0 print:rounded-none print:shadow-none print:overflow-visible">
      {/* ================================================================ */}
      {/* DEDICATED PRINT REPORT (EXACT ASRAM ACADEMY LANDSCAPE PDF STYLE) */}
      {/* ================================================================ */}
      <div className="hidden print:flex print:flex-col print:h-[208mm] print:w-full print:box-border print:relative print:p-[10mm] print:bg-white print:text-[#0f172a] font-sans">
        {/* Centered Navy Institutional Header */}
        <div className="text-center border-b-2 border-black pb-3 mb-5 w-full shrink-0">
          <div className="flex items-center justify-center gap-6">
            {instituteProfile.logoDataUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={instituteProfile.logoDataUrl}
                alt={instituteProfile.instituteName}
                className="h-[58px] w-auto object-contain shrink-0"
              />
            )}
            <div>
              <h1 className="text-[19px] font-black text-[#000080] uppercase leading-tight m-0 tracking-tight">
                {instituteProfile.instituteName}
              </h1>
              <h2 className="text-[11px] font-bold text-[#475569] uppercase tracking-[2px] mt-1 m-0">
                {displayDept}
              </h2>
            </div>
          </div>
        </div>

        {/* 2-Column Body: Left = Analytical Log | Right = Chart + 4 Stat Cards + 5 Meta Boxes */}
        <div className="grid grid-cols-[175px_1fr] gap-7 flex-1 items-start min-h-0">
          {/* Left: Analytical Log (single column, exact HTML light border style) */}
          <div className="text-center">
            <h3 className="text-[9px] font-extrabold text-[#64748b] uppercase tracking-[0.06em] border-b border-[#e2e8f0] pb-1 mb-2">
              Analytical Log
            </h3>
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-[#f8fafc]">
                  <th className="text-[8.5px] font-bold text-[#0f172a] border border-[#e2e8f0] px-2 py-1 text-center">
                    Date
                  </th>
                  <th className="text-[8.5px] font-bold text-[#0f172a] border border-[#e2e8f0] px-2 py-1 text-center">
                    Value
                  </th>
                </tr>
              </thead>
              <tbody className="bg-white">
                {levelRuns.map((r) => (
                  <tr key={r.id}>
                    <td className={`border border-[#e2e8f0] px-1.5 text-center font-mono text-[#1e293b] whitespace-nowrap ${logRowClass}`}>
                      {formatExpiryDmy(r.runDate)}
                    </td>
                    <td className={`border border-[#e2e8f0] px-1.5 text-center font-bold text-[#0f172a] tabular-nums whitespace-nowrap ${logRowClass}`}>
                      {Number.isFinite(r.value) ? fmtVal(r.value, Math.max(0, dec > 2 ? 2 : dec)) : r.value}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Right: Title + Chart + 4 Navy Stat Cards + 5 Metadata Boxes */}
          <div className="min-w-0">
            <div className="flex items-baseline justify-between mb-2">
              <div className="text-left">
                <span className="text-[9px] font-extrabold text-[#64748b] uppercase tracking-[0.06em]">
                  Levey-Jennings:
                </span>
                <span className="text-[20px] font-black text-[#000080] ml-2 tracking-tight">
                  {lot.parameterName}
                </span>
              </div>
              <span className="text-[8.5px] font-bold text-[#64748b] uppercase tracking-wider">
                {displayLevel}
              </span>
            </div>

            {/* Clean Bordered Chart Frame (matches on-screen application graph style) */}
            <div className="border border-[#e2e8f0] rounded p-2 bg-white mb-4">
              <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-auto max-h-[84mm] block select-none">
                {/* Acceptable ±2SD Zone */}
                <rect x={padL} y={yFromZ(2)} width={plotW} height={yFromZ(-2) - yFromZ(2)} fill="#ecfdf5" opacity={0.75} />
                {/* Warning ±2SD..±3SD Zones */}
                <rect x={padL} y={yFromZ(3)} width={plotW} height={yFromZ(2) - yFromZ(3)} fill="#fffbeb" opacity={0.85} />
                <rect x={padL} y={yFromZ(-2)} width={plotW} height={yFromZ(-3) - yFromZ(-2)} fill="#fffbeb" opacity={0.85} />

                {/* Horizontal SD Reference Lines with Actual Value (left) & SD Label (right) */}
                {sdLevels.map((lvl) => {
                  const y = yFromZ(lvl.z);
                  const abs = Math.abs(lvl.z);
                  const dash = lvl.z === 0 ? undefined : abs === 1 ? "3 4" : "5 3";
                  return (
                    <g key={lvl.z}>
                      <line
                        x1={padL}
                        y1={y}
                        x2={svgW - padR}
                        y2={y}
                        stroke={lvl.color}
                        strokeWidth={lvl.z === 0 ? 1.5 : 1}
                        strokeDasharray={dash}
                      />
                      <text
                        x={padL - 7}
                        y={y + 3}
                        textAnchor="end"
                        fontSize={9.5}
                        fontWeight={lvl.z === 0 || abs >= 2 ? 700 : 600}
                        fill={lvl.color}
                      >
                        {fmtVal(lvl.val, dec)}
                      </text>
                      <text
                        x={svgW - padR + 6}
                        y={y + 3}
                        textAnchor="start"
                        fontSize={9}
                        fontWeight={lvl.z === 0 || abs >= 2 ? 700 : 500}
                        fill={lvl.color}
                      >
                        {lvl.label}
                      </text>
                    </g>
                  );
                })}

                {/* Vertical Grid & Date Ticks */}
                {points.map(({ run, x }, idx) => {
                  const step = points.length > 16 ? Math.ceil(points.length / 10) : 1;
                  const showTick = idx % step === 0 || idx === points.length - 1;
                  if (!showTick) return null;
                  return (
                    <g key={`${run.id}-pgrid`}>
                      <line x1={x} y1={padT} x2={x} y2={svgH - padB} stroke="#e2e8f0" strokeWidth={0.75} />
                      <text
                        x={x}
                        y={svgH - 12}
                        textAnchor="middle"
                        fontSize={8.5}
                        fontWeight={600}
                        fill="#64748b"
                      >
                        {run.runDate.slice(5)}
                      </text>
                    </g>
                  );
                })}

                {/* Connecting Line */}
                {points.length > 1 && (
                  <polyline fill="none" stroke={color.stroke} strokeWidth={2} points={polylinePts} opacity={0.9} />
                )}

                {/* Data Points + Value Labels + Westgard Tags */}
                {points.map(({ run, x, y, z }) => {
                  const isReject = run.westgardStatus === "REJECT";
                  const isWarn = run.westgardStatus === "WARN";
                  const dotFill = isReject ? "#dc2626" : isWarn ? "#d97706" : color.fill;
                  const labelY = z >= 0 ? y - 8 : y + 13;
                  return (
                    <g key={`${run.id}-ppt`}>
                      {(isReject || isWarn) && (
                        <circle cx={x} cy={y} r={6.5} fill="none" stroke={dotFill} strokeWidth={1.5} opacity={0.6} />
                      )}
                      <circle
                        cx={x}
                        cy={y}
                        r={isReject || isWarn ? 4.3 : 3.6}
                        fill={dotFill}
                        stroke="#ffffff"
                        strokeWidth={1.3}
                      />
                      {showValueLabels && (
                        <text
                          x={x}
                          y={labelY}
                          textAnchor="middle"
                          fontSize={8}
                          fontWeight={700}
                          fill={isReject ? "#b91c1c" : isWarn ? "#b45309" : "#1e293b"}
                        >
                          {run.value}
                        </text>
                      )}
                      {showViolationLabels && (isReject || isWarn) && (
                        <text
                          x={x}
                          y={z >= 0 ? y - 17 : y + 22}
                          textAnchor="middle"
                          fontSize={7.5}
                          fontWeight={800}
                          fill={dotFill}
                        >
                          {run.violatedRules[0] || run.westgardStatus}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* 4 Navy-Accent Stat Boxes (exact HTML style) */}
            <div className="grid grid-cols-4 gap-3 mb-4">
              <div className="border border-[#e2e8f0] border-t-[3px] border-t-[#000080] rounded-lg bg-[#f8fafc] py-2.5 px-2 text-center">
                <p className="text-[8px] font-extrabold text-[#64748b] uppercase tracking-[0.06em] mb-0.5">
                  Plots
                </p>
                <p className="text-[17px] font-black text-[#000080] leading-tight tabular-nums">
                  {stats.count}
                </p>
              </div>
              <div className="border border-[#e2e8f0] border-t-[3px] border-t-[#000080] rounded-lg bg-[#f8fafc] py-2.5 px-2 text-center">
                <p className="text-[8px] font-extrabold text-[#64748b] uppercase tracking-[0.06em] mb-0.5">
                  Mean
                </p>
                <p className="text-[17px] font-black text-[#000080] leading-tight tabular-nums">
                  {stats.count > 0 ? stats.observedMean.toFixed(dec) : mean.toFixed(dec)}
                </p>
              </div>
              <div className="border border-[#e2e8f0] border-t-[3px] border-t-[#000080] rounded-lg bg-[#f8fafc] py-2.5 px-2 text-center">
                <p className="text-[8px] font-extrabold text-[#64748b] uppercase tracking-[0.06em] mb-0.5">
                  SD
                </p>
                <p className="text-[17px] font-black text-[#000080] leading-tight tabular-nums">
                  {stats.count > 0 ? stats.observedSd.toFixed(sdDec) : sd.toFixed(sdDec)}
                </p>
              </div>
              <div className="border border-[#e2e8f0] border-t-[3px] border-t-[#000080] rounded-lg bg-[#f8fafc] py-2.5 px-2 text-center">
                <p className="text-[8px] font-extrabold text-[#64748b] uppercase tracking-[0.06em] mb-0.5">
                  CV (%)
                </p>
                <p className="text-[17px] font-black text-[#000080] leading-tight tabular-nums">
                  {stats.count > 0 ? `${stats.observedCvPercent.toFixed(2)}%` : "—"}
                </p>
              </div>
            </div>

            {/* 5-Column Metadata Box (exact HTML style) */}
            <div className="grid grid-cols-5 gap-2.5 text-left bg-[#f8fafc] px-4 py-2.5 rounded-lg border border-[#e2e8f0]">
              <div>
                <p className="text-[8.5px] font-extrabold text-[#64748b] uppercase tracking-[0.05em] mb-0.5">
                  Level
                </p>
                <p className="text-[10.5px] font-bold text-[#1e293b]">{displayLevel}</p>
              </div>
              <div>
                <p className="text-[8.5px] font-extrabold text-[#64748b] uppercase tracking-[0.05em] mb-0.5">
                  Lot No
                </p>
                <p className="text-[10.5px] font-bold text-[#1e293b] font-mono">{lot.lotNumber}</p>
              </div>
              <div>
                <p className="text-[8.5px] font-extrabold text-[#64748b] uppercase tracking-[0.05em] mb-0.5">
                  Expiry
                </p>
                <p className="text-[10.5px] font-bold text-[#1e293b] tabular-nums">
                  {formatExpiryDmy(lot.expiryDate)}
                </p>
              </div>
              <div>
                <p className="text-[8.5px] font-extrabold text-[#64748b] uppercase tracking-[0.05em] mb-0.5">
                  Manuf.
                </p>
                <p className="text-[10.5px] font-bold text-[#1e293b]">{manufacturer || "—"}</p>
              </div>
              <div>
                <p className="text-[8.5px] font-extrabold text-[#64748b] uppercase tracking-[0.05em] mb-0.5">
                  Instrument
                </p>
                <p className="text-[10.5px] font-bold text-[#1e293b]">{instrumentName}</p>
              </div>
            </div>

            {/* Subtle ±1SD / ±2SD / ±3SD Target Limits Reference Row */}
            <div className="mt-2 px-1 flex items-center justify-between text-[8px] font-bold text-[#475569] tabular-nums">
              <span>-3SD: <strong className="text-[#f43f5e]">{fmtVal(mean - 3 * sd, dec)}</strong></span>
              <span>-2SD: <strong className="text-[#f97316]">{fmtVal(mean - 2 * sd, dec)}</strong></span>
              <span>-1SD: <strong className="text-[#ca8a04]">{fmtVal(mean - 1 * sd, dec)}</strong></span>
              <span>Mean: <strong className="text-[#059669]">{fmtVal(mean, dec)}</strong></span>
              <span>+1SD: <strong className="text-[#ca8a04]">{fmtVal(mean + 1 * sd, dec)}</strong></span>
              <span>+2SD: <strong className="text-[#f97316]">{fmtVal(mean + 2 * sd, dec)}</strong></span>
              <span>+3SD: <strong className="text-[#f43f5e]">{fmtVal(mean + 3 * sd, dec)}</strong></span>
            </div>
          </div>
        </div>

        {/* Bottom-Left Fixed Approval Block (exact HTML style) + Subtle Page Counter */}
        <div className="flex items-end justify-between mt-auto pt-4 shrink-0">
          <div className="w-[230px] text-left">
            <div className="w-full border-b-2 border-black h-[22px] mb-1" />
            <p className="text-[8.5px] font-extrabold text-[#64748b] uppercase tracking-[0.05em] m-0">
              Approved By
            </p>
            <p className="text-[12px] font-black text-[#000080] uppercase m-0 leading-tight">
              {approvedByOverride?.trim() ||
                instituteProfile.authorizedSignatory ||
                "Laboratory In-Charge"}
            </p>
          </div>
          <div className="text-[8px] font-semibold text-[#64748b] tabular-nums">
            Page {pageNumber} of {totalPages}
          </div>
        </div>
      </div>

      {/* ================================================================ */}
      {/* INTERACTIVE ON-SCREEN CARD (HIDDEN ON PRINT)                     */}
      {/* ================================================================ */}
      <div className="print:hidden">
        {/* Colored Header Bar */}
        <div className={`px-3 py-1.5 border-b flex items-center justify-between gap-2 shrink-0 ${color.headerBg}`}>
          <div className="flex items-center gap-2 min-w-0">
            <span className={`px-2 py-0.5 rounded border text-[10.5px] font-black leading-tight shrink-0 ${color.badge}`}>
              {displayLevel}
            </span>
            <h3 className="text-xs font-black text-slate-900 truncate">
              {lot.parameterName}
            </h3>
            <span className="text-[11px] text-slate-600 font-semibold truncate">
              {instrumentName}
            </span>
          </div>

          <div className="flex items-center gap-1.5 text-[10px] font-bold shrink-0">
            <span className="px-2 py-0.5 rounded bg-white border border-slate-300 text-slate-800 tabular-nums">
              N = {stats.count}
            </span>
            <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 font-black text-emerald-800 tabular-nums">
              {stats.acceptRatePct}% Accept
            </span>
          </div>
        </div>

        {/* Main Split Body: LEFT = Single-Column Data Values | RIGHT = Chart + Bottom-Right Stats */}
        <div className="flex flex-col lg:flex-row">
          {/* LEFT SIDE: Single-Column Data Values Register */}
          <div className="lg:w-[172px] shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col">
            <div className="px-2 py-1 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-1 text-[9.5px] font-black uppercase tracking-wide text-slate-700 shrink-0">
              <span>QC Data Log ({levelRuns.length})</span>
              {lot.unit && <span className="font-semibold normal-case text-slate-500">{lot.unit}</span>}
            </div>
            <div className="flex-1 overflow-auto max-h-[390px]">
              <table className="w-full text-left border-collapse text-[10px] leading-tight">
                <thead className="sticky top-0 bg-slate-100 text-slate-700 uppercase tracking-tight text-[8px] border-b border-slate-200">
                  <tr>
                    <th className="py-1 pl-1.5 pr-1 w-7 text-center">S.No</th>
                    <th className="py-1 px-1">Date</th>
                    <th className="py-1 pl-1 pr-2 text-right">Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70">
                  {levelRuns.map((r, idx) => (
                    <tr
                      key={r.id}
                      title={r.correctiveAction || r.comment || `${r.runDate} ${r.runTime}`}
                      onMouseEnter={() => setHoverRun(r)}
                      onMouseLeave={() => setHoverRun(null)}
                      className={`transition-colors ${
                        hoverRun?.id === r.id
                          ? "bg-violet-50"
                          : idx % 2 === 1
                            ? "bg-slate-50/40"
                            : "bg-white"
                      }`}
                    >
                      <td className="py-1 pl-1.5 pr-1 text-center text-slate-500 font-semibold tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="py-1 px-1 font-mono text-slate-800 whitespace-nowrap">
                        {formatExpiryDmy(r.runDate)}
                      </td>
                      <td className="py-1 pl-1 pr-2 text-right font-bold tabular-nums text-slate-950 whitespace-nowrap">
                        {r.value}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* RIGHT SIDE: Chart (top) + Summary (bottom) */}
          <div className="flex-1 flex flex-col justify-between min-w-0">
            <div className="p-2 overflow-x-auto flex-1 flex flex-col justify-center">
              <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-auto min-w-[500px] select-none">
              {/* Acceptable ±2SD Zone */}
              <rect x={padL} y={yFromZ(2)} width={plotW} height={yFromZ(-2) - yFromZ(2)} fill="#ecfdf5" opacity={0.75} />
              {/* Warning ±2SD..±3SD Zones */}
              <rect x={padL} y={yFromZ(3)} width={plotW} height={yFromZ(2) - yFromZ(3)} fill="#fffbeb" opacity={0.85} />
              <rect x={padL} y={yFromZ(-2)} width={plotW} height={yFromZ(-3) - yFromZ(-2)} fill="#fffbeb" opacity={0.85} />

              {/* Horizontal SD Reference Lines with Actual Value (left) & SD Label (right) */}
              {sdLevels.map((lvl) => {
                const y = yFromZ(lvl.z);
                const abs = Math.abs(lvl.z);
                const dash = lvl.z === 0 ? undefined : abs === 1 ? "3 4" : "5 3";
                return (
                  <g key={lvl.z}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={svgW - padR}
                      y2={y}
                      stroke={lvl.color}
                      strokeWidth={lvl.z === 0 ? 1.5 : 1}
                      strokeDasharray={dash}
                    />
                    <text
                      x={padL - 7}
                      y={y + 3}
                      textAnchor="end"
                      fontSize={9.5}
                      fontWeight={lvl.z === 0 || abs >= 2 ? 700 : 600}
                      fill={lvl.color}
                    >
                      {fmtVal(lvl.val, dec)}
                    </text>
                    <text
                      x={svgW - padR + 6}
                      y={y + 3}
                      textAnchor="start"
                      fontSize={9}
                      fontWeight={lvl.z === 0 || abs >= 2 ? 700 : 500}
                      fill={lvl.color}
                    >
                      {lvl.label}
                    </text>
                  </g>
                );
              })}

              {/* Vertical Grid & Date Ticks */}
              {points.map(({ run, x }, idx) => {
                const step = points.length > 16 ? Math.ceil(points.length / 10) : 1;
                const showTick = idx % step === 0 || idx === points.length - 1;
                return (
                  <g key={`${run.id}-grid`}>
                    {showTick && (
                      <>
                        <line x1={x} y1={padT} x2={x} y2={svgH - padB} stroke="#e2e8f0" strokeWidth={0.75} />
                        <text
                          x={x}
                          y={svgH - 12}
                          textAnchor="middle"
                          fontSize={8.5}
                          fontWeight={600}
                          fill="#64748b"
                        >
                          {run.runDate.slice(5)}
                        </text>
                      </>
                    )}
                  </g>
                );
              })}

              {/* Connecting Line */}
              {points.length > 1 && (
                <polyline fill="none" stroke={color.stroke} strokeWidth={2} points={polylinePts} opacity={0.9} />
              )}

              {/* Data Points + Value Labels */}
              {points.map(({ run, x, y, z }) => {
                const isReject = run.westgardStatus === "REJECT";
                const isWarn = run.westgardStatus === "WARN";
                const dotFill = isReject ? "#dc2626" : isWarn ? "#d97706" : color.fill;
                const labelY = z >= 0 ? y - 8 : y + 13;
                return (
                  <g
                    key={run.id}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoverRun(run)}
                    onMouseLeave={() => setHoverRun(null)}
                  >
                    {(isReject || isWarn) && (
                      <circle cx={x} cy={y} r={6.5} fill="none" stroke={dotFill} strokeWidth={1.5} opacity={0.6} />
                    )}
                    <circle
                      cx={x}
                      cy={y}
                      r={isReject || isWarn ? 4.3 : 3.6}
                      fill={dotFill}
                      stroke="#ffffff"
                      strokeWidth={1.3}
                    />
                    {showValueLabels && (
                      <text
                        x={x}
                        y={labelY}
                        textAnchor="middle"
                        fontSize={8}
                        fontWeight={700}
                        fill={isReject ? "#b91c1c" : isWarn ? "#b45309" : "#1e293b"}
                      >
                        {run.value}
                      </text>
                    )}
                    {showViolationLabels && (isReject || isWarn) && (
                      <text
                        x={x}
                        y={z >= 0 ? y - 17 : y + 22}
                        textAnchor="middle"
                        fontSize={7.5}
                        fontWeight={800}
                        fill={dotFill}
                      >
                        {run.violatedRules[0] || run.westgardStatus}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>

            {hoverRun && (
              <div className="mt-1 px-2.5 py-1 rounded bg-slate-900 text-white text-[10px] inline-flex flex-wrap items-center gap-3 self-start print:hidden">
                <span className="font-bold">
                  {formatExpiryDmy(hoverRun.runDate)} {hoverRun.runTime}
                </span>
                <span>
                  Value: <strong>{hoverRun.value} {lot.unit}</strong>
                </span>
                <span>
                  Z: <strong>{hoverRun.zScore > 0 ? `+${hoverRun.zScore}` : hoverRun.zScore} SD</strong>
                </span>
                <span>
                  Status:{" "}
                  <strong
                    className={
                      hoverRun.westgardStatus === "REJECT"
                        ? "text-rose-300"
                        : hoverRun.westgardStatus === "WARN"
                          ? "text-amber-300"
                          : "text-emerald-300"
                    }
                  >
                    {hoverRun.westgardStatus}
                    {hoverRun.violatedRules.length > 0 ? ` (${hoverRun.violatedRules.join(", ")})` : ""}
                  </strong>
                </span>
              </div>
            )}
          </div>

          {/* RIGHT BOTTOM: Screen Pills View */}
          <div className="border-t border-slate-200 bg-slate-50/90 px-3 py-2 space-y-1.5 shrink-0">
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-1.5 text-[10px]">
              <div className="bg-white border border-slate-200 rounded px-2 py-1">
                <div className="text-[8px] font-bold uppercase text-slate-400">Lot No</div>
                <div className="font-mono font-black text-slate-900 truncate" title={lot.lotNumber}>
                  {lot.lotNumber}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded px-2 py-1">
                <div className="text-[8px] font-bold uppercase text-slate-400">Exp. Dt.</div>
                <div className="font-bold text-slate-900 tabular-nums whitespace-nowrap">
                  {formatExpiryDmy(lot.expiryDate)}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded px-2 py-1">
                <div className="text-[8px] font-bold uppercase text-slate-400">Runs</div>
                <div className="font-black text-slate-900 tabular-nums whitespace-nowrap">
                  {stats.count}{" "}
                  <span className="font-semibold text-[8.5px] text-slate-500">
                    ({stats.passCount}/{stats.warnCount}/{stats.rejectCount})
                  </span>
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded px-2 py-1">
                <div className="text-[8px] font-bold uppercase text-slate-400">Mean</div>
                <div className="font-black text-slate-900 tabular-nums">
                  {stats.count > 0 ? fmtVal(stats.observedMean, dec) : fmtVal(mean, dec)}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded px-2 py-1">
                <div className="text-[8px] font-bold uppercase text-slate-400">SD</div>
                <div className="font-black text-slate-900 tabular-nums">
                  {stats.count > 0 ? fmtVal(stats.observedSd, sdDec) : fmtVal(sd, sdDec)}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded px-2 py-1">
                <div className="text-[8px] font-bold uppercase text-slate-400">CV%</div>
                <div className="font-black text-slate-900 tabular-nums">
                  {stats.count > 0 ? `${stats.observedCvPercent.toFixed(1)}%` : "—"}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded px-2 py-1">
                <div className="text-[8px] font-bold uppercase text-slate-400">MU%</div>
                <div className="font-black text-slate-900 tabular-nums">
                  {stats.count > 0 ? `${muPct.toFixed(1)}%` : "—"}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {[...sdLevels].reverse().map((lvl) => (
                <div
                  key={lvl.label}
                  className={`px-2 py-0.5 rounded border text-[9.5px] font-bold tabular-nums flex items-center gap-1 ${lvl.bg}`}
                >
                  <span className="opacity-80">{lvl.label}:</span>
                  <span>{fmtVal(lvl.val, dec)}</span>
                </div>
              ))}
            </div>
          </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function LeveyJenningsContent() {
  const searchParams = useSearchParams();
  const initialInstrument = searchParams.get("instrumentId") || "";
  const initialParam = searchParams.get("parameter") || "";

  const [instruments, setInstruments] = useState<QcInstrument[]>([]);
  const [lots, setLots] = useState<QcLotConfig[]>([]);
  const [runs, setRuns] = useState<QcRunEntry[]>([]);
  const [parameterMasters, setParameterMasters] = useState<QcParameterMaster[]>([]);
  const [instituteProfile, setInstituteProfile] = useState<InstituteProfile>({
    ...DEFAULT_INSTITUTE_PROFILE,
  });
  const [isLoading, setIsLoading] = useState(true);

  const [selectedInstrumentId, setSelectedInstrumentId] = useState(initialInstrument);
  const [selectedParameter, setSelectedParameter] = useState(initialParam);
  const [lotFilter, setLotFilter] = useState<string>("all");
  const [viewMode, setViewMode] = useState<"individual" | "combined">("individual");
  const [visibleLevels, setVisibleLevels] = useState<Record<QcLevel, boolean>>({
    L1: true,
    L2: true,
    L3: true,
  });
  const [runLimit, setRunLimit] = useState<number>(30);
  const [showViolationLabels, setShowViolationLabels] = useState<boolean>(true);
  const [hoveredRun, setHoveredRun] = useState<QcRunEntry | null>(null);
  const [isExcelModalOpen, setIsExcelModalOpen] = useState(false);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [printApprovedBy, setPrintApprovedBy] = useState("");
  const [printPreparedBy, setPrintPreparedBy] = useState("");
  const [printVerifiedBy, setPrintVerifiedBy] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  const openPrintModal = () => {
    let savedApproved = "";
    let savedPrepared = "";
    let savedVerified = "";
    try {
      const raw = window.localStorage.getItem("qc_lj_print_signatures");
      if (raw) {
        const parsed = JSON.parse(raw) as {
          approvedBy?: string;
          preparedBy?: string;
          verifiedBy?: string;
        };
        savedApproved = parsed.approvedBy || "";
        savedPrepared = parsed.preparedBy || "";
        savedVerified = parsed.verifiedBy || "";
      }
    } catch {
      // ignore storage errors
    }
    setPrintApprovedBy(
      savedApproved || instituteProfile.authorizedSignatory || "Laboratory In-Charge"
    );
    setPrintPreparedBy(savedPrepared || instituteProfile.preparedBy || "");
    setPrintVerifiedBy(savedVerified || instituteProfile.verifiedBy || "");
    setIsPrintModalOpen(true);
  };

  const handleConfirmPrint = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      window.localStorage.setItem(
        "qc_lj_print_signatures",
        JSON.stringify({
          approvedBy: printApprovedBy.trim(),
          preparedBy: printPreparedBy.trim(),
          verifiedBy: printVerifiedBy.trim(),
        })
      );
    } catch {
      // ignore storage errors
    }
    setIsPrintModalOpen(false);
    setTimeout(() => window.print(), 80);
  };

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [qcRes, profRes] = await Promise.all([
        fetch("/api/quality-control", { cache: "no-store" }),
        fetch("/api/metrics/profile", { cache: "no-store" }),
      ]);
      if (qcRes.ok) {
        const data = await qcRes.json();
        const insts: QcInstrument[] = data.instruments || [];
        const lotList: QcLotConfig[] = data.lots || [];
        setInstruments(insts);
        setLots(lotList);
        setRuns(data.runs || []);
        setParameterMasters(data.parameterMasters || []);

        const firstInstId = initialInstrument || insts[0]?.id || "";
        setSelectedInstrumentId((curr) => curr || firstInstId);

        const matchingLots = lotList.filter((l) => l.instrumentId === firstInstId);
        const firstParam = initialParam || matchingLots[0]?.parameterName || lotList[0]?.parameterName || "";
        setSelectedParameter((curr) => curr || firstParam);
      }
      if (profRes.ok) {
        const profData = await profRes.json();
        if (profData.profile) setInstituteProfile(profData.profile as InstituteProfile);
      }
    } catch (err) {
      console.error("Failed to load Levey-Jennings data:", err);
    } finally {
      setIsLoading(false);
    }
  }, [initialInstrument, initialParam]);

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

  const parameterOptions = useMemo(() => {
    const fromLots = lots
      .filter((l) => !selectedInstrumentId || l.instrumentId === selectedInstrumentId)
      .map((l) => l.parameterName);
    const fromRuns = runs
      .filter((r) => !selectedInstrumentId || r.instrumentId === selectedInstrumentId)
      .map((r) => r.parameterName);
    return Array.from(new Set([...fromLots, ...fromRuns]));
  }, [lots, runs, selectedInstrumentId]);

  const effectiveParameter = useMemo(() => {
    if (parameterOptions.includes(selectedParameter)) return selectedParameter;
    return parameterOptions[0] || "";
  }, [parameterOptions, selectedParameter]);

  const activeLots = useMemo(() => {
    return lots
      .filter(
        (l) =>
          (!selectedInstrumentId || l.instrumentId === selectedInstrumentId) &&
          l.parameterName === effectiveParameter
      )
      .sort(
        (a, b) =>
          (a.expiryDate || "9999-99-99").localeCompare(b.expiryDate || "9999-99-99") ||
          a.lotNumber.localeCompare(b.lotNumber) ||
          a.level.localeCompare(b.level)
      );
  }, [lots, selectedInstrumentId, effectiveParameter]);

  const lotNumberOptions = useMemo(() => {
    return Array.from(new Set(activeLots.map((l) => l.lotNumber))).filter(Boolean);
  }, [activeLots]);

  const effectiveLotFilter = useMemo(() => {
    if (lotFilter === "all" || lotNumberOptions.includes(lotFilter)) return lotFilter;
    return "all";
  }, [lotFilter, lotNumberOptions]);

  const filteredActiveLots = useMemo(() => {
    return activeLots.filter(
      (l) =>
        (effectiveLotFilter === "all" || l.lotNumber === effectiveLotFilter) &&
        visibleLevels[l.level]
    );
  }, [activeLots, effectiveLotFilter, visibleLevels]);

  const individualLotCharts = useMemo(() => {
    return filteredActiveLots
      .map((lot) => {
        const lotRuns = runs
          .filter((r) => r.lotId === lot.id)
          .sort((a, b) =>
            `${a.runDate}T${a.runTime}`.localeCompare(`${b.runDate}T${b.runTime}`)
          );
        const trimmed = runLimit > 0 ? lotRuns.slice(-runLimit) : lotRuns;
        return { lot, runs: trimmed };
      })
      .filter((entry) => entry.runs.length > 0);
  }, [filteredActiveLots, runs, runLimit]);

  const chartRunsByLevel = useMemo(() => {
    const allowedLotIds = new Set(filteredActiveLots.map((l) => l.id));
    const matching = runs.filter(
      (r) =>
        (!selectedInstrumentId || r.instrumentId === selectedInstrumentId) &&
        r.parameterName === effectiveParameter &&
        visibleLevels[r.level] &&
        (effectiveLotFilter === "all" || allowedLotIds.has(r.lotId))
    );
    // API returns newest-first; sort oldest-first for chronological L-J curve
    const chronological = [...matching].sort((a, b) =>
      `${a.runDate}T${a.runTime}`.localeCompare(`${b.runDate}T${b.runTime}`)
    );

    const byLevel: Record<QcLevel, QcRunEntry[]> = { L1: [], L2: [], L3: [] };
    chronological.forEach((r) => byLevel[r.level].push(r));

    const trimmed: Record<QcLevel, QcRunEntry[]> = {
      L1: runLimit > 0 ? byLevel.L1.slice(-runLimit) : byLevel.L1,
      L2: runLimit > 0 ? byLevel.L2.slice(-runLimit) : byLevel.L2,
      L3: runLimit > 0 ? byLevel.L3.slice(-runLimit) : byLevel.L3,
    };

    const allDates = Array.from(
      new Set([...trimmed.L1, ...trimmed.L2, ...trimmed.L3].map((r) => r.runDate))
    ).sort();

    return { trimmed, allDates };
  }, [runs, selectedInstrumentId, effectiveParameter, visibleLevels, runLimit, effectiveLotFilter, filteredActiveLots]);

  const selectedInstrument = useMemo(
    () => instruments.find((i) => i.id === selectedInstrumentId),
    [instruments, selectedInstrumentId]
  );

  // SVG Chart Geometry
  const svgW = 880;
  const svgH = 290;
  const padL = 48;
  const padR = 24;
  const padT = 18;
  const padB = 34;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const yFromZ = (z: number) => {
    const clamped = Math.max(-4, Math.min(4, z));
    return padT + ((4 - clamped) / 8) * plotH;
  };

  const dateIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    chartRunsByLevel.allDates.forEach((d, idx) => map.set(d, idx));
    return map;
  }, [chartRunsByLevel.allDates]);

  const xFromDate = (dateStr: string) => {
    const dates = chartRunsByLevel.allDates;
    if (dates.length <= 1) return padL + plotW / 2;
    const idx = dateIndexMap.get(dateStr) ?? 0;
    return padL + (idx / (dates.length - 1)) * plotW;
  };

  const levelsToDraw: QcLevel[] = (["L1", "L2", "L3"] as QcLevel[]).filter(
    (lv) => visibleLevels[lv] && chartRunsByLevel.trimmed[lv].length > 0
  );

  const flatChronologicalRuns = useMemo(() => {
    return [...chartRunsByLevel.trimmed.L1, ...chartRunsByLevel.trimmed.L2, ...chartRunsByLevel.trimmed.L3].sort(
      (a, b) => `${b.runDate}T${b.runTime}`.localeCompare(`${a.runDate}T${a.runTime}`)
    );
  }, [chartRunsByLevel]);

  return (
    <div className={`p-2.5 sm:p-3 max-w-full space-y-3 print:space-y-0 ${viewMode === "combined" ? "print:p-[10mm]" : "print:p-0"}`}>
      <style jsx global>{`
        @media print {
          @page {
            size: A4 landscape;
            margin: 0mm;
          }
          body {
            background: #ffffff !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
        }
      `}</style>
      {/* OFFICIAL PRINT HEADER (used in Combined mode; Individual mode prints header on every level sheet) */}
      <div className={`hidden border-b border-slate-900 pb-1 mb-1 ${viewMode === "combined" ? "print:block" : ""}`}>
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            {instituteProfile.logoDataUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={instituteProfile.logoDataUrl}
                alt={instituteProfile.instituteName}
                className="h-7 w-7 object-contain border border-slate-300 rounded p-0.5"
              />
            )}
            <div>
              <div className="text-[10.5px] font-black uppercase text-slate-950 leading-tight">
                {instituteProfile.instituteName}
              </div>
              {instituteProfile.subHeading && (
                <div className="text-[8px] font-bold text-slate-600 leading-tight">{instituteProfile.subHeading}</div>
              )}
              {buildInstituteContactLine(instituteProfile) && (
                <div className="text-[7px] text-slate-500 leading-tight">
                  {buildInstituteContactLine(instituteProfile)}
                </div>
              )}
            </div>
          </div>
          <div className="text-right text-[8px] text-slate-700 leading-tight">
            <div className="font-black uppercase text-slate-950 text-[9px]">
              LEVEY-JENNINGS INTERNAL QC REPORT
            </div>
            <div>
              Analyzer: <strong>{selectedInstrument?.name || "—"}</strong> · Parameter:{" "}
              <strong>{effectiveParameter || "—"}</strong> · Generated:{" "}
              {new Date().toLocaleDateString("en-GB")}
            </div>
          </div>
        </div>
      </div>

      {/* SINGLE-ROW COMPACT CONTROLS BAR (no title, icon-only actions — zero overlap) */}
      <div className="bg-white rounded-lg border border-slate-200 shadow-2xs px-2 py-1.5 flex items-center gap-1.5 overflow-hidden print:hidden">
        <div className="flex-1 min-w-0 flex items-center gap-1.5 flex-nowrap overflow-x-auto thin-scrollbar">
          <select
            value={selectedInstrumentId}
            onChange={(e) => {
              const nextId = e.target.value;
              setSelectedInstrumentId(nextId);
              const nextParam = lots.find((l) => l.instrumentId === nextId)?.parameterName || "";
              setSelectedParameter(nextParam);
            }}
            title="Select Instrument"
            className="h-7 max-w-[170px] px-1.5 bg-slate-50 border border-slate-300 rounded-md text-[10.5px] font-bold text-slate-900 outline-none focus:border-violet-500 shrink-0"
          >
            {instruments.map((inst) => (
              <option key={inst.id} value={inst.id}>
                {inst.code} — {inst.name}
              </option>
            ))}
          </select>

          <select
            value={effectiveParameter}
            onChange={(e) => {
              setSelectedParameter(e.target.value);
              setLotFilter("all");
            }}
            title="Select Parameter"
            className="h-7 max-w-[130px] px-1.5 bg-slate-50 border border-slate-300 rounded-md text-[10.5px] font-bold text-slate-900 outline-none focus:border-violet-500 shrink-0"
          >
            {parameterOptions.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          <select
            value={effectiveLotFilter}
            onChange={(e) => setLotFilter(e.target.value)}
            title="Filter by Lot No"
            className="h-7 max-w-[125px] px-1.5 bg-slate-50 border border-slate-300 rounded-md text-[10.5px] font-bold text-slate-900 outline-none focus:border-violet-500 shrink-0"
          >
            <option value="all">All Lots ({lotNumberOptions.length})</option>
            {lotNumberOptions.map((ln) => (
              <option key={ln} value={ln}>
                {ln}
              </option>
            ))}
          </select>

          {/* Individual vs Combined toggle */}
          <div className="h-7 flex items-center gap-0.5 bg-slate-100 p-0.5 rounded-md border border-slate-200 text-[9.5px] font-bold shrink-0">
            <button
              type="button"
              onClick={() => setViewMode("individual")}
              className={`h-full px-2 rounded transition-all cursor-pointer whitespace-nowrap ${
                viewMode === "individual"
                  ? "bg-violet-600 text-white shadow-2xs font-black"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Individual
            </button>
            <button
              type="button"
              onClick={() => setViewMode("combined")}
              className={`h-full px-2 rounded transition-all cursor-pointer whitespace-nowrap ${
                viewMode === "combined"
                  ? "bg-violet-600 text-white shadow-2xs font-black"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Combined
            </button>
          </div>

          {/* Level toggles */}
          <div className="h-7 flex items-center gap-0.5 bg-slate-100 p-0.5 rounded-md border border-slate-200 text-[9.5px] font-bold shrink-0">
            {(["L1", "L2", "L3"] as QcLevel[]).map((lv) => (
              <button
                key={lv}
                type="button"
                onClick={() => setVisibleLevels((prev) => ({ ...prev, [lv]: !prev[lv] }))}
                className={`h-full px-1.5 rounded transition-all cursor-pointer ${
                  visibleLevels[lv]
                    ? "bg-white text-slate-900 shadow-2xs font-black"
                    : "text-slate-400 hover:text-slate-700"
                }`}
              >
                {lv}
              </button>
            ))}
          </div>

          <select
            value={runLimit}
            onChange={(e) => setRunLimit(Number(e.target.value))}
            title="Number of Runs"
            className="h-7 px-1.5 bg-slate-50 border border-slate-300 rounded-md text-[10px] font-bold text-slate-800 outline-none shrink-0"
          >
            <option value={15}>15 Runs</option>
            <option value={30}>30 Runs</option>
            <option value={60}>60 Runs</option>
            <option value={0}>All Runs</option>
          </select>
        </div>

        <div className="flex items-center gap-1 shrink-0 pl-1.5 border-l border-slate-200 bg-white">
          <button
            type="button"
            onClick={() => setShowViolationLabels((prev) => !prev)}
            title={
              showViolationLabels
                ? "Hide Westgard violation labels (On)"
                : "Show Westgard violation labels (Off)"
            }
            aria-label="Toggle violation labels"
            aria-pressed={showViolationLabels}
            className={`h-7 w-7 inline-flex items-center justify-center rounded-md border cursor-pointer transition-colors shrink-0 ${
              showViolationLabels
                ? "bg-amber-50 border-amber-300 text-amber-700 hover:bg-amber-100"
                : "bg-slate-50 border-slate-300 text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            }`}
          >
            <Tag className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setIsExcelModalOpen(true)}
            title="Upload Excel / CSV for L-J Chart"
            aria-label="Upload Excel"
            className="h-7 w-7 inline-flex items-center justify-center bg-emerald-600 hover:bg-emerald-700 border border-emerald-600 rounded-md text-white cursor-pointer transition-colors shrink-0"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={openPrintModal}
            title="Print L-J Report (Edit Signature)"
            aria-label="Print L-J Report"
            className="h-7 w-7 inline-flex items-center justify-center bg-slate-800 hover:bg-slate-900 border border-slate-800 rounded-md text-white cursor-pointer transition-colors shrink-0"
          >
            <Printer className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={isLoading}
            title="Refresh"
            aria-label="Refresh"
            className="h-7 w-7 inline-flex items-center justify-center bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md text-slate-700 cursor-pointer disabled:opacity-50 shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin text-violet-600" : ""}`} />
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 flex items-center justify-between gap-2 print:hidden">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            <span className="font-semibold">{notice}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notice"
            className="p-0.5 rounded hover:bg-emerald-100 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* INDIVIDUAL PER-LEVEL LEVEY-JENNINGS CHARTS (1 Level = 1 Landscape A4 Page) */}
      {viewMode === "individual" ? (
        <div className="space-y-4 print:space-y-0">
          {!isLoading && individualLotCharts.length === 0 && (
            <div className="rounded-xl border border-dashed border-emerald-300 bg-emerald-50/40 px-4 py-6 text-center print:hidden">
              <div className="text-xs font-bold text-slate-800">
                No individual IQC charts found for this selection.
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                Upload an Excel (<code className="font-mono">.xlsx</code> /{" "}
                <code className="font-mono">.xls</code> /{" "}
                <code className="font-mono">.csv</code>) file containing one or more lots to generate individual charts per level.
              </p>
              <button
                type="button"
                onClick={() => setIsExcelModalOpen(true)}
                className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Upload Excel File
              </button>
            </div>
          )}

          {individualLotCharts.map(({ lot, runs: lotRuns }, idx) => (
            <div key={lot.id} className={idx > 0 ? "print:break-before-page" : undefined}>
              <IndividualLevelLjCard
                lot={lot}
                levelRuns={lotRuns}
                instrumentName={selectedInstrument?.name || selectedInstrument?.code || "Analyzer"}
                manufacturer={selectedInstrument?.manufacturer || ""}
                department={selectedInstrument?.department || lot.serviceGroup || ""}
                instituteProfile={instituteProfile}
                pageNumber={idx + 1}
                totalPages={individualLotCharts.length}
                showViolationLabels={showViolationLabels}
                approvedByOverride={printApprovedBy}
              />
            </div>
          ))}
        </div>
      ) : (
        <>
      {/* LEVEY-JENNINGS SVG CHART (COMBINED VIEW) */}
      <div className="bg-white rounded-lg border border-slate-200 shadow-2xs p-3 space-y-2 print:border-slate-300">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xs font-black text-slate-900">
              {effectiveParameter || "Select a Parameter"}{" "}
              <span className="text-slate-500 font-semibold">
                ({selectedInstrument?.code || "Analyzer"})
              </span>
            </h2>
            <p className="text-[9.5px] text-slate-500">
              Normalized Z-score control curve (±1SD, ±2SD Warning, ±3SD Rejection limits)
            </p>
          </div>

          <div className="flex items-center gap-2 text-[9.5px] font-bold">
            {levelsToDraw.map((lv) => (
              <span
                key={lv}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border ${LEVEL_COLORS[lv].badge}`}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: LEVEL_COLORS[lv].fill }}
                />
                {lv} ({chartRunsByLevel.trimmed[lv].length})
              </span>
            ))}
          </div>
        </div>

        <div className="relative w-full overflow-x-auto">
          {!isLoading && flatChronologicalRuns.length === 0 && (
            <div className="mb-2 rounded-lg border border-dashed border-emerald-300 bg-emerald-50/50 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 print:hidden">
              <div className="text-[11px] text-slate-700">
                <strong className="text-slate-900">No IQC plots found for this selection.</strong>{" "}
                Upload an Excel (<code className="font-mono">.xlsx</code> /{" "}
                <code className="font-mono">.xls</code> /{" "}
                <code className="font-mono">.csv</code>) file to plot Levey-Jennings charts directly — no{" "}
                <code className="font-mono">.qcf/.qxn</code> file needed.
              </div>
              <button
                type="button"
                onClick={() => setIsExcelModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[10.5px] font-bold cursor-pointer shrink-0"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Upload Excel File
              </button>
            </div>
          )}
          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            className="w-full h-auto min-w-[640px] select-none"
          >
            {/* Shaded ±2SD Acceptable Zone */}
            <rect
              x={padL}
              y={yFromZ(2)}
              width={plotW}
              height={yFromZ(-2) - yFromZ(2)}
              fill="#ecfdf5"
              opacity={0.75}
            />
            {/* Warning Zones ±2SD..±3SD */}
            <rect
              x={padL}
              y={yFromZ(3)}
              width={plotW}
              height={yFromZ(2) - yFromZ(3)}
              fill="#fffbeb"
              opacity={0.8}
            />
            <rect
              x={padL}
              y={yFromZ(-2)}
              width={plotW}
              height={yFromZ(-3) - yFromZ(-2)}
              fill="#fffbeb"
              opacity={0.8}
            />

            {/* Horizontal SD Reference Lines */}
            {[-3, -2, -1, 0, 1, 2, 3].map((sd) => {
              const y = yFromZ(sd);
              const abs = Math.abs(sd);
              const strokeColor =
                sd === 0
                  ? "#0f172a"
                  : abs === 3
                  ? "#dc2626"
                  : abs === 2
                  ? "#d97706"
                  : "#94a3b8";
              const dash = sd === 0 ? undefined : abs === 1 ? "3 4" : "5 3";
              return (
                <g key={sd}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={svgW - padR}
                    y2={y}
                    stroke={strokeColor}
                    strokeWidth={sd === 0 ? 1.5 : 1}
                    strokeDasharray={dash}
                  />
                  <text
                    x={padL - 6}
                    y={y + 3}
                    textAnchor="end"
                    fontSize={9.5}
                    fontWeight={sd === 0 || abs >= 2 ? 700 : 500}
                    fill={strokeColor}
                  >
                    {sd === 0 ? "Mean" : sd > 0 ? `+${sd}SD` : `${sd}SD`}
                  </text>
                </g>
              );
            })}

            {/* Date Ticks on X-axis */}
            {chartRunsByLevel.allDates.map((d, idx) => {
              const total = chartRunsByLevel.allDates.length;
              const step = total > 14 ? Math.ceil(total / 10) : 1;
              if (idx % step !== 0 && idx !== total - 1) return null;
              const x = xFromDate(d);
              return (
                <g key={d}>
                  <line
                    x1={x}
                    y1={padT}
                    x2={x}
                    y2={svgH - padB}
                    stroke="#e2e8f0"
                    strokeWidth={0.75}
                  />
                  <text
                    x={x}
                    y={svgH - 12}
                    textAnchor="middle"
                    fontSize={8.5}
                    fontWeight={600}
                    fill="#64748b"
                  >
                    {d.slice(5)}
                  </text>
                </g>
              );
            })}

            {/* Lines & Points per Level */}
            {levelsToDraw.map((lv) => {
              const levelRuns = chartRunsByLevel.trimmed[lv];
              const color = LEVEL_COLORS[lv].stroke;
              const points = levelRuns.map((r) => ({
                run: r,
                x: xFromDate(r.runDate),
                y: yFromZ(r.zScore),
              }));
              const polylinePts = points.map((p) => `${p.x},${p.y}`).join(" ");

              return (
                <g key={lv}>
                  {points.length > 1 && (
                    <polyline
                      fill="none"
                      stroke={color}
                      strokeWidth={1.75}
                      points={polylinePts}
                      opacity={0.85}
                    />
                  )}
                  {points.map(({ run, x, y }) => {
                    const isReject = run.westgardStatus === "REJECT";
                    const isWarn = run.westgardStatus === "WARN";
                    const dotFill = isReject ? "#dc2626" : isWarn ? "#d97706" : color;
                    return (
                      <g
                        key={run.id}
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredRun(run)}
                        onMouseLeave={() => setHoveredRun(null)}
                      >
                        {(isReject || isWarn) && (
                          <circle
                            cx={x}
                            cy={y}
                            r={6.5}
                            fill="none"
                            stroke={dotFill}
                            strokeWidth={1.5}
                            opacity={0.6}
                          />
                        )}
                        <circle
                          cx={x}
                          cy={y}
                          r={isReject || isWarn ? 4.2 : 3.5}
                          fill={dotFill}
                          stroke="#ffffff"
                          strokeWidth={1.2}
                        />
                        {showViolationLabels && (isReject || isWarn) && (
                          <text
                            x={x}
                            y={y - 8}
                            textAnchor="middle"
                            fontSize={8}
                            fontWeight={800}
                            fill={dotFill}
                          >
                            {run.violatedRules[0]}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </g>
              );
            })}
          </svg>

          {hoveredRun && (
            <div className="mt-1 px-2.5 py-1 rounded bg-slate-900 text-white text-[10px] inline-flex flex-wrap items-center gap-3">
              <span className="font-bold">
                {hoveredRun.runDate} ({hoveredRun.level})
              </span>
              <span>
                Value: <strong>{hoveredRun.value}</strong>
              </span>
              <span>
                Z-Score: <strong>{hoveredRun.zScore > 0 ? `+${hoveredRun.zScore}` : hoveredRun.zScore} SD</strong>
              </span>
              <span>
                Status:{" "}
                <strong
                  className={
                    hoveredRun.westgardStatus === "REJECT"
                      ? "text-rose-300"
                      : hoveredRun.westgardStatus === "WARN"
                      ? "text-amber-300"
                      : "text-emerald-300"
                  }
                >
                  {hoveredRun.westgardStatus}
                  {hoveredRun.violatedRules.length > 0 ? ` (${hoveredRun.violatedRules.join(", ")})` : ""}
                </strong>
              </span>
            </div>
          )}
        </div>
      </div>

      {/* PRECISION STATS BY LEVEL */}
      <div className="bg-white rounded-lg border border-slate-200 shadow-2xs overflow-hidden print:border-slate-300">
        <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-200 text-[10.5px] font-black uppercase tracking-wide text-slate-800">
          Target vs Observed Precision Summary
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[10px]">
            <thead className="bg-slate-900 text-slate-100 uppercase tracking-wider text-[8.5px]">
              <tr>
                <th className="py-1.5 px-2.5">Level</th>
                <th className="py-1.5 px-2">Lot No</th>
                <th className="py-1.5 px-2 text-right">Target Mean ± SD (CV%)</th>
                <th className="py-1.5 px-2 text-right">Obs Mean ± SD (CV%)</th>
                <th className="py-1.5 px-2 text-right">Runs (N)</th>
                <th className="py-1.5 px-2 text-right">Pass / Warn / Reject</th>
                <th className="py-1.5 px-2.5 text-right">Accept Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70">
              {activeLots.map((lot) => {
                const lvRuns = chartRunsByLevel.trimmed[lot.level] || [];
                const stats = calculateRunStatistics(lvRuns);
                const targetCv =
                  lot.targetMean > 0 ? Number(((lot.targetSd / lot.targetMean) * 100).toFixed(2)) : 0;
                return (
                  <tr key={lot.id} className="hover:bg-slate-50">
                    <td className="py-1.5 px-2.5 font-black text-indigo-800">{lot.level}</td>
                    <td className="py-1.5 px-2 font-mono text-slate-600">{lot.lotNumber}</td>
                    <td className="py-1.5 px-2 text-right tabular-nums text-slate-700 font-semibold">
                      {lot.targetMean} ± {lot.targetSd} {lot.unit} ({targetCv}%)
                    </td>
                    <td className="py-1.5 px-2 text-right tabular-nums text-slate-900 font-bold">
                      {stats.count > 0
                        ? `${stats.observedMean} ± ${stats.observedSd} ${lot.unit} (${stats.observedCvPercent}%)`
                        : "—"}
                    </td>
                    <td className="py-1.5 px-2 text-right font-bold tabular-nums">{stats.count}</td>
                    <td className="py-1.5 px-2 text-right tabular-nums">
                      <span className="text-emerald-700 font-bold">{stats.passCount}</span> /{" "}
                      <span className="text-amber-700 font-bold">{stats.warnCount}</span> /{" "}
                      <span className="text-rose-700 font-bold">{stats.rejectCount}</span>
                    </td>
                    <td className="py-1.5 px-2.5 text-right font-black text-emerald-700 tabular-nums">
                      {stats.acceptRatePct}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* RECENT RUN POINTS TABLE */}
      <div className="bg-white rounded-lg border border-slate-200 shadow-2xs overflow-hidden print:border-slate-300">
        <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-200 text-[10.5px] font-black uppercase tracking-wide text-slate-800">
          Plotted Run Values ({flatChronologicalRuns.length})
        </div>
        <div className="overflow-x-auto max-h-64 print:max-h-none">
          <table className="w-full text-left border-collapse text-[9.5px]">
            <thead className="sticky top-0 print:static bg-slate-900 text-slate-100 uppercase tracking-wider text-[8px]">
              <tr>
                <th className="py-1 px-2.5">Date &amp; Time</th>
                <th className="py-1 px-2">Level</th>
                <th className="py-1 px-2 text-right">Value</th>
                <th className="py-1 px-2 text-right">Z-Score</th>
                <th className="py-1 px-2 text-center">Westgard</th>
                <th className="py-1 px-2.5">CAPA / Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70">
              {flatChronologicalRuns.map((r) => (
                <tr key={r.id}>
                  <td className="py-1 px-2.5 font-mono text-slate-700">
                    {r.runDate} {r.runTime}
                  </td>
                  <td className="py-1 px-2 font-bold">{r.level}</td>
                  <td className="py-1 px-2 text-right font-bold tabular-nums">{r.value}</td>
                  <td className="py-1 px-2 text-right tabular-nums">
                    {r.zScore > 0 ? `+${r.zScore}` : r.zScore} SD
                  </td>
                  <td className="py-1 px-2 text-center font-bold">
                    {r.westgardStatus}
                    {r.violatedRules.length > 0 ? ` (${r.violatedRules.join(", ")})` : ""}
                  </td>
                  <td className="py-1 px-2.5 text-slate-600">
                    {r.correctiveAction || r.comment || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
        </>
      )}

      {/* PRINT SIGNATORIES (Combined mode; Individual mode prints signatories per A4 sheet) */}
      {(printPreparedBy ||
        instituteProfile.preparedBy ||
        printVerifiedBy ||
        instituteProfile.verifiedBy ||
        printApprovedBy ||
        instituteProfile.authorizedSignatory) && (
        <div className={`hidden grid-cols-3 gap-6 pt-3 mt-1.5 text-center text-[8px] text-slate-700 ${viewMode === "combined" ? "print:grid" : ""}`}>
          <div>
            {(printPreparedBy || instituteProfile.preparedBy) && (
              <>
                <div className="border-t border-slate-400 pt-1 font-bold text-slate-900">
                  {printPreparedBy || instituteProfile.preparedBy}
                </div>
                <div className="text-slate-500 text-[8px]">Prepared By</div>
              </>
            )}
          </div>
          <div>
            {(printVerifiedBy || instituteProfile.verifiedBy) && (
              <>
                <div className="border-t border-slate-400 pt-1 font-bold text-slate-900">
                  {printVerifiedBy || instituteProfile.verifiedBy}
                </div>
                <div className="text-slate-500 text-[8px]">Verified By</div>
              </>
            )}
          </div>
          <div>
            {(printApprovedBy || instituteProfile.authorizedSignatory) && (
              <>
                <div className="border-t border-slate-400 pt-1 font-bold text-slate-900">
                  {printApprovedBy || instituteProfile.authorizedSignatory}
                </div>
                <div className="text-slate-500 text-[8px]">Authorized Signatory</div>
              </>
            )}
          </div>
        </div>
      )}

      {/* PRINT SIGNATURE MODAL */}
      {isPrintModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[1px] flex items-center justify-center p-4 print:hidden"
          onClick={() => setIsPrintModalOpen(false)}
        >
          <form
            onSubmit={handleConfirmPrint}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Print L-J Report</h2>
                <p className="text-[11px] text-slate-500">
                  Confirm or change signature name before printing
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsPrintModalOpen(false)}
                aria-label="Close modal"
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 text-xs">
              <label className="block space-y-1">
                <span className="font-bold text-slate-700">Approved By / Signature Name</span>
                <input
                  type="text"
                  autoFocus
                  value={printApprovedBy}
                  onChange={(e) => setPrintApprovedBy(e.target.value)}
                  placeholder="Laboratory In-Charge"
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white font-semibold text-slate-900 focus:outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20"
                />
              </label>

              {viewMode === "combined" && (
                <>
                  <label className="block space-y-1">
                    <span className="font-semibold text-slate-700">Prepared By (optional)</span>
                    <input
                      type="text"
                      value={printPreparedBy}
                      onChange={(e) => setPrintPreparedBy(e.target.value)}
                      placeholder="QC Technician"
                      className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-violet-500"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="font-semibold text-slate-700">Verified By (optional)</span>
                    <input
                      type="text"
                      value={printVerifiedBy}
                      onChange={(e) => setPrintVerifiedBy(e.target.value)}
                      placeholder="Quality Manager"
                      className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-violet-500"
                    />
                  </label>
                </>
              )}
            </div>

            <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsPrintModalOpen(false)}
                className="h-8 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-8 px-4 rounded-lg bg-slate-900 hover:bg-black text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5" />
                Print Report
              </button>
            </div>
          </form>
        </div>
      )}

      <ExcelLjUploadModal
        isOpen={isExcelModalOpen}
        onClose={() => setIsExcelModalOpen(false)}
        instruments={instruments}
        parameterMasters={parameterMasters}
        defaultInstrumentId={selectedInstrumentId}
        onImported={async (res) => {
          setIsExcelModalOpen(false);
          await loadData();
          if (res.firstInstrumentId) setSelectedInstrumentId(res.firstInstrumentId);
          if (res.firstParameterName) setSelectedParameter(res.firstParameterName);
          setLotFilter("all");
          setViewMode("individual");
          window.dispatchEvent(new Event("qc-data-updated"));
          setNotice(
            `Imported ${res.addedRunsCount} run(s) from Excel${
              res.skippedDuplicatesCount > 0
                ? ` (${res.skippedDuplicatesCount} duplicate(s) skipped)`
                : ""
            }${
              res.createdLotsCount > 0 ? `, created ${res.createdLotsCount} new lot(s)` : ""
            }. Plotting ${res.firstParameterName}.`
          );
        }}
      />
    </div>
  );
}

export default function LeveyJenningsPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-xs text-slate-500 font-semibold">Loading Levey-Jennings chart...</div>
      }
    >
      <LeveyJenningsContent />
    </Suspense>
  );
}
