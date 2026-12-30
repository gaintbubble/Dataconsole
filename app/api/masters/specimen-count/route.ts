import { NextResponse } from "next/server";
import {
  getMetricsDocument,
  getStoredMetricsServiceGroups,
  getStoredMetricsSpecimens,
  saveMetricsDocument,
} from "@/app/lib/metricsStore";
import {
  DiagnosticRow,
  MasterDepartmentDayCount,
  MasterServiceGroupDayCount,
  MasterSpecimenItemDayCount,
  DayMasterSpecimenRecord,
  SpecimenMasterStore,
} from "@/app/metrics/specimen-count/types";
import { normalizeDate } from "@/app/metrics/specimen-count/parser";
import { buildDoctorDepartmentResolver } from "@/app/metrics/departmentResolver";

export const dynamic = "force-dynamic";

const MASTER_SCHEMA_VERSION = "2.0";

async function getServiceGroupsConfig(): Promise<Array<{ id: string; name: string; enabled: boolean }>> {
  return getStoredMetricsServiceGroups();
}

async function getCollapseRulesConfig(): Promise<
  Array<{ id: string; displayName: string; sourceGroups: string[]; enabled: boolean }>
> {
  const parsed = await getMetricsDocument<
    Array<{ id: string; displayName: string; sourceGroups: string[]; enabled: boolean }>
  >("service-group-collapse", []);
  return Array.isArray(parsed) ? parsed : [];
}

async function buildTestSpecimenResolver(): Promise<(r: DiagnosticRow) => string> {
  const specimenById = new Map<string, string>();
  const testToSpecimen = new Map<string, string>();

  const [specimens, testList] = await Promise.all([
    getStoredMetricsSpecimens(),
    getMetricsDocument<Array<{ testName?: string; specimenId?: string; specimenName?: string }>>(
      "test-list",
      []
    ),
  ]);

  specimens.forEach((s) => {
    if (s.id && s.name) {
      specimenById.set(s.id.trim(), s.name.trim());
    }
  });

  if (Array.isArray(testList)) {
    testList.forEach((t) => {
      const tName = (t.testName || "").trim().toLowerCase();
      if (!tName) return;
      const byId = t.specimenId ? specimenById.get(t.specimenId.trim()) : undefined;
      const resolvedName = (byId || t.specimenName || "").trim();
      if (resolvedName) {
        testToSpecimen.set(tName, resolvedName);
      }
    });
  }

  return (r: DiagnosticRow): string => {
    const testKey = (r.serviceName || "").trim().toLowerCase();
    if (testKey && testToSpecimen.has(testKey)) {
      return testToSpecimen.get(testKey)!;
    }
    if (r.specimenName && r.specimenName.trim()) {
      return r.specimenName.trim();
    }
    if (r.sampleType && r.sampleType.trim()) {
      return r.sampleType.trim();
    }
    return "Unassigned Specimen";
  };
}

function getBillKey(r: DiagnosticRow): string {
  if (r.billNo && r.billNo.trim()) return r.billNo.trim();
  if (r.umrNo && r.umrNo.trim()) return r.umrNo.trim();
  if (r.specimenNo && r.specimenNo.trim()) return r.specimenNo.trim();
  if (r.barcode && r.barcode.trim()) return r.barcode.trim();
  if (r.accessionNo && r.accessionNo.trim()) return r.accessionNo.trim();
  return r.id;
}

/**
 * Unique specimen deduplication key:
 * Same Service Group + Same Bill No + Same Specimen Type = 1 Specimen.
 * Same Specimen Type in a different Service Group counts separately for that Service Group.
 */
function getSpecimenKey(r: DiagnosticRow, sgName: string, specType: string): string {
  const billKey = getBillKey(r);
  return `${sgName.toLowerCase()}||${billKey.toLowerCase()}||${specType.toLowerCase()}`;
}

