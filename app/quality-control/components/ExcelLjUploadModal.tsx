"use client";

import React, { useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import ExcelJS from "exceljs";
import { saveAs } from "file-saver";
import {
  AlertCircle,
  CheckSquare,
  Download,
  FileSpreadsheet,
  Square,
  Upload,
  X,
} from "lucide-react";
import type { QcInstrument, QcLevel, QcParameterMaster } from "../qcTypes";
import { calculateRawStats, detectQcLevelFromLotNumber } from "../qcEditorUtils";

type DetectedLayout = "paired_levels" | "standard" | "wide_params" | "wide_levels";

interface ParsedExcelRunRow {
  runDate: string;
  runTime: string;
  parameterName: string;
  level: QcLevel;
  sourceLevelLabel?: string;
  value: number;
  lotNumber: string;
  manufacturer: string;
  instrumentName: string;
  unit: string;
  expiryDate: string;
  targetMean?: number;
  targetSd?: number;
  comment: string;
}

interface PreviewGroup {
  key: string;
  selected: boolean;
  parameterName: string;
  level: QcLevel;
  sourceLevelLabel?: string;
  lotNumber: string;
  manufacturer: string;
  instrumentName: string;
  unit: string;
  expiryDate: string;
  targetMean: string;
  targetSd: string;
  observedMean: number;
  observedSd: number;
  observedCv: number;
  minDate: string;
  maxDate: string;
  runs: Array<{ runDate: string; runTime: string; value: number; comment?: string }>;
}

interface ExcelLjUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  instruments: QcInstrument[];
  parameterMasters: QcParameterMaster[];
  defaultInstrumentId?: string;
  onImported: (result: {
    firstInstrumentId: string;
    firstParameterName: string;
    addedRunsCount: number;
    skippedDuplicatesCount: number;
    createdLotsCount: number;
  }) => void;
}

