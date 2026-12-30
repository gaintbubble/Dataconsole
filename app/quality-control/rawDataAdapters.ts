import type {
  QcInstrument,
  QcLevel,
  QcLotConfig,
  QcParameterMaster,
  QcRunEntry,
  SavedQcFileRecord,
} from "./qcTypes";
import {
  detectQcLevelFromLotNumber,
  getDisplayInstrumentName,
  getIqcManufacturer,
  getParamMeta,
  getQcfSampleSession,
  matchMasterInstrument,
  parseQcfFileText,
  resolveParameterMaster,
} from "./qcEditorUtils";

/**
 * Extensible source format identifier.
 * To support a new QC file/analyzer format in the future, add an entry to
 * `QC_RAW_SOURCE_REGISTRY` and register an adapter inside `buildUnifiedRawRows`.
 */
export type QcRawSourceFormat =
  | "QCF/QXN"
  | "EXCEL"
  | "MANUAL"
  | (string & {});

export interface QcRawSourceMeta {
  format: QcRawSourceFormat;
  label: string;
  extensions: string;
  badgeClass: string;
  description: string;
}

export const QC_RAW_SOURCE_REGISTRY: QcRawSourceMeta[] = [
  {
    format: "QCF/QXN",
    label: "QCF / QXN",
    extensions: ".qcf, .qxn, .txt",
    badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200",
    description: "Sysmex & analyzer QC archive files",
  },
  {
    format: "EXCEL",
    label: "Excel / CSV",
    extensions: ".xlsx, .xls, .csv",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
    description: "Uploaded spreadsheets & template sheets",
  },
  {
    format: "MANUAL",
    label: "Portal Entry",
    extensions: "Manual / API",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
    description: "Daily QC Entry & direct portal logs",
  },
];

export function getRawSourceMeta(format: QcRawSourceFormat): QcRawSourceMeta {
  return (
    QC_RAW_SOURCE_REGISTRY.find((entry) => entry.format === format) || {
      format,
      label: format,
      extensions: "Custom",
      badgeClass: "bg-violet-50 text-violet-700 border-violet-200",
      description: `Imported from ${format}`,
    }
  );
}

export interface UnifiedQcRawRow {
  id: string;
  sourceFormat: QcRawSourceFormat;
  fileName: string;
  runDate: string; // YYYY-MM-DD
  runTime: string; // HH:mm
  session: "morning" | "evening";
  instrumentId: string;
  instrumentName: string;
  manufacturer: string;
  serviceGroup: string;
  parameterName: string;
  level: QcLevel;
  sourceLevelLabel?: string;
  lotNumber: string;
  expiryDate: string; // YYYY-MM-DD
  value: number;
  unit: string;
  comment: string;
  flag: string;
}

export interface QcRawDataAdapterContext {
  savedFiles: SavedQcFileRecord[];
  runs: QcRunEntry[];
  lots: QcLotConfig[];
  instruments: QcInstrument[];
  parameterMasters: QcParameterMaster[];
}

export type QcRawDataAdapter = (ctx: QcRawDataAdapterContext) => UnifiedQcRawRow[];

function normalizeTimeHm(rawDateOrTime: string): string {
  const m = String(rawDateOrTime || "").match(/(\d{1,2}):(\d{2})/);
  if (!m) return "08:30";
  return `${String(Number(m[1])).padStart(2, "0")}:${m[2]}`;
}

function extractSourceLevelFromComment(comment?: string): string | undefined {
  const m = String(comment || "").match(/Uploaded as\s+(.+)$/i);
  return m ? m[1].trim() : undefined;
}

function inferPortalRunSourceFormat(run: QcRunEntry): QcRawSourceFormat {
  const op = String(run.operatorName || "").toLowerCase();
  if (op.includes("excel") || op.includes("csv") || op.includes("xlsx")) return "EXCEL";
  if (op.includes("qcf") || op.includes("qxn") || op.includes("file uploader")) return "QCF/QXN";
  return "MANUAL";
}

/**
 * Adapter 1: Saved Sysmex / Analyzer `.qcf` / `.qxn` / `.txt` files.
 */
