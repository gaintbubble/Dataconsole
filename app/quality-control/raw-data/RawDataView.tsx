"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import ExcelJS from "exceljs";
import { saveAs } from "file-saver";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileDown,
  FileSpreadsheet,
  Layers,
  LineChart,
  Pencil,
  RefreshCw,
  Save,
  Search,
  Trash2,
  Upload,
  Wand2,
  X,
} from "lucide-react";
import type {
  QcInstrument,
  QcLevel,
  QcLotConfig,
  QcParameterMaster,
  QcRunEntry,
  SavedQcFileRecord,
} from "../qcTypes";
import {
  buildQcfOutputText,
  calculateRawStats,
  parseQcfFileText,
  resolveParameterMaster,
  runAutoCorrection,
} from "../qcEditorUtils";
import {
  QC_RAW_SOURCE_REGISTRY,
  buildUnifiedRawRows,
  getRawSourceMeta,
  type QcRawSourceFormat,
  type UnifiedQcRawRow,
} from "../rawDataAdapters";
import ExcelLjUploadModal from "../components/ExcelLjUploadModal";

const PAGE_SIZE = 100;

const LEVEL_BADGE: Record<QcLevel, string> = {
  L1: "bg-blue-50 text-blue-800 border-blue-200",
  L2: "bg-violet-50 text-violet-800 border-violet-200",
  L3: "bg-teal-50 text-teal-800 border-teal-200",
};

