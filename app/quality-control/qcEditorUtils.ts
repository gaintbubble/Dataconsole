import type { QcInstrument, QcLevel, QcParameterMaster } from "./qcTypes";

export const QC_EDITOR_IMPORT_STORAGE_KEY = "qc_editor_pending_import";

/**
 * Infers QC control level from the lot number's trailing digit:
 * ends with "1" -> L1, "2" -> L2, "3" -> L3.
 */
export function detectQcLevelFromLotNumber(
  lotNumber: string | undefined | null,
  fallback: QcLevel = "L1"
): QcLevel {
  const clean = String(lotNumber || "").trim();
  if (clean.endsWith("1")) return "L1";
  if (clean.endsWith("2")) return "L2";
  if (clean.endsWith("3")) return "L3";
  return fallback;
}

export interface QcfParamMeta {
  name: string;
  factor: number;
  decimals: number;
}

export const SYSMEX_PARAM_MAP: Record<number, QcfParamMeta> = {
  0: { name: "WBC", factor: 100, decimals: 2 },
  1: { name: "RBC", factor: 100, decimals: 2 },
  2: { name: "HGB", factor: 10, decimals: 1 },
  3: { name: "HCT", factor: 10, decimals: 1 },
  4: { name: "MCV", factor: 10, decimals: 1 },
  5: { name: "MCH", factor: 10, decimals: 1 },
  6: { name: "MCHC", factor: 10, decimals: 1 },
  7: { name: "PLT", factor: 1, decimals: 0 },
  10: { name: "NEUT%", factor: 10, decimals: 1 },
  11: { name: "LYMPH%", factor: 10, decimals: 1 },
  12: { name: "MONO%", factor: 10, decimals: 1 },
  13: { name: "EO%", factor: 10, decimals: 1 },
  14: { name: "BASO%", factor: 10, decimals: 1 },
  20: { name: "NEUT#", factor: 100, decimals: 2 },
  21: { name: "LYMPH#", factor: 100, decimals: 2 },
  22: { name: "MONO#", factor: 100, decimals: 2 },
  23: { name: "EO#", factor: 100, decimals: 2 },
  24: { name: "BASO#", factor: 100, decimals: 2 },
  93: { name: "WBC-D", factor: 100, decimals: 2 },
  94: { name: "WBC-P", factor: 100, decimals: 2 },
};

export interface QcfSampleInfo {
  date: string;
  fullLine: string;
}

export interface QcfCellValue {
  raw: number;
  flag: string;
}

export interface QcfTargetLimit {
  target: number;
  limit: number;
}

export interface QcfMetadata {
  version: string;
  id: string;
  lot: string;
  expiryDate?: string;
  analyzerCode?: string;
}

export interface ParsedQcfData {
  originalLines: string[];
  samples: Record<string, QcfSampleInfo>;
  results: Record<string, Record<number, QcfCellValue>>;
  fileTargets: Record<number, QcfTargetLimit>;
  metadata: QcfMetadata;
  activeParamIds: number[];
  lotIndex: string;
}

export function getParamMeta(pid: number): QcfParamMeta {
  return SYSMEX_PARAM_MAP[pid] || { name: `P-${pid}`, factor: 1, decimals: 2 };
}

const SYSMEX_PARAM_METHODS: Record<string, string> = {
  WBC: "FLOW CYTOMETRY SEMICONDUCTOR LASER",
  RBC: "FLOW CYTOMETRY SEMICONDUCTOR LASER",
  HGB: "SLS-HAEMOGLOBIN",
  HCT: "CUMULATIVE PULSE HEIGHT",
  MCV: "CALCULATED",
  MCH: "CALCULATED",
  MCHC: "CALCULATED",
  PLT: "SHEATH FLOW DC DETECTION",
  "NEUT%": "FLOW CYTOMETRY SEMICONDUCTOR LASER",
  "LYMPH%": "FLOW CYTOMETRY SEMICONDUCTOR LASER",
  "MONO%": "FLOW CYTOMETRY SEMICONDUCTOR LASER",
  "EO%": "FLOW CYTOMETRY SEMICONDUCTOR LASER",
  "BASO%": "FLOW CYTOMETRY SEMICONDUCTOR LASER",
  "NEUT#": "FLOW CYTOMETRY SEMICONDUCTOR LASER",
  "LYMPH#": "FLOW CYTOMETRY SEMICONDUCTOR LASER",
  "MONO#": "FLOW CYTOMETRY SEMICONDUCTOR LASER",
  "EO#": "FLOW CYTOMETRY SEMICONDUCTOR LASER",
  "BASO#": "FLOW CYTOMETRY SEMICONDUCTOR LASER",
  "WBC-D": "FLOW CYTOMETRY SEMICONDUCTOR LASER",
  "WBC-P": "FLOW CYTOMETRY SEMICONDUCTOR LASER",
};

export function getQcParameterMethod(parameterName: string, fallbackAnalyzer?: string): string {
  const key = String(parameterName || "").trim().toUpperCase();
  if (SYSMEX_PARAM_METHODS[key]) return SYSMEX_PARAM_METHODS[key];
  return fallbackAnalyzer ? fallbackAnalyzer.trim().toUpperCase() : "—";
}

export function getIqcManufacturer(analyzerCode?: string): string {
  const upper = String(analyzerCode || "").trim().toUpperCase();
  if (!upper || upper.startsWith("XN") || upper.includes("SYSMEX")) return "SYSMEX";
  return upper.split(/[\^_\-\s]/)[0] || "SYSMEX";
}

export function getDisplayInstrumentName(analyzerCode?: string): string {
  const clean = String(analyzerCode || "").trim();
  const upper = clean.toUpperCase();
  if (!upper) return "SYSMEX XN 1000";
  if (upper.startsWith("XN-10") || upper.startsWith("XN10")) return "SYSMEX XN 1000";
  if (upper.includes("SYSMEX")) return upper;
  return clean;
}

