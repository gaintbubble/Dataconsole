import type {
  QcInstrument,
  QcLevel,
  QcLotConfig,
  QcRunEntry,
  QcRunStatistics,
  QcRunStatus,
  QcStoreData,
  WestgardRuleCode,
} from "./qcTypes";

export const WESTGARD_RULE_INFO: Record<
  WestgardRuleCode,
  { label: string; severity: "WARN" | "REJECT"; errorType: string; description: string }
> = {
  "1-2s": {
    label: "1₂s Warning",
    severity: "WARN",
    errorType: "Warning Flag",
    description: "One control measurement exceeds ±2 SD from target mean.",
  },
  "1-3s": {
    label: "1₃s Reject",
    severity: "REJECT",
    errorType: "Random Error",
    description: "One control measurement exceeds ±3 SD from target mean.",
  },
  "2-2s": {
    label: "2₂s Reject",
    severity: "REJECT",
    errorType: "Systematic Error",
    description: "Two consecutive control measurements exceed +2 SD or -2 SD on the same side.",
  },
  "R-4s": {
    label: "R₄s Reject",
    severity: "REJECT",
    errorType: "Random Error",
    description: "Difference between two levels in the same analytical run exceeds 4 SD.",
  },
  "4-1s": {
    label: "4₁s Reject",
    severity: "REJECT",
    errorType: "Systematic Error",
    description: "Four consecutive control measurements exceed +1 SD or -1 SD on the same side.",
  },
  "10x": {
    label: "10ₓ Reject",
    severity: "REJECT",
    errorType: "Systematic Shift",
    description: "Ten consecutive control measurements fall on the same side of the mean.",
  },
};

/**
 * Computes Z-score relative to lot target mean and SD.
 */
export function computeZScore(value: number, targetMean: number, targetSd: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(targetMean) || !Number.isFinite(targetSd) || targetSd <= 0) {
    return 0;
  }
  return Number(((value - targetMean) / targetSd).toFixed(3));
}

function compareRunsChronologically(a: QcRunEntry, b: QcRunEntry): number {
  const dtA = `${a.runDate}T${a.runTime || "00:00"}`;
  const dtB = `${b.runDate}T${b.runTime || "00:00"}`;
  if (dtA !== dtB) return dtA.localeCompare(dtB);
  return (a.createdAt || "").localeCompare(b.createdAt || "");
}

/**
 * Re-evaluates zScore, violatedRules, and westgardStatus across all runs in store
 * using clinical multi-rule Westgard logic per lot and across levels within a run date.
 */