function formatDateDmy(iso: string): string {
  const clean = String(iso || "").trim().slice(0, 10);
  const parts = clean.split("-");
  if (parts.length !== 3) return clean || "—";
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function formatMonthLabel(monthKey: string): string {
  const clean = String(monthKey || "").trim();
  const parts = clean.split("-");
  if (parts.length >= 2) {
    const year = parts[0];
    const mIdx = Number.parseInt(parts[1], 10) - 1;
    if (mIdx >= 0 && mIdx < 12) {
      return `${MONTH_NAMES[mIdx]} ${year}`;
    }
  }
  return clean || "Unknown";
}

function formatDateRangeDmy(minDate: string, maxDate: string): string {
  if (!minDate && !maxDate) return "—";
  if (!minDate) return formatDateDmy(maxDate);
  if (!maxDate || minDate === maxDate) return formatDateDmy(minDate);
  return `${formatDateDmy(minDate)} – ${formatDateDmy(maxDate)}`;
}

interface MonthlyRawFileGroup {
  id: string;
  monthKey: string;
  monthLabel: string;
  sourceFormat: QcRawSourceFormat;
  fileName: string;
  instrumentId: string;
  instrumentName: string;
  manufacturer: string;
  primaryParameter: string;
  parameterNames: string[];
  parameterLabel: string;
  level: QcLevel;
  sourceLevelLabel?: string;
  lotNumber: string;
  expiryDate: string;
  unit: string;
  minDate: string;
  maxDate: string;
  runsCount: number;
  entriesCount: number;
  mean: number | null;
  sd: number | null;
  cv: number | null;
  rows: UnifiedQcRawRow[];
}

function flattenGroupRows(groups: MonthlyRawFileGroup[]): UnifiedQcRawRow[] {
  const out: UnifiedQcRawRow[] = [];
  for (let i = 0; i < groups.length; i++) {
    const rows = groups[i].rows;
    for (let j = 0; j < rows.length; j++) {
      out.push(rows[j]);
    }
  }
  return out;
}

function computeSampleBounds(samples: Record<string, { date: string }>) {
  let minDate = "";
  let maxDate = "";
  for (const s of Object.values(samples)) {
    const d = String(s.date || "").slice(0, 10);
    if (!d) continue;
    if (!minDate || d < minDate) minDate = d;
    if (!maxDate || d > maxDate) maxDate = d;
  }
  return { minDate, maxDate, runsCount: Object.keys(samples).length };
}

interface ExcelSheetEditRow {
  id: string;
  runDate: string;
  runTime: string;
  value: string;
  comment: string;
  origDate: string;
  origTime: string;
  origValue: string;
  origComment: string;
}

interface ExcelSheetModalState {
  title: string;
  lotId?: string;
  instrumentName: string;
  manufacturer: string;
  parameterName: string;
  level: QcLevel;
  sourceLevelLabel?: string;
  lotNumber: string;
  expiryDate: string;
  origLotNumber: string;
  origExpiryDate: string;
  unit: string;
  rows: ExcelSheetEditRow[];
}

export default function RawDataView({
  lockedInstrumentId,
}: {
  lockedInstrumentId?: string;
} = {}) {
  const router = useRouter();
  const [savedFiles, setSavedFiles] = useState<SavedQcFileRecord[]>([]);
  const [portalRuns, setPortalRuns] = useState<QcRunEntry[]>([]);
  const [portalLots, setPortalLots] = useState<QcLotConfig[]>([]);
  const [instruments, setInstruments] = useState<QcInstrument[]>([]);
  const [parameterMasters, setParameterMasters] = useState<QcParameterMaster[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isExcelModalOpen, setIsExcelModalOpen] = useState(false);
  const [excelSheetModal, setExcelSheetModal] = useState<ExcelSheetModalState | null>(null);
  const [busyRowId, setBusyRowId] = useState<string | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [isBulkBusy, setIsBulkBusy] = useState(false);
  const selectAllRef = useRef<HTMLInputElement>(null);

  // Filters
  const [sourceFilter, setSourceFilter] = useState<string>("all");
  const [instrumentFilter, setInstrumentFilter] = useState<string>("all");
  const [parameterFilter, setParameterFilter] = useState<string>("all");
  const [lotFilter, setLotFilter] = useState<string>("all");
  const [levelFilter, setLevelFilter] = useState<"all" | QcLevel>("all");
  const [sessionFilter, setSessionFilter] = useState<"all" | "morning" | "evening">("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [filesRes, portalRes] = await Promise.all([
        fetch("/api/quality-control/files?includeRaw=1", { cache: "no-store" }),
        fetch("/api/quality-control", { cache: "no-store" }),
      ]);
      if (filesRes.ok) {
        const filesJson = await filesRes.json();
        setSavedFiles(Array.isArray(filesJson.files) ? filesJson.files : []);
      }
      if (portalRes.ok) {
        const portalJson = await portalRes.json();
        setPortalRuns(Array.isArray(portalJson.runs) ? portalJson.runs : []);
        setPortalLots(Array.isArray(portalJson.lots) ? portalJson.lots : []);
        setInstruments(Array.isArray(portalJson.instruments) ? portalJson.instruments : []);
        setParameterMasters(
          Array.isArray(portalJson.parameterMasters) ? portalJson.parameterMasters : []
        );
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load raw QC data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let ignore = false;
    const init = async () => {
      await Promise.resolve();
      if (!ignore) await loadData();
    };
    void init();
    const refresh = () => void loadData();
    window.addEventListener("qc-data-updated", refresh);
    return () => {
      ignore = true;
      window.removeEventListener("qc-data-updated", refresh);
    };
  }, [loadData]);

  const decodedLockedId = useMemo(() => {
    if (!lockedInstrumentId) return "";
    try {
      return decodeURIComponent(lockedInstrumentId).trim();
    } catch {
      return lockedInstrumentId.trim();
    }
  }, [lockedInstrumentId]);

  const matchedLockedInstrument = useMemo(() => {
    if (!decodedLockedId) return undefined;
    const key = decodedLockedId.toLowerCase();
    return instruments.find(
      (i) =>
        i.id.toLowerCase() === key ||
        i.code.trim().toLowerCase() === key ||
        (i.serialNo || "").trim().toLowerCase() === key ||
        i.name.trim().toLowerCase() === key
    );
  }, [decodedLockedId, instruments]);

  // Unified normalized rows across ALL registered formats (.qcf/.qxn, Excel/CSV, Manual, future adapters)
  const allRawRowsUnfiltered = useMemo(
    () =>
      buildUnifiedRawRows({
        savedFiles,
        runs: portalRuns,
        lots: portalLots,
        instruments,
        parameterMasters,
      }),
    [savedFiles, portalRuns, portalLots, instruments, parameterMasters]
  );

  // Scope rows to the locked machine when viewing `/quality-control/raw-data/[instrumentId]`
  const allRawRows = useMemo(() => {
    if (!decodedLockedId) return allRawRowsUnfiltered;
    const targetId = (matchedLockedInstrument?.id || decodedLockedId).toLowerCase();
    const targetName = (matchedLockedInstrument?.name || "").trim().toLowerCase();
    const targetCode = (matchedLockedInstrument?.code || "").trim().toLowerCase();
    return allRawRowsUnfiltered.filter((r) => {
      const rId = r.instrumentId.toLowerCase();
      const rName = r.instrumentName.trim().toLowerCase();
      if (rId === targetId || rId === decodedLockedId.toLowerCase()) return true;
      if (targetName && rName === targetName) return true;
      if (targetCode && (rId === targetCode || rName === targetCode)) return true;
      return rName === decodedLockedId.toLowerCase();
    });
  }, [allRawRowsUnfiltered, decodedLockedId, matchedLockedInstrument]);

  // Source counts (includes any custom future format present in rows)
  const sourceCounts = useMemo(() => {
    const map = new Map<QcRawSourceFormat, number>();
    for (const meta of QC_RAW_SOURCE_REGISTRY) map.set(meta.format, 0);
    for (const r of allRawRows) {
      map.set(r.sourceFormat, (map.get(r.sourceFormat) || 0) + 1);
    }
    return Array.from(map.entries()).map(([format, count]) => ({
      format,
      count,
      meta: getRawSourceMeta(format),
    }));
  }, [allRawRows]);

  const filterOptions = useMemo(() => {
    const instSet = new Map<string, string>();
    const paramSet = new Set<string>();
    const lotSet = new Set<string>();
    for (const r of allRawRows) {
      instSet.set(r.instrumentName, r.instrumentName);
      if (instrumentFilter !== "all" && r.instrumentName !== instrumentFilter) continue;
      paramSet.add(r.parameterName);
      if (parameterFilter !== "all" && r.parameterName !== parameterFilter) continue;
      lotSet.add(r.lotNumber);
    }
    return {
      instruments: Array.from(instSet.keys()).sort(),
      parameters: Array.from(paramSet).sort(),
      lots: Array.from(lotSet).sort(),
    };
  }, [allRawRows, instrumentFilter, parameterFilter]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allRawRows.filter((r) => {
      if (sourceFilter !== "all" && r.sourceFormat !== sourceFilter) return false;
      if (instrumentFilter !== "all" && r.instrumentName !== instrumentFilter) return false;
      if (parameterFilter !== "all" && r.parameterName !== parameterFilter) return false;
      if (lotFilter !== "all" && r.lotNumber !== lotFilter) return false;
      if (levelFilter !== "all" && r.level !== levelFilter) return false;
      if (sessionFilter !== "all" && r.session !== sessionFilter) return false;
      if (fromDate && r.runDate < fromDate) return false;
      if (toDate && r.runDate > toDate) return false;
      if (q) {
        const hay = `${r.parameterName} ${r.lotNumber} ${r.fileName} ${r.instrumentName} ${r.sourceFormat} ${r.level}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    allRawRows,
    sourceFilter,
    instrumentFilter,
    parameterFilter,
    lotFilter,
    levelFilter,
    sessionFilter,
    fromDate,
    toDate,
    search,
  ]);

  // Group filtered daily rows into MONTH-WISE file rows
  const monthlyGroups = useMemo<MonthlyRawFileGroup[]>(() => {
    const map = new Map<string, UnifiedQcRawRow[]>();
    for (let i = 0; i < filteredRows.length; i++) {
      const r = filteredRows[i];
      const monthKey = String(r.runDate || "").trim().slice(0, 7) || "unknown";
      const key = `${monthKey}||${r.sourceFormat}||${r.fileName}||${r.instrumentId}||${r.lotNumber}||${r.expiryDate || ""}||${r.level}`;
      let arr = map.get(key);
      if (!arr) {
        arr = [];
        map.set(key, arr);
      }
      arr.push(r);
    }

    const levelOrder: Record<QcLevel, number> = { L1: 1, L2: 2, L3: 3 };
    const groups: MonthlyRawFileGroup[] = [];

    for (const [id, rows] of Array.from(map.entries())) {
      const first = rows[0];
      const monthKey = String(first.runDate || "").trim().slice(0, 7) || "unknown";
      const paramSet = new Set<string>();
      const uniqueRunSlots = new Set<string>();
      let minDate = "";
      let maxDate = "";
      let sourceLevelLabel = first.sourceLevelLabel;
      let unit = first.unit;

      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        paramSet.add(r.parameterName);
        uniqueRunSlots.add(`${r.runDate}T${r.runTime}`);
        if (r.runDate) {
          if (!minDate || r.runDate < minDate) minDate = r.runDate;
          if (!maxDate || r.runDate > maxDate) maxDate = r.runDate;
        }
        if (!sourceLevelLabel && r.sourceLevelLabel) sourceLevelLabel = r.sourceLevelLabel;
        if (!unit && r.unit) unit = r.unit;
      }

      const parameterNames = Array.from(paramSet).sort();
      const isSingleParam = parameterNames.length === 1;
      const calc = isSingleParam ? calculateRawStats(rows.map((r) => r.value)) : null;

      groups.push({
        id,
        monthKey,
        monthLabel: formatMonthLabel(monthKey),
        sourceFormat: first.sourceFormat,
        fileName: first.fileName,
        instrumentId: first.instrumentId,
        instrumentName: first.instrumentName,
        manufacturer: first.manufacturer,
        primaryParameter: parameterNames[0] || first.parameterName,
        parameterNames,
        parameterLabel: isSingleParam ? parameterNames[0] : `${parameterNames.length} Params`,
        level: first.level,
        sourceLevelLabel,
        lotNumber: first.lotNumber,
        expiryDate: first.expiryDate,
        unit: unit || "",
        minDate,
        maxDate,
        runsCount: isSingleParam ? rows.length : uniqueRunSlots.size,
        entriesCount: rows.length,
        mean: calc ? calc.mean : null,
        sd: calc ? calc.sd : null,
        cv: calc ? calc.cv : null,
        rows,
      });
    }

    return groups.sort((a, b) => {
      if (a.monthKey !== b.monthKey) return a.monthKey < b.monthKey ? 1 : -1;
      if (a.instrumentName !== b.instrumentName) {
        return a.instrumentName.localeCompare(b.instrumentName);
      }
      if (a.fileName !== b.fileName) return a.fileName.localeCompare(b.fileName);
      if (a.lotNumber !== b.lotNumber) return a.lotNumber.localeCompare(b.lotNumber);
      return (levelOrder[a.level] || 9) - (levelOrder[b.level] || 9);
    });
  }, [filteredRows]);

  const totalPages = Math.max(1, Math.ceil(monthlyGroups.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedGroups = useMemo(
    () => monthlyGroups.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [monthlyGroups, safePage]
  );

  // Summary metrics for current filtered view
  const stats = useMemo(() => {
    const uniqueFiles = monthlyGroups.length;
    const uniqueParams = new Set(filteredRows.map((r) => r.parameterName));
    const uniqueLots = new Set(filteredRows.map((r) => r.lotNumber));
    const calc =
      uniqueParams.size === 1 && filteredRows.length > 0
        ? calculateRawStats(filteredRows.map((r) => r.value))
        : null;
    return {
      uniqueFiles,
      uniqueParamsCount: uniqueParams.size,
      uniqueLotsCount: uniqueLots.size,
      calc,
    };
  }, [filteredRows, monthlyGroups.length]);

  const buildBaseFilename = () => {
    const instPart = matchedLockedInstrument
      ? matchedLockedInstrument.name
      : decodedLockedId
        ? decodedLockedId
        : instrumentFilter !== "all"
          ? instrumentFilter
          : "AllInstruments";
    const paramPart = parameterFilter !== "all" ? parameterFilter : "AllParams";
    const lvlPart = levelFilter !== "all" ? levelFilter : "SingleLevel";
    return `${instPart}_${paramPart}_${lvlPart}_RawData`
      .replace(/[<>:"/\\|?*\s]+/g, "_")
      .replace(/_+/g, "_");
  };

  // Export 1: Flat Single-Level Excel (.xlsx) — unified columns across every source format
  const handleExportSingleLevelExcel = async (rowsOverride?: UnifiedQcRawRow[]) => {
    const targetRows = rowsOverride ?? filteredRows;
    if (targetRows.length === 0) return;
    const wb = new ExcelJS.Workbook();
    wb.created = new Date();
    const sheetTitle = levelFilter !== "all" ? `${levelFilter} Raw Data` : "Unified Raw Data";
    const ws = wb.addWorksheet(sheetTitle);

    ws.columns = [
      { header: "S.No", key: "sno", width: 7 },
      { header: "Source", key: "source", width: 12 },
      { header: "File Name", key: "fileName", width: 22 },
      { header: "Date", key: "date", width: 12 },
      { header: "Time", key: "time", width: 8 },
      { header: "Session", key: "session", width: 10 },
      { header: "Instrument", key: "instrument", width: 18 },
      { header: "Manufacturer", key: "manufacturer", width: 14 },
      { header: "Service Group", key: "serviceGroup", width: 14 },
      { header: "Parameter", key: "parameter", width: 12 },
      { header: "Level", key: "level", width: 8 },
      { header: "Lot No", key: "lot", width: 14 },
      { header: "Expiry Date", key: "expiry", width: 12 },
      { header: "Value", key: "value", width: 11 },
      { header: "Unit", key: "unit", width: 9 },
      { header: "Flag / Note", key: "note", width: 18 },
    ];

    const headerRow = ws.getRow(1);
    headerRow.height = 20;
    headerRow.eachCell((cell) => {
      cell.font = { bold: true, size: 9.5, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F172A" } };
      cell.alignment = { horizontal: "center", vertical: "middle" };
    });

    const chronological = [...targetRows].sort((a, b) =>
      `${a.runDate}T${a.runTime}`.localeCompare(`${b.runDate}T${b.runTime}`)
    );

    chronological.forEach((r, idx) => {
      const row = ws.addRow({
        sno: idx + 1,
        source: r.sourceFormat,
        fileName: r.fileName,
        date: formatDateDmy(r.runDate),
        time: r.runTime,
        session: r.session === "morning" ? "Morning" : "Evening",
        instrument: r.instrumentName,
        manufacturer: r.manufacturer,
        serviceGroup: r.serviceGroup,
        parameter: r.parameterName,
        level: r.sourceLevelLabel ? `${r.level} (${r.sourceLevelLabel})` : r.level,
        lot: r.lotNumber,
        expiry: formatDateDmy(r.expiryDate),
        value: r.value,
        unit: r.unit,
        note: [r.flag, r.comment].filter(Boolean).join(" | "),
      });
      row.getCell("lot").numFmt = "@";
    });

    const buf = await wb.xlsx.writeBuffer();
    saveAs(
      new Blob([buf], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
      `${buildBaseFilename()}.xlsx`
    );
    setNotice(`Exported ${chronological.length} rows to ${buildBaseFilename()}.xlsx`);
  };

  // Export 2: Convert filtered (or selected) rows into the side-by-side Control Level / Date | Value template (one sheet per parameter)
  const handleExportTemplateFormat = async (rowsOverride?: UnifiedQcRawRow[]) => {
    const targetRows = rowsOverride ?? filteredRows;
    if (targetRows.length === 0) return;
    const wb = new ExcelJS.Workbook();
    wb.created = new Date();

    const byParam = new Map<string, UnifiedQcRawRow[]>();
    for (const r of targetRows) {
      const key = r.parameterName || "PARAMETER";
      const arr = byParam.get(key) || [];
      arr.push(r);
      byParam.set(key, arr);
    }

    const thinSide: Partial<ExcelJS.Border> = { style: "thin", color: { argb: "FFD1D5DB" } };
    const border: Partial<ExcelJS.Borders> = {
      top: thinSide,
      left: thinSide,
      right: thinSide,
      bottom: thinSide,
    };

    for (const [paramName, paramRows] of Array.from(byParam.entries()).sort()) {
      const safeSheet = paramName.replace(/[\\/?*[\]:]/g, "-").slice(0, 31) || "QC";
      const ws = wb.addWorksheet(safeSheet);
      ws.getColumn(1).width = 3;
      ws.getColumn(2).width = 16;

      // Group side-by-side columns by Lot + Expiry + Level
      const blockMap = new Map<string, UnifiedQcRawRow[]>();
      for (const r of paramRows) {
        const bKey = `${r.expiryDate || "9999"}||${r.lotNumber}||${r.level}`;
        const arr = blockMap.get(bKey) || [];
        arr.push(r);
        blockMap.set(bKey, arr);
      }

      const blocks = Array.from(blockMap.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([, rows]) =>
          [...rows].sort((a, b) => `${a.runDate}T${a.runTime}`.localeCompare(`${b.runDate}T${b.runTime}`))
        );

      const metaLabels = ["Control Level:", "Lot Number:", "Expiry Date:", "Manufacturer:", "Instrument:"];
      metaLabels.forEach((lbl, idx) => {
        const row = ws.getRow(idx + 1);
        row.getCell(2).value = lbl;
        row.getCell(2).font = { bold: true, size: 10 };
        row.getCell(2).border = border;
      });

      const hdrRow = ws.getRow(7);
      hdrRow.getCell(2).border = border;

      blocks.forEach((bRows, bIdx) => {
        const sample = bRows[0];
        const colStart = 3 + bIdx * 2;
        ws.getColumn(colStart).width = 13;
        ws.getColumn(colStart + 1).width = 10;

        const lvlLabel = sample.sourceLevelLabel || sample.level;
        const vals = [
          lvlLabel,
          sample.lotNumber,
          formatDateDmy(sample.expiryDate),
          sample.manufacturer || "—",
          sample.instrumentName,
        ];
        vals.forEach((v, rIdx) => {
          const c = ws.getRow(rIdx + 1).getCell(colStart);
          c.value = v;
          c.font = { size: 10 };
          c.border = border;
          ws.getRow(rIdx + 1).getCell(colStart + 1).border = border;
        });

        const h1 = hdrRow.getCell(colStart);
        const h2 = hdrRow.getCell(colStart + 1);
        h1.value = "Date";
        h2.value = "Value";
        [h1, h2].forEach((c) => {
          c.font = { bold: true, size: 10 };
          c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
          c.alignment = { horizontal: "center", vertical: "middle" };
          c.border = border;
        });

        bRows.forEach((r, dIdx) => {
          const dr = ws.getRow(8 + dIdx);
          const dc = dr.getCell(colStart);
          const vc = dr.getCell(colStart + 1);
          dc.value = formatDateDmy(r.runDate);
          vc.value = r.value;
          dc.alignment = { horizontal: "center" };
          vc.alignment = { horizontal: "right" };
          dc.border = border;
          vc.border = border;
        });
      });
    }

    const fileName = `${buildBaseFilename()}_Template.xlsx`;
    const buf = await wb.xlsx.writeBuffer();
    saveAs(
      new Blob([buf], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
      fileName
    );
    setNotice(`Converted ${targetRows.length} rows into Control Level template (${fileName}).`);
  };

  // Export 3: Flat CSV
  const handleExportCsv = () => {
    if (filteredRows.length === 0) return;
    const headers = [
      "Source",
      "File Name",
      "Date",
      "Time",
      "Session",
      "Instrument",
      "Manufacturer",
      "Service Group",
      "Parameter",
      "Level",
      "Lot No",
      "Expiry Date",
      "Value",
      "Unit",
      "Note",
    ];
    const esc = (v: unknown) => {
      const s = String(v ?? "");
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const chronological = [...filteredRows].sort((a, b) =>
      `${a.runDate}T${a.runTime}`.localeCompare(`${b.runDate}T${b.runTime}`)
    );
    const lines = [
      headers.join(","),
      ...chronological.map((r) =>
        [
          r.sourceFormat,
          r.fileName,
          formatDateDmy(r.runDate),
          r.runTime,
          r.session,
          r.instrumentName,
          r.manufacturer,
          r.serviceGroup,
          r.parameterName,
          r.level,
          r.lotNumber,
          formatDateDmy(r.expiryDate),
          r.value,
          r.unit,
          [r.flag, r.comment].filter(Boolean).join(" | "),
        ]
          .map(esc)
          .join(",")
      ),
    ];
    saveAs(
      new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" }),
      `${buildBaseFilename()}.csv`
    );
  };

  const parseRowIdentity = (row: UnifiedQcRawRow) => {
    if (row.id.startsWith("run:")) {
      return { kind: "run" as const, runEntryId: row.id.slice(4) };
    }
    if (row.id.startsWith("qcf:")) {
      const parts = row.id.split(":");
      // qcf:{fileId}:{runId}:{pid}
      if (parts.length >= 4) {
        const pid = Number(parts[parts.length - 1]);
        const runId = parts[parts.length - 2];
        const fileId = parts.slice(1, parts.length - 2).join(":");
        return { kind: "qcf" as const, fileId, runId, pid };
      }
    }
    return { kind: "unknown" as const };
  };

  const handleOpenGroupSource = (group: MonthlyRawFileGroup) => {
    setError(null);
    setNotice(null);
    const firstRow = group.rows[0];
    if (!firstRow) return;
    const identity = parseRowIdentity(firstRow);

    // 1. QCF / QXN source file -> open directly in QC Editor
    if (identity.kind === "qcf") {
      router.push(`/quality-control/qc-editor?fileIds=${encodeURIComponent(identity.fileId)}`);
      return;
    }

    // 2. Excel / CSV / Portal source -> open Excel-style source sheet modal scoped to this MONTH's runs
    const runIdSet = new Set<string>();
    for (let i = 0; i < group.rows.length; i++) {
      const id = parseRowIdentity(group.rows[i]);
      if (id.kind === "run") runIdSet.add(id.runEntryId);
    }
    if (runIdSet.size === 0) return;

    const monthRuns = portalRuns
      .filter((r) => runIdSet.has(r.id))
      .sort((a, b) =>
        `${a.runDate}T${a.runTime}`.localeCompare(`${b.runDate}T${b.runTime}`)
      );
    const lotId = monthRuns[0]?.lotId;

    setExcelSheetModal({
      title: `${group.parameterLabel} — ${group.level}${group.sourceLevelLabel ? ` (${group.sourceLevelLabel})` : ""} · ${group.monthLabel}`,
      lotId,
      instrumentName: group.instrumentName,
      manufacturer: group.manufacturer,
      parameterName: group.primaryParameter,
      level: group.level,
      sourceLevelLabel: group.sourceLevelLabel,
      lotNumber: group.lotNumber,
      expiryDate: group.expiryDate,
      origLotNumber: group.lotNumber,
      origExpiryDate: group.expiryDate,
      unit: group.unit,
      rows: monthRuns.map((r) => ({
        id: r.id,
        runDate: r.runDate,
        runTime: r.runTime || "08:30",
        value: String(r.value),
        comment: r.comment || "",
        origDate: r.runDate,
        origTime: r.runTime || "08:30",
        origValue: String(r.value),
        origComment: r.comment || "",
      })),
    });
  };

  const handleSaveExcelSheet = async () => {
    if (!excelSheetModal) return;
    const nextLotNo = excelSheetModal.lotNumber.trim();
    const nextExpDate = excelSheetModal.expiryDate.trim();
    const lotMetaChanged =
      Boolean(excelSheetModal.lotId) &&
      (nextLotNo !== excelSheetModal.origLotNumber ||
        nextExpDate !== excelSheetModal.origExpiryDate);

    if (lotMetaChanged && !nextLotNo) {
      setError("Lot Number cannot be empty.");
      return;
    }

    const changedRows = excelSheetModal.rows.filter(
      (r) =>
        r.runDate !== r.origDate ||
        r.runTime !== r.origTime ||
        r.value !== r.origValue ||
        r.comment !== r.origComment
    );
    if (!lotMetaChanged && changedRows.length === 0) {
      setExcelSheetModal(null);
      return;
    }

    for (const r of changedRows) {
      if (!Number.isFinite(Number.parseFloat(r.value))) {
        setError(`Invalid numeric value on ${formatDateDmy(r.runDate)}.`);
        return;
      }
    }

    setIsSavingEdit(true);
    setError(null);
    setNotice(null);
    try {
      if (lotMetaChanged && excelSheetModal.lotId) {
        const existingLot = portalLots.find((l) => l.id === excelSheetModal.lotId);
        if (!existingLot) {
          throw new Error("Associated QC lot not found.");
        }
        const lotRes = await fetch("/api/quality-control", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "save_lot",
            id: existingLot.id,
            instrumentId: existingLot.instrumentId,
            parameterName: existingLot.parameterName,
            serviceGroup: existingLot.serviceGroup,
            unit: existingLot.unit,
            lotNumber: nextLotNo,
            expiryDate: nextExpDate,
            level: existingLot.level,
            targetMean: existingLot.targetMean,
            targetSd: existingLot.targetSd,
            enabled: existingLot.enabled,
          }),
        });
        const lotJson = await lotRes.json().catch(() => ({}));
        if (!lotRes.ok) {
          throw new Error(lotJson?.error || "Failed to update Lot No / Expiry Date.");
        }
      }

      for (const r of changedRows) {
        const res = await fetch("/api/quality-control", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "update_run",
            id: r.id,
            runDate: r.runDate,
            runTime: r.runTime || "08:30",
            value: Number.parseFloat(r.value),
            comment: r.comment,
          }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json?.error || `Failed to save row (${formatDateDmy(r.runDate)}).`);
      }

      setExcelSheetModal(null);
      await loadData();
      window.dispatchEvent(new Event("qc-data-updated"));
      const parts: string[] = [];
      if (lotMetaChanged) {
        parts.push(`Lot: ${nextLotNo}, Exp: ${formatDateDmy(nextExpDate)}`);
      }
      if (changedRows.length > 0) {
        parts.push(`${changedRows.length} row(s)`);
      }
      setNotice(
        `Saved ${parts.join(" & ")} in ${excelSheetModal.parameterName} (${excelSheetModal.level}).`
      );
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to save Excel sheet changes.");
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleDownloadExcelSheetFromModal = async () => {
    if (!excelSheetModal) return;
    const wb = new ExcelJS.Workbook();
    const safeSheet = excelSheetModal.parameterName.replace(/[\\/?*[\]:]/g, "-").slice(0, 31) || "QC";
    const ws = wb.addWorksheet(safeSheet);
    ws.getColumn(1).width = 3;
    ws.getColumn(2).width = 16;
    ws.getColumn(3).width = 14;
    ws.getColumn(4).width = 10;

    const metaRows: Array<[string, string]> = [
      ["Control Level:", excelSheetModal.sourceLevelLabel || excelSheetModal.level],
      ["Lot Number:", excelSheetModal.lotNumber],
      ["Expiry Date:", formatDateDmy(excelSheetModal.expiryDate)],
      ["Manufacturer:", excelSheetModal.manufacturer || "—"],
      ["Instrument:", excelSheetModal.instrumentName],
    ];
    metaRows.forEach(([k, v], i) => {
      const r = ws.getRow(i + 1);
      r.getCell(2).value = k;
      r.getCell(2).font = { bold: true, size: 10 };
      r.getCell(3).value = v;
    });
    const hdr = ws.getRow(7);
    hdr.getCell(3).value = "Date";
    hdr.getCell(4).value = "Value";
    hdr.getCell(3).font = { bold: true };
    hdr.getCell(4).font = { bold: true };

    excelSheetModal.rows.forEach((r, idx) => {
      const row = ws.getRow(8 + idx);
      row.getCell(3).value = formatDateDmy(r.runDate);
      row.getCell(4).value = Number.parseFloat(r.value) || 0;
    });

    const buf = await wb.xlsx.writeBuffer();
    const fileName = `${excelSheetModal.instrumentName}_${excelSheetModal.parameterName}_${excelSheetModal.level}_${excelSheetModal.lotNumber}.xlsx`.replace(
      /[<>:"/\\|?*\s]+/g,
      "_"
    );
    saveAs(
      new Blob([buf], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
      fileName
    );
  };

  const deleteRowsInBatch = async (targetRows: UnifiedQcRawRow[], labelForNotice: string) => {
    const qcfRemovals = new Map<string, Map<string, Set<number>>>();
    const runIdsToDelete: string[] = [];

    for (let i = 0; i < targetRows.length; i++) {
      const id = parseRowIdentity(targetRows[i]);
      if (id.kind === "qcf") {
        let runMap = qcfRemovals.get(id.fileId);
        if (!runMap) {
          runMap = new Map();
          qcfRemovals.set(id.fileId, runMap);
        }
        let pidSet = runMap.get(id.runId);
        if (!pidSet) {
          pidSet = new Set();
          runMap.set(id.runId, pidSet);
        }
        pidSet.add(id.pid);
      } else if (id.kind === "run") {
        runIdsToDelete.push(id.runEntryId);
      }
    }

    let deletedCount = 0;

    // 1. Delete ALL selected Excel / Portal runs in ONE single batch request
    if (runIdsToDelete.length > 0) {
      const res = await fetch("/api/quality-control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete_runs_bulk", ids: runIdsToDelete }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(j?.error || "Failed deleting QC runs.");
      }
      deletedCount += Number(j?.deletedCount ?? runIdsToDelete.length);
    }

    // 2. Group QCF/QXN updates per file — delete empty files cleanly in one batch
    const emptyQcfFileIds: string[] = [];
    for (const [fileId, runMap] of Array.from(qcfRemovals.entries())) {
      const rec = savedFiles.find((f) => f.id === fileId);
      if (!rec || !rec.rawText) continue;
      const parsed = parseQcfFileText(rec.rawText);
      const nextResults: typeof parsed.results = {};
      const nextSamples: typeof parsed.samples = {};

      for (const [runId, paramMap] of Object.entries(parsed.results)) {
        const toDrop = runMap.get(runId);
        if (!toDrop) {
          nextResults[runId] = paramMap;
          if (parsed.samples[runId]) nextSamples[runId] = parsed.samples[runId];
          continue;
        }
        const kept: typeof paramMap = {};
        for (const [pidStr, cell] of Object.entries(paramMap)) {
          const pidNum = Number(pidStr);
          if (toDrop.has(pidNum)) {
            deletedCount++;
          } else {
            kept[pidNum] = cell;
          }
        }
        if (Object.keys(kept).length > 0) {
          nextResults[runId] = kept;
          if (parsed.samples[runId]) nextSamples[runId] = parsed.samples[runId];
        }
      }

      if (Object.keys(nextSamples).length === 0 || Object.keys(nextResults).length === 0) {
        emptyQcfFileIds.push(rec.id);
        continue;
      }

      const updatedRawText = buildQcfOutputText({
        originalLines: parsed.originalLines,
        samples: nextSamples,
        results: nextResults,
        sessionFilter: "all",
      });
      const bounds = computeSampleBounds(nextSamples);

      const res = await fetch("/api/quality-control/files", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_saved_file",
          id: rec.id,
          rawText: updatedRawText,
          size: new TextEncoder().encode(updatedRawText).length,
          analyzerId: rec.analyzerId || parsed.metadata.analyzerCode || "SYSMEX-QC",
          lotNumber: parsed.metadata.lot || rec.lotNumber || "",
          version: parsed.metadata.version || rec.version || "",
          runsCount: bounds.runsCount,
          paramsCount: parsed.activeParamIds.length || rec.paramsCount,
          minDate: bounds.minDate,
          maxDate: bounds.maxDate,
        }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j?.error || `Failed updating ${rec.fileName}.`);
      }
    }

    if (emptyQcfFileIds.length > 0) {
      const res = await fetch("/api/quality-control/files", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete_files", ids: emptyQcfFileIds }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j?.error || "Failed deleting empty QCF/QXN file(s).");
      }
    }

    const fileNote =
      emptyQcfFileIds.length > 0 ? ` (${emptyQcfFileIds.length} empty file(s) removed)` : "";
    return `Deleted ${labelForNotice} — ${deletedCount} entry(s)${fileNote}.`;
  };

  const handleAutoCorrectGroup = async (group: MonthlyRawFileGroup) => {
    const firstRow = group.rows[0];
    if (!firstRow) return;
    const identity = parseRowIdentity(firstRow);
    setBusyRowId(group.id);
    setError(null);
    setNotice(null);
    try {
      if (identity.kind === "qcf") {
        const rec = savedFiles.find((f) => f.id === identity.fileId);
        if (!rec || !rec.rawText) throw new Error("Saved QCF/QXN file not found.");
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
        const bounds = computeSampleBounds(summary.updatedSamples);
        const saveRes = await fetch("/api/quality-control/files", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "update_saved_file",
            id: rec.id,
            rawText: updatedText,
            size: new TextEncoder().encode(updatedText).length,
            analyzerId: parsed.metadata.id || rec.analyzerId || "SYSMEX-QC",
            lotNumber: parsed.metadata.lot || rec.lotNumber || "",
            version: parsed.metadata.version || rec.version || "",
            runsCount: bounds.runsCount,
            paramsCount: parsed.activeParamIds.length,
            minDate: bounds.minDate,
            maxDate: bounds.maxDate,
          }),
        });
        const saveJson = await saveRes.json().catch(() => ({}));
        if (!saveRes.ok) throw new Error(saveJson?.error || `Failed auto-correcting ${rec.fileName}.`);
        await loadData();
        window.dispatchEvent(new Event("qc-data-updated"));
        setNotice(
          `Auto-corrected ${rec.fileName} — ${summary.correctedParamsCount} param(s), +${summary.addedMorningCount} AM / +${summary.addedEveningCount} PM runs, ${summary.adjustedTimestampsCount} timestamps aligned.`
        );
        return;
      }

      if (identity.kind === "run") {
        const runIdSet = new Set<string>();
        for (let i = 0; i < group.rows.length; i++) {
          const rid = parseRowIdentity(group.rows[i]);
          if (rid.kind === "run") runIdSet.add(rid.runEntryId);
        }
        const monthRuns = portalRuns
          .filter((r) => runIdSet.has(r.id))
          .sort((a, b) => `${a.runDate}T${a.runTime}`.localeCompare(`${b.runDate}T${b.runTime}`));
        if (monthRuns.length < 2) {
          throw new Error(`Need at least 2 runs in ${group.monthLabel} to auto-correct CV%.`);
        }

        const matchedLot = portalLots.find((l) => l.id === monthRuns[0].lotId);
        const matchedInst = instruments.find((i) => i.id === monthRuns[0].instrumentId);
        const master = resolveParameterMaster(
          group.primaryParameter,
          matchedInst?.code || matchedInst?.name || "",
          parameterMasters,
          instruments
        );
        const stats0 = calculateRawStats(monthRuns.map((r) => r.value));
        const targetMean =
          matchedLot && matchedLot.targetMean > 0 ? matchedLot.targetMean : stats0.mean;
        const cvMin = master?.cvMin && master.cvMin > 0 ? master.cvMin : 1.0;
        const cvMax = master?.cvMax && master.cvMax >= cvMin ? master.cvMax : Math.max(cvMin, 2.0);
        const targetCv = (cvMin + cvMax) / 2;
        const targetSd = Math.max((targetMean * targetCv) / 100, 0.001);
        const decimals = master ? master.decimals : Math.abs(targetMean) >= 10 ? 2 : 3;

        const nextValues = monthRuns.map((r, idx) => {
          if (stats0.sd <= 0.000001) {
            const sign = idx % 2 === 0 ? 1 : -1;
            return Number((targetMean + sign * targetSd * 0.65).toFixed(decimals));
          }
          const z = Math.max(-1.8, Math.min(1.8, (r.value - stats0.mean) / stats0.sd));
          return Number(Math.max(0, targetMean + z * targetSd).toFixed(decimals));
        });

        for (let i = 0; i < monthRuns.length; i++) {
          const r = monthRuns[i];
          const nextVal = nextValues[i];
          if (nextVal === r.value) continue;
          const res = await fetch("/api/quality-control", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "update_run",
              id: r.id,
              value: nextVal,
            }),
          });
          if (!res.ok) {
            const errJson = await res.json().catch(() => ({}));
            throw new Error(errJson?.error || "Failed updating auto-corrected run.");
          }
        }

        const achieved = calculateRawStats(nextValues);
        await loadData();
        window.dispatchEvent(new Event("qc-data-updated"));
        setNotice(
          `Auto-corrected ${group.monthLabel} · ${group.parameterLabel} (${group.level}, Lot ${group.lotNumber}) — Mean: ${achieved.mean.toFixed(decimals)}, SD: ${achieved.sd.toFixed(Math.max(2, decimals))}, CV%: ${achieved.cv.toFixed(2)}%`
        );
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Auto-correction failed.");
    } finally {
      setBusyRowId(null);
    }
  };

  const handleDeleteGroup = async (group: MonthlyRawFileGroup) => {
    const label = `${group.monthLabel} · ${group.fileName} (${group.parameterLabel}, ${group.level}, Lot ${group.lotNumber})`;
    if (
      !window.confirm(
        `Delete monthly QC file?\n${label}\nThis will remove ${group.runsCount} run(s) (${group.entriesCount} entries).`
      )
    ) {
      return;
    }

    setBusyRowId(group.id);
    setError(null);
    setNotice(`Deleting ${group.monthLabel} file...`);
    try {
      const msg = await deleteRowsInBatch(group.rows, `${group.monthLabel} (${group.level})`);
      setSelectedIds((prev) => {
        if (!prev.has(group.id)) return prev;
        const next = new Set(prev);
        next.delete(group.id);
        return next;
      });
      await loadData();
      window.dispatchEvent(new Event("qc-data-updated"));
      setNotice(msg);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to delete monthly file.");
      setNotice(null);
    } finally {
      setBusyRowId(null);
    }
  };

  const selectedGroups = useMemo(
    () => (selectedIds.size === 0 ? [] : monthlyGroups.filter((g) => selectedIds.has(g.id))),
    [monthlyGroups, selectedIds]
  );

  const selectedRows = useMemo(() => flattenGroupRows(selectedGroups), [selectedGroups]);

  const selectedQcfFileIds = useMemo(() => {
    const set = new Set<string>();
    for (let i = 0; i < selectedRows.length; i++) {
      const id = parseRowIdentity(selectedRows[i]);
      if (id.kind === "qcf") set.add(id.fileId);
    }
    return Array.from(set);
  }, [selectedRows]);

  const pageSelectedCount = useMemo(
    () => pagedGroups.filter((g) => selectedIds.has(g.id)).length,
    [pagedGroups, selectedIds]
  );
  const isPageAllSelected = pagedGroups.length > 0 && pageSelectedCount === pagedGroups.length;
  const isPagePartiallySelected = pageSelectedCount > 0 && pageSelectedCount < pagedGroups.length;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = isPagePartiallySelected;
    }
  }, [isPagePartiallySelected]);

  const toggleGroupSelection = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const togglePageSelection = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (isPageAllSelected) {
        for (const g of pagedGroups) next.delete(g.id);
      } else {
        for (const g of pagedGroups) next.add(g.id);
      }
      return next;
    });
  };

  const selectAllFiltered = () => {
    setSelectedIds(new Set(monthlyGroups.map((g) => g.id)));
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
  };

  const handleBulkOpenInEditor = () => {
    if (selectedQcfFileIds.length === 0) return;
    router.push(`/quality-control/qc-editor?fileIds=${encodeURIComponent(selectedQcfFileIds.join(","))}`);
  };

  const handleBulkAutoCorrect = async () => {
    if (selectedGroups.length === 0) return;
    const qcfFileIds = new Set<string>();
    const monthRunBuckets = new Map<string, QcRunEntry[]>();

    for (let i = 0; i < selectedRows.length; i++) {
      const r = selectedRows[i];
      const id = parseRowIdentity(r);
      if (id.kind === "qcf") {
        qcfFileIds.add(id.fileId);
      } else if (id.kind === "run") {
        const entry = portalRuns.find((pr) => pr.id === id.runEntryId);
        if (!entry) continue;
        const mKey = `${entry.lotId || entry.instrumentId}||${String(entry.runDate || "").slice(0, 7)}`;
        let arr = monthRunBuckets.get(mKey);
        if (!arr) {
          arr = [];
          monthRunBuckets.set(mKey, arr);
        }
        arr.push(entry);
      }
    }

    setIsBulkBusy(true);
    setError(null);
    setNotice(null);
    try {
      let correctedFiles = 0;
      let correctedMonthlySheets = 0;

      for (const fileId of Array.from(qcfFileIds)) {
        const rec = savedFiles.find((f) => f.id === fileId);
        if (!rec || !rec.rawText) continue;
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
        const bounds = computeSampleBounds(summary.updatedSamples);
        const res = await fetch("/api/quality-control/files", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "update_saved_file",
            id: rec.id,
            rawText: updatedText,
            size: new TextEncoder().encode(updatedText).length,
            analyzerId: parsed.metadata.id || rec.analyzerId || "SYSMEX-QC",
            lotNumber: parsed.metadata.lot || rec.lotNumber || "",
            version: parsed.metadata.version || rec.version || "",
            runsCount: bounds.runsCount,
            paramsCount: parsed.activeParamIds.length,
            minDate: bounds.minDate,
            maxDate: bounds.maxDate,
          }),
        });
        if (!res.ok) {
          const j = await res.json().catch(() => ({}));
          throw new Error(j?.error || `Failed auto-correcting ${rec.fileName}.`);
        }
        correctedFiles++;
      }

      for (const bucketRuns of Array.from(monthRunBuckets.values())) {
        const sorted = [...bucketRuns].sort((a, b) =>
          `${a.runDate}T${a.runTime}`.localeCompare(`${b.runDate}T${b.runTime}`)
        );
        if (sorted.length < 2) continue;
        const matchedLot = portalLots.find((l) => l.id === sorted[0].lotId);
        const matchedInst = instruments.find((i) => i.id === sorted[0].instrumentId);
        const master = resolveParameterMaster(
          sorted[0].parameterName,
          matchedInst?.code || matchedInst?.name || "",
          parameterMasters,
          instruments
        );
        const stats0 = calculateRawStats(sorted.map((pr) => pr.value));
        const targetMean =
          matchedLot && matchedLot.targetMean > 0 ? matchedLot.targetMean : stats0.mean;
        const cvMin = master?.cvMin && master.cvMin > 0 ? master.cvMin : 1.0;
        const cvMax = master?.cvMax && master.cvMax >= cvMin ? master.cvMax : Math.max(cvMin, 2.0);
        const targetCv = (cvMin + cvMax) / 2;
        const targetSd = Math.max((targetMean * targetCv) / 100, 0.001);
        const decimals = master ? master.decimals : Math.abs(targetMean) >= 10 ? 2 : 3;

        for (let i = 0; i < sorted.length; i++) {
          const pr = sorted[i];
          const nextVal =
            stats0.sd <= 0.000001
              ? Number((targetMean + (i % 2 === 0 ? 1 : -1) * targetSd * 0.65).toFixed(decimals))
              : Number(
                  Math.max(
                    0,
                    targetMean + Math.max(-1.8, Math.min(1.8, (pr.value - stats0.mean) / stats0.sd)) * targetSd
                  ).toFixed(decimals)
                );
          if (nextVal === pr.value) continue;
          const res = await fetch("/api/quality-control", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "update_run", id: pr.id, value: nextVal }),
          });
          if (!res.ok) {
            const j = await res.json().catch(() => ({}));
            throw new Error(j?.error || "Failed updating auto-corrected run.");
          }
        }
        correctedMonthlySheets++;
      }

      await loadData();
      window.dispatchEvent(new Event("qc-data-updated"));
      setNotice(
        `Auto-corrected ${correctedFiles} QCF/QXN file(s) and ${correctedMonthlySheets} Excel/Portal monthly file(s).`
      );
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Bulk auto-correction failed.");
    } finally {
      setIsBulkBusy(false);
    }
  };

  const handleBulkDelete = async () => {
    if (selectedGroups.length === 0) return;
    if (
      !window.confirm(
        `Delete ${selectedGroups.length} selected monthly file(s) (${selectedRows.length.toLocaleString()} entries)? This cannot be undone.`
      )
    ) {
      return;
    }

    setIsBulkBusy(true);
    setError(null);
    setNotice(`Deleting ${selectedGroups.length} monthly file(s)...`);
    try {
      const msg = await deleteRowsInBatch(
        selectedRows,
        `${selectedGroups.length} monthly file(s)`
      );
      clearSelection();
      await loadData();
      window.dispatchEvent(new Event("qc-data-updated"));
      setNotice(msg);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Bulk delete failed.");
      setNotice(null);
    } finally {
      setIsBulkBusy(false);
    }
  };

  const hasFilters =
    sourceFilter !== "all" ||
    instrumentFilter !== "all" ||
    parameterFilter !== "all" ||
    lotFilter !== "all" ||
    levelFilter !== "all" ||
    sessionFilter !== "all" ||
    Boolean(fromDate) ||
    Boolean(toDate) ||
    Boolean(search);

  return (
    <div className="p-2.5 sm:p-3 flex flex-col gap-2 h-full overflow-hidden bg-slate-50/70 font-sans">
      {/* SINGLE-ROW COMPACT TOOLBAR (isolated scrolling filters + pinned right actions — zero overlap) */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs px-2 py-1.5 flex items-center gap-1.5 overflow-hidden shrink-0">
        <div className="flex-1 min-w-0 flex items-center gap-1 flex-nowrap overflow-x-auto thin-scrollbar">
          {/* Source Format (shown on All Machines view only) */}
          {!decodedLockedId && (
            <select
              value={sourceFilter}
              onChange={(e) => {
                setSourceFilter(e.target.value);
                setPage(1);
              }}
              title="Filter by Source Format"
              className="h-7 max-w-[125px] px-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[10px] font-bold text-slate-800 outline-none focus:border-violet-500 shrink-0"
            >
              <option value="all">Sources ({allRawRows.length})</option>
              {sourceCounts.map((sc) => (
                <option key={sc.format} value={sc.format}>
                  {sc.meta.label} ({sc.count})
                </option>
              ))}
            </select>
          )}

          {/* Instrument (shown on All Machines view only) */}
          {!decodedLockedId && (
            <select
              value={instrumentFilter}
              onChange={(e) => {
                setInstrumentFilter(e.target.value);
                setParameterFilter("all");
                setLotFilter("all");
                setPage(1);
              }}
              title="Filter by Instrument"
              className="h-7 max-w-[130px] px-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[10px] font-bold text-slate-800 outline-none focus:border-violet-500 shrink-0"
            >
              <option value="all">Instruments ({filterOptions.instruments.length})</option>
              {filterOptions.instruments.map((inst) => (
                <option key={inst} value={inst}>
                  {inst}
                </option>
              ))}
            </select>
          )}

          {/* Parameter (shown on All Machines view only) */}
          {!decodedLockedId && (
            <select
              value={parameterFilter}
              onChange={(e) => {
                setParameterFilter(e.target.value);
                setLotFilter("all");
                setPage(1);
              }}
              title="Filter by Parameter"
              className="h-7 max-w-[110px] px-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[10px] font-bold text-slate-800 outline-none focus:border-violet-500 shrink-0"
            >
              <option value="all">Params ({filterOptions.parameters.length})</option>
              {filterOptions.parameters.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          )}

          {/* Lot No */}
          <select
            value={lotFilter}
            onChange={(e) => {
              setLotFilter(e.target.value);
              setPage(1);
            }}
            title="Filter by Lot No"
            className="h-7 max-w-[110px] px-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[10px] font-bold text-slate-800 outline-none focus:border-violet-500 shrink-0"
          >
            <option value="all">Lots ({filterOptions.lots.length})</option>
            {filterOptions.lots.map((ln) => (
              <option key={ln} value={ln}>
                {ln}
              </option>
            ))}
          </select>

          {/* Single-Level Quick Toggle */}
          <div className="h-7 flex items-center gap-0.5 bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-[9.5px] font-bold shrink-0">
            {(["all", "L1", "L2", "L3"] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => {
                  setLevelFilter(lvl);
                  setPage(1);
                }}
                className={`h-full px-1.5 rounded transition-colors cursor-pointer ${
                  levelFilter === lvl
                    ? "bg-violet-600 text-white font-black shadow-2xs"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {lvl === "all" ? "All" : lvl}
              </button>
            ))}
          </div>

          {/* Session */}
          <select
            value={sessionFilter}
            onChange={(e) => {
              setSessionFilter(e.target.value as "all" | "morning" | "evening");
              setPage(1);
            }}
            title="Filter by Session"
            className="h-7 px-1 bg-slate-50 border border-slate-200 rounded-lg text-[10px] font-bold text-slate-800 outline-none shrink-0"
          >
            <option value="all">AM/PM</option>
            <option value="morning">Morning</option>
            <option value="evening">Evening</option>
          </select>

          {/* Date Range */}
          <div className="h-7 flex items-center gap-0.5 bg-slate-50 border border-slate-200 rounded-lg px-1 shrink-0">
            <input
              type="date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setPage(1);
              }}
              title="From Date"
              className="bg-transparent border-none outline-none w-[86px] text-[9.5px] font-medium text-slate-700"
            />
            <span className="text-[10px] text-slate-400">–</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setPage(1);
              }}
              title="To Date"
              className="bg-transparent border-none outline-none w-[86px] text-[9.5px] font-medium text-slate-700"
            />
          </div>

          {/* Search Bar (placed in first header on individual machine pages) */}
          {decodedLockedId && (
            <div className="h-7 flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2 w-[160px] flex-1 max-w-[240px] min-w-[120px] shrink-0 focus-within:bg-white focus-within:border-violet-500 focus-within:ring-2 focus-within:ring-violet-500/20 transition-colors">
              <Search className="h-3 w-3 text-slate-400 shrink-0" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search param, lot, file..."
                className="bg-transparent border-none outline-none text-[10px] font-medium w-full text-slate-800 placeholder:text-slate-400"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setPage(1);
                  }}
                  aria-label="Clear search"
                  className="text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          )}

          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setSourceFilter("all");
                setInstrumentFilter("all");
                setParameterFilter("all");
                setLotFilter("all");
                setLevelFilter("all");
                setSessionFilter("all");
                setFromDate("");
                setToDate("");
                setSearch("");
                setPage(1);
              }}
              title="Clear Filters"
              aria-label="Clear Filters"
              className="h-7 w-7 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-400 hover:text-rose-600 hover:border-rose-200 cursor-pointer shrink-0"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Pinned Right Icon Action Buttons */}
        <div className="flex items-center gap-1 shrink-0 pl-1.5 border-l border-slate-200 bg-white">
          <button
            type="button"
            onClick={() => setIsExcelModalOpen(true)}
            title="Upload Excel / CSV File"
            aria-label="Upload Excel"
            className="h-7 w-7 inline-flex items-center justify-center rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer shrink-0"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
          </button>
          <Link
            href="/quality-control/file-uploader"
            title="Upload .qcf / .qxn / .txt Files"
            aria-label="Upload QCF/QXN Files"
            className="h-7 w-7 inline-flex items-center justify-center rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white shrink-0"
          >
            <Upload className="h-3.5 w-3.5" />
          </Link>
          <button
            type="button"
            onClick={() => void handleExportSingleLevelExcel()}
            disabled={filteredRows.length === 0}
            title="Export Single-Level Excel (.xlsx)"
            aria-label="Export Single-Level Excel"
            className="h-7 w-7 inline-flex items-center justify-center rounded-lg bg-teal-600 hover:bg-teal-700 text-white cursor-pointer disabled:opacity-40 shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void handleExportTemplateFormat()}
            disabled={filteredRows.length === 0}
            title="Convert & Download as Control Level Template (.xlsx)"
            aria-label="Export Template Format"
            className="h-7 w-7 inline-flex items-center justify-center rounded-lg bg-violet-600 hover:bg-violet-700 text-white cursor-pointer disabled:opacity-40 shrink-0"
          >
            <Layers className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredRows.length === 0}
            title="Export Single-Level CSV (.csv)"
            aria-label="Export CSV"
            className="h-7 w-7 inline-flex items-center justify-center rounded-lg bg-slate-700 hover:bg-slate-900 text-white cursor-pointer disabled:opacity-40 shrink-0"
          >
            <FileDown className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            title="Refresh Raw Data"
            aria-label="Refresh Raw Data"
            className="h-7 w-7 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-violet-700 hover:border-violet-300 cursor-pointer disabled:opacity-50 shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Compact Source Registry & Summary Strip (shown on All Machines view only) */}
      {!decodedLockedId && (
        <div className="bg-white rounded-xl border border-slate-200 px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[10.5px] shrink-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-bold text-slate-500 uppercase tracking-wider text-[9px] mr-0.5">
              Sources:
            </span>
            {sourceCounts.map((sc) => (
              <button
                key={sc.format}
                type="button"
                onClick={() => {
                  setSourceFilter((curr) => (curr === sc.format ? "all" : sc.format));
                  setPage(1);
                }}
                title={`${sc.meta.description} (${sc.meta.extensions})`}
                className={`px-2 py-0.5 rounded-md border font-bold inline-flex items-center gap-1 cursor-pointer transition-all ${
                  sc.meta.badgeClass
                } ${sourceFilter === sc.format ? "ring-2 ring-violet-500/40" : "opacity-85 hover:opacity-100"}`}
              >
                <span>{sc.meta.label}</span>
                <span className="tabular-nums opacity-75">({sc.count})</span>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3 font-bold text-slate-700 tabular-nums">
            <span>
              Monthly Files: <strong className="text-slate-950">{stats.uniqueFiles}</strong>
            </span>
            <span>
              Entries: <strong className="text-slate-950">{filteredRows.length.toLocaleString()}</strong>
            </span>
            <span>
              Params: <strong className="text-slate-950">{stats.uniqueParamsCount}</strong>
            </span>
            <span>
              Lots: <strong className="text-slate-950">{stats.uniqueLotsCount}</strong>
            </span>
            {stats.calc && (
              <>
                <span className="text-slate-300">|</span>
                <span>
                  Mean: <strong className="text-indigo-700">{stats.calc.mean.toFixed(2)}</strong>
                </span>
                <span>
                  SD: <strong className="text-indigo-700">{stats.calc.sd.toFixed(3)}</strong>
                </span>
                <span>
                  CV%: <strong className="text-indigo-700">{stats.calc.cv.toFixed(2)}%</strong>
                </span>
              </>
            )}

            {/* Search Bar */}
            <div className="h-7 flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2 w-[180px] shrink-0 focus-within:bg-white focus-within:border-violet-500 focus-within:ring-2 focus-within:ring-violet-500/20 transition-colors">
              <Search className="h-3 w-3 text-slate-400 shrink-0" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search param, lot, file..."
                className="bg-transparent border-none outline-none text-[10.5px] font-medium w-full text-slate-800 placeholder:text-slate-400"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setPage(1);
                  }}
                  aria-label="Clear search"
                  className="text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] text-emerald-800 flex items-center justify-between gap-2 shrink-0">
          <span className="font-semibold">{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="p-0.5 rounded hover:bg-emerald-100 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-[11px] text-rose-800 font-semibold shrink-0">
          {error}
        </div>
      )}

      {/* Bulk Selection Action Bar */}
      {selectedGroups.length > 0 && (
        <div className="bg-violet-50 border border-violet-200 rounded-xl px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-black text-violet-900 tabular-nums">
              {selectedGroups.length.toLocaleString()} file(s) selected ({selectedRows.length.toLocaleString()} entries)
            </span>
            {selectedGroups.length < monthlyGroups.length && (
              <button
                type="button"
                onClick={selectAllFiltered}
                className="text-violet-700 hover:text-violet-950 font-bold underline cursor-pointer"
              >
                Select all {monthlyGroups.length.toLocaleString()} filtered
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {selectedQcfFileIds.length > 0 && (
              <button
                type="button"
                disabled={isBulkBusy}
                onClick={handleBulkOpenInEditor}
                title={`Open ${selectedQcfFileIds.length} unique QCF/QXN file(s) in QC Editor`}
                className="h-7 px-2.5 inline-flex items-center gap-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold cursor-pointer disabled:opacity-50"
              >
                <Pencil className="h-3 w-3" />
                <span>QC Editor ({selectedQcfFileIds.length})</span>
              </button>
            )}
            <button
              type="button"
              disabled={isBulkBusy}
              onClick={() => void handleBulkAutoCorrect()}
              className="h-7 px-2.5 inline-flex items-center gap-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-bold cursor-pointer disabled:opacity-50"
            >
              <Wand2 className={`h-3 w-3 ${isBulkBusy ? "animate-pulse" : ""}`} />
              <span>Auto Correct</span>
            </button>
            <button
              type="button"
              disabled={isBulkBusy}
              onClick={() => void handleExportSingleLevelExcel(selectedRows)}
              className="h-7 px-2.5 inline-flex items-center gap-1 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-bold cursor-pointer disabled:opacity-50"
            >
              <Download className="h-3 w-3" />
              <span>Excel</span>
            </button>
            <button
              type="button"
              disabled={isBulkBusy}
              onClick={() => void handleExportTemplateFormat(selectedRows)}
              className="h-7 px-2.5 inline-flex items-center gap-1 rounded-lg bg-violet-600 hover:bg-violet-700 text-white font-bold cursor-pointer disabled:opacity-50"
            >
              <Layers className="h-3 w-3" />
              <span>Template</span>
            </button>
            <button
              type="button"
              disabled={isBulkBusy}
              onClick={() => void handleBulkDelete()}
              className="h-7 px-2.5 inline-flex items-center gap-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="h-3 w-3" />
              <span>{isBulkBusy ? "Deleting..." : "Delete"}</span>
            </button>
            <button
              type="button"
              disabled={isBulkBusy}
              onClick={clearSelection}
              className="h-7 px-2 inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold cursor-pointer disabled:opacity-50"
            >
              <X className="h-3 w-3" />
              <span>Clear</span>
            </button>
          </div>
        </div>
      )}

      {/* Unified Month-Wise Raw Data Table */}
      <div className="flex-1 min-h-0 bg-white rounded-xl border border-slate-200 shadow-2xs overflow-auto thin-scrollbar">
        {loading ? (
          <div className="py-20 text-center text-xs font-medium text-slate-500">
            Grouping QC raw data month-wise across all files &amp; sources...
          </div>
        ) : monthlyGroups.length === 0 ? (
          <div className="py-16 px-6 text-center">
            <FileSpreadsheet className="h-10 w-10 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-bold text-slate-700">No monthly QC files match the current filters</p>
            <p className="text-xs text-slate-500 mt-1">
              Upload `.qcf / .qxn` files in QC File Uploader or upload an Excel/CSV sheet right here.
            </p>
            <div className="mt-4 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setIsExcelModalOpen(true)}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
              >
                Upload Excel / CSV
              </button>
              <Link
                href="/quality-control/file-uploader"
                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
              >
                Open QCF Uploader
              </Link>
            </div>
          </div>
        ) : (
          <table className="w-full text-left border-collapse text-[11px] whitespace-nowrap">
            <thead className="sticky top-0 z-10 bg-slate-900 text-slate-100 uppercase tracking-wider text-[9px]">
              <tr>
                <th className="py-1.5 px-2.5 text-center w-12">S.No</th>
                <th className="py-1.5 px-2 text-center w-9">
                  <input
                    ref={selectAllRef}
                    type="checkbox"
                    checked={isPageAllSelected}
                    onChange={togglePageSelection}
                    aria-label="Select all monthly files on page"
                    title="Select all monthly files on this page"
                    className="h-3.5 w-3.5 accent-violet-500 cursor-pointer align-middle"
                  />
                </th>
                <th className="py-1.5 px-2 text-center w-28">Actions</th>
                <th className="py-1.5 px-2">Month</th>
                <th className="py-1.5 px-2">Source</th>
                <th className="py-1.5 px-2">File Name</th>
                <th className="py-1.5 px-2">Instrument</th>
                <th className="py-1.5 px-2">Parameter</th>
                <th className="py-1.5 px-2 text-center">Level</th>
                <th className="py-1.5 px-2">Lot No</th>
                <th className="py-1.5 px-2">Expiry</th>
                <th className="py-1.5 px-2 text-center">Runs</th>
                <th className="py-1.5 px-2">Date Range</th>
                <th className="py-1.5 px-2 text-right">Mean</th>
                <th className="py-1.5 px-2 text-right">SD</th>
                <th className="py-1.5 px-2 text-right">CV%</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70">
              {pagedGroups.map((g, idx) => {
                const srcMeta = getRawSourceMeta(g.sourceFormat);
                const rowNum = (safePage - 1) * PAGE_SIZE + idx + 1;
                const isSelected = selectedIds.has(g.id);
                const isQcf = g.rows[0]?.id.startsWith("qcf:") ?? false;
                return (
                  <tr
                    key={g.id}
                    className={`transition-colors ${
                      isSelected ? "bg-violet-50/70 hover:bg-violet-50" : "hover:bg-slate-50/90"
                    }`}
                  >
                    <td className="py-1 px-2.5 text-center text-slate-500 font-semibold tabular-nums">
                      {rowNum}
                    </td>
                    <td className="py-1 px-2 text-center">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleGroupSelection(g.id)}
                        aria-label={`Select monthly file ${rowNum}`}
                        className="h-3.5 w-3.5 accent-violet-600 cursor-pointer align-middle"
                      />
                    </td>
                    <td className="py-1 px-2 text-center">
                      <div className="inline-flex items-center justify-center gap-1">
                        <Link
                          href={`/quality-control/levey-jennings?instrumentId=${encodeURIComponent(g.instrumentId)}&parameter=${encodeURIComponent(g.primaryParameter)}`}
                          title="Open Levey-Jennings Chart"
                          aria-label="Open Levey-Jennings Chart"
                          className="h-6 w-6 inline-flex items-center justify-center rounded border border-violet-200 bg-violet-50 text-violet-700 hover:bg-violet-100 transition-colors"
                        >
                          <LineChart className="h-3 w-3" />
                        </Link>
                        <button
                          type="button"
                          onClick={() => handleOpenGroupSource(g)}
                          disabled={busyRowId === g.id}
                          title={
                            isQcf
                              ? `Open ${g.fileName} in QC Editor`
                              : `Open ${g.monthLabel} Excel sheet (${g.parameterLabel} ${g.level})`
                          }
                          aria-label="Open Source File"
                          className="h-6 w-6 inline-flex items-center justify-center rounded border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 cursor-pointer disabled:opacity-40 transition-colors"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleAutoCorrectGroup(g)}
                          disabled={busyRowId === g.id}
                          title={
                            isQcf
                              ? `Auto-Correct ${g.fileName} (CV% & AM/PM runs)`
                              : `Auto-Correct ${g.monthLabel} ${g.parameterLabel} (${g.level}) values`
                          }
                          aria-label="Auto Correct"
                          className="h-6 w-6 inline-flex items-center justify-center rounded border border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 cursor-pointer disabled:opacity-40 transition-colors"
                        >
                          <Wand2 className={`h-3 w-3 ${busyRowId === g.id ? "animate-pulse" : ""}`} />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteGroup(g)}
                          disabled={busyRowId === g.id}
                          title={`Delete ${g.monthLabel} monthly file (${g.runsCount} runs)`}
                          aria-label="Delete Monthly File"
                          className="h-6 w-6 inline-flex items-center justify-center rounded border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 cursor-pointer disabled:opacity-40 transition-colors"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </td>
                    <td className="py-1 px-2 text-slate-900">{g.monthLabel}</td>
                    <td className="py-1 px-2">
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[9px] font-bold ${srcMeta.badgeClass}`}
                      >
                        {srcMeta.label}
                      </span>
                    </td>
                    <td className="py-1 px-2 text-slate-600 max-w-[180px] truncate" title={g.fileName}>
                      {g.fileName}
                    </td>
                    <td className="py-1 px-2 text-slate-800">{g.instrumentName}</td>
                    <td
                      className="py-1 px-2 text-slate-950"
                      title={g.parameterNames.join(", ")}
                    >
                      {g.parameterLabel}
                    </td>
                    <td className="py-1 px-2 text-center">
                      <span className={`px-1.5 py-0.5 rounded border text-[9.5px] font-black ${LEVEL_BADGE[g.level]}`}>
                        {g.level}
                        {g.sourceLevelLabel && g.sourceLevelLabel.toUpperCase() !== g.level
                          ? ` · ${g.sourceLevelLabel}`
                          : ""}
                      </span>
                    </td>
                    <td className="py-1 px-2 font-mono text-slate-800">{g.lotNumber}</td>
                    <td className="py-1 px-2 font-mono text-slate-600">{formatDateDmy(g.expiryDate)}</td>
                    <td
                      className="py-1 px-2 text-center tabular-nums text-slate-900"
                      title={`${g.runsCount} run(s), ${g.entriesCount} parameter entries`}
                    >
                      {g.runsCount}
                    </td>
                    <td className="py-1 px-2 font-mono text-slate-700">
                      {formatDateRangeDmy(g.minDate, g.maxDate)}
                    </td>
                    <td className="py-1 px-2 text-right tabular-nums text-slate-900">
                      {g.mean !== null ? g.mean.toFixed(2) : "—"}
                    </td>
                    <td className="py-1 px-2 text-right tabular-nums text-slate-700">
                      {g.sd !== null ? g.sd.toFixed(3) : "—"}
                    </td>
                    <td className="py-1 px-2 text-right tabular-nums text-slate-900">
                      {g.cv !== null ? `${g.cv.toFixed(2)}%` : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Pagination Footer */}
      {monthlyGroups.length > PAGE_SIZE && (
        <div className="bg-white rounded-xl border border-slate-200 px-3 py-1.5 flex items-center justify-between text-[11px] text-slate-600 shrink-0">
          <span className="font-medium tabular-nums">
            Showing{" "}
            <strong className="text-slate-900">
              {((safePage - 1) * PAGE_SIZE + 1).toLocaleString()}
            </strong>{" "}
            –{" "}
            <strong className="text-slate-900">
              {Math.min(safePage * PAGE_SIZE, monthlyGroups.length).toLocaleString()}
            </strong>{" "}
            of <strong className="text-slate-900">{monthlyGroups.length.toLocaleString()}</strong> monthly files
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="h-7 px-2 inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 font-semibold cursor-pointer disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </button>
            <span className="px-2 font-bold tabular-nums text-slate-800">
              Page {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="h-7 px-2 inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 font-semibold cursor-pointer disabled:opacity-40"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {excelSheetModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => !isSavingEdit && setExcelSheetModal(null)}
        >
          <div
            className="w-full max-w-2xl max-h-[85vh] bg-white rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="h-8 w-8 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0">
                  <FileSpreadsheet className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-slate-900 truncate">
                    Excel Source Sheet &bull; {excelSheetModal.title}
                  </h2>
                  <p className="text-[11px] text-slate-500 truncate">
                    {excelSheetModal.instrumentName} &bull; Lot {excelSheetModal.lotNumber} &bull; Exp{" "}
                    {formatDateDmy(excelSheetModal.expiryDate)} &bull; {excelSheetModal.rows.length} rows
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleDownloadExcelSheetFromModal()}
                  title="Download as Excel (.xlsx)"
                  className="h-7 px-2.5 inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[11px] font-bold cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>.xlsx</span>
                </button>
                <button
                  type="button"
                  disabled={isSavingEdit}
                  onClick={() => setExcelSheetModal(null)}
                  aria-label="Close modal"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer disabled:opacity-40"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Editable Lot No & Expiry Date Bar (Excel / Portal sources only) */}
            <div className="px-4 py-2.5 border-b border-slate-200 bg-white grid grid-cols-1 sm:grid-cols-2 gap-3 shrink-0">
              <label className="block space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Lot No
                </span>
                <input
                  type="text"
                  value={excelSheetModal.lotNumber}
                  disabled={!excelSheetModal.lotId || isSavingEdit}
                  onChange={(e) => {
                    const val = e.target.value;
                    setExcelSheetModal((prev) => (prev ? { ...prev, lotNumber: val } : null));
                  }}
                  placeholder="Enter Lot No"
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-slate-50 focus:bg-white text-xs font-mono font-bold text-slate-900 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 disabled:opacity-60"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Exp Date
                </span>
                <input
                  type="date"
                  value={excelSheetModal.expiryDate}
                  disabled={!excelSheetModal.lotId || isSavingEdit}
                  onChange={(e) => {
                    const val = e.target.value;
                    setExcelSheetModal((prev) => (prev ? { ...prev, expiryDate: val } : null));
                  }}
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-slate-50 focus:bg-white text-xs font-semibold text-slate-900 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 disabled:opacity-60"
                />
              </label>
            </div>

            <div className="flex-1 overflow-auto thin-scrollbar">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead className="sticky top-0 bg-slate-900 text-slate-100 uppercase tracking-wider text-[9px]">
                  <tr>
                    <th className="py-1.5 px-2.5 w-10 text-center">S.No</th>
                    <th className="py-1.5 px-2">Date</th>
                    <th className="py-1.5 px-2">Time</th>
                    <th className="py-1.5 px-2">
                      Value {excelSheetModal.unit ? `(${excelSheetModal.unit})` : ""}
                    </th>
                    <th className="py-1.5 px-2">Note / Comment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {excelSheetModal.rows.map((r, idx) => (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <td className="py-1 px-2.5 text-center text-slate-500 font-semibold tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="py-1 px-1.5">
                        <input
                          type="date"
                          value={r.runDate}
                          onChange={(e) => {
                            const val = e.target.value;
                            setExcelSheetModal((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    rows: prev.rows.map((item, i) =>
                                      i === idx ? { ...item, runDate: val } : item
                                    ),
                                  }
                                : null
                            );
                          }}
                          className="h-7 px-1.5 rounded border border-slate-300 bg-white text-[10.5px] font-mono text-slate-900"
                        />
                      </td>
                      <td className="py-1 px-1.5">
                        <input
                          type="time"
                          value={r.runTime}
                          onChange={(e) => {
                            const val = e.target.value;
                            setExcelSheetModal((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    rows: prev.rows.map((item, i) =>
                                      i === idx ? { ...item, runTime: val } : item
                                    ),
                                  }
                                : null
                            );
                          }}
                          className="h-7 px-1.5 rounded border border-slate-300 bg-white text-[10.5px] font-mono text-slate-900"
                        />
                      </td>
                      <td className="py-1 px-1.5">
                        <input
                          type="number"
                          step="any"
                          value={r.value}
                          onChange={(e) => {
                            const val = e.target.value;
                            setExcelSheetModal((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    rows: prev.rows.map((item, i) =>
                                      i === idx ? { ...item, value: val } : item
                                    ),
                                  }
                                : null
                            );
                          }}
                          className="w-24 h-7 px-2 rounded border border-slate-300 bg-white text-[11px] font-bold text-right tabular-nums text-slate-900"
                        />
                      </td>
                      <td className="py-1 px-1.5">
                        <input
                          type="text"
                          value={r.comment}
                          onChange={(e) => {
                            const val = e.target.value;
                            setExcelSheetModal((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    rows: prev.rows.map((item, i) =>
                                      i === idx ? { ...item, comment: val } : item
                                    ),
                                  }
                                : null
                            );
                          }}
                          placeholder="—"
                          className="w-full h-7 px-2 rounded border border-slate-300 bg-white text-[10.5px] text-slate-800"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                disabled={isSavingEdit}
                onClick={() => setExcelSheetModal(null)}
                className="h-8 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSavingEdit}
                onClick={() => void handleSaveExcelSheet()}
                className="h-8 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                {isSavingEdit ? "Saving..." : "Save Sheet Changes"}
              </button>
            </div>
          </div>
        </div>
      )}

      <ExcelLjUploadModal
        isOpen={isExcelModalOpen}
        onClose={() => setIsExcelModalOpen(false)}
        instruments={instruments}
        parameterMasters={parameterMasters}
        defaultInstrumentId={matchedLockedInstrument?.id}
        onImported={async (res) => {
          setIsExcelModalOpen(false);
          await loadData();
          setSourceFilter("EXCEL");
          setPage(1);
          window.dispatchEvent(new Event("qc-data-updated"));
          setNotice(
            `Imported ${res.addedRunsCount} Excel run(s)${
              res.skippedDuplicatesCount > 0
                ? ` (${res.skippedDuplicatesCount} duplicate(s) skipped)`
                : ""
            }.`
          );
        }}
      />
    </div>
  );
}