function normalizeHeader(h: string): string {
  return String(h || "")
    .trim()
    .toLowerCase()
    .replace(/[_\-\s.%#()/]+/g, " ")
    .trim();
}

function findHeaderIndex(headers: string[], candidates: string[]): number {
  const norm = headers.map(normalizeHeader);
  for (const cand of candidates) {
    const exact = norm.findIndex((h) => h === cand);
    if (exact !== -1) return exact;
  }
  for (const cand of candidates) {
    const partial = norm.findIndex((h) => h.includes(cand));
    if (partial !== -1) return partial;
  }
  return -1;
}

function parseExcelLevel(raw: unknown, lotFallback = ""): QcLevel {
  const s = String(raw ?? "").trim().toUpperCase();
  if (s === "L1" || s === "1" || s === "LEVEL 1" || s === "LEVEL1" || s === "LOW" || s === "QC1") {
    return "L1";
  }
  if (
    s === "L2" ||
    s === "2" ||
    s === "LEVEL 2" ||
    s === "LEVEL2" ||
    s === "NORMAL" ||
    s === "MID" ||
    s === "MEDIUM" ||
    s === "QC2"
  ) {
    return "L2";
  }
  if (s === "L3" || s === "3" || s === "LEVEL 3" || s === "LEVEL3" || s === "HIGH" || s === "QC3") {
    return "L3";
  }
  if (lotFallback) return detectQcLevelFromLotNumber(lotFallback, "L1");
  return "L1";
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function parseExcelDateAndTime(rawDate: unknown, rawTime?: unknown): {
  dateIso: string;
  timeStr: string;
} {
  let dateIso = "";
  let timeStr = "08:30";

  if (rawDate instanceof Date && !Number.isNaN(rawDate.getTime())) {
    dateIso = `${rawDate.getFullYear()}-${pad2(rawDate.getMonth() + 1)}-${pad2(rawDate.getDate())}`;
    const hh = rawDate.getHours();
    const mm = rawDate.getMinutes();
    if (hh !== 0 || mm !== 0) timeStr = `${pad2(hh)}:${pad2(mm)}`;
  } else if (typeof rawDate === "number" && Number.isFinite(rawDate)) {
    const parsed = XLSX.SSF.parse_date_code(rawDate);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      dateIso = `${parsed.y}-${pad2(parsed.m)}-${pad2(parsed.d)}`;
      if (parsed.H || parsed.M) {
        timeStr = `${pad2(parsed.H || 0)}:${pad2(parsed.M || 0)}`;
      }
    }
  } else {
    const str = String(rawDate ?? "").trim();
    if (str) {
      // YYYY-MM-DD (with optional time)
      const isoMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s]+(\d{1,2}):(\d{2}))?/);
      // DD-MM-YYYY or DD/MM/YYYY or DD-MM-YY
      const dmyMatch = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})(?:[T\s]+(\d{1,2}):(\d{2}))?/);
      if (isoMatch) {
        dateIso = `${isoMatch[1]}-${pad2(Number(isoMatch[2]))}-${pad2(Number(isoMatch[3]))}`;
        if (isoMatch[4]) timeStr = `${pad2(Number(isoMatch[4]))}:${isoMatch[5]}`;
      } else if (dmyMatch) {
        const yrRaw = Number(dmyMatch[3]);
        const yr = yrRaw < 100 ? 2000 + yrRaw : yrRaw;
        dateIso = `${yr}-${pad2(Number(dmyMatch[2]))}-${pad2(Number(dmyMatch[1]))}`;
        if (dmyMatch[4]) timeStr = `${pad2(Number(dmyMatch[4]))}:${dmyMatch[5]}`;
      } else {
        const dt = new Date(str);
        if (!Number.isNaN(dt.getTime())) {
          dateIso = `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
          const hh = dt.getHours();
          const mm = dt.getMinutes();
          if (hh !== 0 || mm !== 0) timeStr = `${pad2(hh)}:${pad2(mm)}`;
        }
      }
    }
  }

  // Override time if separate time column present
  if (rawTime !== undefined && rawTime !== null && String(rawTime).trim() !== "") {
    if (typeof rawTime === "number" && Number.isFinite(rawTime)) {
      const frac = rawTime - Math.floor(rawTime);
      const totalMins = Math.round(frac * 24 * 60);
      timeStr = `${pad2(Math.floor(totalMins / 60) % 24)}:${pad2(totalMins % 60)}`;
    } else if (rawTime instanceof Date && !Number.isNaN(rawTime.getTime())) {
      timeStr = `${pad2(rawTime.getHours())}:${pad2(rawTime.getMinutes())}`;
    } else {
      const tMatch = String(rawTime).trim().match(/(\d{1,2}):(\d{2})/);
      if (tMatch) timeStr = `${pad2(Number(tMatch[1]))}:${tMatch[2]}`;
    }
  }

  return {
    dateIso: dateIso || new Date().toISOString().slice(0, 10),
    timeStr,
  };
}

function parseNumericCell(val: unknown): number | null {
  if (typeof val === "number") return Number.isFinite(val) ? val : null;
  const cleaned = String(val ?? "")
    .replace(/,/g, "")
    .trim();
  if (!cleaned) return null;
  const n = Number.parseFloat(cleaned);
  return Number.isFinite(n) ? n : null;
}

function getSheetDefaultParamName(sheetName: string): string {
  const clean = String(sheetName || "").trim();
  if (!clean) return "";
  if (/^(sheet\s*\d+|iqc\s*data|data|qc|template|table\s*\d+)$/i.test(clean)) {
    return "";
  }
  return clean;
}

function extractLevelNumber(label: string): number | null {
  const m = String(label || "").match(/(?:level|lvl|l|qc)\s*[-_]?\s*(\d+)/i);
  if (m) return Number.parseInt(m[1], 10);
  const pure = String(label || "").trim().match(/^(\d+)$/);
  if (pure) return Number.parseInt(pure[1], 10);
  return null;
}

function mapLevelLabelsToQcLevels(rawLabels: string[]): QcLevel[] {
  const nums = rawLabels.map(extractLevelNumber);
  const hasAboveThree = nums.some((n) => n !== null && n > 3);
  const levelPool: QcLevel[] = ["L1", "L2", "L3"];

  if (hasAboveThree && rawLabels.length <= 3) {
    // e.g. Level 2, Level 3, Level 4 -> L1, L2, L3 in ascending order
    const order = rawLabels
      .map((label, idx) => ({ idx, num: nums[idx] ?? idx + 1, label }))
      .sort((a, b) => a.num - b.num);
    const mapped: QcLevel[] = new Array(rawLabels.length).fill("L1");
    order.forEach((entry, rank) => {
      mapped[entry.idx] = levelPool[Math.min(rank, 2)];
    });
    return mapped;
  }

  return rawLabels.map((label, idx) => {
    const n = nums[idx];
    if (n === 1) return "L1";
    if (n === 2) return "L2";
    if (n === 3) return "L3";
    return parseExcelLevel(label, "") || levelPool[Math.min(idx, 2)];
  });
}

function findMetaRow(
  matrix: unknown[][],
  startRow: number,
  endRow: number,
  labelKeys: string[]
): unknown[] | null {
  for (let r = startRow; r < Math.min(matrix.length, endRow); r++) {
    const row = matrix[r] || [];
    for (let c = 0; c < Math.min(row.length, 4); c++) {
      const cellNorm = normalizeHeader(String(row[c] ?? ""));
      if (!cellNorm) continue;
      if (labelKeys.some((k) => cellNorm === k || cellNorm.includes(k))) {
        return row;
      }
    }
  }
  return null;
}

function readMetaValueAtCol(row: unknown[] | null, col: number, pairCol: number): string {
  if (!row) return "";
  const direct = String(row[col] ?? "").trim();
  if (direct) return direct;
  const next = String(row[pairCol] ?? "").trim();
  if (next) return next;
  // Walk backward in case merged cell value sits at block start
  for (let c = col - 1; c >= 0; c--) {
    const candidate = String(row[c] ?? "").trim();
    if (candidate) {
      if (candidate.endsWith(":")) break;
      return candidate;
    }
  }
  return "";
}

function isPairedDateValueHeaderRow(row: unknown[]): Array<{ dateCol: number; valueCol: number }> {
  const found: Array<{ dateCol: number; valueCol: number }> = [];
  if (!row) return found;
  for (let c = 0; c < row.length - 1; c++) {
    const h1 = normalizeHeader(String(row[c] ?? ""));
    const h2 = normalizeHeader(String(row[c + 1] ?? ""));
    const isDateHdr = h1 === "date" || h1 === "run date" || h1 === "entry date";
    const isValHdr =
      h2 === "value" || h2 === "result" || h2 === "reading" || h2 === "val" || h2 === "observed";
    if (isDateHdr && isValHdr) {
      found.push({ dateCol: c, valueCol: c + 1 });
      c++; // skip paired value column
    }
  }
  return found;
}

function isMetaLabelRow(row: unknown[]): boolean {
  if (!row) return false;
  for (let c = 0; c < Math.min(row.length, 4); c++) {
    const cellNorm = normalizeHeader(String(row[c] ?? ""));
    if (!cellNorm) continue;
    if (
      cellNorm === "control level" ||
      cellNorm === "lot number" ||
      cellNorm === "lot no" ||
      cellNorm === "expiry date" ||
      cellNorm === "exp date" ||
      cellNorm === "ex date" ||
      cellNorm === "manufacturer" ||
      cellNorm === "instrument"
    ) {
      return true;
    }
  }
  return false;
}

function tryParsePairedLevelSheet(
  matrix: unknown[][],
  opts: {
    sheetName: string;
    defaultParameter: string;
    defaultLot: string;
    defaultUnit: string;
    defaultExpiry: string;
    parameterMasters: QcParameterMaster[];
  }
): {
  rows: ParsedExcelRunRow[];
  detectedInstrument: string;
  detectedManufacturer: string;
  detectedParam: string;
} | null {
  // Find ALL Date | Value header rows across the entire sheet (supports stacked vertical lots!)
  const headerBlocks: Array<{
    headerRowIdx: number;
    pairs: Array<{ dateCol: number; valueCol: number }>;
  }> = [];

  for (let r = 0; r < matrix.length; r++) {
    const pairs = isPairedDateValueHeaderRow(matrix[r] || []);
    if (pairs.length >= 1) {
      headerBlocks.push({ headerRowIdx: r, pairs });
    }
  }

  if (headerBlocks.length === 0) return null;

  const pmMap = new Map(
    opts.parameterMasters.map((m) => [m.parameterName.trim().toLowerCase(), m])
  );

  let detectedInstrument = "";
  let detectedManufacturer = "";
  let detectedParam = "";
  const rows: ParsedExcelRunRow[] = [];

  for (let bIdx = 0; bIdx < headerBlocks.length; bIdx++) {
    const block = headerBlocks[bIdx];
    const prevHeaderIdx = bIdx > 0 ? headerBlocks[bIdx - 1].headerRowIdx + 1 : 0;
    // Scan upward from header to find start of this block's metadata (avoid stealing previous block's meta!)
    let metaStartRow = prevHeaderIdx;
    if (bIdx > 0) {
      for (let r = block.headerRowIdx - 1; r >= prevHeaderIdx; r--) {
        if (isMetaLabelRow(matrix[r] || [])) {
          metaStartRow = r;
        } else if (metaStartRow < block.headerRowIdx) {
          // Stop once we pass above the metadata label cluster
          break;
        }
      }
    }

    const levelRow = findMetaRow(matrix, metaStartRow, block.headerRowIdx, ["control level", "level"]);
    const lotRow = findMetaRow(matrix, metaStartRow, block.headerRowIdx, ["lot number", "lot no", "lot"]);
    const expRow = findMetaRow(matrix, metaStartRow, block.headerRowIdx, [
      "expiry date",
      "exp date",
      "ex date",
      "expiry",
    ]);
    const mfgRow = findMetaRow(matrix, metaStartRow, block.headerRowIdx, ["manufacturer", "mfg", "company"]);
    const instRow = findMetaRow(matrix, metaStartRow, block.headerRowIdx, [
      "instrument",
      "analyzer",
      "machine",
    ]);
    const paramRow = findMetaRow(matrix, metaStartRow, block.headerRowIdx, [
      "parameter",
      "analyte",
      "test name",
      "test",
    ]);

    const hasMetaBlock = Boolean(levelRow || lotRow || expRow || mfgRow || instRow);
    if (block.pairs.length < 2 && !hasMetaBlock && headerBlocks.length === 1) {
      return null;
    }

    // Determine end row for this block's data (before next block's metadata/header)
    let dataEndRow = matrix.length;
    if (bIdx + 1 < headerBlocks.length) {
      const nextHeaderIdx = headerBlocks[bIdx + 1].headerRowIdx;
      dataEndRow = nextHeaderIdx;
      for (let r = block.headerRowIdx + 1; r < nextHeaderIdx; r++) {
        if (isMetaLabelRow(matrix[r] || [])) {
          dataEndRow = r;
          break;
        }
      }
    }

    const blockDefaultParam =
      (paramRow ? readMetaValueAtCol(paramRow, block.pairs[0].dateCol, block.pairs[0].valueCol) : "") ||
      opts.defaultParameter ||
      getSheetDefaultParamName(opts.sheetName) ||
      "ESR";
    if (!detectedParam && blockDefaultParam) detectedParam = blockDefaultParam;

    // Extract raw metadata per column pair
    const pairInfos = block.pairs.map((pair, idx) => {
      const sourceLevelLabel =
        readMetaValueAtCol(levelRow, pair.dateCol, pair.valueCol) || `Level ${idx + 1}`;
      const lotNumber =
        readMetaValueAtCol(lotRow, pair.dateCol, pair.valueCol) ||
        opts.defaultLot ||
        "EXCEL-LOT";
      const manufacturer = readMetaValueAtCol(mfgRow, pair.dateCol, pair.valueCol);
      const instrumentName = readMetaValueAtCol(instRow, pair.dateCol, pair.valueCol);
      const rawExp = expRow ? expRow[pair.dateCol] || expRow[pair.valueCol] : undefined;
      const expiryDate =
        rawExp !== undefined && String(rawExp).trim() !== ""
          ? parseExcelDateAndTime(rawExp).dateIso
          : opts.defaultExpiry || "";
      const pairParam =
        (paramRow ? readMetaValueAtCol(paramRow, pair.dateCol, pair.valueCol) : "") ||
        blockDefaultParam;
      return {
        pair,
        sourceLevelLabel,
        lotNumber,
        manufacturer,
        instrumentName,
        expiryDate,
        pairParam,
        mappedLevel: "L1" as QcLevel,
      };
    });

    // Map levels cleanly PER LOT (so multi-lot side-by-side sheets map each lot's Level 2/3/4 -> L1/L2/L3!)
    const lotBuckets = new Map<string, number[]>();
    pairInfos.forEach((info, idx) => {
      const key = `${info.pairParam.toUpperCase()}||${info.lotNumber}||${info.expiryDate}`;
      const arr = lotBuckets.get(key) || [];
      arr.push(idx);
      lotBuckets.set(key, arr);
    });
    lotBuckets.forEach((indices) => {
      const labels = indices.map((i) => pairInfos[i].sourceLevelLabel);
      const mapped = mapLevelLabelsToQcLevels(labels);
      indices.forEach((pairIdx, pos) => {
        pairInfos[pairIdx].mappedLevel = mapped[pos];
      });
    });

    for (const info of pairInfos) {
      if (!detectedInstrument && info.instrumentName) detectedInstrument = info.instrumentName;
      if (!detectedManufacturer && info.manufacturer) detectedManufacturer = info.manufacturer;
      const pm = pmMap.get(info.pairParam.toLowerCase());
      const unit = pm?.unit || opts.defaultUnit || "";

      for (let r = block.headerRowIdx + 1; r < dataEndRow; r++) {
        const row = matrix[r] || [];
        const rawDate = row[info.pair.dateCol];
        const rawVal = row[info.pair.valueCol];
        if (String(rawDate ?? "").trim() === "" && String(rawVal ?? "").trim() === "") {
          continue;
        }
        const numVal = parseNumericCell(rawVal);
        if (numVal === null) continue;
        const { dateIso, timeStr } = parseExcelDateAndTime(rawDate);
        rows.push({
          runDate: dateIso,
          runTime: timeStr,
          parameterName: info.pairParam,
          level: info.mappedLevel,
          sourceLevelLabel: info.sourceLevelLabel,
          value: numVal,
          lotNumber: info.lotNumber,
          manufacturer: info.manufacturer,
          instrumentName: info.instrumentName,
          unit,
          expiryDate: info.expiryDate,
          comment:
            info.sourceLevelLabel && info.sourceLevelLabel.toUpperCase() !== info.mappedLevel
              ? `Uploaded as ${info.sourceLevelLabel}`
              : "",
        });
      }
    }
  }

  return { rows, detectedInstrument, detectedManufacturer, detectedParam };
}

function parseSheetMatrix(
  matrix: unknown[][],
  opts: {
    sheetName: string;
    defaultParameter: string;
    defaultLot: string;
    defaultUnit: string;
    defaultExpiry: string;
    parameterMasters: QcParameterMaster[];
  }
): {
  layout: DetectedLayout;
  rows: ParsedExcelRunRow[];
  detectedInstrument?: string;
  detectedManufacturer?: string;
  detectedParam?: string;
  warning?: string;
} {
  if (!matrix || matrix.length < 2) {
    return { layout: "standard", rows: [], warning: "Sheet has fewer than 2 rows." };
  }

  // Mode 0: Side-by-side Control Level blocks (Control Level / Lot Number / Expiry Date / Manufacturer / Instrument + Date | Value pairs)
  const paired = tryParsePairedLevelSheet(matrix, opts);
  if (paired && paired.rows.length > 0) {
    const hasCustomLevels = paired.rows.some(
      (r) => r.sourceLevelLabel && /level\s*[4-9]/i.test(r.sourceLevelLabel)
    );
    return {
      layout: "paired_levels",
      rows: paired.rows,
      detectedInstrument: paired.detectedInstrument,
      detectedManufacturer: paired.detectedManufacturer,
      detectedParam: paired.detectedParam,
      warning: hasCustomLevels
        ? "Detected 3 control levels beyond L1–L3 (e.g. Level 2 / 3 / 4) — mapped in order to L1 / L2 / L3 for L-J plotting."
        : undefined,
    };
  }

  // Locate header row (first row with >= 2 non-empty cells)
  let headerIdx = 0;
  for (let i = 0; i < Math.min(matrix.length, 10); i++) {
    const nonEmpty = (matrix[i] || []).filter((c) => String(c ?? "").trim() !== "").length;
    if (nonEmpty >= 2) {
      headerIdx = i;
      break;
    }
  }

  const headers = (matrix[headerIdx] || []).map((c) => String(c ?? "").trim());
  const dataRows = matrix.slice(headerIdx + 1);

  const dateCol = findHeaderIndex(headers, ["run date", "entry date", "date", "day", "datetime"]);
  const timeCol = findHeaderIndex(headers, ["run time", "time"]);
  const paramCol = findHeaderIndex(headers, ["parameter", "param", "analyte", "test name", "test"]);
  const levelCol = findHeaderIndex(headers, ["qc level", "level", "lvl", "control level"]);
  const valueCol = findHeaderIndex(headers, [
    "measured value",
    "value",
    "result",
    "reading",
    "observed",
    "val",
  ]);
  const lotCol = findHeaderIndex(headers, ["lot number", "lot no", "lot"]);
  const mfgCol = findHeaderIndex(headers, ["manufacturer", "mfg"]);
  const instCol = findHeaderIndex(headers, ["instrument", "analyzer", "machine"]);
  const unitCol = findHeaderIndex(headers, ["unit", "units"]);
  const expCol = findHeaderIndex(headers, ["expiry date", "exp date", "ex date", "expiry"]);
  const meanCol = findHeaderIndex(headers, ["target mean", "mean"]);
  const sdCol = findHeaderIndex(headers, ["target sd", "sd"]);
  const commentCol = findHeaderIndex(headers, ["comment", "note", "remarks", "capa"]);

  const l1Col = findHeaderIndex(headers, ["l1", "level 1", "level1", "low"]);
  const l2Col = findHeaderIndex(headers, ["l2", "level 2", "level2", "normal", "mid"]);
  const l3Col = findHeaderIndex(headers, ["l3", "level 3", "level3", "high"]);

  const pmMap = new Map(
    opts.parameterMasters.map((m) => [m.parameterName.trim().toLowerCase(), m])
  );

  const rows: ParsedExcelRunRow[] = [];

  // Mode A: Standard row-per-run table (has Value column)
  if (valueCol !== -1) {
    for (const r of dataRows) {
      if (!r || r.every((c) => String(c ?? "").trim() === "")) continue;
      const numVal = parseNumericCell(r[valueCol]);
      if (numVal === null) continue;

      const { dateIso, timeStr } = parseExcelDateAndTime(
        dateCol !== -1 ? r[dateCol] : undefined,
        timeCol !== -1 ? r[timeCol] : undefined
      );
      const lotNumber =
        lotCol !== -1 && String(r[lotCol] ?? "").trim()
          ? String(r[lotCol]).trim()
          : opts.defaultLot || "EXCEL-LOT";
      const paramName =
        paramCol !== -1 && String(r[paramCol] ?? "").trim()
          ? String(r[paramCol]).trim()
          : opts.defaultParameter || getSheetDefaultParamName(opts.sheetName) || "PARAMETER";
      const level = parseExcelLevel(levelCol !== -1 ? r[levelCol] : "", lotNumber);
      const pm = pmMap.get(paramName.toLowerCase());
      const unit =
        unitCol !== -1 && String(r[unitCol] ?? "").trim()
          ? String(r[unitCol]).trim()
          : pm?.unit || opts.defaultUnit || "";
      const expRaw = expCol !== -1 ? r[expCol] : undefined;
      const expiryDate = expRaw
        ? parseExcelDateAndTime(expRaw).dateIso
        : opts.defaultExpiry || "";
      const targetMean = meanCol !== -1 ? parseNumericCell(r[meanCol]) ?? undefined : undefined;
      const targetSd = sdCol !== -1 ? parseNumericCell(r[sdCol]) ?? undefined : undefined;
      const manufacturer = mfgCol !== -1 ? String(r[mfgCol] ?? "").trim() : "";
      const instrumentName = instCol !== -1 ? String(r[instCol] ?? "").trim() : "";
      const comment = commentCol !== -1 ? String(r[commentCol] ?? "").trim() : "";

      rows.push({
        runDate: dateIso,
        runTime: timeStr,
        parameterName: paramName,
        level,
        value: numVal,
        lotNumber,
        manufacturer,
        instrumentName,
        unit,
        expiryDate,
        targetMean,
        targetSd,
        comment,
      });
    }
    return { layout: "standard", rows };
  }

  // Mode B: Wide level columns (Date | L1 | L2 | L3)
  if (l1Col !== -1 || l2Col !== -1 || l3Col !== -1) {
    const levelCols: Array<{ col: number; level: QcLevel }> = [];
    if (l1Col !== -1) levelCols.push({ col: l1Col, level: "L1" });
    if (l2Col !== -1) levelCols.push({ col: l2Col, level: "L2" });
    if (l3Col !== -1) levelCols.push({ col: l3Col, level: "L3" });

    for (const r of dataRows) {
      if (!r || r.every((c) => String(c ?? "").trim() === "")) continue;
      const { dateIso, timeStr } = parseExcelDateAndTime(
        dateCol !== -1 ? r[dateCol] : r[0],
        timeCol !== -1 ? r[timeCol] : undefined
      );
      const paramName =
        paramCol !== -1 && String(r[paramCol] ?? "").trim()
          ? String(r[paramCol]).trim()
          : opts.defaultParameter || getSheetDefaultParamName(opts.sheetName) || "PARAMETER";
      const lotBase =
        lotCol !== -1 && String(r[lotCol] ?? "").trim()
          ? String(r[lotCol]).trim()
          : opts.defaultLot || "EXCEL-LOT";
      const pm = pmMap.get(paramName.toLowerCase());
      const unit =
        unitCol !== -1 && String(r[unitCol] ?? "").trim()
          ? String(r[unitCol]).trim()
          : pm?.unit || opts.defaultUnit || "";
      const expRaw = expCol !== -1 ? r[expCol] : undefined;
      const expiryDate = expRaw
        ? parseExcelDateAndTime(expRaw).dateIso
        : opts.defaultExpiry || "";
      const manufacturer = mfgCol !== -1 ? String(r[mfgCol] ?? "").trim() : "";
      const comment = commentCol !== -1 ? String(r[commentCol] ?? "").trim() : "";

      for (const lc of levelCols) {
        const numVal = parseNumericCell(r[lc.col]);
        if (numVal === null) continue;
        rows.push({
          runDate: dateIso,
          runTime: timeStr,
          parameterName: paramName,
          level: lc.level,
          value: numVal,
          lotNumber: `${lotBase}-${lc.level}`,
          manufacturer,
          instrumentName: instCol !== -1 ? String(r[instCol] ?? "").trim() : "",
          unit,
          expiryDate,
          comment,
        });
      }
    }
    return {
      layout: "wide_levels",
      rows,
      warning:
        !paramCol && !opts.defaultParameter
          ? "Set a Parameter Name below for L1/L2/L3 columns."
          : undefined,
    };
  }

  // Mode C: Wide parameter columns (Date | Level | GLU | UREA | CREA | ...)
  const metaCols = new Set(
    [
      dateCol,
      timeCol,
      paramCol,
      levelCol,
      lotCol,
      mfgCol,
      instCol,
      unitCol,
      expCol,
      meanCol,
      sdCol,
      commentCol,
    ].filter((i) => i !== -1)
  );
  if (dateCol === -1) metaCols.add(0);

  const paramCols = headers
    .map((h, idx) => ({ name: h.trim(), idx }))
    .filter(({ name, idx }) => Boolean(name) && !metaCols.has(idx));

  for (const r of dataRows) {
    if (!r || r.every((c) => String(c ?? "").trim() === "")) continue;
    const { dateIso, timeStr } = parseExcelDateAndTime(
      dateCol !== -1 ? r[dateCol] : r[0],
      timeCol !== -1 ? r[timeCol] : undefined
    );
    const lotNumber =
      lotCol !== -1 && String(r[lotCol] ?? "").trim()
        ? String(r[lotCol]).trim()
        : opts.defaultLot || "EXCEL-LOT";
    const level = parseExcelLevel(levelCol !== -1 ? r[levelCol] : "", lotNumber);
    const expRaw = expCol !== -1 ? r[expCol] : undefined;
    const expiryDate = expRaw
      ? parseExcelDateAndTime(expRaw).dateIso
      : opts.defaultExpiry || "";
    const manufacturer = mfgCol !== -1 ? String(r[mfgCol] ?? "").trim() : "";
    const comment = commentCol !== -1 ? String(r[commentCol] ?? "").trim() : "";

    for (const pc of paramCols) {
      const numVal = parseNumericCell(r[pc.idx]);
      if (numVal === null) continue;
      const pm = pmMap.get(pc.name.toLowerCase());
      rows.push({
        runDate: dateIso,
        runTime: timeStr,
        parameterName: pc.name,
        level,
        value: numVal,
        lotNumber,
        manufacturer,
        instrumentName: instCol !== -1 ? String(r[instCol] ?? "").trim() : "",
        unit: pm?.unit || opts.defaultUnit || "",
        expiryDate,
        comment,
      });
    }
  }

  return {
    layout: "wide_params",
    rows,
    warning:
      rows.length === 0
        ? "Could not detect numeric QC columns. Try downloading the Excel template."
        : undefined,
  };
}

export default function ExcelLjUploadModal({
  isOpen,
  onClose,
  instruments,
  parameterMasters,
  defaultInstrumentId,
  onImported,
}: ExcelLjUploadModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [fileName, setFileName] = useState("");
  const [workbookRef, setWorkbookRef] = useState<XLSX.WorkBook | null>(null);
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [activeSheet, setActiveSheet] = useState("");
  const [layout, setLayout] = useState<DetectedLayout>("standard");
  const [warning, setWarning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [selectedInstrumentId, setSelectedInstrumentId] = useState<string>(
    defaultInstrumentId || instruments[0]?.id || "new"
  );
  const [customInstrumentName, setCustomInstrumentName] = useState("");
  const [customServiceGroup, setCustomServiceGroup] = useState("HAEMATOLOGY");
  const [defaultParameter, setDefaultParameter] = useState("");
  const [defaultLot, setDefaultLot] = useState("");
  const [defaultUnit, setDefaultUnit] = useState("");
  const [defaultExpiry, setDefaultExpiry] = useState("");

  const [groups, setGroups] = useState<PreviewGroup[]>([]);
  const [isSaving, setIsSaving] = useState(false);

  const effectiveInstrumentId = useMemo(() => {
    if (selectedInstrumentId === "new") return "new";
    if (instruments.some((i) => i.id === selectedInstrumentId)) return selectedInstrumentId;
    return defaultInstrumentId || instruments[0]?.id || "new";
  }, [selectedInstrumentId, instruments, defaultInstrumentId]);

  const buildGroupsFromSheet = (
    wb: XLSX.WorkBook,
    sheetName: string,
    overrideParam?: string
  ) => {
    const targetSheets = sheetName === "__ALL__" ? wb.SheetNames : [sheetName];
    const allRows: ParsedExcelRunRow[] = [];
    let firstLayout: DetectedLayout = "paired_levels";
    let firstWarning: string | undefined;
    let firstDetectedInst = "";
    let firstDetectedMfg = "";
    let firstDetectedParam = "";

    for (const sName of targetSheets) {
      const ws = wb.Sheets[sName];
      if (!ws) continue;
      const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
        header: 1,
        raw: true,
        defval: "",
      });
      const parsed = parseSheetMatrix(matrix, {
        sheetName: sName,
        defaultParameter: (overrideParam ?? defaultParameter).trim(),
        defaultLot: defaultLot.trim(),
        defaultUnit: defaultUnit.trim(),
        defaultExpiry: defaultExpiry.trim(),
        parameterMasters,
      });
      if (allRows.length === 0) {
        firstLayout = parsed.layout;
        firstWarning = parsed.warning;
      }
      if (!firstDetectedInst && parsed.detectedInstrument) {
        firstDetectedInst = parsed.detectedInstrument;
      }
      if (!firstDetectedMfg && parsed.detectedManufacturer) {
        firstDetectedMfg = parsed.detectedManufacturer;
      }
      if (!firstDetectedParam && parsed.detectedParam) {
        firstDetectedParam = parsed.detectedParam;
      }
      allRows.push(...parsed.rows);
    }

    setLayout(firstLayout);
    setWarning(firstWarning || null);

    // Auto-select or prefill detected instrument from sheet header
    if (firstDetectedInst) {
      const matched = instruments.find(
        (i) =>
          i.name.trim().toLowerCase() === firstDetectedInst.trim().toLowerCase() ||
          i.code.trim().toLowerCase() === firstDetectedInst.trim().toLowerCase()
      );
      if (matched) {
        setSelectedInstrumentId(matched.id);
      } else {
        setSelectedInstrumentId("new");
        setCustomInstrumentName(firstDetectedInst);
      }
    }
    if (!overrideParam && !defaultParameter && firstDetectedParam) {
      setDefaultParameter(firstDetectedParam);
    }

    const bucketMap = new Map<
      string,
      {
        parameterName: string;
        level: QcLevel;
        sourceLevelLabel?: string;
        lotNumber: string;
        manufacturer: string;
        instrumentName: string;
        unit: string;
        expiryDate: string;
        explicitMean?: number;
        explicitSd?: number;
        runs: Array<{ runDate: string; runTime: string; value: number; comment?: string }>;
      }
    >();

    for (const row of allRows) {
      const key = `${row.parameterName.toUpperCase()}||${row.lotNumber}||${row.expiryDate}||${row.level}`;
      let b = bucketMap.get(key);
      if (!b) {
        b = {
          parameterName: row.parameterName,
          level: row.level,
          sourceLevelLabel: row.sourceLevelLabel,
          lotNumber: row.lotNumber,
          manufacturer: row.manufacturer || firstDetectedMfg,
          instrumentName: row.instrumentName || firstDetectedInst,
          unit: row.unit,
          expiryDate: row.expiryDate,
          explicitMean: row.targetMean,
          explicitSd: row.targetSd,
          runs: [],
        };
        bucketMap.set(key, b);
      } else {
        if (!b.unit && row.unit) b.unit = row.unit;
        if (!b.expiryDate && row.expiryDate) b.expiryDate = row.expiryDate;
        if (!b.manufacturer && row.manufacturer) b.manufacturer = row.manufacturer;
        if (!b.instrumentName && row.instrumentName) b.instrumentName = row.instrumentName;
        if (b.explicitMean === undefined && row.targetMean !== undefined) {
          b.explicitMean = row.targetMean;
        }
        if (b.explicitSd === undefined && row.targetSd !== undefined) {
          b.explicitSd = row.targetSd;
        }
      }
      b.runs.push({
        runDate: row.runDate,
        runTime: row.runTime,
        value: row.value,
        comment: row.comment,
      });
    }

    const nextGroups: PreviewGroup[] = Array.from(bucketMap.entries())
      .map(([key, b]) => {
        const vals = b.runs.map((r) => r.value);
        const stats = calculateRawStats(vals);
        const sortedDates = b.runs.map((r) => r.runDate).sort();
        const pm = parameterMasters.find(
          (m) => m.parameterName.trim().toLowerCase() === b.parameterName.trim().toLowerCase()
        );
        const targetMeanVal =
          b.explicitMean !== undefined && b.explicitMean > 0
            ? b.explicitMean
            : stats.mean;
        const targetSdVal =
          b.explicitSd !== undefined && b.explicitSd > 0
            ? b.explicitSd
            : stats.sd > 0
              ? stats.sd
              : Math.max(targetMeanVal * 0.02, 0.01);
        const dec = pm ? Math.max(1, pm.decimals) : 2;
        const sdDec = Math.max(2, dec + 1);

        return {
          key,
          selected: true,
          parameterName: b.parameterName,
          level: b.level,
          sourceLevelLabel: b.sourceLevelLabel,
          lotNumber: b.lotNumber,
          manufacturer: b.manufacturer,
          instrumentName: b.instrumentName,
          unit: b.unit || pm?.unit || "",
          expiryDate: b.expiryDate,
          targetMean: targetMeanVal.toFixed(dec),
          targetSd: targetSdVal.toFixed(sdDec),
          observedMean: stats.mean,
          observedSd: stats.sd,
          observedCv: stats.cv,
          minDate: sortedDates[0] || "",
          maxDate: sortedDates[sortedDates.length - 1] || "",
          runs: b.runs,
        };
      })
      .sort(
        (a, b) =>
          a.parameterName.localeCompare(b.parameterName) ||
          (a.expiryDate || "9999-99-99").localeCompare(b.expiryDate || "9999-99-99") ||
          a.lotNumber.localeCompare(b.lotNumber) ||
          a.level.localeCompare(b.level)
      );

    setGroups(nextGroups);
  };

  const handleFilePicked = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setWarning(null);
    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: "array", cellDates: true });
      if (!wb.SheetNames || wb.SheetNames.length === 0) {
        setError("This Excel file has no worksheets.");
        return;
      }
      setFileName(file.name);
      setWorkbookRef(wb);
      setSheetNames(wb.SheetNames);
      const initialSelection = wb.SheetNames.length > 1 ? "__ALL__" : wb.SheetNames[0];
      setActiveSheet(initialSelection);
      buildGroupsFromSheet(wb, initialSelection);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to read Excel file.");
    }
  };

  const handleDownloadTemplate = async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("ESR");

    ws.getColumn(1).width = 3;
    ws.getColumn(2).width = 16;
    ws.getColumn(3).width = 14;
    ws.getColumn(4).width = 10;
    ws.getColumn(5).width = 14;
    ws.getColumn(6).width = 10;
    ws.getColumn(7).width = 14;
    ws.getColumn(8).width = 10;

    const thinSide: Partial<ExcelJS.Border> = {
      style: "thin",
      color: { argb: "FFD1D5DB" },
    };
    const cellBorder: Partial<ExcelJS.Borders> = {
      top: thinSide,
      left: thinSide,
      right: thinSide,
      bottom: thinSide,
    };

    const metaRows: Array<[string, string, string, string]> = [
      ["Control Level:", "Level 2", "Level 3", "Level 4"],
      ["Lot Number:", "LOT-2642", "LOT-2642", "LOT-2642"],
      ["Expiry Date:", "28-04-2026", "28-04-2026", "28-04-2026"],
      ["Manufacturer:", "Alifax", "Alifax", "Alifax"],
      ["Instrument:", "Alifax Rollar-20", "Alifax Rollar-20", "Alifax Rollar-20"],
    ];

    metaRows.forEach(([label, v1, v2, v3], idx) => {
      const r = ws.getRow(idx + 1);
      r.height = 19;
      r.getCell(2).value = label;
      r.getCell(2).font = { bold: true, size: 10, color: { argb: "FF0F172A" } };
      r.getCell(3).value = v1;
      r.getCell(5).value = v2;
      r.getCell(7).value = v3;
      if (idx === 2) {
        [3, 5, 7].forEach((c) => {
          r.getCell(c).alignment = { horizontal: "right", vertical: "middle" };
        });
      }
      for (let c = 2; c <= 8; c++) {
        r.getCell(c).border = cellBorder;
        if (c !== 2) {
          r.getCell(c).font = { size: 10, color: { argb: "FF0F172A" } };
        }
      }
    });

    // Blank separator row 6
    ws.getRow(6).height = 14;

    // Row 7: Date | Value headers repeated per level block
    const hdrRow = ws.getRow(7);
    hdrRow.height = 20;
    const hdrLabels = ["Date", "Value", "Date", "Value", "Date", "Value"];
    hdrLabels.forEach((lbl, idx) => {
      const cell = hdrRow.getCell(3 + idx);
      cell.value = lbl;
      cell.font = { bold: true, size: 10, color: { argb: "FF0F172A" } };
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFF1F5F9" },
      };
      cell.alignment = {
        horizontal: idx % 2 === 0 ? "left" : "right",
        vertical: "middle",
      };
      cell.border = cellBorder;
    });
    hdrRow.getCell(2).border = cellBorder;

    const sampleData: Array<[string, number, string, number, string, number]> = [
      ["01-01-2026", 8, "01-01-2026", 18, "01-01-2026", 62],
      ["02-01-2026", 8, "02-01-2026", 18, "02-01-2026", 62],
      ["03-01-2026", 8, "03-01-2026", 18, "03-01-2026", 61],
      ["04-01-2026", 8, "04-01-2026", 18, "04-01-2026", 62],
      ["05-01-2026", 8, "05-01-2026", 18, "05-01-2026", 61],
      ["06-01-2026", 8, "06-01-2026", 18, "06-01-2026", 63],
      ["07-01-2026", 8, "07-01-2026", 18, "07-01-2026", 63],
      ["08-01-2026", 9, "08-01-2026", 20, "08-01-2026", 66],
      ["09-01-2026", 8, "09-01-2026", 19, "09-01-2026", 64],
      ["10-01-2026", 8, "10-01-2026", 18, "10-01-2026", 63],
      ["11-01-2026", 9, "11-01-2026", 19, "11-01-2026", 65],
      ["12-01-2026", 8, "12-01-2026", 19, "12-01-2026", 64],
      ["13-01-2026", 9, "13-01-2026", 19, "13-01-2026", 65],
    ];

    sampleData.forEach((vals, idx) => {
      const r = ws.getRow(8 + idx);
      r.height = 18;
      vals.forEach((val, cIdx) => {
        const cell = r.getCell(3 + cIdx);
        cell.value = val;
        cell.font = { size: 10, color: { argb: "FF0F172A" } };
        cell.alignment = { horizontal: "right", vertical: "middle" };
        cell.border = cellBorder;
      });
      r.getCell(2).border = cellBorder;
    });

    const buf = await wb.xlsx.writeBuffer();
    saveAs(
      new Blob([buf], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
      "IQC_LJ_Upload_Template.xlsx"
    );
  };

  const handleImport = async () => {
    const selected = groups.filter((g) => g.selected && g.runs.length > 0);
    if (selected.length === 0) {
      setError("Select at least one parameter group to import.");
      return;
    }

    const chosenInst =
      effectiveInstrumentId !== "new"
        ? instruments.find((i) => i.id === effectiveInstrumentId)
        : undefined;
    const instName = chosenInst ? chosenInst.name : customInstrumentName.trim();
    const instCode = chosenInst ? chosenInst.code : instName;
    if (!instName) {
      setError("Select an existing instrument or enter a new instrument name.");
      return;
    }

    setIsSaving(true);
    setError(null);
    try {
      const payload = {
        action: "import_qcf_runs",
        groups: selected.map((g) => ({
          instrumentCode: instCode,
          instrumentName: instName,
          manufacturer: g.manufacturer || chosenInst?.manufacturer || "EXCEL",
          department: chosenInst?.department || customServiceGroup,
          serviceGroup: chosenInst?.serviceGroup || customServiceGroup,
          lotNumber: g.lotNumber.trim() || "EXCEL-LOT",
          expiryDate: g.expiryDate.trim(),
          parameterName: g.parameterName.trim(),
          unit: g.unit.trim() || "idx",
          level: g.level,
          targetMean: Number.parseFloat(g.targetMean) || g.observedMean || 1,
          targetSd:
            Number.parseFloat(g.targetSd) > 0
              ? Number.parseFloat(g.targetSd)
              : g.observedSd > 0
                ? g.observedSd
                : Math.max((g.observedMean || 1) * 0.02, 0.01),
          operatorName: "Excel Upload",
          runs: g.runs,
        })),
      };

      const res = await fetch("/api/quality-control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.error || "Failed to import Excel QC data.");
      }

      onImported({
        firstInstrumentId: json.firstInstrumentId || chosenInst?.id || "",
        firstParameterName: json.firstParameterName || selected[0].parameterName,
        addedRunsCount: Number(json.addedRunsCount || 0),
        skippedDuplicatesCount: Number(json.skippedDuplicatesCount || 0),
        createdLotsCount: Number(json.createdLotsCount || 0),
      });
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to import Excel QC data.");
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;

  const selectedCount = groups.filter((g) => g.selected).length;
  const totalSelectedRuns = groups
    .filter((g) => g.selected)
    .reduce((acc, g) => acc + g.runs.length, 0);
  const allSelected = groups.length > 0 && selectedCount === groups.length;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-5 print:hidden"
      onClick={() => !isSaving && onClose()}
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] bg-white rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-8 w-8 rounded-lg bg-emerald-600/10 border border-emerald-600/20 flex items-center justify-center text-emerald-700 shrink-0">
              <FileSpreadsheet className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-black text-slate-900 truncate">
                Upload Excel for Levey-Jennings Chart
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                Import <code className="font-mono">.xlsx</code>,{" "}
                <code className="font-mono">.xls</code>, or{" "}
                <code className="font-mono">.csv</code> QC runs for selected parameters (no{" "}
                <code className="font-mono">.qcf/.qxn</code> required)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="h-7 px-2.5 inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[11px] font-bold transition-colors cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sample Template</span>
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              aria-label="Close modal"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer disabled:opacity-40"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-4 space-y-3 overflow-y-auto flex-1 text-xs">
          {/* File Dropzone + Defaults Row */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                void handleFilePicked(e.dataTransfer.files?.[0]);
              }}
              onClick={() => fileInputRef.current?.click()}
              className="md:col-span-5 border-2 border-dashed border-slate-300 hover:border-emerald-500 bg-slate-50/70 hover:bg-emerald-50/30 rounded-xl p-3 flex flex-col items-center justify-center text-center cursor-pointer transition-colors min-h-[104px]"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={(e) => {
                  void handleFilePicked(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              <Upload className="h-5 w-5 text-emerald-600 mb-1" />
              {fileName ? (
                <>
                  <div className="font-bold text-slate-900 truncate max-w-full px-2">
                    {fileName}
                  </div>
                  <div className="text-[10px] text-emerald-700 font-semibold mt-0.5">
                    Click or drop to replace file
                  </div>
                </>
              ) : (
                <>
                  <div className="font-bold text-slate-800">Drop Excel / CSV file here</div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    Matches Control Level / Date | Value template (multi-sheet supported)
                  </div>
                </>
              )}
            </div>

            <div className="md:col-span-7 grid grid-cols-2 gap-2 bg-slate-50 border border-slate-200 rounded-xl p-3">
              <label className="block space-y-1">
                <span className="text-[10.5px] font-bold text-slate-700">Instrument</span>
                <select
                  value={effectiveInstrumentId}
                  onChange={(e) => setSelectedInstrumentId(e.target.value)}
                  className="w-full h-8 px-2 rounded-lg border border-slate-300 bg-white text-[11px] font-semibold text-slate-900 focus:outline-none focus:border-emerald-500"
                >
                  {instruments.map((inst) => (
                    <option key={inst.id} value={inst.id}>
                      {inst.name} ({inst.code})
                    </option>
                  ))}
                  <option value="new">+ Add New Instrument...</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-[10.5px] font-bold text-slate-700">
                  Parameter Name <span className="font-normal text-slate-400">(tab default)</span>
                </span>
                <input
                  type="text"
                  value={defaultParameter}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDefaultParameter(val);
                    if (workbookRef && activeSheet) {
                      buildGroupsFromSheet(workbookRef, activeSheet, val);
                    }
                  }}
                  placeholder="e.g. ESR"
                  className="w-full h-8 px-2 rounded-lg border border-slate-300 bg-white text-[11px] text-slate-900 focus:outline-none focus:border-emerald-500"
                />
              </label>

              {effectiveInstrumentId === "new" && (
                <>
                  <label className="block space-y-1">
                    <span className="text-[10.5px] font-bold text-slate-700">
                      New Instrument Name
                    </span>
                    <input
                      type="text"
                      value={customInstrumentName}
                      onChange={(e) => setCustomInstrumentName(e.target.value)}
                      placeholder="e.g. Alifax Rollar-20"
                      className="w-full h-8 px-2 rounded-lg border border-slate-300 bg-white text-[11px] text-slate-900 focus:outline-none focus:border-emerald-500"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[10.5px] font-bold text-slate-700">Service Group</span>
                    <input
                      type="text"
                      value={customServiceGroup}
                      onChange={(e) => setCustomServiceGroup(e.target.value.toUpperCase())}
                      placeholder="HAEMATOLOGY"
                      className="w-full h-8 px-2 rounded-lg border border-slate-300 bg-white text-[11px] text-slate-900 focus:outline-none focus:border-emerald-500"
                    />
                  </label>
                </>
              )}

              {sheetNames.length > 1 && (
                <label className="block space-y-1">
                  <span className="text-[10.5px] font-bold text-slate-700">Worksheet</span>
                  <select
                    value={activeSheet}
                    onChange={(e) => {
                      const next = e.target.value;
                      setActiveSheet(next);
                      if (workbookRef) buildGroupsFromSheet(workbookRef, next);
                    }}
                    className="w-full h-8 px-2 rounded-lg border border-slate-300 bg-white text-[11px] font-semibold text-slate-900 focus:outline-none focus:border-emerald-500"
                  >
                    <option value="__ALL__">All Worksheets ({sheetNames.length})</option>
                    {sheetNames.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <label className="block space-y-1">
                <span className="text-[10.5px] font-bold text-slate-700">
                  Default Lot No <span className="font-normal text-slate-400">(optional)</span>
                </span>
                <input
                  type="text"
                  value={defaultLot}
                  onChange={(e) => setDefaultLot(e.target.value)}
                  placeholder="e.g. LOT-2642"
                  className="w-full h-8 px-2 rounded-lg border border-slate-300 bg-white text-[11px] font-mono text-slate-900 focus:outline-none focus:border-emerald-500"
                />
              </label>

              <div className="grid grid-cols-2 gap-1.5">
                <label className="block space-y-1">
                  <span className="text-[10.5px] font-bold text-slate-700">Unit</span>
                  <input
                    type="text"
                    value={defaultUnit}
                    onChange={(e) => setDefaultUnit(e.target.value)}
                    placeholder="mm/hr"
                    className="w-full h-8 px-2 rounded-lg border border-slate-300 bg-white text-[11px] text-slate-900 focus:outline-none focus:border-emerald-500"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[10.5px] font-bold text-slate-700">Expiry</span>
                  <input
                    type="date"
                    value={defaultExpiry}
                    onChange={(e) => setDefaultExpiry(e.target.value)}
                    className="w-full h-8 px-1.5 rounded-lg border border-slate-300 bg-white text-[10px] text-slate-900 focus:outline-none focus:border-emerald-500"
                  />
                </label>
              </div>
            </div>
          </div>

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] text-rose-800 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {warning && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-amber-600 shrink-0" />
              <span>{warning}</span>
            </div>
          )}

          {/* Detected Parameter Preview Table */}
          {groups.length > 0 && (
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setGroups((prev) => prev.map((g) => ({ ...g, selected: !allSelected })))
                    }
                    className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700 hover:text-emerald-700 cursor-pointer"
                  >
                    {allSelected ? (
                      <CheckSquare className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Square className="h-3.5 w-3.5 text-slate-400" />
                    )}
                    <span>
                      Select Parameters ({selectedCount}/{groups.length} groups &bull;{" "}
                      {totalSelectedRuns} runs)
                    </span>
                  </button>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                    {layout === "paired_levels"
                      ? "Side-by-Side Levels (Date | Value)"
                      : layout === "standard"
                        ? "Standard Table"
                        : layout === "wide_levels"
                          ? "L1/L2/L3 Columns"
                          : "Parameter Columns"}
                  </span>
                </div>
                <span className="text-[10px] text-slate-500">
                  Target Mean / SD auto-filled if missing — edit anytime before saving
                </span>
              </div>

              <div className="overflow-x-auto max-h-64">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead className="sticky top-0 bg-slate-900 text-slate-100 uppercase tracking-wider text-[9px]">
                    <tr>
                      <th className="py-1.5 px-2 w-8 text-center">Use</th>
                      <th className="py-1.5 px-2">Parameter</th>
                      <th className="py-1.5 px-2 text-center">Lvl</th>
                      <th className="py-1.5 px-2">Lot No</th>
                      <th className="py-1.5 px-2 text-right">Runs</th>
                      <th className="py-1.5 px-2">Target Mean</th>
                      <th className="py-1.5 px-2">Target SD</th>
                      <th className="py-1.5 px-2">Unit</th>
                      <th className="py-1.5 px-2">Date Range</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {groups.map((g, idx) => (
                      <tr
                        key={g.key}
                        className={g.selected ? "bg-white" : "bg-slate-50/70 opacity-60"}
                      >
                        <td className="py-1.5 px-2 text-center">
                          <input
                            type="checkbox"
                            checked={g.selected}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setGroups((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, selected: checked } : item
                                )
                              );
                            }}
                            className="h-3.5 w-3.5 accent-emerald-600 cursor-pointer"
                          />
                        </td>
                        <td className="py-1.5 px-2 font-bold text-slate-900 whitespace-nowrap">
                          {g.parameterName}
                        </td>
                        <td className="py-1.5 px-2 text-center font-bold text-indigo-700 whitespace-nowrap">
                          {g.sourceLevelLabel &&
                          g.sourceLevelLabel.toUpperCase() !== g.level
                            ? `${g.sourceLevelLabel} → ${g.level}`
                            : g.level}
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            type="text"
                            value={g.lotNumber}
                            onChange={(e) => {
                              const val = e.target.value;
                              setGroups((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, lotNumber: val } : item
                                )
                              );
                            }}
                            className="w-24 h-6 px-1.5 rounded border border-slate-300 bg-white font-mono text-[10.5px] text-slate-900"
                          />
                        </td>
                        <td className="py-1.5 px-2 text-right font-bold tabular-nums text-slate-800">
                          {g.runs.length}
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            type="number"
                            step="any"
                            value={g.targetMean}
                            onChange={(e) => {
                              const val = e.target.value;
                              setGroups((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, targetMean: val } : item
                                )
                              );
                            }}
                            className="w-20 h-6 px-1.5 rounded border border-slate-300 bg-white text-right tabular-nums text-[10.5px] text-slate-900"
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            type="number"
                            step="any"
                            min={0.0001}
                            value={g.targetSd}
                            onChange={(e) => {
                              const val = e.target.value;
                              setGroups((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, targetSd: val } : item
                                )
                              );
                            }}
                            className="w-20 h-6 px-1.5 rounded border border-slate-300 bg-white text-right tabular-nums text-[10.5px] text-slate-900"
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            type="text"
                            value={g.unit}
                            onChange={(e) => {
                              const val = e.target.value;
                              setGroups((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, unit: val } : item
                                )
                              );
                            }}
                            placeholder="unit"
                            className="w-16 h-6 px-1.5 rounded border border-slate-300 bg-white text-[10.5px] text-slate-900"
                          />
                        </td>
                        <td className="py-1.5 px-2 text-[10px] font-mono text-slate-500 whitespace-nowrap">
                          {g.minDate === g.maxDate
                            ? g.minDate
                            : `${g.minDate} → ${g.maxDate}`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="text-[11px] text-slate-500">
            Saves runs to PostgreSQL, calculates Westgard rules, and opens the L-J chart immediately.
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="h-8 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isSaving || selectedCount === 0}
              onClick={handleImport}
              className="h-8 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              <Upload className="h-3.5 w-3.5" />
              {isSaving
                ? "Importing..."
                : `Import & Plot L-J (${totalSelectedRuns} runs)`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