export function extractAnalyzerSerialNo(analyzerCode: string | undefined | null): string {
  const clean = String(analyzerCode || "").trim();
  if (!clean) return "";
  if (clean.includes("^")) {
    const afterCaret = clean.split("^").slice(1).join("^").trim();
    if (afterCaret) return afterCaret;
  }
  return "";
}

export function matchMasterInstrument(
  analyzerCode: string | undefined | null,
  instruments: QcInstrument[]
): QcInstrument | undefined {
  const raw = String(analyzerCode || "").trim().toLowerCase();
  if (!raw || instruments.length === 0) return undefined;

  const base = raw.split("^")[0].trim();
  const extractedSerial = extractAnalyzerSerialNo(analyzerCode).toLowerCase();

  // 1. Highest priority: exact Serial No match (e.g. QCF "XN-10^50371" -> serialNo "50371")
  if (extractedSerial) {
    const bySerial = instruments.find((i) => {
      const iSerial = (i.serialNo || "").trim().toLowerCase();
      const iCodeSerial = extractAnalyzerSerialNo(i.code).toLowerCase();
      return (
        (iSerial && iSerial === extractedSerial) ||
        (iCodeSerial && iCodeSerial === extractedSerial)
      );
    });
    if (bySerial) return bySerial;
  }

  // 2. Direct match against full analyzer code, serialNo, or name
  const exact = instruments.find(
    (i) =>
      (i.serialNo && i.serialNo.trim().toLowerCase() === raw) ||
      i.code.trim().toLowerCase() === raw ||
      i.name.trim().toLowerCase() === raw
  );
  if (exact) return exact;

  // 3. Only fall back to base model prefix when incoming code carries no distinct serial number
  if (!extractedSerial) {
    return instruments.find(
      (i) =>
        i.code.trim().toLowerCase() === base ||
        i.code.trim().toLowerCase().split("^")[0].trim() === base ||
        (i.serialNo && i.serialNo.trim().toLowerCase() === base)
    );
  }

  return undefined;
}

export function resolveParameterMaster(
  parameterName: string,
  analyzerCode: string | undefined,
  parameterMasters: QcParameterMaster[],
  instruments: QcInstrument[] = []
): QcParameterMaster | undefined {
  const key = String(parameterName || "").trim().toUpperCase();
  if (!key || parameterMasters.length === 0) return undefined;
  const matchedInst = matchMasterInstrument(analyzerCode, instruments);
  const normAnalyzer = String(analyzerCode || "").trim().toLowerCase();
  const normInstCode = matchedInst?.code.trim().toLowerCase() || "";
  const normInstId = matchedInst?.id.trim().toLowerCase() || "";

  const specific = parameterMasters.find((m) => {
    if (m.parameterName.trim().toUpperCase() !== key) return false;
    const scope = String(m.instrumentCode || "").trim().toLowerCase();
    if (!scope || scope === "*" || scope === "all") return false;
    return (
      scope === normAnalyzer ||
      (normInstCode && scope === normInstCode) ||
      (normInstId && scope === normInstId)
    );
  });
  if (specific) return specific;

  return parameterMasters.find((m) => {
    if (m.parameterName.trim().toUpperCase() !== key) return false;
    const scope = String(m.instrumentCode || "").trim().toLowerCase();
    return !scope || scope === "*" || scope === "all";
  });
}

export function getDefaultSysmexParameterMasters(): Array<Omit<QcParameterMaster, "id" | "updatedAt">> {
  const order = [
    { name: "WBC", decimals: 2, unit: "10^3/uL", cvMin: 1.2, cvMax: 2.2 },
    { name: "RBC", decimals: 2, unit: "10^6/uL", cvMin: 0.7, cvMax: 1.2 },
    { name: "HGB", decimals: 1, unit: "g/dL", cvMin: 0.7, cvMax: 1.2 },
    { name: "HCT", decimals: 1, unit: "%", cvMin: 0.9, cvMax: 1.6 },
    { name: "MCV", decimals: 1, unit: "fL", cvMin: 0.5, cvMax: 1.0 },
    { name: "MCH", decimals: 1, unit: "pg", cvMin: 0.8, cvMax: 1.5 },
    { name: "MCHC", decimals: 1, unit: "g/dL", cvMin: 0.9, cvMax: 1.8 },
    { name: "PLT", decimals: 0, unit: "10^3/uL", cvMin: 2.0, cvMax: 3.5 },
    { name: "NEUT%", decimals: 1, unit: "%", cvMin: 1.2, cvMax: 2.5 },
    { name: "LYMPH%", decimals: 1, unit: "%", cvMin: 1.5, cvMax: 3.0 },
    { name: "MONO%", decimals: 1, unit: "%", cvMin: 3.0, cvMax: 6.0 },
    { name: "EO%", decimals: 1, unit: "%", cvMin: 3.0, cvMax: 6.0 },
    { name: "BASO%", decimals: 1, unit: "%", cvMin: 4.0, cvMax: 8.0 },
    { name: "NEUT#", decimals: 2, unit: "10^3/uL", cvMin: 1.5, cvMax: 3.0 },
    { name: "LYMPH#", decimals: 2, unit: "10^3/uL", cvMin: 2.0, cvMax: 3.5 },
    { name: "MONO#", decimals: 2, unit: "10^3/uL", cvMin: 3.5, cvMax: 6.5 },
    { name: "EO#", decimals: 2, unit: "10^3/uL", cvMin: 3.5, cvMax: 6.5 },
    { name: "BASO#", decimals: 2, unit: "10^3/uL", cvMin: 4.0, cvMax: 8.0 },
    { name: "WBC-D", decimals: 2, unit: "10^3/uL", cvMin: 1.2, cvMax: 2.5 },
    { name: "WBC-P", decimals: 2, unit: "10^3/uL", cvMin: 1.2, cvMax: 2.5 },
  ];

  return order.map((item, idx) => ({
    parameterName: item.name,
    method: getQcParameterMethod(item.name, "XN-10"),
    unit: item.unit,
    decimals: item.decimals,
    displayOrder: idx + 1,
    cvMin: item.cvMin,
    cvMax: item.cvMax,
    sdLimit: 2.0,
    targetCv: Number(((item.cvMin + item.cvMax) / 2).toFixed(2)),
    showInSummary: true,
    instrumentCode: "*",
  }));
}