export async function getStoredMasterSpecimenData(
  forceRecalculate = false
): Promise<SpecimenMasterStore> {
  const existingStore = await getMetricsDocument<SpecimenMasterStore | null>(
    "masters-specimen-count",
    null
  );

  const needsRebuild =
    forceRecalculate ||
    !existingStore ||
    existingStore.version !== MASTER_SCHEMA_VERSION ||
    Object.keys(existingStore.dates || {}).length === 0;

  if (!needsRebuild && existingStore) {
    return existingStore;
  }

  try {
    const parsedData = await getMetricsDocument<{
      rows?: DiagnosticRow[];
      fileName?: string;
    } | null>("patient-count-data", null);
    if (parsedData && Array.isArray(parsedData.rows) && parsedData.rows.length > 0) {
      const store: SpecimenMasterStore = {
        version: MASTER_SCHEMA_VERSION,
        updatedAt: new Date().toISOString(),
        deletedDates: existingStore?.deletedDates || [],
        dates: existingStore?.version === MASTER_SCHEMA_VERSION ? { ...existingStore.dates } : {},
      };
      await syncRowsToMasterSpecimenStore(
        parsedData.rows,
        parsedData.fileName || "Diagnostic Dataset",
        store,
        { respectDeletedDates: true }
      );
      await saveMetricsDocument("masters-specimen-count", store);
      return store;
    }
  } catch (e) {
    console.error("Failed to sync specimen count master:", e);
  }

  if (existingStore) return existingStore;

  const initial: SpecimenMasterStore = {
    version: MASTER_SCHEMA_VERSION,
    updatedAt: new Date().toISOString(),
    deletedDates: [],
    dates: {},
  };
  await saveMetricsDocument("masters-specimen-count", initial);
  return initial;
}

export async function saveStoredMasterSpecimenData(store: SpecimenMasterStore): Promise<void> {
  store.updatedAt = new Date().toISOString();
  await saveMetricsDocument("masters-specimen-count", store);
}

// GET: Returns partitioned daily specimen count records with optional month filtering
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const filterMonth = searchParams.get("month"); // YYYY-MM or "all"
    const forceRecalc = searchParams.get("recalculate") === "true";

    const store = await getStoredMasterSpecimenData(forceRecalc);
    const dateEntries = Object.values(store.dates || {});

    // Compute distinct months available
    const monthSet = new Set<string>();
    dateEntries.forEach((d) => {
      if (d.monthKey) monthSet.add(d.monthKey);
    });
    const availableMonths = Array.from(monthSet).sort((a, b) => (a < b ? 1 : -1));

    let filteredDates = store.dates;
    if (filterMonth && filterMonth !== "all") {
      const subset: Record<string, DayMasterSpecimenRecord> = {};
      Object.entries(store.dates).forEach(([k, v]) => {
        if (v.monthKey === filterMonth) {
          subset[k] = v;
        }
      });
      filteredDates = subset;
    }

    return NextResponse.json(
      {
        success: true,
        dates: filteredDates,
        availableMonths,
        totalDatesCount: dateEntries.length,
        updatedAt: store.updatedAt,
      },
      { status: 200 }
    );
  } catch (err: unknown) {
    console.error("GET Master Specimen Count error:", err);
    return NextResponse.json(
      { error: "Failed to fetch master specimen count data." },
      { status: 500 }
    );
  }
}

interface SpecimenCounterSets {
  allSpecimens: Set<string>;
  opSpecimens: Set<string>;
  ipSpecimens: Set<string>;
  ruralSpecimens: Set<string>;
  urbanSpecimens: Set<string>;
  opRuralSpecimens: Set<string>;
  opUrbanSpecimens: Set<string>;
  ipRuralSpecimens: Set<string>;
  ipUrbanSpecimens: Set<string>;
}

function createSpecimenCounterSets(): SpecimenCounterSets {
  return {
    allSpecimens: new Set(),
    opSpecimens: new Set(),
    ipSpecimens: new Set(),
    ruralSpecimens: new Set(),
    urbanSpecimens: new Set(),
    opRuralSpecimens: new Set(),
    opUrbanSpecimens: new Set(),
    ipRuralSpecimens: new Set(),
    ipUrbanSpecimens: new Set(),
  };
}

function recordSpecimenKey(target: SpecimenCounterSets, specKey: string, isIp: boolean, isRural: boolean): void {
  target.allSpecimens.add(specKey);
  if (isIp) {
    target.ipSpecimens.add(specKey);
    if (isRural) target.ipRuralSpecimens.add(specKey);
    else target.ipUrbanSpecimens.add(specKey);
  } else {
    target.opSpecimens.add(specKey);
    if (isRural) target.opRuralSpecimens.add(specKey);
    else target.opUrbanSpecimens.add(specKey);
  }
  if (isRural) target.ruralSpecimens.add(specKey);
  else target.urbanSpecimens.add(specKey);
}

