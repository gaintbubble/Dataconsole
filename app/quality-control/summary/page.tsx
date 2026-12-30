"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import Link from "next/link";
import ExcelJS from "exceljs";
import { saveAs } from "file-saver";
import {
  Search,
  RefreshCw,
  Download,
  Printer,
  FileSpreadsheet,
  AlertCircle,
  X,
  ChevronDown,
  Check,
  Pencil,
  Save,
  CheckCircle2,
} from "lucide-react";
import {
  buildQcfOutputText,
  calculateRawStats,
  detectQcLevelFromLotNumber,
  getDisplayInstrumentName,
  getIqcManufacturer,
  getParamIdByName,
  getParamMeta,
  getQcParameterMethod,
  getQcfSampleSession,
  matchMasterInstrument,
  parseQcfFileText,
  remapQcfSessionDates,
  resolveParameterMaster,
  transformQcfParameterValues,
  updateQcfHeaderLines,
} from "../qcEditorUtils";
import type {
  QcInstrument,
  QcLevel,
  QcLotConfig,
  QcParameterMaster,
  QcRunEntry,
  SavedQcFileRecord,
} from "../qcTypes";
import { DEFAULT_INSTITUTE_PROFILE, type InstituteProfile } from "@/app/metrics/instituteProfile";

type DataSourceMode = "files" | "portal";
type BlockSessionMode = "split" | "morning" | "evening" | "combined" | "individual";

interface LevelCellStat {
  runs: number;
  mean: number;
  sd: number;
  cv: number;
  mu: number;
}

interface ParamBlockData {
  method: string;
  decimals: number;
  levels: Partial<Record<QcLevel, LevelCellStat>>;
}

interface SummaryPeriodBlock {
  blockId: string;
  cohortKey: string;
  analyzerCode: string;
  manufacturer: string;
  instrumentName: string;
  lots: Partial<Record<QcLevel, string>>;
  fileIdsByLevel: Partial<Record<QcLevel, string>>;
  exDate: string;
  exDateIso: string;
  minDateIso: string;
  maxDateIso: string;
  session: "morning" | "evening" | "all";
  dateRangeLabel: string;
  params: Record<string, ParamBlockData>;
}

interface BlockEditModalState {
  block: SummaryPeriodBlock;
  fromDate: string;
  toDate: string;
  exDate: string;
  lotL1: string;
  lotL2: string;
  lotL3: string;
}

interface ParamEditModalState {
  block: SummaryPeriodBlock;
  paramName: string;
  decimals: number;
  sdDecimals: number;
  level: QcLevel;
  fileId: string;
  initialRuns: number;
  runs: string;
  mean: string;
  sd: string;
  cv: string;
  mu: string;
  fromDate: string;
  toDate: string;
}

interface ParameterMetaEntry {
  name: string;
  order: number;
  decimals: number;
  defaultMethod: string;
}

const PARAM_DISPLAY_ORDER = [
  "WBC",
  "RBC",
  "HGB",
  "HCT",
  "MCV",
  "MCH",
  "MCHC",
  "PLT",
  "NEUT%",
  "LYMPH%",
  "MONO%",
  "EO%",
  "BASO%",
  "NEUT#",
  "LYMPH#",
  "MONO#",
  "EO#",
  "BASO#",
  "WBC-D",
  "WBC-P",
];

function getParamOrder(name: string): number {
  const idx = PARAM_DISPLAY_ORDER.indexOf(name.toUpperCase());
  return idx === -1 ? 999 : idx;
}

