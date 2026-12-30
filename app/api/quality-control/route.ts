import { NextResponse } from "next/server";
import { getStoredQcData, saveStoredQcData } from "@/app/quality-control/qcStore";
import { computeZScore, createSeedQcStore } from "@/app/quality-control/qcEngine";
import {
  detectQcLevelFromLotNumber,
  extractAnalyzerSerialNo,
  matchMasterInstrument,
} from "@/app/quality-control/qcEditorUtils";
import type {
  QcDashboardSummary,
  QcInstrument,
  QcLevel,
  QcLotConfig,
  QcRunEntry,
  WestgardRuleCode,
} from "@/app/quality-control/qcTypes";

export const dynamic = "force-dynamic";

function buildSummary(
  instruments: QcInstrument[],
  lots: QcLotConfig[],
  runs: QcRunEntry[]
): QcDashboardSummary {
  const ruleBreakdown: Record<WestgardRuleCode, number> = {
    "1-2s": 0,
    "1-3s": 0,
    "2-2s": 0,
    "R-4s": 0,
    "4-1s": 0,
    "10x": 0,
  };

  let passRuns = 0;
  let warnRuns = 0;
  let rejectRuns = 0;
  let unreviewedAlerts = 0;

  for (const r of runs) {
    if (r.westgardStatus === "PASS") passRuns++;
    else if (r.westgardStatus === "WARN") warnRuns++;
    else rejectRuns++;

    if (r.westgardStatus !== "PASS" && !(r.reviewedBy && r.reviewedBy.trim())) {
      unreviewedAlerts++;
    }

    for (const rule of r.violatedRules || []) {
      if (rule in ruleBreakdown) {
        ruleBreakdown[rule]++;
      }
    }
  }

  const today = new Date();
  const threshold = new Date(today.getTime() + 30 * 86400000).toISOString().slice(0, 10);
  const expiringSoonLots = lots.filter(
    (l) => l.enabled && l.expiryDate && l.expiryDate <= threshold
  ).length;

  const complianceRatePct =
    runs.length > 0 ? Number((((runs.length - rejectRuns) / runs.length) * 100).toFixed(1)) : 100;

  return {
    totalInstruments: instruments.length,
    activeInstruments: instruments.filter((i) => i.enabled).length,
    totalLots: lots.length,
    activeLots: lots.filter((l) => l.enabled).length,
    expiringSoonLots,
    totalRuns: runs.length,
    passRuns,
    warnRuns,
    rejectRuns,
    unreviewedAlerts,
    complianceRatePct,
    ruleBreakdown,
  };
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const instrumentId = (searchParams.get("instrumentId") || "").trim();
    const parameter = (searchParams.get("parameter") || "").trim().toLowerCase();
    const level = (searchParams.get("level") || "").trim().toUpperCase();
    const status = (searchParams.get("status") || "").trim().toUpperCase();
    const from = (searchParams.get("from") || "").trim();
    const to = (searchParams.get("to") || "").trim();

    const store = await getStoredQcData();
    const summary = buildSummary(store.instruments, store.lots, store.runs);

    let filteredRuns = store.runs;
    if (instrumentId && instrumentId !== "all") {
      filteredRuns = filteredRuns.filter((r) => r.instrumentId === instrumentId);
    }
    if (parameter && parameter !== "all") {
      filteredRuns = filteredRuns.filter(
        (r) => r.parameterName.trim().toLowerCase() === parameter
      );
    }
    if (level && level !== "ALL") {
      filteredRuns = filteredRuns.filter((r) => r.level === level);
    }
    if (status && status !== "ALL") {
      if (status === "ALERT") {
        filteredRuns = filteredRuns.filter((r) => r.westgardStatus !== "PASS");
      } else {
        filteredRuns = filteredRuns.filter((r) => r.westgardStatus === status);
      }
    }
    if (from) {
      filteredRuns = filteredRuns.filter((r) => r.runDate >= from);
    }
    if (to) {
      filteredRuns = filteredRuns.filter((r) => r.runDate <= to);
    }

    return NextResponse.json({
      success: true,
      updatedAt: store.updatedAt,
      summary,
      instruments: store.instruments,
      lots: store.lots,
      runs: filteredRuns,
      parameterMasters: store.parameterMasters || [],
      serviceGroups: store.serviceGroups || [],
      allRunsCount: store.runs.length,
    });
  } catch (err) {
    console.error("GET /api/quality-control error:", err);
    return NextResponse.json({ error: "Failed to load Quality Control data." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const action = String(body?.action || "");
    const store = await getStoredQcData();
    const nowIso = new Date().toISOString();

    if (action === "add_runs_batch" || action === "add_run") {
      const items: Array<{
        lotId: string;
        runDate: string;
        runTime?: string;
        value: number;
        operatorName?: string;
        comment?: string;
      }> = Array.isArray(body.entries) ? body.entries : [body];

      if (items.length === 0) {
        return NextResponse.json({ error: "At least one QC measurement is required." }, { status: 400 });
      }

      const lotMap = new Map(store.lots.map((l) => [l.id, l]));
      const addedRuns: QcRunEntry[] = [];

      for (const item of items) {
        const lot = lotMap.get(String(item.lotId || ""));
        if (!lot) {
          return NextResponse.json({ error: `QC Lot not found (${item.lotId || "missing"}).` }, { status: 404 });
        }
        const numVal = Number(item.value);
        if (!Number.isFinite(numVal)) {
          return NextResponse.json({ error: "Numeric measurement value is required." }, { status: 400 });
        }
        const runDate = String(item.runDate || nowIso.slice(0, 10)).trim();
        const runTime = String(item.runTime || "08:30").trim();
        const newRun: QcRunEntry = {
          id: `run-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          lotId: lot.id,
          instrumentId: lot.instrumentId,
          parameterName: lot.parameterName,
          level: lot.level,
          runDate,
          runTime,
          value: numVal,
          zScore: computeZScore(numVal, lot.targetMean, lot.targetSd),
          westgardStatus: "PASS",
          violatedRules: [],
          operatorName: item.operatorName ? String(item.operatorName).trim() : "Admin User",
          comment: item.comment ? String(item.comment).trim() : "",
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        store.runs.push(newRun);
        addedRuns.push(newRun);
      }

      const saved = await saveStoredQcData(store);
      const addedIds = new Set(addedRuns.map((r) => r.id));
      const evaluated = saved.runs.filter((r) => addedIds.has(r.id));

      return NextResponse.json({
        success: true,
        message: `Logged ${addedRuns.length} QC run(s).`,
        addedRuns: evaluated,
        summary: buildSummary(saved.instruments, saved.lots, saved.runs),
      });
    }

    if (action === "update_run") {
      const { id, value, runDate, runTime, operatorName, comment, correctiveAction } = body;
      const idx = store.runs.findIndex((r) => r.id === id);
      if (idx === -1) {
        return NextResponse.json({ error: "QC run not found." }, { status: 404 });
      }
      if (value !== undefined) {
        const numVal = Number(value);
        if (!Number.isFinite(numVal)) {
          return NextResponse.json({ error: "Valid numeric value required." }, { status: 400 });
        }
        store.runs[idx].value = numVal;
      }
      if (runDate) store.runs[idx].runDate = String(runDate).trim();
      if (runTime) store.runs[idx].runTime = String(runTime).trim();
      if (operatorName !== undefined) store.runs[idx].operatorName = String(operatorName).trim();
      if (comment !== undefined) store.runs[idx].comment = String(comment).trim();
      if (correctiveAction !== undefined) {
        store.runs[idx].correctiveAction = String(correctiveAction).trim();
      }
      store.runs[idx].updatedAt = nowIso;

      const saved = await saveStoredQcData(store);
      return NextResponse.json({
        success: true,
        message: "Updated QC run.",
        run: saved.runs.find((r) => r.id === id),
        summary: buildSummary(saved.instruments, saved.lots, saved.runs),
      });
    }

    if (action === "review_violation") {
      const { id, correctiveAction, reviewedBy } = body;
      const idx = store.runs.findIndex((r) => r.id === id);
      if (idx === -1) {
        return NextResponse.json({ error: "QC run not found." }, { status: 404 });
      }
      store.runs[idx].correctiveAction = String(correctiveAction || "").trim();
      store.runs[idx].reviewedBy = String(reviewedBy || "QC Supervisor").trim();
      store.runs[idx].reviewedAt = nowIso;
      store.runs[idx].updatedAt = nowIso;

      const saved = await saveStoredQcData(store);
      return NextResponse.json({
        success: true,
        message: "Logged CAPA / Corrective Action sign-off.",
        run: saved.runs.find((r) => r.id === id),
        summary: buildSummary(saved.instruments, saved.lots, saved.runs),
      });
    }

    if (action === "delete_run") {
      const { id } = body;
      const before = store.runs.length;
      store.runs = store.runs.filter((r) => r.id !== id);
      if (store.runs.length === before) {
        return NextResponse.json({ error: "QC run not found." }, { status: 404 });
      }
      const saved = await saveStoredQcData(store);
      return NextResponse.json({
        success: true,
        message: "Deleted QC run.",
        summary: buildSummary(saved.instruments, saved.lots, saved.runs),
      });
    }

    if (action === "delete_runs_bulk") {
      const ids: string[] = Array.isArray(body.ids)
        ? body.ids.map((x: unknown) => String(x)).filter(Boolean)
        : [];
      if (ids.length === 0) {
        return NextResponse.json({ error: "No QC run IDs provided." }, { status: 400 });
      }
      const idSet = new Set(ids);
      const before = store.runs.length;
      store.runs = store.runs.filter((r) => !idSet.has(r.id));
      const deletedCount = before - store.runs.length;
      if (deletedCount === 0) {
        return NextResponse.json({ error: "No matching QC runs found." }, { status: 404 });
      }
      const saved = await saveStoredQcData(store);
      return NextResponse.json({
        success: true,
        deletedCount,
        message: `Deleted ${deletedCount} QC run(s).`,
        summary: buildSummary(saved.instruments, saved.lots, saved.runs),
      });
    }

    if (action === "save_instrument") {
      const { id, name, code, manufacturer, department, serviceGroup, serialNo, enabled } = body;
      if (!name || !String(name).trim() || !code || !String(code).trim()) {
        return NextResponse.json({ error: "Instrument name and code are required." }, { status: 400 });
      }
      const cleanCode = String(code).trim();
      const cleanSerial = String(serialNo || "").trim() || extractAnalyzerSerialNo(cleanCode);
      const mfgClean = String(manufacturer || "SYSMEX").trim().toUpperCase();

      if (cleanSerial) {
        const dupSerial = store.instruments.find(
          (i) =>
            i.id !== id &&
            (i.serialNo || "").trim().toLowerCase() === cleanSerial.toLowerCase()
        );
        if (dupSerial) {
          return NextResponse.json(
            {
              error: `Serial No "${cleanSerial}" is already assigned to "${dupSerial.name}".`,
            },
            { status: 409 }
          );
        }
      }

      if (id) {
        const idx = store.instruments.findIndex((i) => i.id === id);
        if (idx === -1) {
          return NextResponse.json({ error: "Instrument not found." }, { status: 404 });
        }
        const nextGroup = String(serviceGroup || "HAEMATOLOGY").trim().toUpperCase();
        store.instruments[idx] = {
          ...store.instruments[idx],
          name: String(name).trim(),
          code: cleanCode,
          manufacturer: mfgClean,
          department: String(department || "Haematology").trim(),
          serviceGroup: nextGroup,
          serialNo: cleanSerial,
          enabled: enabled !== false,
          updatedAt: nowIso,
        };
        store.lots.forEach((l) => {
          if (l.instrumentId === id) {
            l.serviceGroup = nextGroup;
          }
        });
      } else {
        store.instruments.push({
          id: `inst-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: String(name).trim(),
          code: cleanCode,
          manufacturer: mfgClean,
          department: String(department || "Haematology").trim(),
          serviceGroup: String(serviceGroup || "HAEMATOLOGY").trim().toUpperCase(),
          serialNo: cleanSerial,
          enabled: enabled !== false,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }
      const saved = await saveStoredQcData(store);
      return NextResponse.json({
        success: true,
        message: id ? "Updated instrument." : "Added instrument.",
        instruments: saved.instruments,
      });
    }

    if (action === "delete_instrument") {
      const { id } = body;
      const before = store.instruments.length;
      store.instruments = store.instruments.filter((i) => i.id !== id);
      if (store.instruments.length === before) {
        return NextResponse.json({ error: "Instrument not found." }, { status: 404 });
      }
      const removedLotIds = new Set(store.lots.filter((l) => l.instrumentId === id).map((l) => l.id));
      store.lots = store.lots.filter((l) => l.instrumentId !== id);
      store.runs = store.runs.filter((r) => r.instrumentId !== id && !removedLotIds.has(r.lotId));
      await saveStoredQcData(store);
      return NextResponse.json({ success: true, message: "Deleted analyzer and linked lots." });
    }

    if (action === "save_lot") {
      const {
        id,
        instrumentId,
        parameterName,
        serviceGroup,
        unit,
        lotNumber,
        expiryDate,
        level,
        targetMean,
        targetSd,
        enabled,
      } = body;

      const meanNum = Number(targetMean);
      const sdNum = Number(targetSd);
      if (!instrumentId || !parameterName || !String(parameterName).trim() || !lotNumber) {
        return NextResponse.json(
          { error: "Instrument, parameter name, and lot number are required." },
          { status: 400 }
        );
      }
      if (!Number.isFinite(meanNum) || !Number.isFinite(sdNum) || sdNum <= 0) {
        return NextResponse.json(
          { error: "Target Mean must be numeric and Target SD must be greater than 0." },
          { status: 400 }
        );
      }

      const validLevel: QcLevel = level === "L2" || level === "L3" ? level : "L1";

      if (id) {
        const idx = store.lots.findIndex((l) => l.id === id);
        if (idx === -1) {
          return NextResponse.json({ error: "QC Lot not found." }, { status: 404 });
        }
        store.lots[idx] = {
          ...store.lots[idx],
          instrumentId: String(instrumentId),
          parameterName: String(parameterName).trim(),
          serviceGroup: String(serviceGroup || "BIOCHEMISTRY").trim(),
          unit: String(unit || "mg/dL").trim(),
          lotNumber: String(lotNumber).trim(),
          expiryDate: String(expiryDate || "").trim(),
          level: validLevel,
          targetMean: meanNum,
          targetSd: sdNum,
          enabled: enabled !== false,
          updatedAt: nowIso,
        };
        // Keep parameterName synced on runs linked to this lot
        store.runs.forEach((r) => {
          if (r.lotId === id) {
            r.instrumentId = store.lots[idx].instrumentId;
            r.parameterName = store.lots[idx].parameterName;
            r.level = validLevel;
          }
        });
      } else {
        store.lots.push({
          id: `lot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          instrumentId: String(instrumentId),
          parameterName: String(parameterName).trim(),
          serviceGroup: String(serviceGroup || "BIOCHEMISTRY").trim(),
          unit: String(unit || "mg/dL").trim(),
          lotNumber: String(lotNumber).trim(),
          expiryDate: String(expiryDate || "").trim(),
          level: validLevel,
          targetMean: meanNum,
          targetSd: sdNum,
          enabled: enabled !== false,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }
      const saved = await saveStoredQcData(store);
      return NextResponse.json({
        success: true,
        message: id ? "Updated QC lot configuration." : "Added QC lot configuration.",
        lots: saved.lots,
      });
    }

    if (action === "delete_lot") {
      const { id } = body;
      const before = store.lots.length;
      store.lots = store.lots.filter((l) => l.id !== id);
      if (store.lots.length === before) {
        return NextResponse.json({ error: "QC lot not found." }, { status: 404 });
      }
      store.runs = store.runs.filter((r) => r.lotId !== id);
      await saveStoredQcData(store);
      return NextResponse.json({ success: true, message: "Deleted QC lot and its run history." });
    }

    if (action === "seed_sample_data") {
      const seeded = await saveStoredQcData(createSeedQcStore());
      return NextResponse.json({
        success: true,
        message: `Loaded sample QC dataset (${seeded.instruments.length} analyzers, ${seeded.lots.length} lots, ${seeded.runs.length} runs).`,
      });
    }

    if (action === "clear_runs") {
      store.runs = [];
      await saveStoredQcData(store);
      return NextResponse.json({
        success: true,
        message: "Cleared all QC run measurements (analyzers and lots kept).",
      });
    }

    if (action === "import_qcf_runs") {
      const groups: Array<{
        instrumentCode?: string;
        instrumentName?: string;
        manufacturer?: string;
        department?: string;
        serviceGroup?: string;
        lotNumber?: string;
        expiryDate?: string;
        parameterName?: string;
        unit?: string;
        level?: QcLevel;
        targetMean?: number;
        targetSd?: number;
        operatorName?: string;
        runs?: Array<{
          runDate: string;
          runTime?: string;
          value: number;
          comment?: string;
        }>;
      }> = Array.isArray(body.groups) ? body.groups : [];

      if (groups.length === 0) {
        return NextResponse.json({ error: "No QC groups provided for import." }, { status: 400 });
      }

      let createdInstrumentsCount = 0;
      let createdLotsCount = 0;
      let addedRunsCount = 0;
      let skippedDuplicatesCount = 0;
      let firstInstrumentId = "";
      let firstParameterName = "";

      for (const group of groups) {
        const rawCode = String(group.instrumentCode || "SYSMEX-QC").trim();
        let instrument = matchMasterInstrument(rawCode, store.instruments);

        if (!instrument) {
          instrument = {
            id: `inst-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: String(group.instrumentName || rawCode).trim(),
            code: rawCode,
            manufacturer: String(group.manufacturer || "SYSMEX").trim().toUpperCase(),
            department: String(group.department || "Haematology").trim(),
            serviceGroup: String(group.serviceGroup || "HAEMATOLOGY").trim(),
            serialNo: extractAnalyzerSerialNo(rawCode) || rawCode,
            enabled: true,
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          store.instruments.push(instrument);
          createdInstrumentsCount++;
        }

        const paramName = String(group.parameterName || "").trim();
        const lotNumber = String(group.lotNumber || "QCF-LOT").trim();
        const level: QcLevel =
          group.level === "L1" || group.level === "L2" || group.level === "L3"
            ? group.level
            : detectQcLevelFromLotNumber(lotNumber, "L1");
        if (!paramName) continue;

        if (!firstInstrumentId) firstInstrumentId = instrument.id;
        if (!firstParameterName) firstParameterName = paramName;

        const targetMean = Number(group.targetMean);
        const targetSd = Number(group.targetSd);
        const safeMean = Number.isFinite(targetMean) && targetMean > 0 ? targetMean : 1;
        const safeSd = Number.isFinite(targetSd) && targetSd > 0 ? targetSd : Math.max(safeMean * 0.02, 0.01);
        const expiryClean = String(group.expiryDate || "").trim().slice(0, 10);
        const operatorClean = String(group.operatorName || "QC File Uploader").trim();

        let lot = store.lots.find(
          (l) =>
            l.instrumentId === instrument!.id &&
            l.lotNumber.trim().toLowerCase() === lotNumber.toLowerCase() &&
            l.parameterName.trim().toLowerCase() === paramName.toLowerCase() &&
            l.level === level &&
            (!expiryClean || !l.expiryDate || l.expiryDate.slice(0, 10) === expiryClean)
        );

        if (!lot) {
          const nextYear = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);
          lot = {
            id: `lot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            instrumentId: instrument.id,
            parameterName: paramName,
            serviceGroup: String(group.serviceGroup || "HAEMATOLOGY").trim(),
            unit: String(group.unit || "").trim() || "idx",
            lotNumber,
            expiryDate: /^\d{4}-\d{2}-\d{2}$/.test(expiryClean) ? expiryClean : nextYear,
            level,
            targetMean: Number(safeMean.toFixed(3)),
            targetSd: Number(safeSd.toFixed(4)),
            enabled: true,
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          store.lots.push(lot);
          createdLotsCount++;
        }

        const existingKeys = new Set(
          store.runs
            .filter((r) => r.lotId === lot!.id)
            .map((r) => `${r.runDate}|${r.runTime}|${r.value}`)
        );

        for (const r of group.runs || []) {
          const val = Number(r.value);
          if (!Number.isFinite(val)) continue;
          const runDate = String(r.runDate || nowIso.slice(0, 10)).trim();
          const runTime = String(r.runTime || "08:00").trim();
          const dedupeKey = `${runDate}|${runTime}|${val}`;
          if (existingKeys.has(dedupeKey)) {
            skippedDuplicatesCount++;
            continue;
          }
          existingKeys.add(dedupeKey);

          store.runs.push({
            id: `run-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            lotId: lot.id,
            instrumentId: instrument.id,
            parameterName: lot.parameterName,
            level: lot.level,
            runDate,
            runTime,
            value: val,
            zScore: computeZScore(val, lot.targetMean, lot.targetSd),
            westgardStatus: "PASS",
            violatedRules: [],
            operatorName: operatorClean,
            comment: r.comment ? String(r.comment).trim() : "",
            createdAt: nowIso,
            updatedAt: nowIso,
          });
          addedRunsCount++;
        }
      }

      const saved = await saveStoredQcData(store);
      return NextResponse.json({
        success: true,
        addedRunsCount,
        skippedDuplicatesCount,
        createdInstrumentsCount,
        createdLotsCount,
        firstInstrumentId,
        firstParameterName,
        message: `Imported ${addedRunsCount} QC run(s) (${skippedDuplicatesCount} duplicate(s) skipped).`,
        summary: buildSummary(saved.instruments, saved.lots, saved.runs),
      });
    }

    if (action === "save_parameter_master") {
      const {
        id,
        parameterName,
        serviceGroup,
        method,
        unit,
        decimals,
        displayOrder,
        cvMin,
        cvMax,
        sdLimit,
        targetMean,
        targetSd,
        targetCv,
        showInSummary,
        instrumentCode,
      } = body;

      const cleanParam = String(parameterName || "").trim();
      if (!cleanParam) {
        return NextResponse.json({ error: "Parameter name is required." }, { status: 400 });
      }

      const list = Array.isArray(store.parameterMasters) ? [...store.parameterMasters] : [];
      const cvMinNum = Number.isFinite(Number(cvMin)) ? Number(cvMin) : 1.0;
      const cvMaxNum = Number.isFinite(Number(cvMax)) ? Number(cvMax) : Math.max(cvMinNum, 1.5);
      const sdLimitNum =
        Number.isFinite(Number(sdLimit)) && Number(sdLimit) > 0 ? Number(sdLimit) : 2.0;
      const decNum = Number.isFinite(Number(decimals)) ? Math.max(0, Math.min(4, Number(decimals))) : 2;
      const orderNum = Number.isFinite(Number(displayOrder)) ? Number(displayOrder) : list.length + 1;
      const targetMeanNum =
        targetMean !== undefined && targetMean !== "" && Number.isFinite(Number(targetMean))
          ? Number(targetMean)
          : undefined;
      const targetSdNum =
        targetSd !== undefined && targetSd !== "" && Number.isFinite(Number(targetSd))
          ? Number(targetSd)
          : undefined;
      const targetCvNum =
        targetCv !== undefined && targetCv !== "" && Number.isFinite(Number(targetCv))
          ? Number(targetCv)
          : Number(((cvMinNum + cvMaxNum) / 2).toFixed(2));
      const scope = String(instrumentCode || "*").trim() || "*";

      const idx = id
        ? list.findIndex((p) => p.id === id)
        : list.findIndex(
            (p) =>
              p.parameterName.trim().toLowerCase() === cleanParam.toLowerCase() &&
              (p.instrumentCode || "*").trim().toLowerCase() === scope.toLowerCase()
          );

      const entry = {
        id: idx >= 0 ? list[idx].id : `pm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        parameterName: cleanParam,
        serviceGroup: String(serviceGroup || "").trim().toUpperCase(),
        method: String(method || "—").trim(),
        unit: String(unit || "").trim(),
        decimals: decNum,
        displayOrder: orderNum,
        cvMin: cvMinNum,
        cvMax: cvMaxNum,
        sdLimit: sdLimitNum,
        targetMean: targetMeanNum,
        targetSd: targetSdNum,
        targetCv: targetCvNum,
        showInSummary: showInSummary !== false,
        instrumentCode: scope,
        updatedAt: nowIso,
      };

      if (idx >= 0) {
        list[idx] = entry;
      } else {
        list.push(entry);
      }

      store.parameterMasters = list;
      const saved = await saveStoredQcData(store);
      return NextResponse.json({
        success: true,
        message: idx >= 0 ? `Updated parameter master "${cleanParam}".` : `Added parameter "${cleanParam}".`,
        parameterMasters: saved.parameterMasters || [],
      });
    }

    if (action === "save_parameter_masters_bulk") {
      const items = Array.isArray(body.items) ? body.items : [];
      const replaceExisting = Boolean(body.replaceExisting);
      const list = replaceExisting
        ? []
        : Array.isArray(store.parameterMasters)
          ? [...store.parameterMasters]
          : [];

      let added = 0;
      let updated = 0;
      for (const rawItem of items) {
        const cleanParam = String(rawItem?.parameterName || "").trim();
        if (!cleanParam) continue;
        const scope = String(rawItem?.instrumentCode || "*").trim() || "*";
        const idx = list.findIndex((p) =>
          rawItem?.id
            ? p.id === rawItem.id
            : p.parameterName.trim().toLowerCase() === cleanParam.toLowerCase() &&
              (p.instrumentCode || "*").trim().toLowerCase() === scope.toLowerCase()
        );

        const cvMinNum = Number.isFinite(Number(rawItem?.cvMin)) ? Number(rawItem.cvMin) : 1.0;
        const cvMaxNum = Number.isFinite(Number(rawItem?.cvMax))
          ? Number(rawItem.cvMax)
          : Math.max(cvMinNum, 1.5);
        const sdLimitNum =
          Number.isFinite(Number(rawItem?.sdLimit)) && Number(rawItem.sdLimit) > 0
            ? Number(rawItem.sdLimit)
            : 2.0;

        const nextItem = {
          id:
            idx >= 0
              ? list[idx].id
              : `pm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          parameterName: cleanParam,
          serviceGroup:
            rawItem?.serviceGroup !== undefined
              ? String(rawItem.serviceGroup).trim().toUpperCase()
              : idx >= 0
                ? list[idx].serviceGroup || ""
                : "",
          method: String(rawItem?.method || "FLOW CYTOMETRY SEMICONDUCTOR LASER").trim(),
          unit: String(rawItem?.unit || "").trim(),
          decimals: Number.isFinite(Number(rawItem?.decimals)) ? Number(rawItem.decimals) : 2,
          displayOrder: Number.isFinite(Number(rawItem?.displayOrder))
            ? Number(rawItem.displayOrder)
            : list.length + 1,
          cvMin: cvMinNum,
          cvMax: cvMaxNum,
          sdLimit: sdLimitNum,
          targetMean:
            rawItem?.targetMean !== undefined &&
            rawItem?.targetMean !== "" &&
            Number.isFinite(Number(rawItem.targetMean))
              ? Number(rawItem.targetMean)
              : undefined,
          targetSd:
            rawItem?.targetSd !== undefined &&
            rawItem?.targetSd !== "" &&
            Number.isFinite(Number(rawItem.targetSd))
              ? Number(rawItem.targetSd)
              : undefined,
          targetCv:
            rawItem?.targetCv !== undefined &&
            rawItem?.targetCv !== "" &&
            Number.isFinite(Number(rawItem.targetCv))
              ? Number(rawItem.targetCv)
              : Number(((cvMinNum + cvMaxNum) / 2).toFixed(2)),
          showInSummary: rawItem?.showInSummary !== false,
          instrumentCode: scope,
          updatedAt: nowIso,
        };

        if (idx >= 0) {
          list[idx] = nextItem;
          updated++;
        } else {
          list.push(nextItem);
          added++;
        }
      }

      store.parameterMasters = list;
      const saved = await saveStoredQcData(store);
      return NextResponse.json({
        success: true,
        message: `Saved parameter masters (${added} added, ${updated} updated).`,
        parameterMasters: saved.parameterMasters || [],
      });
    }

    if (action === "delete_parameter_master") {
      const { id } = body;
      const list = Array.isArray(store.parameterMasters) ? store.parameterMasters : [];
      const filtered = list.filter((p) => p.id !== id);
      if (filtered.length === list.length) {
        return NextResponse.json({ error: "Parameter master not found." }, { status: 404 });
      }
      store.parameterMasters = filtered;
      const saved = await saveStoredQcData(store);
      return NextResponse.json({
        success: true,
        message: "Deleted parameter master.",
        parameterMasters: saved.parameterMasters || [],
      });
    }

    if (action === "delete_parameter_masters_bulk") {
      const ids = Array.isArray(body.ids) ? body.ids.map((x: unknown) => String(x)) : [];
      if (ids.length === 0) {
        return NextResponse.json({ error: "No parameter IDs selected." }, { status: 400 });
      }
      const idSet = new Set(ids);
      const list = Array.isArray(store.parameterMasters) ? store.parameterMasters : [];
      const filtered = list.filter((p) => !idSet.has(p.id));
      const deletedCount = list.length - filtered.length;
      store.parameterMasters = filtered;
      const saved = await saveStoredQcData(store);
      return NextResponse.json({
        success: true,
        message: `Deleted ${deletedCount} selected parameter(s).`,
        parameterMasters: saved.parameterMasters || [],
      });
    }

    if (action === "save_service_group") {
      const { id, name, code, description, enabled } = body;
      const cleanName = String(name || "").trim().toUpperCase();
      if (!cleanName) {
        return NextResponse.json({ error: "Service group name is required." }, { status: 400 });
      }
      const list = Array.isArray(store.serviceGroups) ? [...store.serviceGroups] : [];
      const duplicate = list.find(
        (g) => g.name.trim().toUpperCase() === cleanName && g.id !== id
      );
      if (duplicate) {
        return NextResponse.json(
          { error: `Service group "${cleanName}" already exists.` },
          { status: 409 }
        );
      }

      const cleanCode = String(code || "").trim().toUpperCase();
      const cleanDesc = String(description || "").trim();
      const isEnabled = enabled !== false;

      if (id) {
        const idx = list.findIndex((g) => g.id === id);
        if (idx === -1) {
          return NextResponse.json({ error: "Service group not found." }, { status: 404 });
        }
        const prevName = list[idx].name;
        list[idx] = {
          ...list[idx],
          name: cleanName,
          code: cleanCode,
          description: cleanDesc,
          enabled: isEnabled,
          updatedAt: nowIso,
        };
        if (prevName.trim().toUpperCase() !== cleanName) {
          store.instruments.forEach((inst) => {
            if (inst.serviceGroup.trim().toUpperCase() === prevName.trim().toUpperCase()) {
              inst.serviceGroup = cleanName;
            }
          });
          store.lots.forEach((lot) => {
            if (lot.serviceGroup.trim().toUpperCase() === prevName.trim().toUpperCase()) {
              lot.serviceGroup = cleanName;
            }
          });
          (store.parameterMasters || []).forEach((pm) => {
            if ((pm.serviceGroup || "").trim().toUpperCase() === prevName.trim().toUpperCase()) {
              pm.serviceGroup = cleanName;
            }
          });
        }
      } else {
        list.push({
          id: `sg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: cleanName,
          code: cleanCode,
          description: cleanDesc,
          enabled: isEnabled,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }

      store.serviceGroups = list;
      const saved = await saveStoredQcData(store);
      return NextResponse.json({
        success: true,
        message: id
          ? `Updated service group "${cleanName}".`
          : `Added service group "${cleanName}".`,
        serviceGroups: saved.serviceGroups || [],
      });
    }

    if (action === "save_service_groups_bulk") {
      const items = Array.isArray(body.items) ? body.items : [];
      const list = Array.isArray(store.serviceGroups) ? [...store.serviceGroups] : [];
      let added = 0;
      let updated = 0;

      for (const rawItem of items) {
        const cleanName = String(rawItem?.name || "").trim().toUpperCase();
        if (!cleanName) continue;
        const idx = list.findIndex((g) =>
          rawItem?.id
            ? g.id === rawItem.id
            : g.name.trim().toUpperCase() === cleanName
        );
        if (idx >= 0) {
          list[idx] = {
            ...list[idx],
            name: cleanName,
            code:
              rawItem?.code !== undefined
                ? String(rawItem.code).trim().toUpperCase()
                : list[idx].code,
            description:
              rawItem?.description !== undefined
                ? String(rawItem.description).trim()
                : list[idx].description,
            enabled: rawItem?.enabled !== undefined ? Boolean(rawItem.enabled) : list[idx].enabled,
            updatedAt: nowIso,
          };
          updated++;
        } else {
          list.push({
            id: `sg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}-${added}`,
            name: cleanName,
            code: String(rawItem?.code || "").trim().toUpperCase(),
            description: String(rawItem?.description || "").trim(),
            enabled: rawItem?.enabled !== false,
            createdAt: nowIso,
            updatedAt: nowIso,
          });
          added++;
        }
      }

      store.serviceGroups = list;
      const saved = await saveStoredQcData(store);
      return NextResponse.json({
        success: true,
        message: `Saved service groups (${added} added, ${updated} updated).`,
        serviceGroups: saved.serviceGroups || [],
      });
    }

    if (action === "delete_service_group") {
      const { id } = body;
      const list = Array.isArray(store.serviceGroups) ? store.serviceGroups : [];
      const filtered = list.filter((g) => g.id !== id);
      if (filtered.length === list.length) {
        return NextResponse.json({ error: "Service group not found." }, { status: 404 });
      }
      store.serviceGroups = filtered;
      const saved = await saveStoredQcData(store);
      return NextResponse.json({
        success: true,
        message: "Deleted service group.",
        serviceGroups: saved.serviceGroups || [],
      });
    }

    if (action === "delete_service_groups_bulk") {
      const ids = Array.isArray(body.ids) ? body.ids.map((x: unknown) => String(x)) : [];
      if (ids.length === 0) {
        return NextResponse.json({ error: "No service group IDs selected." }, { status: 400 });
      }
      const idSet = new Set(ids);
      const list = Array.isArray(store.serviceGroups) ? store.serviceGroups : [];
      const filtered = list.filter((g) => !idSet.has(g.id));
      const deletedCount = list.length - filtered.length;
      store.serviceGroups = filtered;
      const saved = await saveStoredQcData(store);
      return NextResponse.json({
        success: true,
        message: `Deleted ${deletedCount} selected service group(s).`,
        serviceGroups: saved.serviceGroups || [],
      });
    }

    return NextResponse.json({ error: `Unknown action "${action}"` }, { status: 400 });
  } catch (err) {
    console.error("POST /api/quality-control error:", err);
    return NextResponse.json({ error: "Failed to process Quality Control request." }, { status: 500 });
  }
}