// Process and sync diagnostic rows into Specimen Master Store
export async function syncRowsToMasterSpecimenStore(
  rows: DiagnosticRow[],
  fileName?: string,
  targetStore?: SpecimenMasterStore,
  options?: { respectDeletedDates?: boolean }
): Promise<{ success: boolean; message: string; dateKeys: string[] }> {
  const store = targetStore || (await getStoredMasterSpecimenData());
  store.version = MASTER_SCHEMA_VERSION;

  const [configuredGroups, collapseRules, resolveSpecimenName, resolveDepartment] =
    await Promise.all([
      getServiceGroupsConfig(),
      getCollapseRulesConfig(),
      buildTestSpecimenResolver(),
      buildDoctorDepartmentResolver(),
    ]);

  const activeSgSet = new Set(
    configuredGroups.filter((g) => g.enabled).map((g) => g.name.trim().toLowerCase())
  );

  const collapseLookup = new Map<string, string>();
  const activeCollapseSourceNames = new Set<string>();
  collapseRules.filter((r) => r.enabled && Array.isArray(r.sourceGroups)).forEach((r) => {
    const target = (r.displayName || "").trim();
    if (target) {
      r.sourceGroups.forEach((s) => {
        if (s && s.trim()) {
          collapseLookup.set(s.trim().toLowerCase(), target);
          activeCollapseSourceNames.add(s.trim().toLowerCase());
        }
      });
    }
  });

  const filteredRows: DiagnosticRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i] as DiagnosticRow;
    if (!r.billNo && !r.umrNo && !r.patientName && !r.serviceName) continue;

    const rawSg = (r.serviceGroupName || "").trim().toLowerCase();

    if (activeSgSet.size > 0) {
      const isAllowed = activeSgSet.has(rawSg) || activeCollapseSourceNames.has(rawSg);
      if (!isAllowed) continue;
    }

    const collapsedName = collapseLookup.get(rawSg);
    if (collapsedName) {
      filteredRows.push({
        ...r,
        serviceGroupName: collapsedName,
        originalServiceGroupName: r.serviceGroupName,
      });
    } else {
      filteredRows.push(r);
    }
  }

  // Divide rows per Bill Date (YYYY-MM-DD)
  const byDate: Record<
    string,
    { date: string; displayDate: string; year: number; month: number; day: number; monthKey: string; rows: DiagnosticRow[] }
  > = {};

  for (let i = 0; i < filteredRows.length; i++) {
    const r = filteredRows[i];
    const norm = normalizeDate(r.billDt);
    if (!norm) continue;

    const parts = norm.iso.split("-");
    const year = parseInt(parts[0], 10);
    const month = parseInt(parts[1], 10);
    const day = parseInt(parts[2], 10);
    const monthKey = `${parts[0]}-${parts[1]}`;

    if (!byDate[norm.iso]) {
      byDate[norm.iso] = {
        date: norm.iso,
        displayDate: norm.display,
        year,
        month,
        day,
        monthKey,
        rows: [],
      };
    }
    byDate[norm.iso].rows.push(r);
  }

  const dateKeys = Object.keys(byDate);
  if (dateKeys.length === 0) {
    return { success: false, message: "No valid bill dates found in records", dateKeys: [] };
  }

  const deletedSet = new Set(store.deletedDates || []);

  // Aggregate SPECIMEN COUNTS for each date using (ServiceGroup, BillNo, SpecimenType)
  dateKeys.forEach((dateIso) => {
    if (options?.respectDeletedDates && deletedSet.has(dateIso)) {
      return;
    }
    if (!options?.respectDeletedDates && deletedSet.has(dateIso)) {
      deletedSet.delete(dateIso);
    }

    const dateInfo = byDate[dateIso];
    const dateRows = dateInfo.rows;

    type SpecimenAgg = SpecimenCounterSets & { specimenName: string };
    type DeptAgg = SpecimenCounterSets & {
      departmentName: string;
      specimenMap: Map<string, SpecimenAgg>;
    };
    type SgAgg = SpecimenCounterSets & {
      serviceGroupName: string;
      deptMap: Map<string, DeptAgg>;
      specimenMap: Map<string, SpecimenAgg>;
    };

    const sgMap = new Map<string, SgAgg>();
    const dayCounters = createSpecimenCounterSets();

    for (let j = 0; j < dateRows.length; j++) {
      const r = dateRows[j];
      const sg = (r.serviceGroupName || "Uncategorized").trim();
      const dept = resolveDepartment(r);
      const specName = resolveSpecimenName(r);
      const isIp = r.billType ? r.billType.toLowerCase().includes("ip") : false;
      const isRural = r.recordTypeName ? r.recordTypeName.toLowerCase().includes("rural") : false;
      const specKey = getSpecimenKey(r, sg, specName);

      recordSpecimenKey(dayCounters, specKey, isIp, isRural);

      if (!sgMap.has(sg)) {
        sgMap.set(sg, {
          serviceGroupName: sg,
          deptMap: new Map(),
          specimenMap: new Map(),
          ...createSpecimenCounterSets(),
        });
      }
      const sgEntry = sgMap.get(sg)!;
      recordSpecimenKey(sgEntry, specKey, isIp, isRural);

      if (!sgEntry.specimenMap.has(specName)) {
        sgEntry.specimenMap.set(specName, {
          specimenName: specName,
          ...createSpecimenCounterSets(),
        });
      }
      recordSpecimenKey(sgEntry.specimenMap.get(specName)!, specKey, isIp, isRural);

      if (!sgEntry.deptMap.has(dept)) {
        sgEntry.deptMap.set(dept, {
          departmentName: dept,
          specimenMap: new Map(),
          ...createSpecimenCounterSets(),
        });
      }
      const deptEntry = sgEntry.deptMap.get(dept)!;
      recordSpecimenKey(deptEntry, specKey, isIp, isRural);

      if (!deptEntry.specimenMap.has(specName)) {
        deptEntry.specimenMap.set(specName, {
          specimenName: specName,
          ...createSpecimenCounterSets(),
        });
      }
      recordSpecimenKey(deptEntry.specimenMap.get(specName)!, specKey, isIp, isRural);
    }

    const toSpecimenItem = (s: SpecimenAgg): MasterSpecimenItemDayCount => ({
      specimenName: s.specimenName,
      totalSpecimensCount: s.allSpecimens.size,
      opSpecimensCount: s.opSpecimens.size,
      ipSpecimensCount: s.ipSpecimens.size,
      ruralSpecimensCount: s.ruralSpecimens.size,
      urbanSpecimensCount: s.urbanSpecimens.size,
      opRuralSpecimensCount: s.opRuralSpecimens.size,
      opUrbanSpecimensCount: s.opUrbanSpecimens.size,
      ipRuralSpecimensCount: s.ipRuralSpecimens.size,
      ipUrbanSpecimensCount: s.ipUrbanSpecimens.size,
    });

    const serviceGroups: MasterServiceGroupDayCount[] = Array.from(sgMap.values()).map((sg) => {
      const departments: MasterDepartmentDayCount[] = Array.from(sg.deptMap.values()).map((dept) => {
        const specimens = Array.from(dept.specimenMap.values())
          .map(toSpecimenItem)
          .sort((a, b) => b.totalSpecimensCount - a.totalSpecimensCount);

        return {
          departmentName: dept.departmentName,
          totalSpecimensCount: dept.allSpecimens.size,
          opSpecimensCount: dept.opSpecimens.size,
          ipSpecimensCount: dept.ipSpecimens.size,
          ruralSpecimensCount: dept.ruralSpecimens.size,
          urbanSpecimensCount: dept.urbanSpecimens.size,
          opRuralSpecimensCount: dept.opRuralSpecimens.size,
          opUrbanSpecimensCount: dept.opUrbanSpecimens.size,
          ipRuralSpecimensCount: dept.ipRuralSpecimens.size,
          ipUrbanSpecimensCount: dept.ipUrbanSpecimens.size,
          specimens,
        };
      });
      departments.sort((a, b) => b.totalSpecimensCount - a.totalSpecimensCount);

      const specimens = Array.from(sg.specimenMap.values())
        .map(toSpecimenItem)
        .sort((a, b) => b.totalSpecimensCount - a.totalSpecimensCount);

      return {
        serviceGroupName: sg.serviceGroupName,
        totalSpecimensCount: sg.allSpecimens.size,
        opSpecimensCount: sg.opSpecimens.size,
        ipSpecimensCount: sg.ipSpecimens.size,
        ruralSpecimensCount: sg.ruralSpecimens.size,
        urbanSpecimensCount: sg.urbanSpecimens.size,
        opRuralSpecimensCount: sg.opRuralSpecimens.size,
        opUrbanSpecimensCount: sg.opUrbanSpecimens.size,
        ipRuralSpecimensCount: sg.ipRuralSpecimens.size,
        ipUrbanSpecimensCount: sg.ipUrbanSpecimens.size,
        departments,
        specimens,
      };
    });
    serviceGroups.sort((a, b) => b.totalSpecimensCount - a.totalSpecimensCount);

    const record: DayMasterSpecimenRecord = {
      date: dateIso,
      displayDate: dateInfo.displayDate,
      year: dateInfo.year,
      month: dateInfo.month,
      day: dateInfo.day,
      monthKey: dateInfo.monthKey,
      sourceFile: fileName || "Diagnostic Report",
      updatedAt: new Date().toISOString(),
      serviceGroups,
      totals: {
        totalSpecimensCount: dayCounters.allSpecimens.size,
        opSpecimensCount: dayCounters.opSpecimens.size,
        ipSpecimensCount: dayCounters.ipSpecimens.size,
        ruralSpecimensCount: dayCounters.ruralSpecimens.size,
        urbanSpecimensCount: dayCounters.urbanSpecimens.size,
        opRuralSpecimensCount: dayCounters.opRuralSpecimens.size,
        opUrbanSpecimensCount: dayCounters.opUrbanSpecimens.size,
        ipRuralSpecimensCount: dayCounters.ipRuralSpecimens.size,
        ipUrbanSpecimensCount: dayCounters.ipUrbanSpecimens.size,
      },
    };

    store.dates[dateIso] = record;
  });

  store.deletedDates = Array.from(deletedSet);
  if (!targetStore) {
    await saveStoredMasterSpecimenData(store);
  }
  return {
    success: true,
    message: `Processed ${rows.length} records into ${dateKeys.length} daily specimen master records.`,
    dateKeys,
  };
}