function formatDateFull(iso: string): string {
  const clean = String(iso || "").trim().slice(0, 10);
  if (!clean) return "—";
  const parts = clean.split("-");
  if (parts.length !== 3) return clean;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

function formatDateShort(iso: string): string {
  const clean = String(iso || "").trim().slice(0, 10);
  if (!clean) return "—";
  const parts = clean.split("-");
  if (parts.length !== 3) return clean;
  return `${parts[2]}-${parts[1]}-${parts[0].slice(-2)}`;
}

function formatRangeWithSession(
  minIso: string,
  maxIso: string,
  session: "morning" | "evening" | "all"
): string {
  const range =
    minIso && maxIso
      ? `${formatDateShort(minIso)} to ${formatDateShort(maxIso)}`
      : minIso || maxIso || "—";
  if (session === "morning") return `${range} (Morning)`;
  if (session === "evening") return `${range} (Evening)`;
  return range;
}

function formatCleanNumber(val: number, decimals: number): string {
  if (!Number.isFinite(val)) return "—";
  return Number(val.toFixed(decimals)).toString();
}

function formatFixedOne(val: number): string {
  if (!Number.isFinite(val)) return "—";
  return val.toFixed(1);
}

function datesOverlapOrClose(aMin: string, aMax: string, bMin: string, bMax: string): boolean {
  if (!aMin || !aMax || !bMin || !bMax) return false;
  const a1 = Date.parse(aMin);
  const a2 = Date.parse(aMax);
  const b1 = Date.parse(bMin);
  const b2 = Date.parse(bMax);
  if (Number.isNaN(a1) || Number.isNaN(a2) || Number.isNaN(b1) || Number.isNaN(b2)) return false;
  const padMs = 7 * 24 * 60 * 60 * 1000;
  return a1 <= b2 + padMs && b1 <= a2 + padMs;
}

interface ParsedFileWrapper {
  record: SavedQcFileRecord;
  parsed: ReturnType<typeof parseQcfFileText>;
  analyzerCode: string;
  lotNumber: string;
  level: QcLevel;
  expiryDate: string;
  minDate: string;
  maxDate: string;
}

interface DropdownOption {
  value: string;
  label: string;
}

function ToolbarDropdown({
  value,
  options,
  onChange,
  title,
  triggerMaxWidth = "max-w-[175px]",
  menuMinWidth = 175,
}: {
  value: string;
  options: DropdownOption[];
  onChange: (val: string) => void;
  title: string;
  triggerMaxWidth?: string;
  menuMinWidth?: number;
}) {
  const [open, setOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number; minWidth: number }>({
    top: 0,
    left: 0,
    minWidth: menuMinWidth,
  });
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const selectedOption = options.find((o) => o.value === value) || options[0];

  const handleToggle = () => {
    if (!open && triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      const viewportW = window.innerWidth;
      const estimatedW = Math.max(rect.width, menuMinWidth);
      const clampedLeft = Math.max(8, Math.min(rect.left, viewportW - estimatedW - 12));
      setMenuPos({
        top: rect.bottom + 5,
        left: clampedLeft,
        minWidth: estimatedW,
      });
    }
    setOpen((prev) => !prev);
  };

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (containerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        ref={triggerRef}
        type="button"
        onClick={handleToggle}
        title={title}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`h-7 inline-flex items-center justify-between gap-1.5 pl-2.5 pr-2 text-[11px] font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${triggerMaxWidth} ${
          open
            ? "bg-white border-violet-500 text-violet-700 ring-2 ring-violet-500/20"
            : "bg-slate-50/90 hover:bg-white border-slate-200 hover:border-violet-300 text-slate-700"
        }`}
      >
        <span className="truncate">{selectedOption?.label || "Select"}</span>
        <ChevronDown
          className={`w-3 h-3 text-slate-400 shrink-0 transition-transform duration-150 ${
            open ? "rotate-180 text-violet-500" : ""
          }`}
        />
      </button>

      {open && (
        <div
          ref={menuRef}
          role="listbox"
          style={{
            position: "fixed",
            top: `${menuPos.top}px`,
            left: `${menuPos.left}px`,
            minWidth: `${menuPos.minWidth}px`,
          }}
          className="z-50 max-w-[290px] rounded-xl bg-white border border-slate-200 shadow-xl py-1 max-h-64 overflow-y-auto thin-scrollbar"
        >
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`w-full px-2.5 py-1.5 text-left text-[11px] flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  isSelected
                    ? "bg-violet-50 text-violet-700 font-bold"
                    : "text-slate-700 font-medium hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                <span className="truncate">{opt.label}</span>
                {isSelected && <Check className="w-3 h-3 text-violet-600 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function QcSummaryPage() {
  const [dataSource, setDataSource] = useState<DataSourceMode>("files");
  const [savedFiles, setSavedFiles] = useState<SavedQcFileRecord[]>([]);
  const [portalInstruments, setPortalInstruments] = useState<QcInstrument[]>([]);
  const [portalLots, setPortalLots] = useState<QcLotConfig[]>([]);
  const [portalRuns, setPortalRuns] = useState<QcRunEntry[]>([]);
  const [parameterMasters, setParameterMasters] = useState<QcParameterMaster[]>([]);
  const [profile, setProfile] = useState<InstituteProfile>(DEFAULT_INSTITUTE_PROFILE);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [analyzerFilter, setAnalyzerFilter] = useState<string>("all");
  const [cohortFilter, setCohortFilter] = useState<string>("all");
  const [sessionMode, setSessionMode] = useState<BlockSessionMode>("split");
  const [fromDate, setFromDate] = useState<string>("");
  const [toDate, setToDate] = useState<string>("");

  const [editMode, setEditMode] = useState(false);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [blockEditModal, setBlockEditModal] = useState<BlockEditModalState | null>(null);
  const [paramEditModal, setParamEditModal] = useState<ParamEditModalState | null>(null);

  const fetchAllData = useCallback(async () => {
    const [filesRes, portalRes, profileRes] = await Promise.all([
      fetch("/api/quality-control/files?includeRaw=1"),
      fetch("/api/quality-control"),
      fetch("/api/institute-profile"),
    ]);
    const filesJson = filesRes.ok ? await filesRes.json() : null;
    const portalJson = portalRes.ok ? await portalRes.json() : null;
    const profileJson = profileRes.ok ? await profileRes.json() : null;
    return { filesJson, portalJson, profileJson };
  }, []);

  const applyFetchedData = useCallback(
    ({
      filesJson,
      portalJson,
      profileJson,
    }: Awaited<ReturnType<typeof fetchAllData>>) => {
      if (filesJson) {
        setSavedFiles(Array.isArray(filesJson.files) ? filesJson.files : []);
      }
      if (portalJson) {
        setPortalInstruments(Array.isArray(portalJson.instruments) ? portalJson.instruments : []);
        setPortalLots(Array.isArray(portalJson.lots) ? portalJson.lots : []);
        setPortalRuns(Array.isArray(portalJson.runs) ? portalJson.runs : []);
        setParameterMasters(
          Array.isArray(portalJson.parameterMasters) ? portalJson.parameterMasters : []
        );
      }
      if (profileJson && typeof profileJson === "object" && !profileJson.error) {
        setProfile({ ...DEFAULT_INSTITUTE_PROFILE, ...profileJson });
      }
    },
    []
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const payload = await fetchAllData();
      applyFetchedData(payload);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load QC summary data.");
    } finally {
      setLoading(false);
    }
  }, [fetchAllData, applyFetchedData]);

  useEffect(() => {
    let cancelled = false;
    fetchAllData()
      .then((payload) => {
        if (!cancelled) {
          applyFetchedData(payload);
          setLoading(false);
        }
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "Failed to load QC summary data.");
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [fetchAllData, applyFetchedData]);

  useEffect(() => {
    const refresh = () => void loadData();
    window.addEventListener("qc-data-updated", refresh);
    return () => window.removeEventListener("qc-data-updated", refresh);
  }, [loadData]);

  // Build tri-level cohorts + Morning/Evening horizontal blocks
  const { blocks, parameterRows, instrumentOptions, cohortOptions } = useMemo(() => {
    const builtBlocks: SummaryPeriodBlock[] = [];
    const paramMetaMap = new Map<string, ParameterMetaEntry>();
    const hasParamMasters = parameterMasters.length > 0;

    const registerParam = (
      name: string,
      fallbackDecimals: number,
      analyzerCode: string
    ): { included: boolean; decimals: number; method: string } => {
      const master = resolveParameterMaster(
        name,
        analyzerCode,
        parameterMasters,
        portalInstruments
      );
      if (hasParamMasters && (!master || !master.showInSummary)) {
        return {
          included: false,
          decimals: master?.decimals ?? fallbackDecimals,
          method: master?.method || getQcParameterMethod(name, analyzerCode),
        };
      }
      const finalDecimals = master ? master.decimals : fallbackDecimals;
      const finalMethod = master?.method?.trim()
        ? master.method.trim()
        : getQcParameterMethod(name, analyzerCode);
      const finalOrder = master ? master.displayOrder : getParamOrder(name);

      if (!paramMetaMap.has(name)) {
        paramMetaMap.set(name, {
          name,
          order: finalOrder,
          decimals: finalDecimals,
          defaultMethod: finalMethod,
        });
      }
      return { included: true, decimals: finalDecimals, method: finalMethod };
    };

    if (dataSource === "files") {
      // 1. Parse all saved QCF files
      const parsedFiles: ParsedFileWrapper[] = [];
      for (const rec of savedFiles) {
        if (!rec.rawText) continue;
        const parsed = parseQcfFileText(rec.rawText);
        const lotNumber = parsed.metadata.lot || rec.lotNumber || "";
        const level = detectQcLevelFromLotNumber(lotNumber);
        const analyzerCode = rec.analyzerId || parsed.metadata.analyzerCode || parsed.metadata.id || "XN-10";
        const expiryDate = parsed.metadata.expiryDate || "";

        let minDate = rec.minDate || "";
        let maxDate = rec.maxDate || "";
        for (const s of Object.values(parsed.samples)) {
          const d = s.date.slice(0, 10);
          if (!d) continue;
          if (!minDate || d < minDate) minDate = d;
          if (!maxDate || d > maxDate) maxDate = d;
        }

        parsedFiles.push({
          record: rec,
          parsed,
          analyzerCode,
          lotNumber,
          level,
          expiryDate,
          minDate,
          maxDate,
        });
      }

      // 2. Group files into tri-level cohorts:
      // Same analyzer + same expiryDate (or overlapping date window when expiryDate absent) and distinct levels L1/L2/L3
      interface CohortBucket {
        key: string;
        analyzerCode: string;
        expiryDate: string;
        minDate: string;
        maxDate: string;
        filesByLevel: Partial<Record<QcLevel, ParsedFileWrapper>>;
      }

      const cohorts: CohortBucket[] = [];
      const sortedParsed = [...parsedFiles].sort((a, b) =>
        (a.minDate || "").localeCompare(b.minDate || "")
      );

      for (const item of sortedParsed) {
        const match = cohorts.find((c) => {
          if (c.analyzerCode !== item.analyzerCode) return false;
          if (c.filesByLevel[item.level]) return false; // level slot already taken
          if (c.expiryDate && item.expiryDate) {
            return c.expiryDate === item.expiryDate;
          }
          return datesOverlapOrClose(c.minDate, c.maxDate, item.minDate, item.maxDate);
        });

        if (match) {
          match.filesByLevel[item.level] = item;
          if (item.minDate && (!match.minDate || item.minDate < match.minDate)) {
            match.minDate = item.minDate;
          }
          if (item.maxDate && (!match.maxDate || item.maxDate > match.maxDate)) {
            match.maxDate = item.maxDate;
          }
          if (!match.expiryDate && item.expiryDate) match.expiryDate = item.expiryDate;
        } else {
          const cohortKey = `${item.analyzerCode}::${item.expiryDate || item.minDate || item.lotNumber}::${cohorts.length}`;
          cohorts.push({
            key: cohortKey,
            analyzerCode: item.analyzerCode,
            expiryDate: item.expiryDate,
            minDate: item.minDate,
            maxDate: item.maxDate,
            filesByLevel: { [item.level]: item },
          });
        }
      }

      // 3. Expand each cohort into horizontal session blocks (Morning / Evening / Combined)
      const sessionTargets: Array<"morning" | "evening" | "all"> =
        sessionMode === "split" || sessionMode === "individual"
          ? ["morning", "evening"]
          : sessionMode === "morning"
            ? ["morning"]
            : sessionMode === "evening"
              ? ["evening"]
              : ["all"];

      for (const cohort of cohorts) {
        const lots: Partial<Record<QcLevel, string>> = {
          L1: cohort.filesByLevel.L1?.lotNumber,
          L2: cohort.filesByLevel.L2?.lotNumber,
          L3: cohort.filesByLevel.L3?.lotNumber,
        };
        const exDateFormatted = cohort.expiryDate
          ? formatDateFull(cohort.expiryDate)
          : cohort.maxDate
            ? formatDateFull(cohort.maxDate)
            : "—";

        for (const targetSession of sessionTargets) {
          const blockParams: Record<string, ParamBlockData> = {};
          let blockMinDate = "";
          let blockMaxDate = "";
          let hasAnyRuns = false;

          for (const lvl of ["L1", "L2", "L3"] as QcLevel[]) {
            const fw = cohort.filesByLevel[lvl];
            if (!fw) continue;

            const paramBuckets: Record<number, number[]> = {};
            for (const [runId, sample] of Object.entries(fw.parsed.samples)) {
              const runDateOnly = sample.date.slice(0, 10);
              if (fromDate && runDateOnly < fromDate) continue;
              if (toDate && runDateOnly > toDate) continue;

              if (targetSession !== "all") {
                const ses = getQcfSampleSession(sample.date);
                if (ses !== targetSession) continue;
              }

              const runResults = fw.parsed.results[runId];
              if (!runResults) continue;

              hasAnyRuns = true;
              if (runDateOnly) {
                if (!blockMinDate || runDateOnly < blockMinDate) blockMinDate = runDateOnly;
                if (!blockMaxDate || runDateOnly > blockMaxDate) blockMaxDate = runDateOnly;
              }

              for (const pid of fw.parsed.activeParamIds) {
                const cell = runResults[pid];
                if (!cell) continue;
                const meta = getParamMeta(pid);
                if (!paramBuckets[pid]) paramBuckets[pid] = [];
                paramBuckets[pid].push(cell.raw / meta.factor);
              }
            }

            for (const pidStr of Object.keys(paramBuckets)) {
              const pid = Number(pidStr);
              const vals = paramBuckets[pid];
              if (!vals || vals.length === 0) continue;

              const meta = getParamMeta(pid);
              const resolved = registerParam(meta.name, meta.decimals, fw.analyzerCode);
              if (!resolved.included) continue;
              const stats = calculateRawStats(vals);

              if (!blockParams[meta.name]) {
                blockParams[meta.name] = {
                  method: resolved.method,
                  decimals: resolved.decimals,
                  levels: {},
                };
              }
              blockParams[meta.name].levels[lvl] = {
                runs: vals.length,
                mean: stats.mean,
                sd: stats.sd,
                cv: stats.cv,
                mu: stats.cv * 2,
              };
            }
          }

          if (!hasAnyRuns) continue;

          const matchedInst = matchMasterInstrument(cohort.analyzerCode, portalInstruments);
          builtBlocks.push({
            blockId: `${cohort.key}::${targetSession}`,
            cohortKey: cohort.key,
            analyzerCode: cohort.analyzerCode,
            manufacturer: matchedInst?.manufacturer || getIqcManufacturer(cohort.analyzerCode),
            instrumentName: matchedInst?.name || getDisplayInstrumentName(cohort.analyzerCode),
            lots,
            fileIdsByLevel: {
              L1: cohort.filesByLevel.L1?.record.id,
              L2: cohort.filesByLevel.L2?.record.id,
              L3: cohort.filesByLevel.L3?.record.id,
            },
            exDate: exDateFormatted,
            exDateIso: cohort.expiryDate || cohort.maxDate || "",
            minDateIso: blockMinDate || cohort.minDate,
            maxDateIso: blockMaxDate || cohort.maxDate,
            session: targetSession,
            dateRangeLabel: formatRangeWithSession(
              blockMinDate || cohort.minDate,
              blockMaxDate || cohort.maxDate,
              targetSession
            ),
            params: blockParams,
          });
        }
      }
    } else {
      // Portal Runs data source
      const instMap = new Map(portalInstruments.map((i) => [i.id, i]));
      interface PortalCohort {
        key: string;
        analyzerCode: string;
        expiryDate: string;
        minDate: string;
        maxDate: string;
        lotNumbersByLevel: Partial<Record<QcLevel, string>>;
        lotsByLevel: Partial<Record<QcLevel, QcLotConfig[]>>;
      }

      const cohorts: PortalCohort[] = [];
      const sortedLots = [...portalLots].sort((a, b) =>
        (a.createdAt || "").localeCompare(b.createdAt || "")
      );

      for (const lot of sortedLots) {
        const inst = instMap.get(lot.instrumentId);
        const analyzerCode = inst?.code || inst?.name || "XN-10";
        const level = detectQcLevelFromLotNumber(lot.lotNumber, lot.level);
        const openedIso = lot.createdAt.slice(0, 10);

        const match = cohorts.find((c) => {
          if (c.analyzerCode !== analyzerCode) return false;
          const existingLotNo = c.lotNumbersByLevel[level];
          if (existingLotNo && existingLotNo !== lot.lotNumber) return false;
          if (c.expiryDate && lot.expiryDate) return c.expiryDate === lot.expiryDate;
          return datesOverlapOrClose(c.minDate, c.maxDate, openedIso, lot.expiryDate);
        });

        if (match) {
          match.lotNumbersByLevel[level] = lot.lotNumber;
          if (!match.lotsByLevel[level]) match.lotsByLevel[level] = [];
          match.lotsByLevel[level]!.push(lot);
          if (openedIso && (!match.minDate || openedIso < match.minDate)) {
            match.minDate = openedIso;
          }
          if (lot.expiryDate && (!match.maxDate || lot.expiryDate > match.maxDate)) {
            match.maxDate = lot.expiryDate;
          }
        } else {
          cohorts.push({
            key: `${analyzerCode}::${lot.expiryDate || lot.lotNumber}::${cohorts.length}`,
            analyzerCode,
            expiryDate: lot.expiryDate,
            minDate: openedIso,
            maxDate: lot.expiryDate,
            lotNumbersByLevel: { [level]: lot.lotNumber },
            lotsByLevel: { [level]: [lot] },
          });
        }
      }

      const sessionTargets: Array<"morning" | "evening" | "all"> =
        sessionMode === "split" || sessionMode === "individual"
          ? ["morning", "evening"]
          : sessionMode === "morning"
            ? ["morning"]
            : sessionMode === "evening"
              ? ["evening"]
              : ["all"];

      for (const cohort of cohorts) {
        const lotsMap: Partial<Record<QcLevel, string>> = {
          L1: cohort.lotNumbersByLevel.L1,
          L2: cohort.lotNumbersByLevel.L2,
          L3: cohort.lotNumbersByLevel.L3,
        };
        const exDateFormatted = cohort.expiryDate ? formatDateFull(cohort.expiryDate) : "—";

        for (const targetSession of sessionTargets) {
          const blockParams: Record<string, ParamBlockData> = {};
          let blockMinDate = "";
          let blockMaxDate = "";
          let hasAnyRuns = false;

          for (const lvl of ["L1", "L2", "L3"] as QcLevel[]) {
            const lvlLots = cohort.lotsByLevel[lvl];
            if (!lvlLots || lvlLots.length === 0) continue;

            for (const lot of lvlLots) {
              const matchingRuns = portalRuns.filter((r) => {
                if (r.lotId !== lot.id) return false;
                const d = r.runDate.slice(0, 10);
                if (fromDate && d < fromDate) return false;
                if (toDate && d > toDate) return false;
                if (targetSession !== "all") {
                  const ses = getQcfSampleSession(`${d} ${r.runTime || "09:00"}`);
                  if (ses !== targetSession) return false;
                }
                return true;
              });

              if (matchingRuns.length === 0) continue;
              hasAnyRuns = true;

              for (const r of matchingRuns) {
                const d = r.runDate.slice(0, 10);
                if (!blockMinDate || d < blockMinDate) blockMinDate = d;
                if (!blockMaxDate || d > blockMaxDate) blockMaxDate = d;
              }

              const vals = matchingRuns.map((r) => r.value);
              const fallbackDecimals =
                Math.abs(lot.targetMean) >= 100 ? 0 : Math.abs(lot.targetMean) >= 10 ? 1 : 2;
              const resolved = registerParam(
                lot.parameterName,
                fallbackDecimals,
                cohort.analyzerCode
              );
              if (!resolved.included) continue;
              const stats = calculateRawStats(vals);

              if (!blockParams[lot.parameterName]) {
                blockParams[lot.parameterName] = {
                  method: resolved.method,
                  decimals: resolved.decimals,
                  levels: {},
                };
              }
              blockParams[lot.parameterName].levels[lvl] = {
                runs: vals.length,
                mean: stats.mean,
                sd: stats.sd,
                cv: stats.cv,
                mu: stats.cv * 2,
              };
            }
          }

          if (!hasAnyRuns) continue;

          const matchedInst = matchMasterInstrument(cohort.analyzerCode, portalInstruments);
          builtBlocks.push({
            blockId: `${cohort.key}::${targetSession}`,
            cohortKey: cohort.key,
            analyzerCode: cohort.analyzerCode,
            manufacturer: matchedInst?.manufacturer || getIqcManufacturer(cohort.analyzerCode),
            instrumentName: matchedInst?.name || getDisplayInstrumentName(cohort.analyzerCode),
            lots: lotsMap,
            fileIdsByLevel: {},
            exDate: exDateFormatted,
            exDateIso: cohort.expiryDate || cohort.maxDate || "",
            minDateIso: blockMinDate || cohort.minDate,
            maxDateIso: blockMaxDate || cohort.maxDate,
            session: targetSession,
            dateRangeLabel: formatRangeWithSession(
              blockMinDate || cohort.minDate,
              blockMaxDate || cohort.maxDate,
              targetSession
            ),
            params: blockParams,
          });
        }
      }
    }

    // Build Instrument options combining Master Instruments + any unmatched QCF analyzer codes
    const instOptionsList: DropdownOption[] = [];
    const seenInstKeys = new Set<string>();
    for (const inst of portalInstruments) {
      if (!inst.enabled) continue;
      const suffix = inst.serialNo ? `SN: ${inst.serialNo}` : inst.code;
      instOptionsList.push({ value: `inst:${inst.id}`, label: `${inst.name} (${suffix})` });
      seenInstKeys.add(inst.code.trim().toLowerCase());
      if (inst.serialNo) seenInstKeys.add(inst.serialNo.trim().toLowerCase());
    }
    for (const b of builtBlocks) {
      const matched = matchMasterInstrument(b.analyzerCode, portalInstruments);
      if (!matched && !seenInstKeys.has(b.analyzerCode.trim().toLowerCase())) {
        seenInstKeys.add(b.analyzerCode.trim().toLowerCase());
        instOptionsList.push({ value: `code:${b.analyzerCode}`, label: b.instrumentName });
      }
    }

    const cohortMap = new Map<string, { label: string; exDateIso: string; minDateIso: string }>();
    for (const b of builtBlocks) {
      if (!cohortMap.has(b.cohortKey)) {
        const lotSummary = [b.lots.L1, b.lots.L2, b.lots.L3].filter(Boolean).join(" / ");
        cohortMap.set(b.cohortKey, {
          label: `${lotSummary} (Exp: ${b.exDate})`,
          exDateIso: b.exDateIso || "",
          minDateIso: b.minDateIso || "",
        });
      }
    }

    const filteredBlocks = builtBlocks
      .filter((b) => {
        if (analyzerFilter !== "all") {
          if (analyzerFilter.startsWith("inst:")) {
            const targetId = analyzerFilter.slice(5);
            const matched = matchMasterInstrument(b.analyzerCode, portalInstruments);
            if (!matched || matched.id !== targetId) return false;
          } else if (analyzerFilter.startsWith("code:")) {
            const targetCode = analyzerFilter.slice(5);
            if (b.analyzerCode !== targetCode) return false;
          } else if (b.analyzerCode !== analyzerFilter) {
            return false;
          }
        }
        if (cohortFilter !== "all" && b.cohortKey !== cohortFilter) return false;
        return true;
      })
      .sort((a, b) => {
        const expA = a.exDateIso || "9999-99-99";
        const expB = b.exDateIso || "9999-99-99";
        const expCmp = expA.localeCompare(expB);
        if (expCmp !== 0) return expCmp;
        const dCmp = (a.minDateIso || "").localeCompare(b.minDateIso || "");
        if (dCmp !== 0) return dCmp;
        if (a.session === b.session) return 0;
        return a.session === "morning" ? -1 : 1;
      });

    const q = search.trim().toLowerCase();
    const sortedParams = Array.from(paramMetaMap.values())
      .filter((p) => {
        if (!q) return true;
        if (p.name.toLowerCase().includes(q) || p.defaultMethod.toLowerCase().includes(q)) {
          return true;
        }
        return filteredBlocks.some(
          (blk) =>
            blk.instrumentName.toLowerCase().includes(q) ||
            (blk.lots.L1 && blk.lots.L1.toLowerCase().includes(q)) ||
            (blk.lots.L2 && blk.lots.L2.toLowerCase().includes(q)) ||
            (blk.lots.L3 && blk.lots.L3.toLowerCase().includes(q)) ||
            blk.dateRangeLabel.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));

    return {
      blocks: filteredBlocks,
      parameterRows: sortedParams,
      instrumentOptions: instOptionsList,
      cohortOptions: Array.from(cohortMap.entries())
        .sort((a, b) => {
          const expA = a[1].exDateIso || "9999-99-99";
          const expB = b[1].exDateIso || "9999-99-99";
          const expCmp = expA.localeCompare(expB);
          if (expCmp !== 0) return expCmp;
          return a[1].minDateIso.localeCompare(b[1].minDateIso);
        })
        .map(([key, meta]) => ({ key, label: meta.label })),
    };
  }, [
    dataSource,
    savedFiles,
    portalInstruments,
    portalLots,
    portalRuns,
    parameterMasters,
    sessionMode,
    fromDate,
    toDate,
    analyzerFilter,
    cohortFilter,
    search,
  ]);

  const handleExportExcel = async () => {
    if (blocks.length === 0 || parameterRows.length === 0) return;

    const thinSide: Partial<ExcelJS.Border> = {
      style: "thin",
      color: { argb: "FF000000" },
    };
    const mediumSide: Partial<ExcelJS.Border> = {
      style: "medium",
      color: { argb: "FF000000" },
    };
    const cellBorder = (isThickBottom = false): Partial<ExcelJS.Borders> => ({
      top: thinSide,
      left: thinSide,
      right: thinSide,
      bottom: isThickBottom ? mediumSide : thinSide,
    });

    const populateWorksheet = (
      ws: ExcelJS.Worksheet,
      sheetBlocks: SummaryPeriodBlock[]
    ) => {
      const totalCols = 3 + sheetBlocks.length * 3;
      ws.views = [{ showGridLines: true }];
      ws.pageSetup = {
        orientation: "landscape",
        paperSize: 9,
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
      };

      const styleMetaRow = (
        rowNum: number,
        label: string,
        getVals: (blk: SummaryPeriodBlock) => [string] | [string, string, string],
        isLotRow = false
      ) => {
        const row = ws.getRow(rowNum);
        row.height = 20;
        row.getCell(1).value = label;
        ws.mergeCells(rowNum, 1, rowNum, 3);
        row.getCell(1).font = { bold: true, size: 10, color: { argb: "FF0F172A" } };
        row.getCell(1).alignment = { horizontal: "center", vertical: "middle", wrapText: true };
        row.getCell(1).fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FFF8FAFC" },
        };

        sheetBlocks.forEach((blk, bIdx) => {
          const startC = 4 + bIdx * 3;
          const vals = getVals(blk);
          if (vals.length === 1) {
            row.getCell(startC).value = vals[0];
            ws.mergeCells(rowNum, startC, rowNum, startC + 2);
            const c = row.getCell(startC);
            c.font = { bold: true, size: 10, color: { argb: "FF0F172A" } };
            c.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
          } else {
            vals.forEach((v, offset) => {
              const cell = row.getCell(startC + offset);
              cell.value = String(v || "—");
              if (isLotRow) cell.numFmt = "@";
              cell.font = { bold: true, size: 10, color: { argb: "FF0F172A" } };
              cell.alignment = { horizontal: "center", vertical: "middle" };
            });
          }
        });

        for (let c = 1; c <= totalCols; c++) {
          row.getCell(c).border = cellBorder(false);
        }
      };

      // Top Lab Banner Rows (Rows 1..4)
      const titleRow = ws.getRow(1);
      titleRow.height = 24;
      titleRow.getCell(1).value = "IQC data monitoring sheet";
      ws.mergeCells(1, 1, 1, totalCols);
      titleRow.getCell(1).font = { bold: true, size: 12, color: { argb: "FF0F172A" } };
      titleRow.getCell(1).alignment = { horizontal: "center", vertical: "middle" };
      titleRow.getCell(1).fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFE2E8F0" },
      };
      for (let c = 1; c <= totalCols; c++) {
        titleRow.getCell(c).border = cellBorder(false);
      }

      const styleBannerInfoRow = (rowNum: number, label: string, value: string) => {
        const row = ws.getRow(rowNum);
        row.height = 21;
        row.getCell(1).value = label;
        ws.mergeCells(rowNum, 1, rowNum, 3);
        row.getCell(1).font = { bold: true, size: 10, color: { argb: "FF0F172A" } };
        row.getCell(1).alignment = { horizontal: "center", vertical: "middle", wrapText: true };
        row.getCell(1).fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FFF8FAFC" },
        };

        if (totalCols >= 4) {
          row.getCell(4).value = value;
          if (totalCols > 4) {
            ws.mergeCells(rowNum, 4, rowNum, totalCols);
          }
          row.getCell(4).font = { bold: true, size: 10.5, color: { argb: "FF0F172A" } };
          row.getCell(4).alignment = { horizontal: "center", vertical: "middle", wrapText: true };
        }

        for (let c = 1; c <= totalCols; c++) {
          row.getCell(c).border = cellBorder(false);
        }
      };

      styleBannerInfoRow(2, "NAME OF THE LABORATORY", "ASRAM central Lab");
      styleBannerInfoRow(3, "LAB ID", "M-1350");
      styleBannerInfoRow(4, "DISCIPLINE", "Hematology");

      // Rows 5..9: Metadata Headers
      styleMetaRow(5, "IQC Manufacturer", (blk) => [blk.manufacturer]);
      styleMetaRow(6, "Instrument Name", (blk) => [blk.instrumentName]);
      styleMetaRow(
        7,
        "Lot No",
        (blk) => [blk.lots.L1 || "—", blk.lots.L2 || "—", blk.lots.L3 || "—"],
        true
      );
      styleMetaRow(8, "Ex Date", (blk) => [blk.exDate]);
      styleMetaRow(9, "From Date - To Date", (blk) => [blk.dateRangeLabel]);

      // Row 10: Column Header Row
      const hdrRow = ws.getRow(10);
      hdrRow.height = 20;
      hdrRow.getCell(1).value = "S.No";
      hdrRow.getCell(2).value = "Parameter";
      hdrRow.getCell(3).value = "";
      sheetBlocks.forEach((_, bIdx) => {
        const startC = 4 + bIdx * 3;
        hdrRow.getCell(startC).value = "L1";
        hdrRow.getCell(startC + 1).value = "L2";
        hdrRow.getCell(startC + 2).value = "L3";
      });
      for (let c = 1; c <= totalCols; c++) {
        const cell = hdrRow.getCell(c);
        cell.font = { bold: true, size: 10, color: { argb: "FF0F172A" } };
        cell.alignment = {
          horizontal: "center",
          vertical: "middle",
        };
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FFF1F5F9" },
        };
        cell.border = cellBorder(false);
      }

      // Parameter Blocks (6 rows per parameter)
      let r = 11;
      parameterRows.forEach((p, idx) => {
        const baseR = r;
        const endR = r + 5;
        const sdDec = Math.max(2, p.decimals + 1);

        ws.mergeCells(baseR, 1, endR, 1);
        ws.mergeCells(baseR, 2, endR, 2);

        const snoCell = ws.getCell(baseR, 1);
        snoCell.value = idx + 1;
        snoCell.font = { bold: true, size: 10, color: { argb: "FF0F172A" } };
        snoCell.alignment = { horizontal: "center", vertical: "middle" };

        const paramCell = ws.getCell(baseR, 2);
        paramCell.value = p.name;
        paramCell.font = { bold: true, size: 10, color: { argb: "FF0F172A" } };
        paramCell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };

        const metricLabels = ["Method", "No of runs", "Mean", "SD", "CV%", "MU%"];
        metricLabels.forEach((lbl, offset) => {
          const row = ws.getRow(baseR + offset);
          row.height = offset === 0 ? 28 : 18;
          const lblCell = row.getCell(3);
          lblCell.value = lbl;
          lblCell.font = { bold: true, size: 9.5, color: { argb: "FF0F172A" } };
          lblCell.alignment = { horizontal: "center", vertical: "middle" };
        });

        sheetBlocks.forEach((blk, bIdx) => {
          const startC = 4 + bIdx * 3;
          const pb = blk.params[p.name];

          // Method row merged across L1..L3
          ws.mergeCells(baseR, startC, baseR, startC + 2);
          const methodCell = ws.getCell(baseR, startC);
          methodCell.value = (pb?.method || p.defaultMethod).toUpperCase();
          methodCell.font = { bold: true, size: 8.5, color: { argb: "FF0F172A" } };
          methodCell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };

          (["L1", "L2", "L3"] as QcLevel[]).forEach((lvl, lOffset) => {
            const col = startC + lOffset;
            const st = pb?.levels[lvl];
            const values: Array<string | number> = st
              ? [
                  st.runs,
                  Number(st.mean.toFixed(p.decimals)),
                  Number(st.sd.toFixed(sdDec)),
                  Number(st.cv.toFixed(1)),
                  Number(st.mu.toFixed(1)),
                ]
              : ["—", "—", "—", "—", "—"];

            values.forEach((val, vIdx) => {
              const cell = ws.getCell(baseR + 1 + vIdx, col);
              cell.value = val;
              cell.font = { size: 9.5, bold: true, color: { argb: "FF0F172A" } };
              cell.alignment = {
                horizontal: "center",
                vertical: "middle",
              };
            });
          });
        });

        // Apply crisp borders across every cell in this 6-row parameter block
        for (let rr = baseR; rr <= endR; rr++) {
          const isBottom = rr === endR;
          for (let cc = 1; cc <= totalCols; cc++) {
            const cell = ws.getCell(rr, cc);
            cell.border = cellBorder(isBottom || (cc <= 2 && rr === endR));
          }
        }
        // Ensure merged S.No / Parameter cells carry medium bottom border cleanly
        ws.getCell(endR, 1).border = { ...cellBorder(true) };
        ws.getCell(endR, 2).border = { ...cellBorder(true) };

        r += 6;
      });

      // Column widths
      ws.getColumn(1).width = 7;
      ws.getColumn(2).width = 14;
      ws.getColumn(3).width = 13;
      for (let c = 4; c <= totalCols; c++) {
        ws.getColumn(c).width = 12.5;
      }
    };

    const wb = new ExcelJS.Workbook();
    wb.creator = profile.instituteName || "Quality Control Portal";
    wb.created = new Date();

    if (sessionMode === "individual") {
      const morningBlocks = blocks.filter((b) => b.session === "morning");
      const eveningBlocks = blocks.filter((b) => b.session === "evening");
      if (morningBlocks.length > 0) {
        const wsAm = wb.addWorksheet("Morning");
        populateWorksheet(wsAm, morningBlocks);
      }
      if (eveningBlocks.length > 0) {
        const wsPm = wb.addWorksheet("Evening");
        populateWorksheet(wsPm, eveningBlocks);
      }
      if (morningBlocks.length === 0 && eveningBlocks.length === 0) {
        const wsAll = wb.addWorksheet("IQC Summary");
        populateWorksheet(wsAll, blocks);
      }
    } else {
      const sheetTitle =
        sessionMode === "morning"
          ? "Morning"
          : sessionMode === "evening"
            ? "Evening"
            : "IQC Summary";
      const ws = wb.addWorksheet(sheetTitle);
      populateWorksheet(ws, blocks);
    }

    const uniqueInstNames = Array.from(
      new Set(blocks.map((b) => b.instrumentName.trim()).filter(Boolean))
    );
    const rawFilePrefix =
      uniqueInstNames.length === 1
        ? uniqueInstNames[0]
        : uniqueInstNames.length > 1
          ? "All Instruments"
          : "IQC";
    const safePrefix = rawFilePrefix.replace(/[<>:"/\\|?*]+/g, "-").trim();
    const fileName = `${safePrefix} IQC Summary.xlsx`;

    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    saveAs(blob, fileName);
  };

  const openBlockEditModal = (block: SummaryPeriodBlock) => {
    if (dataSource !== "files") return;
    setNotice(null);
    setBlockEditModal({
      block,
      fromDate: block.minDateIso || "",
      toDate: block.maxDateIso || "",
      exDate: block.exDateIso || "",
      lotL1: block.lots.L1 || "",
      lotL2: block.lots.L2 || "",
      lotL3: block.lots.L3 || "",
    });
  };

  const openParamEditModal = (
    block: SummaryPeriodBlock,
    paramName: string,
    decimals: number,
    level: QcLevel,
    stat: LevelCellStat
  ) => {
    if (dataSource !== "files") return;
    const fileId = block.fileIdsByLevel[level];
    if (!fileId) return;
    const sdDec = Math.max(2, decimals + 1);
    setNotice(null);
    setParamEditModal({
      block,
      paramName,
      decimals,
      sdDecimals: sdDec,
      level,
      fileId,
      initialRuns: stat.runs,
      runs: String(stat.runs),
      mean: formatCleanNumber(stat.mean, decimals),
      sd: formatCleanNumber(stat.sd, sdDec),
      cv: formatCleanNumber(stat.cv, 2),
      mu: formatCleanNumber(stat.mu, 2),
      fromDate: block.minDateIso || "",
      toDate: block.maxDateIso || "",
    });
  };

  const computeFileBounds = (samples: Record<string, { date: string }>) => {
    let minD = "";
    let maxD = "";
    for (const s of Object.values(samples)) {
      const d = String(s.date || "").slice(0, 10);
      if (!d) continue;
      if (!minD || d < minD) minD = d;
      if (!maxD || d > maxD) maxD = d;
    }
    return { minDate: minD, maxDate: maxD, runsCount: Object.keys(samples).length };
  };

  const saveUpdatedQcfRecord = async (params: {
    record: SavedQcFileRecord;
    rawText: string;
    analyzerId: string;
    lotNumber: string;
    version: string;
    runsCount: number;
    paramsCount: number;
    minDate: string;
    maxDate: string;
  }) => {
    const res = await fetch("/api/quality-control/files", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_saved_file",
        id: params.record.id,
        rawText: params.rawText,
        size: new TextEncoder().encode(params.rawText).length,
        analyzerId: params.analyzerId,
        lotNumber: params.lotNumber,
        version: params.version,
        runsCount: params.runsCount,
        paramsCount: params.paramsCount,
        minDate: params.minDate,
        maxDate: params.maxDate,
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(json?.error || `Failed to save ${params.record.fileName}`);
    }
  };

  const handleSaveBlockEdit = async () => {
    if (!blockEditModal) return;
    const { block, fromDate: nextFrom, toDate: nextTo, exDate: nextEx, lotL1, lotL2, lotL3 } =
      blockEditModal;

    if (nextFrom && nextTo && nextTo < nextFrom) {
      setNotice({ type: "error", text: "To Date must be on or after From Date." });
      return;
    }

    setIsSavingEdit(true);
    setNotice(null);
    try {
      const lotEdits: Record<QcLevel, string> = {
        L1: lotL1.trim(),
        L2: lotL2.trim(),
        L3: lotL3.trim(),
      };
      const fileEntries = (["L1", "L2", "L3"] as QcLevel[])
        .map((lvl) => ({ lvl, fileId: block.fileIdsByLevel[lvl] }))
        .filter((e): e is { lvl: QcLevel; fileId: string } => Boolean(e.fileId));

      if (fileEntries.length === 0) {
        throw new Error("No underlying saved .qcf files found for this block.");
      }

      let updatedCount = 0;
      const datesChanged =
        Boolean(nextFrom && nextTo) &&
        (nextFrom !== block.minDateIso || nextTo !== block.maxDateIso);

      for (const { lvl, fileId } of fileEntries) {
        const rec = savedFiles.find((f) => f.id === fileId);
        if (!rec || !rec.rawText) continue;

        const parsed = parseQcfFileText(rec.rawText);
        const newLot = lotEdits[lvl] || parsed.metadata.lot || rec.lotNumber;
        const newExp = nextEx.trim();

        const updatedHeaderLines = updateQcfHeaderLines(parsed.originalLines, {
          lotNumber: newLot !== parsed.metadata.lot ? newLot : undefined,
          expiryDate: newExp && newExp !== parsed.metadata.expiryDate ? newExp : undefined,
        });

        const updatedSamples = datesChanged
          ? remapQcfSessionDates(parsed.samples, block.session, nextFrom, nextTo)
          : parsed.samples;

        const updatedRaw = buildQcfOutputText({
          originalLines: updatedHeaderLines,
          samples: updatedSamples,
          results: parsed.results,
          sessionFilter: "all",
        });

        const bounds = computeFileBounds(updatedSamples);
        await saveUpdatedQcfRecord({
          record: rec,
          rawText: updatedRaw,
          analyzerId: rec.analyzerId || parsed.metadata.analyzerCode || parsed.metadata.id || "SYSMEX-QC",
          lotNumber: newLot,
          version: parsed.metadata.version || rec.version || "",
          runsCount: bounds.runsCount,
          paramsCount: parsed.activeParamIds.length || rec.paramsCount,
          minDate: bounds.minDate,
          maxDate: bounds.maxDate,
        });
        updatedCount++;
      }

      setBlockEditModal(null);
      await loadData();
      window.dispatchEvent(new Event("qc-data-updated"));
      setNotice({
        type: "success",
        text: `Updated block metadata & dates across ${updatedCount} saved .qcf file(s).`,
      });
    } catch (e: unknown) {
      setNotice({
        type: "error",
        text: e instanceof Error ? e.message : "Failed to save block edits.",
      });
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleParamFieldChange = (
    field: "mean" | "sd" | "cv" | "mu" | "runs" | "fromDate" | "toDate",
    value: string
  ) => {
    setParamEditModal((prev) => {
      if (!prev) return null;
      const next: ParamEditModalState = { ...prev, [field]: value };
      const meanNum = Number.parseFloat(field === "mean" ? value : prev.mean);
      const sdNum = Number.parseFloat(field === "sd" ? value : prev.sd);
      const cvNum = Number.parseFloat(field === "cv" ? value : prev.cv);
      const muNum = Number.parseFloat(field === "mu" ? value : prev.mu);

      if (field === "mean") {
        if (Number.isFinite(meanNum) && meanNum > 0 && Number.isFinite(sdNum) && sdNum >= 0) {
          const calcCv = (sdNum / meanNum) * 100;
          next.cv = calcCv.toFixed(2);
          next.mu = (calcCv * 2).toFixed(2);
        }
      } else if (field === "sd") {
        if (Number.isFinite(meanNum) && meanNum > 0 && Number.isFinite(sdNum) && sdNum >= 0) {
          const calcCv = (sdNum / meanNum) * 100;
          next.cv = calcCv.toFixed(2);
          next.mu = (calcCv * 2).toFixed(2);
        }
      } else if (field === "cv") {
        if (Number.isFinite(cvNum) && cvNum >= 0) {
          next.mu = (cvNum * 2).toFixed(2);
          if (Number.isFinite(meanNum) && meanNum > 0) {
            next.sd = ((meanNum * cvNum) / 100).toFixed(prev.sdDecimals);
          }
        }
      } else if (field === "mu") {
        if (Number.isFinite(muNum) && muNum >= 0) {
          const calcCv = muNum / 2;
          next.cv = calcCv.toFixed(2);
          if (Number.isFinite(meanNum) && meanNum > 0) {
            next.sd = ((meanNum * calcCv) / 100).toFixed(prev.sdDecimals);
          }
        }
      }
      return next;
    });
  };

  const handleSaveParamEdit = async () => {
    if (!paramEditModal) return;
    const { block, paramName, level, fileId, decimals, sdDecimals, initialRuns } = paramEditModal;
    const targetMean = Number.parseFloat(paramEditModal.mean);
    const targetSd = Number.parseFloat(paramEditModal.sd);
    const parsedRuns = Number.parseInt(paramEditModal.runs, 10);
    const nextFrom = paramEditModal.fromDate.trim();
    const nextTo = paramEditModal.toDate.trim();

    if (!Number.isFinite(targetMean) || targetMean < 0) {
      setNotice({ type: "error", text: "Please enter a valid non-negative Mean value." });
      return;
    }
    if (!Number.isFinite(targetSd) || targetSd < 0) {
      setNotice({ type: "error", text: "Please enter a valid non-negative SD value." });
      return;
    }
    if (!Number.isFinite(parsedRuns) || parsedRuns < 2) {
      setNotice({ type: "error", text: "No of runs must be at least 2." });
      return;
    }
    if (nextFrom && nextTo && nextTo < nextFrom) {
      setNotice({ type: "error", text: "To Date must be on or after From Date." });
      return;
    }

    const pid = getParamIdByName(paramName);
    if (pid === null) {
      setNotice({ type: "error", text: `Could not map parameter "${paramName}" to a QCF parameter ID.` });
      return;
    }

    const rec = savedFiles.find((f) => f.id === fileId);
    if (!rec || !rec.rawText) {
      setNotice({ type: "error", text: "Underlying saved .qcf file could not be loaded." });
      return;
    }

    setIsSavingEdit(true);
    setNotice(null);
    try {
      const parsed = parseQcfFileText(rec.rawText);
      const transformed = transformQcfParameterValues({
        qcfData: parsed,
        samples: parsed.samples,
        results: parsed.results,
        session: block.session,
        pid,
        targetMean,
        targetSd,
        targetRuns: parsedRuns !== initialRuns ? parsedRuns : undefined,
      });

      const datesChanged =
        Boolean(nextFrom && nextTo) &&
        (nextFrom !== block.minDateIso || nextTo !== block.maxDateIso);
      const finalSamples = datesChanged
        ? remapQcfSessionDates(transformed.updatedSamples, block.session, nextFrom, nextTo)
        : transformed.updatedSamples;

      const updatedRaw = buildQcfOutputText({
        originalLines: parsed.originalLines,
        samples: finalSamples,
        results: transformed.updatedResults,
        sessionFilter: "all",
      });

      const bounds = computeFileBounds(finalSamples);
      await saveUpdatedQcfRecord({
        record: rec,
        rawText: updatedRaw,
        analyzerId: rec.analyzerId || parsed.metadata.analyzerCode || parsed.metadata.id || "SYSMEX-QC",
        lotNumber: parsed.metadata.lot || rec.lotNumber || "",
        version: parsed.metadata.version || rec.version || "",
        runsCount: bounds.runsCount,
        paramsCount: parsed.activeParamIds.length || rec.paramsCount,
        minDate: bounds.minDate,
        maxDate: bounds.maxDate,
      });

      setParamEditModal(null);
      await loadData();
      window.dispatchEvent(new Event("qc-data-updated"));
      const dateNote = datesChanged ? ` | Dates: ${formatDateShort(nextFrom)} to ${formatDateShort(nextTo)}` : "";
      setNotice({
        type: "success",
        text: `Saved ${paramName} (${level}) to ${rec.fileName} — Runs: ${transformed.runsCount}, Mean: ${formatCleanNumber(transformed.achievedMean, decimals)}, SD: ${formatCleanNumber(transformed.achievedSd, sdDecimals)}, CV%: ${formatCleanNumber(transformed.achievedCv, 1)}, MU%: ${formatFixedOne(transformed.achievedCv * 2)}${dateNote}`,
      });
    } catch (e: unknown) {
      setNotice({
        type: "error",
        text: e instanceof Error ? e.message : "Failed to update parameter in .qcf file.",
      });
    } finally {
      setIsSavingEdit(false);
    }
  };

  return (
    <div className="p-2.5 sm:p-4 flex flex-col gap-2.5 h-full overflow-hidden bg-slate-50/70 font-sans print:p-0 print:h-auto print:overflow-visible print:bg-white">
      <style jsx global>{`
        @media print {
          @page {
            size: landscape;
            margin: 8mm;
          }
          body {
            background: #ffffff !important;
          }
        }
      `}</style>

      {/* Single-Row UI-Matched Dropdown Toolbar (No Scrollbar) */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs px-2.5 py-1.5 min-h-[42px] flex flex-wrap items-center justify-between gap-1.5 shrink-0 print:hidden">
        <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-0">
          {/* Data Source Dropdown */}
          <ToolbarDropdown
            value={dataSource}
            onChange={(val) => {
              const nextMode = val as DataSourceMode;
              setDataSource(nextMode);
              setCohortFilter("all");
              if (nextMode !== "files") setEditMode(false);
            }}
            title="Data Source"
            menuMinWidth={150}
            options={[
              { value: "files", label: `QCF Files (${savedFiles.length})` },
              { value: "portal", label: `Portal Runs (${portalRuns.length})` },
            ]}
          />

          {/* Session Mode Dropdown */}
          <ToolbarDropdown
            value={sessionMode}
            onChange={(val) => setSessionMode(val as BlockSessionMode)}
            title="Session Columns"
            menuMinWidth={160}
            options={[
              { value: "split", label: "Morning & Evening" },
              { value: "individual", label: "Individual" },
              { value: "morning", label: "Morning Only" },
              { value: "evening", label: "Evening Only" },
              { value: "combined", label: "Combined (All)" },
            ]}
          />

          {/* Analyzer Dropdown */}
          <ToolbarDropdown
            value={analyzerFilter}
            onChange={setAnalyzerFilter}
            title="Filter by Instrument"
            triggerMaxWidth="max-w-[165px]"
            menuMinWidth={200}
            options={[
              { value: "all", label: `Instruments (${instrumentOptions.length})` },
              ...instrumentOptions,
            ]}
          />

          {/* Lot Cohort Dropdown */}
          <ToolbarDropdown
            value={cohortFilter}
            onChange={setCohortFilter}
            title="Filter by Lot Cohort"
            triggerMaxWidth="max-w-[180px]"
            menuMinWidth={240}
            options={[
              { value: "all", label: `All Lots (${cohortOptions.length})` },
              ...cohortOptions.map((c) => ({
                value: c.key,
                label: c.label,
              })),
            ]}
          />

          {/* Date Range Filter */}
          <div className="h-7 flex items-center gap-1 bg-slate-50/90 hover:bg-white border border-slate-200 hover:border-violet-300 rounded-lg px-1.5 shrink-0 focus-within:bg-white focus-within:border-violet-500 focus-within:ring-2 focus-within:ring-violet-500/20 transition-colors">
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              title="From Date"
              className="bg-transparent border-none outline-none w-[98px] text-[10px] font-medium text-slate-700 cursor-pointer"
            />
            <span className="text-[10px] text-slate-400 select-none">–</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              title="To Date"
              className="bg-transparent border-none outline-none w-[98px] text-[10px] font-medium text-slate-700 cursor-pointer"
            />
          </div>

          {/* Search */}
          <div className="h-7 flex items-center gap-1.5 bg-slate-50/90 hover:bg-white border border-slate-200 hover:border-violet-300 rounded-lg px-2 flex-1 min-w-[120px] max-w-[180px] focus-within:bg-white focus-within:border-violet-500 focus-within:ring-2 focus-within:ring-violet-500/20 transition-colors">
            <Search className="w-3 h-3 text-slate-400 shrink-0" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Parameter / Lot..."
              className="bg-transparent border-none outline-none text-[11px] w-full text-slate-800 placeholder:text-slate-400"
            />
          </div>

          {(fromDate || toDate || search || analyzerFilter !== "all" || cohortFilter !== "all") && (
            <button
              type="button"
              onClick={() => {
                setFromDate("");
                setToDate("");
                setSearch("");
                setAnalyzerFilter("all");
                setCohortFilter("all");
              }}
              title="Clear Filters"
              aria-label="Clear Filters"
              className="h-7 w-7 inline-flex items-center justify-center text-slate-400 hover:text-rose-600 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 cursor-pointer transition-colors shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Right Icon Action Buttons */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setEditMode((prev) => !prev);
              setNotice(null);
            }}
            disabled={dataSource !== "files" || blocks.length === 0 || parameterRows.length === 0}
            title={
              dataSource !== "files"
                ? "Edit Summary is available in QCF Files mode"
                : editMode
                  ? "Exit Edit Mode"
                  : "Edit Summary (updates underlying .qcf files)"
            }
            aria-label="Edit Summary"
            aria-pressed={editMode}
            className={`h-7 px-2 inline-flex items-center justify-center gap-1 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-40 shrink-0 ${
              editMode
                ? "bg-violet-600 border-violet-600 text-white shadow-2xs hover:bg-violet-700"
                : "bg-white border-slate-200 text-slate-700 hover:text-violet-700 hover:border-violet-300"
            }`}
          >
            <Pencil className="w-3 h-3" />
            <span className="hidden sm:inline">{editMode ? "Done" : "Edit"}</span>
          </button>
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            title="Refresh Data"
            aria-label="Refresh Data"
            className="h-7 w-7 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-violet-700 hover:border-violet-300 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={blocks.length === 0 || parameterRows.length === 0}
            title="Export Excel (.xlsx)"
            aria-label="Export Excel"
            className="h-7 w-7 inline-flex items-center justify-center rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs transition-colors cursor-pointer disabled:opacity-40 shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            disabled={blocks.length === 0 || parameterRows.length === 0}
            title="Print Report"
            aria-label="Print Report"
            className="h-7 w-7 inline-flex items-center justify-center rounded-lg bg-slate-800 hover:bg-slate-900 text-white shadow-2xs transition-colors cursor-pointer disabled:opacity-40 shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {editMode && dataSource === "files" && (
        <div className="rounded-xl border border-violet-200 bg-violet-50/90 px-3 py-1.5 text-[11px] text-violet-900 flex items-center justify-between gap-2 shrink-0 print:hidden">
          <div className="flex items-center gap-2 min-w-0">
            <Pencil className="w-3.5 h-3.5 text-violet-600 shrink-0" />
            <span className="truncate font-medium">
              <strong>Edit Mode:</strong> Click any <strong>Lot No / Ex Date / Date Range</strong> header to edit block metadata, or click any <strong>Runs / Mean / SD / CV% / MU%</strong> cell to update the saved <code className="font-mono text-[10px] bg-white/80 px-1 rounded">.qcf</code> file.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setEditMode(false)}
            className="text-[11px] font-bold text-violet-700 hover:text-violet-900 whitespace-nowrap cursor-pointer"
          >
            Exit
          </button>
        </div>
      )}

      {notice && (
        <div
          className={`rounded-xl border px-3 py-2 text-xs flex items-center justify-between gap-2 shrink-0 print:hidden ${
            notice.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {notice.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span className="font-medium break-words">{notice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notice"
            className="p-0.5 rounded hover:bg-black/5 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 flex items-center gap-2 shrink-0 print:hidden">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Print Header (Visible when printing) */}
      <div className="hidden print:block mb-3 border-b border-slate-900 pb-2 text-center">
        <div className="text-sm font-black uppercase tracking-wide text-black">
          {profile.instituteName}
        </div>
        {profile.subHeading && (
          <div className="text-[11px] font-semibold text-slate-700">{profile.subHeading}</div>
        )}
        <div className="text-xs font-bold uppercase text-black mt-1">
          Internal Quality Control (IQC) Statistical Summary — Lot &amp; Level Wise (Mean, SD, CV%, MU%)
        </div>
      </div>

      {/* Exact NABL Horizontal Multi-Block Matrix (Isolated Scroll Viewport) */}
      <div className="flex-1 min-h-0 bg-white rounded-xl border border-slate-300 shadow-2xs overflow-auto thin-scrollbar print:border-0 print:rounded-none print:shadow-none print:overflow-visible">
        {loading ? (
          <div className="py-20 text-center text-xs font-medium text-slate-500">
            Calculating lot-wise and session-wise QC statistics...
          </div>
        ) : blocks.length === 0 || parameterRows.length === 0 ? (
          <div className="py-16 px-6 text-center">
            <FileSpreadsheet className="w-10 h-10 text-slate-300 mx-auto mb-2.5" />
            <p className="text-sm font-bold text-slate-700">
              No QC summary blocks match the current filters
            </p>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              {dataSource === "files"
                ? "Upload Sysmex .qcf / .txt files in the QC File Uploader, or adjust filters above."
                : "No runs recorded in IQC Portal yet. Upload QCF files or switch data source."}
            </p>
            <div className="mt-4">
              <Link
                href="/quality-control/file-uploader"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold transition-colors"
              >
                Open QC File Uploader
              </Link>
            </div>
          </div>
        ) : (
          <table className="border-separate border-spacing-0 text-[11px] text-slate-900 bg-white w-max min-w-full border-t border-l border-slate-400 print:text-[9px]">
            <thead className="sticky top-0 z-20 bg-white print:static">
              {/* Row 1: IQC Manufacturer */}
              <tr className="bg-white">
                <th
                  colSpan={3}
                  className="sticky left-0 z-30 w-[240px] min-w-[240px] max-w-[240px] bg-slate-50 border-r border-b border-slate-400 px-3 py-1.5 text-center font-bold text-slate-900 whitespace-nowrap print:static print:bg-white"
                >
                  IQC Manufacturer
                </th>
                {blocks.map((blk) => (
                  <th
                    key={`${blk.blockId}-mfg`}
                    colSpan={3}
                    className="bg-white border-r border-b border-slate-400 px-3 py-1.5 text-center font-bold text-slate-900 whitespace-nowrap"
                  >
                    {blk.manufacturer}
                  </th>
                ))}
              </tr>

              {/* Row 2: Instrument Name */}
              <tr className="bg-white">
                <th
                  colSpan={3}
                  className="sticky left-0 z-30 w-[240px] min-w-[240px] max-w-[240px] bg-slate-50 border-r border-b border-slate-400 px-3 py-1.5 text-center font-bold text-slate-900 whitespace-nowrap print:static print:bg-white"
                >
                  Instrument Name
                </th>
                {blocks.map((blk) => (
                  <th
                    key={`${blk.blockId}-inst`}
                    colSpan={3}
                    className="bg-white border-r border-b border-slate-400 px-3 py-1.5 text-center font-bold text-slate-900 whitespace-nowrap"
                  >
                    {blk.instrumentName}
                  </th>
                ))}
              </tr>

              {/* Row 3: Lot No */}
              <tr className="bg-white">
                <th
                  colSpan={3}
                  className="sticky left-0 z-30 w-[240px] min-w-[240px] max-w-[240px] bg-slate-50 border-r border-b border-slate-400 px-3 py-1.5 text-center font-bold text-slate-900 whitespace-nowrap print:static print:bg-white"
                >
                  Lot No
                </th>
                {blocks.map((blk) => (
                  <React.Fragment key={`${blk.blockId}-lots`}>
                    {(["L1", "L2", "L3"] as QcLevel[]).map((lvl) => (
                      <th
                        key={`${blk.blockId}-lot-${lvl}`}
                        onClick={
                          editMode && dataSource === "files"
                            ? () => openBlockEditModal(blk)
                            : undefined
                        }
                        title={
                          editMode && dataSource === "files"
                            ? `Click to edit ${lvl} Lot No / Dates`
                            : undefined
                        }
                        className={`bg-white border-r border-b border-slate-400 px-2 py-1.5 text-center font-bold text-slate-900 whitespace-nowrap min-w-[78px] ${
                          editMode && dataSource === "files"
                            ? "cursor-pointer hover:bg-violet-50 hover:text-violet-800 print:hover:bg-white"
                            : ""
                        }`}
                      >
                        {blk.lots[lvl] || "—"}
                      </th>
                    ))}
                  </React.Fragment>
                ))}
              </tr>

              {/* Row 4: Ex Date */}
              <tr className="bg-white">
                <th
                  colSpan={3}
                  className="sticky left-0 z-30 w-[240px] min-w-[240px] max-w-[240px] bg-slate-50 border-r border-b border-slate-400 px-3 py-1.5 text-center font-bold text-slate-900 whitespace-nowrap print:static print:bg-white"
                >
                  Ex Date
                </th>
                {blocks.map((blk) => (
                  <th
                    key={`${blk.blockId}-exp`}
                    colSpan={3}
                    onClick={
                      editMode && dataSource === "files"
                        ? () => openBlockEditModal(blk)
                        : undefined
                    }
                    title={
                      editMode && dataSource === "files"
                        ? "Click to edit Expiry Date / Lot No / Dates"
                        : undefined
                    }
                    className={`bg-white border-r border-b border-slate-400 px-3 py-1.5 text-center font-bold text-slate-900 whitespace-nowrap ${
                      editMode && dataSource === "files"
                        ? "cursor-pointer hover:bg-violet-50 hover:text-violet-800 print:hover:bg-white"
                        : ""
                    }`}
                  >
                    {blk.exDate}
                  </th>
                ))}
              </tr>

              {/* Row 5: From Date - To Date */}
              <tr className="bg-white">
                <th
                  colSpan={3}
                  className="sticky left-0 z-30 w-[240px] min-w-[240px] max-w-[240px] bg-slate-50 border-r border-b border-slate-400 px-3 py-1.5 text-center font-bold text-slate-900 whitespace-nowrap print:static print:bg-white"
                >
                  From Date - To Date
                </th>
                {blocks.map((blk) => (
                  <th
                    key={`${blk.blockId}-dates`}
                    colSpan={3}
                    onClick={
                      editMode && dataSource === "files"
                        ? () => openBlockEditModal(blk)
                        : undefined
                    }
                    title={
                      editMode && dataSource === "files"
                        ? "Click to edit From/To Date, Expiry Date & Lot Nos"
                        : undefined
                    }
                    className={`bg-white border-r border-b border-slate-400 px-2.5 py-1.5 text-center font-bold text-slate-900 whitespace-nowrap ${
                      editMode && dataSource === "files"
                        ? "cursor-pointer hover:bg-violet-50 hover:text-violet-800 print:hover:bg-white"
                        : ""
                    }`}
                  >
                    <span className="inline-flex items-center justify-center gap-1.5">
                      <span>{blk.dateRangeLabel}</span>
                      {editMode && dataSource === "files" && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openBlockEditModal(blk);
                          }}
                          title="Edit Block Metadata & Dates"
                          aria-label="Edit Block Metadata"
                          className="p-0.5 rounded bg-violet-100 text-violet-700 hover:bg-violet-200 cursor-pointer print:hidden"
                        >
                          <Pencil className="w-2.5 h-2.5" />
                        </button>
                      )}
                    </span>
                  </th>
                ))}
              </tr>

              {/* Row 6: S.No | Parameter | <blank> | L1 | L2 | L3 ... */}
              <tr className="bg-slate-100 print:bg-slate-100">
                <th className="sticky left-0 z-30 w-[48px] min-w-[48px] max-w-[48px] bg-slate-100 border-r border-b border-slate-400 px-2 py-1.5 text-center font-bold text-slate-900 whitespace-nowrap print:static">
                  S.No
                </th>
                <th className="sticky left-[48px] z-30 w-[96px] min-w-[96px] max-w-[96px] bg-slate-100 border-r border-b border-slate-400 px-2 py-1.5 text-center font-bold text-slate-900 whitespace-nowrap print:static">
                  Parameter
                </th>
                <th className="sticky left-[144px] z-30 w-[96px] min-w-[96px] max-w-[96px] bg-slate-100 border-r border-b border-slate-400 px-2 py-1.5 text-left font-bold text-slate-900 whitespace-nowrap print:static">
                  {/* intentionally blank per NABL format */}
                </th>
                {blocks.map((blk) => (
                  <React.Fragment key={`${blk.blockId}-lvls`}>
                    <th className="bg-slate-100 border-r border-b border-slate-400 px-2 py-1.5 text-left font-bold text-slate-900 whitespace-nowrap">
                      L1
                    </th>
                    <th className="bg-slate-100 border-r border-b border-slate-400 px-2 py-1.5 text-left font-bold text-slate-900 whitespace-nowrap">
                      L2
                    </th>
                    <th className="bg-slate-100 border-r border-b border-slate-400 px-2 py-1.5 text-left font-bold text-slate-900 whitespace-nowrap">
                      L3
                    </th>
                  </React.Fragment>
                ))}
              </tr>
            </thead>

            <tbody>
              {parameterRows.map((p, idx) => {
                const sdDecimals = Math.max(2, p.decimals + 1);
                return (
                  <React.Fragment key={p.name}>
                    {/* 1. Method (merged across L1, L2, L3 per block) */}
                    <tr className="bg-white break-inside-avoid">
                      <td
                        rowSpan={6}
                        className="sticky left-0 z-10 w-[48px] min-w-[48px] max-w-[48px] bg-white border-r border-b border-slate-400 px-2 py-1.5 text-center font-bold text-slate-900 align-middle print:static"
                      >
                        {idx + 1}
                      </td>
                      <td
                        rowSpan={6}
                        className="sticky left-[48px] z-10 w-[96px] min-w-[96px] max-w-[96px] bg-white border-r border-b border-slate-400 px-2 py-1.5 text-center font-bold text-slate-900 align-middle whitespace-nowrap print:static"
                      >
                        {p.name}
                      </td>
                      <td className="sticky left-[144px] z-10 w-[96px] min-w-[96px] max-w-[96px] bg-white border-r border-b border-slate-400 px-2.5 py-2 text-left font-bold text-slate-900 whitespace-nowrap print:static">
                        Method
                      </td>
                      {blocks.map((blk) => {
                        const pb = blk.params[p.name];
                        return (
                          <td
                            key={`${blk.blockId}-${p.name}-method`}
                            colSpan={3}
                            className="border-r border-b border-slate-400 px-2 py-1.5 text-center font-bold text-[10px] leading-tight text-slate-900 uppercase max-w-[240px]"
                          >
                            {pb?.method || p.defaultMethod}
                          </td>
                        );
                      })}
                    </tr>

                    {/* 2. No of runs */}
                    <tr className="bg-white hover:bg-slate-50/70">
                      <td className="sticky left-[144px] z-10 w-[96px] min-w-[96px] max-w-[96px] bg-white border-r border-b border-slate-400 px-2.5 py-1 text-left font-bold text-slate-900 whitespace-nowrap print:static">
                        No of runs
                      </td>
                      {blocks.map((blk) => {
                        const pb = blk.params[p.name];
                        return (["L1", "L2", "L3"] as QcLevel[]).map((lvl) => {
                          const st = pb?.levels[lvl];
                          const canEdit = editMode && dataSource === "files" && Boolean(st && blk.fileIdsByLevel[lvl]);
                          return (
                            <td
                              key={`${blk.blockId}-${p.name}-runs-${lvl}`}
                              onClick={canEdit && st ? () => openParamEditModal(blk, p.name, p.decimals, lvl, st) : undefined}
                              title={canEdit ? `Edit ${p.name} (${lvl}) runs, stats & dates` : undefined}
                              className={`border-r border-b border-slate-400 px-2 py-1 text-right font-semibold tabular-nums text-slate-900 whitespace-nowrap ${
                                canEdit
                                  ? "cursor-pointer hover:bg-violet-100/70 hover:text-violet-900 bg-violet-50/25 ring-1 ring-inset ring-violet-200/70 print:bg-white print:ring-0"
                                  : ""
                              }`}
                            >
                              {st ? st.runs : "—"}
                            </td>
                          );
                        });
                      })}
                    </tr>

                    {/* 3. Mean */}
                    <tr className="bg-white hover:bg-slate-50/70">
                      <td className="sticky left-[144px] z-10 w-[96px] min-w-[96px] max-w-[96px] bg-white border-r border-b border-slate-400 px-2.5 py-1 text-left font-bold text-slate-900 whitespace-nowrap print:static">
                        Mean
                      </td>
                      {blocks.map((blk) => {
                        const pb = blk.params[p.name];
                        return (["L1", "L2", "L3"] as QcLevel[]).map((lvl) => {
                          const st = pb?.levels[lvl];
                          const canEdit = editMode && dataSource === "files" && Boolean(st && blk.fileIdsByLevel[lvl]);
                          return (
                            <td
                              key={`${blk.blockId}-${p.name}-mean-${lvl}`}
                              onClick={canEdit && st ? () => openParamEditModal(blk, p.name, p.decimals, lvl, st) : undefined}
                              title={canEdit ? `Edit ${p.name} (${lvl}) mean, SD, CV%, MU% & dates` : undefined}
                              className={`border-r border-b border-slate-400 px-2 py-1 text-right font-semibold tabular-nums text-slate-900 whitespace-nowrap ${
                                canEdit
                                  ? "cursor-pointer hover:bg-violet-100/70 hover:text-violet-900 bg-violet-50/25 ring-1 ring-inset ring-violet-200/70 print:bg-white print:ring-0"
                                  : ""
                              }`}
                            >
                              {st ? formatCleanNumber(st.mean, p.decimals) : "—"}
                            </td>
                          );
                        });
                      })}
                    </tr>

                    {/* 4. SD */}
                    <tr className="bg-white hover:bg-slate-50/70">
                      <td className="sticky left-[144px] z-10 w-[96px] min-w-[96px] max-w-[96px] bg-white border-r border-b border-slate-400 px-2.5 py-1 text-left font-bold text-slate-900 whitespace-nowrap print:static">
                        SD
                      </td>
                      {blocks.map((blk) => {
                        const pb = blk.params[p.name];
                        return (["L1", "L2", "L3"] as QcLevel[]).map((lvl) => {
                          const st = pb?.levels[lvl];
                          const canEdit = editMode && dataSource === "files" && Boolean(st && blk.fileIdsByLevel[lvl]);
                          return (
                            <td
                              key={`${blk.blockId}-${p.name}-sd-${lvl}`}
                              onClick={canEdit && st ? () => openParamEditModal(blk, p.name, p.decimals, lvl, st) : undefined}
                              title={canEdit ? `Edit ${p.name} (${lvl}) SD, mean, CV%, MU% & dates` : undefined}
                              className={`border-r border-b border-slate-400 px-2 py-1 text-right font-semibold tabular-nums text-slate-900 whitespace-nowrap ${
                                canEdit
                                  ? "cursor-pointer hover:bg-violet-100/70 hover:text-violet-900 bg-violet-50/25 ring-1 ring-inset ring-violet-200/70 print:bg-white print:ring-0"
                                  : ""
                              }`}
                            >
                              {st ? formatCleanNumber(st.sd, sdDecimals) : "—"}
                            </td>
                          );
                        });
                      })}
                    </tr>

                    {/* 5. CV% */}
                    <tr className="bg-white hover:bg-slate-50/70">
                      <td className="sticky left-[144px] z-10 w-[96px] min-w-[96px] max-w-[96px] bg-white border-r border-b border-slate-400 px-2.5 py-1 text-left font-bold text-slate-900 whitespace-nowrap print:static">
                        CV%
                      </td>
                      {blocks.map((blk) => {
                        const pb = blk.params[p.name];
                        return (["L1", "L2", "L3"] as QcLevel[]).map((lvl) => {
                          const st = pb?.levels[lvl];
                          const canEdit = editMode && dataSource === "files" && Boolean(st && blk.fileIdsByLevel[lvl]);
                          return (
                            <td
                              key={`${blk.blockId}-${p.name}-cv-${lvl}`}
                              onClick={canEdit && st ? () => openParamEditModal(blk, p.name, p.decimals, lvl, st) : undefined}
                              title={canEdit ? `Edit ${p.name} (${lvl}) CV%, SD, mean, MU% & dates` : undefined}
                              className={`border-r border-b border-slate-400 px-2 py-1 text-right font-semibold tabular-nums text-slate-900 whitespace-nowrap ${
                                canEdit
                                  ? "cursor-pointer hover:bg-violet-100/70 hover:text-violet-900 bg-violet-50/25 ring-1 ring-inset ring-violet-200/70 print:bg-white print:ring-0"
                                  : ""
                              }`}
                            >
                              {st ? formatCleanNumber(st.cv, 1) : "—"}
                            </td>
                          );
                        });
                      })}
                    </tr>

                    {/* 6. MU% */}
                    <tr className="bg-white hover:bg-slate-50/70">
                      <td className="sticky left-[144px] z-10 w-[96px] min-w-[96px] max-w-[96px] bg-white border-r border-b-2 border-b-slate-500 border-r-slate-400 px-2.5 py-1 text-left font-bold text-slate-900 whitespace-nowrap print:static">
                        MU%
                      </td>
                      {blocks.map((blk) => {
                        const pb = blk.params[p.name];
                        return (["L1", "L2", "L3"] as QcLevel[]).map((lvl) => {
                          const st = pb?.levels[lvl];
                          const canEdit = editMode && dataSource === "files" && Boolean(st && blk.fileIdsByLevel[lvl]);
                          return (
                            <td
                              key={`${blk.blockId}-${p.name}-mu-${lvl}`}
                              onClick={canEdit && st ? () => openParamEditModal(blk, p.name, p.decimals, lvl, st) : undefined}
                              title={canEdit ? `Edit ${p.name} (${lvl}) MU%, CV%, SD, mean & dates` : undefined}
                              className={`border-r border-b-2 border-b-slate-500 border-r-slate-400 px-2 py-1 text-right font-semibold tabular-nums text-slate-900 whitespace-nowrap ${
                                canEdit
                                  ? "cursor-pointer hover:bg-violet-100/70 hover:text-violet-900 bg-violet-50/25 ring-1 ring-inset ring-violet-200/70 print:bg-white print:ring-0"
                                  : ""
                              }`}
                            >
                              {st ? formatFixedOne(st.mu) : "—"}
                            </td>
                          );
                        });
                      })}
                    </tr>
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Block Metadata & Date Range Edit Modal */}
      {blockEditModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4 print:hidden"
          onClick={() => !isSavingEdit && setBlockEditModal(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Edit Block Metadata &amp; Dates</h2>
                <p className="text-[11px] text-slate-500">
                  {blockEditModal.block.instrumentName} &bull;{" "}
                  {blockEditModal.block.session === "morning"
                    ? "Morning runs"
                    : blockEditModal.block.session === "evening"
                      ? "Evening runs"
                      : "All runs"}
                </p>
              </div>
              <button
                type="button"
                disabled={isSavingEdit}
                onClick={() => setBlockEditModal(null)}
                aria-label="Close modal"
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer disabled:opacity-40"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">From Date</span>
                  <input
                    type="date"
                    value={blockEditModal.fromDate}
                    onChange={(e) =>
                      setBlockEditModal((prev) =>
                        prev ? { ...prev, fromDate: e.target.value } : null
                      )
                    }
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">To Date</span>
                  <input
                    type="date"
                    value={blockEditModal.toDate}
                    onChange={(e) =>
                      setBlockEditModal((prev) =>
                        prev ? { ...prev, toDate: e.target.value } : null
                      )
                    }
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="font-semibold text-slate-700">Expiry Date (Ex Date)</span>
                <input
                  type="date"
                  value={blockEditModal.exDate}
                  onChange={(e) =>
                    setBlockEditModal((prev) =>
                      prev ? { ...prev, exDate: e.target.value } : null
                    )
                  }
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20"
                />
              </label>

              <div className="grid grid-cols-3 gap-2">
                {(["L1", "L2", "L3"] as QcLevel[]).map((lvl) => {
                  const hasFile = Boolean(blockEditModal.block.fileIdsByLevel[lvl]);
                  const fieldKey = lvl === "L1" ? "lotL1" : lvl === "L2" ? "lotL2" : "lotL3";
                  return (
                    <label key={lvl} className="block space-y-1">
                      <span className="font-semibold text-slate-700">{lvl} Lot No</span>
                      <input
                        type="text"
                        disabled={!hasFile}
                        value={blockEditModal[fieldKey]}
                        onChange={(e) =>
                          setBlockEditModal((prev) =>
                            prev ? { ...prev, [fieldKey]: e.target.value } : null
                          )
                        }
                        placeholder={hasFile ? `${lvl} lot` : "—"}
                        className="w-full h-8 px-2 rounded-lg border border-slate-300 bg-white text-slate-900 font-mono text-[11px] focus:outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 disabled:bg-slate-100 disabled:text-slate-400"
                      />
                    </label>
                  );
                })}
              </div>

              <p className="text-[11px] text-slate-500 bg-slate-50 rounded-lg border border-slate-200 px-2.5 py-2">
                Saves Lot No, Expiry Date, and remapped sample timestamps directly into the underlying{" "}
                <code className="font-mono text-[10px]">.qcf</code> file(s) in the database.
              </p>
            </div>

            <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isSavingEdit}
                onClick={() => setBlockEditModal(null)}
                className="h-8 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSavingEdit}
                onClick={handleSaveBlockEdit}
                className="h-8 px-3.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {isSavingEdit ? "Saving..." : "Save to .qcf Files"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Parameter & Level Stat Edit Modal */}
      {paramEditModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4 print:hidden"
          onClick={() => !isSavingEdit && setParamEditModal(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Edit {paramEditModal.paramName} ({paramEditModal.level})
                </h2>
                <p className="text-[11px] text-slate-500">
                  {paramEditModal.block.instrumentName} &bull; Lot{" "}
                  {paramEditModal.block.lots[paramEditModal.level] || "—"} &bull;{" "}
                  {paramEditModal.block.session === "morning"
                    ? "Morning"
                    : paramEditModal.block.session === "evening"
                      ? "Evening"
                      : "All Runs"}
                </p>
              </div>
              <button
                type="button"
                disabled={isSavingEdit}
                onClick={() => setParamEditModal(null)}
                aria-label="Close modal"
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer disabled:opacity-40"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">No of runs</span>
                  <input
                    type="number"
                    min={2}
                    step={1}
                    value={paramEditModal.runs}
                    onChange={(e) => handleParamFieldChange("runs", e.target.value)}
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-slate-900 tabular-nums focus:outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">Mean</span>
                  <input
                    type="number"
                    step="any"
                    value={paramEditModal.mean}
                    onChange={(e) => handleParamFieldChange("mean", e.target.value)}
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-slate-900 tabular-nums focus:outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">SD</span>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={paramEditModal.sd}
                    onChange={(e) => handleParamFieldChange("sd", e.target.value)}
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-slate-900 tabular-nums focus:outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">CV% (auto-links SD/MU%)</span>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={paramEditModal.cv}
                    onChange={(e) => handleParamFieldChange("cv", e.target.value)}
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-slate-900 tabular-nums focus:outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20"
                  />
                </label>
                <label className="block space-y-1 col-span-2">
                  <span className="font-semibold text-slate-700">MU% (2 &times; CV%)</span>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={paramEditModal.mu}
                    onChange={(e) => handleParamFieldChange("mu", e.target.value)}
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-slate-900 tabular-nums focus:outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20"
                  />
                </label>
              </div>

              <div className="pt-2 border-t border-slate-200 grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">From Date</span>
                  <input
                    type="date"
                    value={paramEditModal.fromDate}
                    onChange={(e) => handleParamFieldChange("fromDate", e.target.value)}
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">To Date</span>
                  <input
                    type="date"
                    value={paramEditModal.toDate}
                    onChange={(e) => handleParamFieldChange("toDate", e.target.value)}
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20"
                  />
                </label>
              </div>

              <p className="text-[11px] text-slate-500 bg-slate-50 rounded-lg border border-slate-200 px-2.5 py-2">
                Re-scales the raw values inside the saved{" "}
                <code className="font-mono text-[10px]">.qcf</code> file to match the target Mean/SD/CV% while preserving distribution shape. Changing From/To Date remaps timestamps for this session.
              </p>
            </div>

            <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isSavingEdit}
                onClick={() => setParamEditModal(null)}
                className="h-8 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSavingEdit}
                onClick={handleSaveParamEdit}
                className="h-8 px-3.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {isSavingEdit ? "Saving..." : "Apply & Save File"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