export function recalculateStoreWestgardRules(
  runs: QcRunEntry[],
  lots: QcLotConfig[]
): QcRunEntry[] {
  const lotMap = new Map<string, QcLotConfig>();
  for (const l of lots) {
    lotMap.set(l.id, l);
  }

  // Clone and recompute Z-scores first
  const cloned: QcRunEntry[] = runs.map((r) => {
    const lot = lotMap.get(r.lotId);
    const zScore = lot ? computeZScore(r.value, lot.targetMean, lot.targetSd) : r.zScore;
    return {
      ...r,
      zScore,
      violatedRules: [],
      westgardStatus: "PASS",
    };
  });

  // 1. Group by lotId for within-level rules (1-2s, 1-3s, 2-2s, 4-1s, 10x)
  const byLot = new Map<string, QcRunEntry[]>();
  for (const r of cloned) {
    const list = byLot.get(r.lotId) || [];
    list.push(r);
    byLot.set(r.lotId, list);
  }

  for (const lotRuns of byLot.values()) {
    lotRuns.sort(compareRunsChronologically);

    for (let i = 0; i < lotRuns.length; i++) {
      const curr = lotRuns[i];
      const rules = new Set<WestgardRuleCode>();
      const z = curr.zScore;
      const absZ = Math.abs(z);

      // 1-3s: |z| > 3
      if (absZ > 3) {
        rules.add("1-3s");
      } else if (absZ > 2) {
        // 1-2s warning when outside ±2SD
        rules.add("1-2s");
      }

      // 2-2s: 2 consecutive same side exceeding 2SD
      if (i >= 1) {
        const prev = lotRuns[i - 1].zScore;
        if ((z > 2 && prev > 2) || (z < -2 && prev < -2)) {
          rules.add("2-2s");
        }
      }

      // 4-1s: 4 consecutive same side exceeding 1SD
      if (i >= 3) {
        const slice4 = lotRuns.slice(i - 3, i + 1).map((x) => x.zScore);
        if (slice4.every((v) => v > 1) || slice4.every((v) => v < -1)) {
          rules.add("4-1s");
        }
      }

      // 10x: 10 consecutive same side of mean
      if (i >= 9) {
        const slice10 = lotRuns.slice(i - 9, i + 1).map((x) => x.zScore);
        if (slice10.every((v) => v > 0) || slice10.every((v) => v < 0)) {
          rules.add("10x");
        }
      }

      curr.violatedRules = Array.from(rules);
    }
  }

  // 2. Across-level R-4s check: same instrument + parameter + runDate with spread > 4 SD
  const byRunGroup = new Map<string, QcRunEntry[]>();
  for (const r of cloned) {
    const key = `${r.instrumentId}||${r.parameterName.trim().toLowerCase()}||${r.runDate}`;
    const list = byRunGroup.get(key) || [];
    list.push(r);
    byRunGroup.set(key, list);
  }

  for (const group of byRunGroup.values()) {
    if (group.length < 2) continue;
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        const a = group[i];
        const b = group[j];
        if (a.level === b.level) continue;
        const spread = Math.abs(a.zScore - b.zScore);
        const oppositeOutliers =
          (a.zScore > 2 && b.zScore < -2) || (a.zScore < -2 && b.zScore > 2);
        if (spread > 4 || oppositeOutliers) {
          if (!a.violatedRules.includes("R-4s")) a.violatedRules.push("R-4s");
          if (!b.violatedRules.includes("R-4s")) b.violatedRules.push("R-4s");
        }
      }
    }
  }

  // 3. Determine final status (REJECT if any rejection rule present, else WARN if 1-2s present, else PASS)
  const ruleOrder: WestgardRuleCode[] = ["1-3s", "2-2s", "R-4s", "4-1s", "10x", "1-2s"];
  for (const r of cloned) {
    r.violatedRules.sort((a, b) => ruleOrder.indexOf(a) - ruleOrder.indexOf(b));
    const hasReject = r.violatedRules.some((code) => WESTGARD_RULE_INFO[code].severity === "REJECT");
    const status: QcRunStatus = hasReject
      ? "REJECT"
      : r.violatedRules.includes("1-2s")
      ? "WARN"
      : "PASS";
    r.westgardStatus = status;
  }

  return cloned.sort((a, b) => compareRunsChronologically(b, a));
}

/**
 * Calculates observed Mean, SD, CV%, and compliance breakdown for a list of runs.
 */
export function calculateRunStatistics(runs: QcRunEntry[]): QcRunStatistics {
  const n = runs.length;
  if (n === 0) {
    return {
      count: 0,
      observedMean: 0,
      observedSd: 0,
      observedCvPercent: 0,
      passCount: 0,
      warnCount: 0,
      rejectCount: 0,
      acceptRatePct: 100,
    };
  }

  let sum = 0;
  let passCount = 0;
  let warnCount = 0;
  let rejectCount = 0;

  for (const r of runs) {
    sum += r.value;
    if (r.westgardStatus === "PASS") passCount++;
    else if (r.westgardStatus === "WARN") warnCount++;
    else rejectCount++;
  }

  const mean = sum / n;
  const variance =
    n > 1
      ? runs.reduce((acc, r) => acc + Math.pow(r.value - mean, 2), 0) / (n - 1)
      : 0;
  const sd = Math.sqrt(variance);
  const cv = mean !== 0 ? (sd / Math.abs(mean)) * 100 : 0;

  return {
    count: n,
    observedMean: Number(mean.toFixed(2)),
    observedSd: Number(sd.toFixed(3)),
    observedCvPercent: Number(cv.toFixed(2)),
    passCount,
    warnCount,
    rejectCount,
    acceptRatePct: Number((((n - rejectCount) / n) * 100).toFixed(1)),
  };
}