async function deleteDatesFromStore(datesToDelete: string[]): Promise<number> {
  const store = await getStoredMasterSpecimenData();
  const deletedSet = new Set(store.deletedDates || []);
  let deletedCount = 0;
  datesToDelete.forEach((d) => {
    if (store.dates[d]) {
      delete store.dates[d];
      deletedCount++;
    }
    deletedSet.add(d);
  });
  store.deletedDates = Array.from(deletedSet);
  await saveStoredMasterSpecimenData(store);
  return deletedCount;
}

// POST: Manage master records (sync rows, recalculate, delete specific dates)
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const action = body.action || "sync";

    if (action === "delete_dates") {
      const datesToDelete: string[] = body.dates || [];
      if (!Array.isArray(datesToDelete) || datesToDelete.length === 0) {
        return NextResponse.json({ error: "No dates provided for deletion." }, { status: 400 });
      }
      const deletedCount = await deleteDatesFromStore(datesToDelete);
      return NextResponse.json({
        success: true,
        message: `Deleted ${deletedCount} daily specimen records.`,
        deletedCount,
      });
    }

    if (action === "recalculate") {
      const store = await getStoredMasterSpecimenData(true);
      return NextResponse.json({
        success: true,
        message: `Recalculated ${Object.keys(store.dates || {}).length} daily specimen records.`,
      });
    }

    if (action === "sync") {
      const rows = body.rows;
      const fileName = body.fileName || "Uploaded Diagnostic Report";

      if (!rows || !Array.isArray(rows)) {
        return NextResponse.json({ error: "No diagnostic rows provided." }, { status: 400 });
      }

      const result = await syncRowsToMasterSpecimenStore(rows, fileName);
      return NextResponse.json(result);
    }

    return NextResponse.json({ error: `Unknown action '${action}'` }, { status: 400 });
  } catch (err: unknown) {
    console.error("POST Master Specimen Count error:", err);
    return NextResponse.json(
      { error: "Failed to process master specimen count action." },
      { status: 500 }
    );
  }
}

// DELETE: Delete selected dates from specimen count master store
export async function DELETE(request: Request) {
  try {
    const body = await request.json();
    const datesToDelete: string[] = body.dates || [];
    if (!Array.isArray(datesToDelete) || datesToDelete.length === 0) {
      return NextResponse.json({ error: "No dates provided for deletion." }, { status: 400 });
    }
    const deletedCount = await deleteDatesFromStore(datesToDelete);
    return NextResponse.json({
      success: true,
      message: `Deleted ${deletedCount} daily specimen records.`,
      deletedCount,
    });
  } catch (err: unknown) {
    console.error("DELETE Master Specimen Count error:", err);
    return NextResponse.json(
      { error: "Failed to delete specimen count master dates." },
      { status: 500 }
    );
  }
}