export function parseQcfFileText(text: string): ParsedQcfData {
  const originalLines = text.split(/\r?\n/);
  const samples: Record<string, QcfSampleInfo> = {};
  const results: Record<string, Record<number, QcfCellValue>> = {};
  const fileTargets: Record<number, QcfTargetLimit> = {};
  let lotIndex = "";

  const metadata: QcfMetadata =
    originalLines.length > 3
      ? {
          version: originalLines[0] || "",
          id: originalLines[1] || "",
          lot: originalLines[3] || "",
        }
      : { version: "", id: "", lot: "" };

  let currentSection = "";
  for (const rawLine of originalLines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith("__") && line.endsWith("__")) {
      currentSection = line;
      continue;
    }

    if (currentSection === "__QC_FILE_TBL_DATA__") {
      const parts = line.includes("\t") ? line.split("\t") : line.split(",");
      if (parts.length > 0 && !metadata.analyzerCode && parts[0]?.trim()) {
        metadata.analyzerCode = parts[0].trim();
      }
      if (parts.length > 3 && !metadata.lot && parts[3]?.trim()) {
        metadata.lot = parts[3].trim();
      }
      if (parts.length > 6 && !metadata.expiryDate && parts[6]?.trim()) {
        metadata.expiryDate = parts[6].trim().slice(0, 10);
      }
    } else if (currentSection === "__QC_SAMPLE_TBL_DATA__") {
      const parts = line.includes("\t") ? line.split("\t") : line.split(",");
      if (parts.length > 5) {
        samples[parts[2]] = { date: parts[5], fullLine: line };
        if (!lotIndex) lotIndex = parts[1];
      }
    } else if (currentSection === "__QC_DATA_TBL_DATA__") {
      const parts = line.split(",");
      if (parts.length >= 3) {
        const runId = parts[0];
        const pid = parseInt(parts[1], 10);
        const val = parseFloat(parts[2]);
        const flag = parts.length > 3 ? parts[3] : "1";
        if (!Number.isNaN(pid) && !Number.isNaN(val)) {
          if (!results[runId]) results[runId] = {};
          results[runId][pid] = { raw: val, flag };
        }
      }
    } else if (currentSection === "__QC_TARGETLIMIT_TBL_DATA__") {
      const parts = line.split(",");
      if (parts.length >= 5) {
        const pid = parseInt(parts[2], 10);
        const target = parseFloat(parts[3]);
        const limit = parseFloat(parts[4]);
        if (!Number.isNaN(pid) && !Number.isNaN(target) && !Number.isNaN(limit)) {
          fileTargets[pid] = { target, limit };
        }
      }
    }
  }

  const allIds = new Set<number>();
  Object.values(results).forEach((runObj) => {
    Object.keys(runObj).forEach((k) => {
      const parsed = parseInt(k, 10);
      if (!Number.isNaN(parsed)) allIds.add(parsed);
    });
  });

  const activeParamIds = Array.from(allIds).sort((a, b) => a - b);

  return {
    originalLines,
    samples,
    results,
    fileTargets,
    metadata,
    activeParamIds,
    lotIndex,
  };
}

export function calculateRawStats(values: number[]): { mean: number; sd: number; cv: number } {
  if (values.length === 0) return { mean: 0, sd: 0, cv: 0 };
  const n = values.length;
  const mean = values.reduce((a, b) => a + b, 0) / n;
  if (n === 1) return { mean, sd: 0, cv: 0 };
  const variance = values.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / (n - 1);
  const sd = Math.sqrt(variance);
  const cv = mean !== 0 ? (sd / mean) * 100 : 0;
  return { mean, sd, cv };
}