/**
 * Creates a clinically realistic sample QC dataset so analyzers, lots, Levey-Jennings curves,
 * and Westgard rules are immediately demonstrable on initial load.
 */
export function createSeedQcStore(): QcStoreData {
  const nowIso = new Date().toISOString();

  const instruments: QcInstrument[] = [
    {
      id: "inst-biochem-xl640",
      name: "ERBA XL-640 Automated Chemistry",
      code: "XL-640",
      department: "Clinical Biochemistry",
      serviceGroup: "BIOCHEMISTRY",
      serialNo: "XL640-24118",
      enabled: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: "inst-haem-xn550",
      name: "Sysmex XN-550 Hematology Analyzer",
      code: "XN-550",
      department: "Haematology & Clinical Pathology",
      serviceGroup: "HAEMATOLOGY",
      serialNo: "XN550-09432",
      enabled: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: "inst-immuno-e411",
      name: "Roche Cobas e411 Immunoassay",
      code: "e411",
      department: "Hormones & Serology",
      serviceGroup: "BIOCHEMISTRY",
      serialNo: "COBAS-88210",
      enabled: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const lotDefs: Array<{
    id: string;
    instrumentId: string;
    parameterName: string;
    serviceGroup: string;
    unit: string;
    lotNumber: string;
    expiryDate: string;
    level: QcLevel;
    targetMean: number;
    targetSd: number;
    zSeries: number[];
  }> = [
    {
      id: "lot-glu-l1",
      instrumentId: "inst-biochem-xl640",
      parameterName: "Glucose (FBS/RBS)",
      serviceGroup: "BIOCHEMISTRY",
      unit: "mg/dL",
      lotNumber: "BIORAD-88101",
      expiryDate: "2027-06-30",
      level: "L1",
      targetMean: 92,
      targetSd: 2.8,
      zSeries: [-0.4, 0.2, 0.7, -0.8, 0.1, 1.1, -0.3, 0.5, 1.4, -0.6, 0.3, 2.3, -0.2, 0.4, -0.5],
    },
    {
      id: "lot-glu-l2",
      instrumentId: "inst-biochem-xl640",
      parameterName: "Glucose (FBS/RBS)",
      serviceGroup: "BIOCHEMISTRY",
      unit: "mg/dL",
      lotNumber: "BIORAD-88102",
      expiryDate: "2027-06-30",
      level: "L2",
      targetMean: 245,
      targetSd: 6.5,
      zSeries: [0.3, -0.5, 0.4, 0.8, -0.2, 0.6, -1.1, 0.2, 0.9, -0.4, 1.2, -2.2, 0.5, -0.3, 0.4],
    },
    {
      id: "lot-creat-l1",
      instrumentId: "inst-biochem-xl640",
      parameterName: "Creatinine",
      serviceGroup: "BIOCHEMISTRY",
      unit: "mg/dL",
      lotNumber: "BIORAD-88101",
      expiryDate: "2027-06-30",
      level: "L1",
      targetMean: 1.15,
      targetSd: 0.06,
      zSeries: [0.2, -0.3, 0.5, -0.1, 0.4, 1.3, 1.8, 2.2, 2.4, 0.1, -0.2, 0.4, -0.5, 0.3, -0.1],
    },
    {
      id: "lot-creat-l2",
      instrumentId: "inst-biochem-xl640",
      parameterName: "Creatinine",
      serviceGroup: "BIOCHEMISTRY",
      unit: "mg/dL",
      lotNumber: "BIORAD-88102",
      expiryDate: "2027-06-30",
      level: "L2",
      targetMean: 5.4,
      targetSd: 0.18,
      zSeries: [-0.2, 0.4, -0.6, 0.3, 0.1, -0.5, 0.7, -0.3, 0.2, 0.6, -0.4, 0.1, 3.25, -0.2, 0.3],
    },
    {
      id: "lot-hb-l1",
      instrumentId: "inst-haem-xn550",
      parameterName: "Hemoglobin (HB)",
      serviceGroup: "HAEMATOLOGY",
      unit: "g/dL",
      lotNumber: "XNCHECK-4510",
      expiryDate: "2027-03-31",
      level: "L1",
      targetMean: 6.4,
      targetSd: 0.18,
      zSeries: [-0.3, 0.1, 0.4, -0.6, 0.2, -0.1, 0.8, -0.4, 0.3, -0.2, 0.5, 0.1, -0.3, 0.6, -0.2],
    },
    {
      id: "lot-hb-l2",
      instrumentId: "inst-haem-xn550",
      parameterName: "Hemoglobin (HB)",
      serviceGroup: "HAEMATOLOGY",
      unit: "g/dL",
      lotNumber: "XNCHECK-4510",
      expiryDate: "2027-03-31",
      level: "L2",
      targetMean: 13.2,
      targetSd: 0.32,
      zSeries: [0.4, -0.2, 0.6, 0.1, -0.5, 0.3, -0.7, 0.2, -0.1, 0.5, -0.4, 0.8, -0.2, 0.1, 0.3],
    },
    {
      id: "lot-tsh-l1",
      instrumentId: "inst-immuno-e411",
      parameterName: "TSH",
      serviceGroup: "BIOCHEMISTRY",
      unit: "µIU/mL",
      lotNumber: "PRECICONTROL-912",
      expiryDate: "2027-08-15",
      level: "L1",
      targetMean: 1.45,
      targetSd: 0.08,
      zSeries: [0.2, 0.5, -0.4, 0.8, -0.2, 0.3, -0.6, 0.9, -0.1, 0.4, -0.3, 0.7, -0.5, 0.2, 0.1],
    },
  ];

  const lots: QcLotConfig[] = lotDefs.map((ld) => ({
    id: ld.id,
    instrumentId: ld.instrumentId,
    parameterName: ld.parameterName,
    serviceGroup: ld.serviceGroup,
    unit: ld.unit,
    lotNumber: ld.lotNumber,
    expiryDate: ld.expiryDate,
    level: ld.level,
    targetMean: ld.targetMean,
    targetSd: ld.targetSd,
    enabled: true,
    createdAt: nowIso,
    updatedAt: nowIso,
  }));

  const rawRuns: QcRunEntry[] = [];
  const baseDate = new Date();
  baseDate.setHours(8, 30, 0, 0);

  for (const ld of lotDefs) {
    ld.zSeries.forEach((zVal, idx) => {
      const daysAgo = ld.zSeries.length - 1 - idx;
      const runDt = new Date(baseDate.getTime() - daysAgo * 86400000);
      const y = runDt.getFullYear();
      const m = String(runDt.getMonth() + 1).padStart(2, "0");
      const d = String(runDt.getDate()).padStart(2, "0");
      const dateStr = `${y}-${m}-${d}`;
      const decimals = ld.targetSd < 0.2 ? 2 : 1;
      const computedValue = Number((ld.targetMean + zVal * ld.targetSd).toFixed(decimals));

      rawRuns.push({
        id: `run-${ld.id}-${dateStr}`,
        lotId: ld.id,
        instrumentId: ld.instrumentId,
        parameterName: ld.parameterName,
        level: ld.level,
        runDate: dateStr,
        runTime: "08:30",
        value: computedValue,
        zScore: zVal,
        westgardStatus: "PASS",
        violatedRules: [],
        operatorName: "Lab Technician",
        createdAt: runDt.toISOString(),
        updatedAt: runDt.toISOString(),
      });
    });
  }

  const runs = recalculateStoreWestgardRules(rawRuns, lots);

  return {
    version: "1.0.0",
    updatedAt: nowIso,
    instruments,
    lots,
    runs,
  };
}