export const adaptQcfFilesToRawRows: QcRawDataAdapter = ({
  savedFiles,
  instruments,
  parameterMasters,
}) => {
  const rows: UnifiedQcRawRow[] = [];

  for (const rec of savedFiles) {
    if (!rec.rawText || !rec.rawText.trim()) continue;
    const parsed = parseQcfFileText(rec.rawText);
    const analyzerCode =
      rec.analyzerId || parsed.metadata.analyzerCode || parsed.metadata.id || "SYSMEX-QC";
    const matchedInst = matchMasterInstrument(analyzerCode, instruments);
    const instrumentName = matchedInst?.name || getDisplayInstrumentName(analyzerCode);
    const instrumentId = matchedInst?.id || analyzerCode;
    const manufacturer = matchedInst?.manufacturer || getIqcManufacturer(analyzerCode);
    const lotNumber = parsed.metadata.lot || rec.lotNumber || "—";
    const level = detectQcLevelFromLotNumber(lotNumber);
    const expiryDate = parsed.metadata.expiryDate || "";

    for (const [runId, sample] of Object.entries(parsed.samples)) {
      const runResults = parsed.results[runId];
      if (!runResults) continue;
      const runDate = String(sample.date || "").slice(0, 10);
      if (!runDate) continue;
      const runTime = normalizeTimeHm(sample.date);
      const session = getQcfSampleSession(sample.date);

      for (const pid of parsed.activeParamIds) {
        const cell = runResults[pid];
        if (!cell) continue;
        const meta = getParamMeta(pid);
        const master = resolveParameterMaster(
          meta.name,
          analyzerCode,
          parameterMasters,
          instruments
        );
        const value = Number((cell.raw / meta.factor).toFixed(master?.decimals ?? meta.decimals));

        rows.push({
          id: `qcf:${rec.id}:${runId}:${pid}`,
          sourceFormat: "QCF/QXN",
          fileName: rec.fileName || "Saved QCF",
          runDate,
          runTime,
          session,
          instrumentId,
          instrumentName,
          manufacturer,
          serviceGroup: master?.serviceGroup || matchedInst?.serviceGroup || "HAEMATOLOGY",
          parameterName: meta.name,
          level,
          lotNumber,
          expiryDate,
          value,
          unit: master?.unit || "",
          comment: "",
          flag: cell.flag || "",
        });
      }
    }
  }

  return rows;
};

/**
 * Adapter 2: Portal `QcRunEntry` records (Excel/CSV uploads, Daily Entry, future API imports).
 */
export const adaptPortalRunsToRawRows: QcRawDataAdapter = ({
  runs,
  lots,
  instruments,
  parameterMasters,
}) => {
  const lotMap = new Map(lots.map((l) => [l.id, l]));
  const instMap = new Map(instruments.map((i) => [i.id, i]));
  const rows: UnifiedQcRawRow[] = [];

  for (const run of runs) {
    const lot = lotMap.get(run.lotId);
    const inst = instMap.get(run.instrumentId);
    const sourceFormat = inferPortalRunSourceFormat(run);
    const master = resolveParameterMaster(
      run.parameterName,
      inst?.code || inst?.name || "",
      parameterMasters,
      instruments
    );
    const session = getQcfSampleSession(`${run.runDate} ${run.runTime || "08:30"}`);

    rows.push({
      id: `run:${run.id}`,
      sourceFormat,
      fileName:
        sourceFormat === "EXCEL"
          ? "Excel Upload"
          : sourceFormat === "QCF/QXN"
            ? "Imported QCF"
            : run.operatorName || "Daily QC Entry",
      runDate: run.runDate,
      runTime: normalizeTimeHm(run.runTime),
      session,
      instrumentId: run.instrumentId,
      instrumentName: inst?.name || inst?.code || "Unknown Instrument",
      manufacturer: inst?.manufacturer || (sourceFormat === "EXCEL" ? "EXCEL" : "—"),
      serviceGroup: lot?.serviceGroup || inst?.serviceGroup || master?.serviceGroup || "—",
      parameterName: run.parameterName,
      level: run.level,
      sourceLevelLabel: extractSourceLevelFromComment(run.comment),
      lotNumber: lot?.lotNumber || "—",
      expiryDate: lot?.expiryDate || "",
      value: run.value,
      unit: lot?.unit || master?.unit || "",
      comment: run.correctiveAction || run.comment || "",
      flag: run.westgardStatus !== "PASS" ? run.violatedRules[0] || run.westgardStatus : "",
    });
  }

  return rows;
};

/**
 * Registered adapters list — append new format adapters here in the future.
 */
export const REGISTERED_RAW_DATA_ADAPTERS: QcRawDataAdapter[] = [
  adaptQcfFilesToRawRows,
  adaptPortalRunsToRawRows,
];

export function buildUnifiedRawRows(ctx: QcRawDataAdapterContext): UnifiedQcRawRow[] {
  const combined: UnifiedQcRawRow[] = [];
  for (const adapter of REGISTERED_RAW_DATA_ADAPTERS) {
    const adapterRows = adapter(ctx);
    for (let i = 0; i < adapterRows.length; i++) {
      combined.push(adapterRows[i]);
    }
  }
  return combined.sort((a, b) => {
    const dtA = `${a.runDate}T${a.runTime}`;
    const dtB = `${b.runDate}T${b.runTime}`;
    if (dtA !== dtB) return dtA < dtB ? 1 : -1;
    if (a.parameterName !== b.parameterName) return a.parameterName < b.parameterName ? -1 : 1;
    return a.level < b.level ? -1 : a.level > b.level ? 1 : 0;
  });
}