function generateGaussian(): number {
  let u = 0;
  let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

export function runParameterSimulation(params: {
  pid: number;
  cvMin: number;
  cvMax: number;
  maxSD: number;
  samples: Record<string, QcfSampleInfo>;
  results: Record<string, Record<number, QcfCellValue>>;
}): {
  updatedResults: Record<string, Record<number, QcfCellValue>>;
  targetCV: number;
  achievedCV: number;
  maxSD: number;
} {
  const { pid, cvMin, cvMax, maxSD, samples, results } = params;

  const currentValues: number[] = [];
  Object.values(results).forEach((r) => {
    if (r[pid]) currentValues.push(r[pid].raw);
  });

  if (currentValues.length === 0) {
    return { updatedResults: results, targetCV: 0, achievedCV: 0, maxSD };
  }

  const targetMeanRaw = currentValues.reduce((a, b) => a + b, 0) / currentValues.length;
  const targetCV = cvMin + Math.random() * (cvMax - cvMin);
  const nominalSD = (targetCV * targetMeanRaw) / 100;

  // Strict ±SD limit with 10% safety buffer
  const safetyBuffer = 0.9;
  const limitVal = maxSD * nominalSD * safetyBuffer;

  let correction = 1.0;
  if (maxSD <= 1.0) correction = 1.8;
  else if (maxSD <= 1.5) correction = 1.4;
  else correction = 1.1;

  let tempResults: Record<string, number> = {};
  let achievedCV = 0;

  const sortedRunIds = Object.keys(samples).sort(
    (a, b) => new Date(samples[a].date).getTime() - new Date(samples[b].date).getTime()
  );

  for (let iter = 0; iter < 15; iter++) {
    const iterValues: number[] = [];
    const iterInputSD = nominalSD * correction;
    tempResults = {};

    let consecutivePositive = 0;
    let consecutiveNegative = 0;

    sortedRunIds.forEach((runId) => {
      let valid = false;
      let newRaw = 0;
      let attempts = 0;

      let forceSign = 0;
      if (consecutivePositive >= 2) forceSign = -1;
      if (consecutiveNegative >= 2) forceSign = 1;

      while (!valid && attempts < 50) {
        const noise = generateGaussian();
        if (forceSign === -1 && noise > 0) {
          attempts++;
          continue;
        }
        if (forceSign === 1 && noise < 0) {
          attempts++;
          continue;
        }

        const val = targetMeanRaw + noise * iterInputSD;
        if (Math.abs(val - targetMeanRaw) <= limitVal) {
          newRaw = Math.round(val);
          valid = true;
        }
        attempts++;
      }

      if (!valid) {
        const edge = forceSign !== 0 ? forceSign : Math.random() > 0.5 ? 1 : -1;
        newRaw = Math.round(targetMeanRaw + edge * limitVal * 0.9);
      }

      if (newRaw > targetMeanRaw) {
        consecutivePositive++;
        consecutiveNegative = 0;
      } else if (newRaw < targetMeanRaw) {
        consecutiveNegative++;
        consecutivePositive = 0;
      } else {
        consecutivePositive = 0;
        consecutiveNegative = 0;
      }

      tempResults[runId] = newRaw;
      iterValues.push(newRaw);
    });

    const stats = calculateRawStats(iterValues);
    achievedCV = stats.cv;

    if (achievedCV === 0) {
      correction *= 1.5;
    } else {
      const ratio = targetCV / achievedCV;
      correction = correction * (1 + (ratio - 1) * 0.9);
    }

    if (targetCV > 0 && Math.abs(achievedCV - targetCV) / targetCV < 0.01) {
      break;
    }
  }

  const nextResults: Record<string, Record<number, QcfCellValue>> = {};
  Object.entries(results).forEach(([rId, pMap]) => {
    nextResults[rId] = { ...pMap };
  });

  sortedRunIds.forEach((runId) => {
    if (!nextResults[runId]) nextResults[runId] = {};
    const existingFlag = nextResults[runId][pid]?.flag || "1";
    nextResults[runId][pid] = {
      raw: tempResults[runId],
      flag: existingFlag,
    };
  });

  return { updatedResults: nextResults, targetCV, achievedCV, maxSD };
}

export type QcfSessionFilter = "all" | "morning" | "evening";

/**
 * Determines whether a QCF sample timestamp falls in Morning (00:00-11:59)
 * or Evening (12:00-23:59).
 */
export function getQcfSampleSession(rawDate: string): "morning" | "evening" {
  const clean = String(rawDate || "").trim();
  const timeMatch = clean.match(/(?:T|\s)(\d{1,2}):(\d{2})(?::\d{2})?(?:\.\d+)?\s*(AM|PM)?/i);
  if (timeMatch) {
    let hour = Number.parseInt(timeMatch[1], 10);
    const meridiem = (timeMatch[3] || "").toUpperCase();
    if (meridiem === "PM" && hour < 12) hour += 12;
    if (meridiem === "AM" && hour === 12) hour = 0;
    return hour < 12 ? "morning" : "evening";
  }

  const dt = new Date(clean);
  if (!Number.isNaN(dt.getTime())) {
    return dt.getHours() < 12 ? "morning" : "evening";
  }
  return "morning";
}

export function getQcfSessionCounts(samples: Record<string, QcfSampleInfo>): {
  all: number;
  morning: number;
  evening: number;
} {
  let morning = 0;
  let evening = 0;
  Object.values(samples).forEach((s) => {
    if (getQcfSampleSession(s.date) === "morning") morning++;
    else evening++;
  });
  return { all: morning + evening, morning, evening };
}

export function buildQcfOutputText(params: {
  originalLines: string[];
  samples: Record<string, QcfSampleInfo>;
  results: Record<string, Record<number, QcfCellValue>>;
  sessionFilter?: QcfSessionFilter;
}): string {
  const { originalLines, samples, results, sessionFilter = "all" } = params;
  const allowedRunIds = new Set<string>(
    Object.keys(samples).filter(
      (runId) =>
        sessionFilter === "all" || getQcfSampleSession(samples[runId]?.date || "") === sessionFilter
    )
  );

  let output = "";
  let inData = false;
  let inSample = false;

  for (const line of originalLines) {
    const trimmed = line.trim();

    if (trimmed === "__QC_SAMPLE_TBL_DATA__") {
      output += line + "\n";
      inSample = true;
      const sortedRunIds = Array.from(allowedRunIds).sort(
        (a, b) => new Date(samples[a].date).getTime() - new Date(samples[b].date).getTime()
      );
      sortedRunIds.forEach((runId) => {
        output += samples[runId].fullLine + "\n";
      });
      continue;
    }

    if (inSample) {
      if (trimmed.startsWith("__") && trimmed.endsWith("__")) {
        inSample = false;
      } else {
        continue;
      }
    }

    if (trimmed === "__QC_DATA_TBL_DATA__") {
      output += line + "\n";
      inData = true;
      Object.keys(results)
        .filter((runId) => allowedRunIds.has(runId))
        .sort()
        .forEach((runId) => {
          const run = results[runId];
          Object.keys(run).forEach((pidKey) => {
            const pid = Number(pidKey);
            if (run[pid]) {
              output += `${runId},${pid},${run[pid].raw},${run[pid].flag}\n`;
            }
          });
        });
      continue;
    }

    if (inData) {
      if (trimmed.startsWith("__") && trimmed.endsWith("__")) {
        inData = false;
      } else {
        continue;
      }
    }

    if (line.trim() !== "") {
      output += line + "\n";
    }
  }

  return output;
}

export function mergeParsedQcfData(list: ParsedQcfData[]): ParsedQcfData {
  const base = list[0];
  if (list.length === 1) return base;

  const mergedSamples: Record<string, QcfSampleInfo> = {};
  const mergedResults: Record<string, Record<number, QcfCellValue>> = {};
  const mergedTargets: Record<number, QcfTargetLimit> = { ...base.fileTargets };
  const paramSet = new Set<number>(base.activeParamIds);

  let nextGeneratedId = 10000;
  const assignUniqueRunId = (preferredId: string, sampleDate: string): string => {
    const existingSample = mergedSamples[preferredId];
    if (!existingSample || existingSample.date === sampleDate) {
      return preferredId;
    }
    let candidateNum = Number.parseInt(preferredId, 10);
    if (Number.isNaN(candidateNum)) candidateNum = nextGeneratedId++;
    while (mergedSamples[String(candidateNum)]) {
      candidateNum++;
    }
    nextGeneratedId = Math.max(nextGeneratedId, candidateNum + 1);
    return String(candidateNum);
  };

  for (const qcf of list) {
    Object.entries(qcf.fileTargets).forEach(([pidKey, target]) => {
      const pid = Number(pidKey);
      if (!mergedTargets[pid]) mergedTargets[pid] = target;
    });
    qcf.activeParamIds.forEach((pid) => paramSet.add(pid));

    Object.entries(qcf.samples).forEach(([runId, sample]) => {
      const finalRunId = assignUniqueRunId(runId, sample.date);
      mergedSamples[finalRunId] =
        finalRunId === runId
          ? sample
          : {
              ...sample,
              fullLine: sample.fullLine.replace(`\t${runId}\t`, `\t${finalRunId}\t`),
            };

      if (qcf.results[runId]) {
        mergedResults[finalRunId] = {
          ...(mergedResults[finalRunId] || {}),
          ...qcf.results[runId],
        };
      }
    });
  }

  return {
    originalLines: base.originalLines,
    samples: mergedSamples,
    results: mergedResults,
    fileTargets: mergedTargets,
    metadata: base.metadata,
    activeParamIds: Array.from(paramSet).sort((a, b) => a - b),
    lotIndex: base.lotIndex,
  };
}

function getQcfSampleHour(rawDate: string): number | null {
  const clean = String(rawDate || "").trim();
  const timeMatch = clean.match(/(?:T|\s)(\d{1,2}):(\d{2})(?::\d{2})?(?:\.\d+)?\s*(AM|PM)?/i);
  if (timeMatch) {
    let hour = Number.parseInt(timeMatch[1], 10);
    const meridiem = (timeMatch[3] || "").toUpperCase();
    if (meridiem === "PM" && hour < 12) hour += 12;
    if (meridiem === "AM" && hour === 12) hour = 0;
    return hour;
  }
  const dt = new Date(clean);
  if (!Number.isNaN(dt.getTime())) return dt.getHours();
  return null;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function buildWindowTimestamp(dateIso: string, session: "morning" | "evening"): string {
  const hour = session === "morning" ? 6 : 16; // 06:00-06:59 AM or 16:00-16:59 (4-5 PM)
  const minute = Math.floor(Math.random() * 60);
  const second = Math.floor(Math.random() * 60);
  return `${dateIso} ${pad2(hour)}:${pad2(minute)}:${pad2(second)}.000`;
}

function replaceQcfSampleLineFields(
  fullLine: string,
  newRunId: string,
  newTimestamp: string
): string {
  const delim = fullLine.includes("\t") ? "\t" : ",";
  const parts = fullLine.split(delim);
  if (parts.length > 2) parts[2] = newRunId;
  if (parts.length > 5) parts[5] = newTimestamp;
  return parts.join(delim);
}

export interface AutoCorrectionSummary {
  updatedSamples: Record<string, QcfSampleInfo>;
  updatedResults: Record<string, Record<number, QcfCellValue>>;
  correctedParamsCount: number;
  usedMasterCount: number;
  addedMorningCount: number;
  addedEveningCount: number;
  adjustedTimestampsCount: number;
  totalMorningRuns: number;
  totalEveningRuns: number;
}

/**
 * Auto-corrects an entire QCF file:
 * 1) Ensures every date has both Morning (06:00–06:59) and Evening (16:00–16:59) runs,
 *    shifting out-of-window timestamps and generating missing paired session runs.
 * 2) Auto-simulates every active parameter's CV% and ±SD limits using Parameter Masters
 *    (or the supplied fallback CV/SD range) while preserving original means.
 */
export function runAutoCorrection(params: {
  qcfData: ParsedQcfData;
  parameterMasters: QcParameterMaster[];
  instruments: QcInstrument[];
  fallbackCvMin?: number;
  fallbackCvMax?: number;
  fallbackSdLimit?: number;
}): AutoCorrectionSummary {
  const {
    qcfData,
    parameterMasters,
    instruments,
    fallbackCvMin = 0.8,
    fallbackCvMax = 1.5,
    fallbackSdLimit = 2.0,
  } = params;

  const updatedSamples: Record<string, QcfSampleInfo> = {};
  const updatedResults: Record<string, Record<number, QcfCellValue>> = {};

  Object.entries(qcfData.samples).forEach(([rId, info]) => {
    updatedSamples[rId] = { ...info };
  });
  Object.entries(qcfData.results).forEach(([rId, pMap]) => {
    const cloned: Record<number, QcfCellValue> = {};
    Object.entries(pMap).forEach(([pidKey, cell]) => {
      cloned[Number(pidKey)] = { ...cell };
    });
    updatedResults[rId] = cloned;
  });

  // Compute baseline raw means per active parameter from existing runs (for new paired runs)
  const baselineMeans: Record<number, number> = {};
  for (const pid of qcfData.activeParamIds) {
    const vals: number[] = [];
    Object.values(qcfData.results).forEach((runObj) => {
      if (runObj[pid] && runObj[pid].raw > 0) vals.push(runObj[pid].raw);
    });
    if (vals.length > 0) {
      baselineMeans[pid] = vals.reduce((a, b) => a + b, 0) / vals.length;
    } else if (qcfData.fileTargets[pid]?.target) {
      baselineMeans[pid] = qcfData.fileTargets[pid].target;
    } else {
      baselineMeans[pid] = 100;
    }
  }

  // Group existing runs by YYYY-MM-DD
  const runsByDate = new Map<string, string[]>();
  Object.entries(updatedSamples).forEach(([runId, info]) => {
    const m = String(info.date || "").trim().match(/^(\d{4}-\d{2}-\d{2})/);
    const dateIso = m ? m[1] : "";
    if (!dateIso) return;
    if (!runsByDate.has(dateIso)) runsByDate.set(dateIso, []);
    runsByDate.get(dateIso)!.push(runId);
  });

  const numericIds = Object.keys(updatedSamples)
    .map((id) => Number.parseInt(id, 10))
    .filter((n) => !Number.isNaN(n));
  let nextRunId = numericIds.length > 0 ? Math.max(...numericIds) + 1 : 10000;

  const instrId = qcfData.metadata.id || "XN-10^00000";
  const lIndex = qcfData.lotIndex || "00";
  const defaultTemplate = (rid: string, ts: string) =>
    `${instrId}\t${lIndex}\t${rid}\t1\t1\t${ts}\t\t0`;

  let addedMorningCount = 0;
  let addedEveningCount = 0;
  let adjustedTimestampsCount = 0;

  const sortedDates = Array.from(runsByDate.keys()).sort();

  const shiftRunToSession = (runId: string, dateIso: string, session: "morning" | "evening") => {
    const info = updatedSamples[runId];
    if (!info) return;
    const currentHour = getQcfSampleHour(info.date);
    const targetHour = session === "morning" ? 6 : 16;
    if (currentHour === targetHour) return;
    const ts = buildWindowTimestamp(dateIso, session);
    updatedSamples[runId] = {
      date: ts,
      fullLine: replaceQcfSampleLineFields(info.fullLine, runId, ts),
    };
    adjustedTimestampsCount++;
  };

  const createPairedRun = (
    dateIso: string,
    session: "morning" | "evening",
    templateRunId?: string
  ) => {
    while (updatedSamples[String(nextRunId)]) nextRunId++;
    const newId = String(nextRunId++);
    const ts = buildWindowTimestamp(dateIso, session);
    const templateLine = templateRunId ? updatedSamples[templateRunId]?.fullLine : "";
    const fullLine = templateLine
      ? replaceQcfSampleLineFields(templateLine, newId, ts)
      : defaultTemplate(newId, ts);

    updatedSamples[newId] = { date: ts, fullLine };

    const newCells: Record<number, QcfCellValue> = {};
    const srcCells = templateRunId ? updatedResults[templateRunId] : undefined;
    for (const pid of qcfData.activeParamIds) {
      const meanRaw = srcCells?.[pid]?.raw || baselineMeans[pid] || 100;
      newCells[pid] = {
        raw: Math.round(meanRaw),
        flag: srcCells?.[pid]?.flag || "1",
      };
    }
    updatedResults[newId] = newCells;

    if (session === "morning") addedMorningCount++;
    else addedEveningCount++;
  };

  for (const dateIso of sortedDates) {
    const rids = (runsByDate.get(dateIso) || []).sort(
      (a, b) => new Date(updatedSamples[a].date).getTime() - new Date(updatedSamples[b].date).getTime()
    );
    const morningIds: string[] = [];
    const eveningIds: string[] = [];

    for (const rid of rids) {
      if (getQcfSampleSession(updatedSamples[rid].date) === "morning") {
        morningIds.push(rid);
      } else {
        eveningIds.push(rid);
      }
    }

    // Rebalance if one session is missing on that date
    if (morningIds.length > 0 && eveningIds.length === 0) {
      if (morningIds.length >= 2) {
        const moved = morningIds.pop()!;
        eveningIds.push(moved);
      } else {
        createPairedRun(dateIso, "evening", morningIds[0]);
      }
    } else if (eveningIds.length > 0 && morningIds.length === 0) {
      if (eveningIds.length >= 2) {
        const moved = eveningIds.shift()!;
        morningIds.push(moved);
      } else {
        createPairedRun(dateIso, "morning", eveningIds[0]);
      }
    }

    // Normalize all morning runs into 06:00–06:59 and all evening runs into 16:00–16:59
    for (const rid of morningIds) {
      shiftRunToSession(rid, dateIso, "morning");
    }
    for (const rid of eveningIds) {
      shiftRunToSession(rid, dateIso, "evening");
    }
  }

  // Auto-simulate CV% & ±SD limits for every active parameter
  let currentResults = updatedResults;
  let correctedParamsCount = 0;
  let usedMasterCount = 0;

  for (const pid of qcfData.activeParamIds) {
    const meta = getParamMeta(pid);
    const master = resolveParameterMaster(
      meta.name,
      qcfData.metadata.id,
      parameterMasters,
      instruments
    );

    const cvMin =
      master && Number.isFinite(master.cvMin) && master.cvMin > 0
        ? master.cvMin
        : fallbackCvMin;
    const cvMax =
      master && Number.isFinite(master.cvMax) && master.cvMax >= cvMin
        ? master.cvMax
        : Math.max(cvMin, fallbackCvMax);
    const maxSD =
      master && Number.isFinite(master.sdLimit) && master.sdLimit > 0
        ? master.sdLimit
        : fallbackSdLimit;

    if (master) usedMasterCount++;

    const hasValues = Object.values(currentResults).some((r) => Boolean(r[pid]));
    if (!hasValues) continue;

    const sim = runParameterSimulation({
      pid,
      cvMin,
      cvMax,
      maxSD,
      samples: updatedSamples,
      results: currentResults,
    });
    currentResults = sim.updatedResults;
    correctedParamsCount++;
  }

  const finalCounts = getQcfSessionCounts(updatedSamples);

  return {
    updatedSamples,
    updatedResults: currentResults,
    correctedParamsCount,
    usedMasterCount,
    addedMorningCount,
    addedEveningCount,
    adjustedTimestampsCount,
    totalMorningRuns: finalCounts.morning,
    totalEveningRuns: finalCounts.evening,
  };
}

export function getParamIdByName(paramName: string): number | null {
  const key = String(paramName || "").trim().toUpperCase();
  for (const [pidStr, meta] of Object.entries(SYSMEX_PARAM_MAP)) {
    if (meta.name.toUpperCase() === key) return Number(pidStr);
  }
  const fallback = key.match(/^P-(\d+)$/);
  return fallback ? Number(fallback[1]) : null;
}

/**
 * Updates Lot No and/or Expiry Date inside the QCF header lines
 * (`originalLines[3]` and `__QC_FILE_TBL_DATA__` row).
 */
export function updateQcfHeaderLines(
  originalLines: string[],
  updates: { lotNumber?: string; expiryDate?: string }
): string[] {
  const nextLines = [...originalLines];
  const cleanLot = updates.lotNumber !== undefined ? String(updates.lotNumber).trim() : "";
  const cleanExp = updates.expiryDate !== undefined ? String(updates.expiryDate).trim().slice(0, 10) : "";

  if (cleanLot && nextLines.length > 3) {
    nextLines[3] = cleanLot;
  }

  let currentSection = "";
  for (let i = 0; i < nextLines.length; i++) {
    const trimmed = nextLines[i].trim();
    if (!trimmed) continue;
    if (trimmed.startsWith("__") && trimmed.endsWith("__")) {
      currentSection = trimmed;
      continue;
    }
    if (currentSection === "__QC_FILE_TBL_DATA__") {
      const delim = nextLines[i].includes("\t") ? "\t" : ",";
      const parts = nextLines[i].split(delim);
      if (cleanLot && parts.length > 3) {
        parts[3] = cleanLot;
      }
      if (cleanExp && parts.length > 6) {
        parts[6] = `${cleanExp} 00:00:00.000`;
      }
      nextLines[i] = parts.join(delim);
      break;
    }
  }

  return nextLines;
}

function extractTimeSuffix(rawDate: string, session: "morning" | "evening"): string {
  const m = String(rawDate || "").trim().match(/(\d{1,2}:\d{2}:\d{2}(?:\.\d+)?)/);
  if (m) return m[1].includes(".") ? m[1] : `${m[1]}.000`;
  return session === "morning" ? "06:30:00.000" : "16:30:00.000";
}

/**
 * Shifts/remaps all sample timestamps belonging to `session` ("morning" | "evening" | "all")
 * linearly into `[newFromIso, newToIso]` while preserving each run's time-of-day.
 */
export function remapQcfSessionDates(
  samples: Record<string, QcfSampleInfo>,
  session: QcfSessionFilter,
  newFromIso: string,
  newToIso: string
): Record<string, QcfSampleInfo> {
  const startMs = Date.parse(`${newFromIso}T00:00:00Z`);
  const endMs = Date.parse(`${newToIso}T00:00:00Z`);
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) {
    return samples;
  }

  const nextSamples: Record<string, QcfSampleInfo> = {};
  Object.entries(samples).forEach(([rid, info]) => {
    nextSamples[rid] = { ...info };
  });

  const matchingIds = Object.keys(nextSamples)
    .filter((rid) => session === "all" || getQcfSampleSession(nextSamples[rid].date) === session)
    .sort((a, b) => new Date(nextSamples[a].date).getTime() - new Date(nextSamples[b].date).getTime());

  if (matchingIds.length === 0) return nextSamples;

  const totalSpanDays = Math.max(0, Math.round((endMs - startMs) / 86400000));

  matchingIds.forEach((rid, idx) => {
    const info = nextSamples[rid];
    const ratio = matchingIds.length === 1 ? 0 : idx / (matchingIds.length - 1);
    const dayOffset = Math.round(ratio * totalSpanDays);
    const dateIso = new Date(startMs + dayOffset * 86400000).toISOString().slice(0, 10);
    const runSession = getQcfSampleSession(info.date);
    const timeSuffix = extractTimeSuffix(info.date, runSession);
    const nextTs = `${dateIso} ${timeSuffix}`;
    nextSamples[rid] = {
      date: nextTs,
      fullLine: replaceQcfSampleLineFields(info.fullLine, rid, nextTs),
    };
  });

  return nextSamples;
}

/**
 * Adjusts run count (if `targetRuns` differs) and transforms raw values for `pid`
 * within `session` so the resulting Mean and sample SD match `targetMean` and `targetSd`
 * while preserving the existing distribution shape and trends.
 */
export function transformQcfParameterValues(params: {
  qcfData: ParsedQcfData;
  samples: Record<string, QcfSampleInfo>;
  results: Record<string, Record<number, QcfCellValue>>;
  session: QcfSessionFilter;
  pid: number;
  targetMean: number;
  targetSd: number;
  targetRuns?: number;
}): {
  updatedSamples: Record<string, QcfSampleInfo>;
  updatedResults: Record<string, Record<number, QcfCellValue>>;
  achievedMean: number;
  achievedSd: number;
  achievedCv: number;
  runsCount: number;
} {
  const { qcfData, session, pid, targetMean, targetSd, targetRuns } = params;
  const meta = getParamMeta(pid);

  const updatedSamples: Record<string, QcfSampleInfo> = {};
  Object.entries(params.samples).forEach(([rid, info]) => {
    updatedSamples[rid] = { ...info };
  });

  const updatedResults: Record<string, Record<number, QcfCellValue>> = {};
  Object.entries(params.results).forEach(([rid, pMap]) => {
    const cloned: Record<number, QcfCellValue> = {};
    Object.entries(pMap).forEach(([k, cell]) => {
      cloned[Number(k)] = { ...cell };
    });
    updatedResults[rid] = cloned;
  });

  let sessionRunIds = Object.keys(updatedSamples)
    .filter(
      (rid) =>
        Boolean(updatedResults[rid]) &&
        (session === "all" || getQcfSampleSession(updatedSamples[rid].date) === session)
    )
    .sort((a, b) => new Date(updatedSamples[a].date).getTime() - new Date(updatedSamples[b].date).getTime());

  // Compute baseline raw means for filling newly added runs cleanly
  const baselineRawMeans: Record<number, number> = {};
  for (const activePid of qcfData.activeParamIds) {
    const vals: number[] = [];
    sessionRunIds.forEach((rid) => {
      const c = updatedResults[rid]?.[activePid];
      if (c && c.raw > 0) vals.push(c.raw);
    });
    baselineRawMeans[activePid] =
      vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : 100;
  }

  // Adjust run count if user changed "No of runs"
  if (typeof targetRuns === "number" && Number.isFinite(targetRuns) && targetRuns >= 2) {
    const desiredCount = Math.round(targetRuns);
    if (sessionRunIds.length > desiredCount) {
      const toRemove = sessionRunIds.slice(desiredCount);
      toRemove.forEach((rid) => {
        delete updatedSamples[rid];
        delete updatedResults[rid];
      });
      sessionRunIds = sessionRunIds.slice(0, desiredCount);
    } else if (sessionRunIds.length < desiredCount && sessionRunIds.length > 0) {
      const numericIds = Object.keys(updatedSamples)
        .map((id) => Number.parseInt(id, 10))
        .filter((n) => !Number.isNaN(n));
      let nextId = numericIds.length > 0 ? Math.max(...numericIds) + 1 : 10000;
      const firstDateIso = updatedSamples[sessionRunIds[0]].date.slice(0, 10);
      const lastDateIso = updatedSamples[sessionRunIds[sessionRunIds.length - 1]].date.slice(0, 10);
      const startMs = Date.parse(`${firstDateIso}T00:00:00Z`);
      const endMs = Date.parse(`${lastDateIso}T00:00:00Z`);
      const templateLine = updatedSamples[sessionRunIds[sessionRunIds.length - 1]].fullLine;
      const needed = desiredCount - sessionRunIds.length;
      const defaultSess: "morning" | "evening" = session === "evening" ? "evening" : "morning";

      for (let i = 0; i < needed; i++) {
        while (updatedSamples[String(nextId)]) nextId++;
        const newId = String(nextId++);
        const ratio = needed === 1 ? 1 : i / (needed - 1);
        const dayMs = !Number.isNaN(startMs) && !Number.isNaN(endMs)
          ? startMs + Math.round(ratio * Math.max(0, endMs - startMs))
          : Date.now();
        const dateIso = new Date(dayMs).toISOString().slice(0, 10);
        const ts = buildWindowTimestamp(dateIso, defaultSess);
        updatedSamples[newId] = {
          date: ts,
          fullLine: replaceQcfSampleLineFields(templateLine, newId, ts),
        };
        const newCells: Record<number, QcfCellValue> = {};
        for (const activePid of qcfData.activeParamIds) {
          newCells[activePid] = {
            raw: Math.round(baselineRawMeans[activePid] || 100),
            flag: "1",
          };
        }
        updatedResults[newId] = newCells;
        sessionRunIds.push(newId);
      }
    }
  }

  // Transform values for target pid to match exact targetMean & targetSd
  const targetMeanRaw = targetMean * meta.factor;
  const targetSdRaw = Math.max(0, targetSd * meta.factor);
  const existingVals = sessionRunIds.map((rid) => updatedResults[rid]?.[pid]?.raw ?? targetMeanRaw);
  const stats0 = calculateRawStats(existingVals);

  let nextRawVals: number[] = [];
  if (existingVals.length === 1 || targetSdRaw === 0) {
    nextRawVals = existingVals.map(() => Math.max(0, Math.round(targetMeanRaw)));
  } else if (stats0.sd <= 0.000001) {
    // Generate balanced alternating profile with exact target SD when current values are flat
    const zVals = existingVals.map((_, idx) => (idx % 2 === 0 ? 1 : -1));
    const zStats = calculateRawStats(zVals);
    nextRawVals = zVals.map((z) =>
      Math.max(0, Math.round(targetMeanRaw + ((z - zStats.mean) / (zStats.sd || 1)) * targetSdRaw))
    );
  } else {
    nextRawVals = existingVals.map((x) => {
      const z = (x - stats0.mean) / stats0.sd;
      return Math.max(0, Math.round(targetMeanRaw + z * targetSdRaw));
    });
  }

  sessionRunIds.forEach((rid, idx) => {
    if (!updatedResults[rid]) updatedResults[rid] = {};
    const existingFlag = updatedResults[rid][pid]?.flag || "1";
    updatedResults[rid][pid] = {
      raw: nextRawVals[idx],
      flag: existingFlag,
    };
  });

  const achieved = calculateRawStats(nextRawVals.map((r) => r / meta.factor));
  return {
    updatedSamples,
    updatedResults,
    achievedMean: achieved.mean,
    achievedSd: achieved.sd,
    achievedCv: achieved.cv,
    runsCount: sessionRunIds.length,
  };
}
