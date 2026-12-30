import { NextResponse } from "next/server";
import {
  getMetricsDocument,
  getStoredMetricsServiceGroups,
  saveMetricsDocument,
} from "@/app/lib/metricsStore";
import { DiagnosticRow } from "@/app/metrics/patient-count/types";
import { normalizeDate } from "@/app/metrics/patient-count/parser";
import {
  savePatientCountRows,
  deletePatientCountDates,
  deletePatientCountMonth,
  clearStoredPatientData,
} from "@/app/api/metrics/patient-count/route";
import {
  buildDoctorDepartmentResolver,
  syncDoctorsFromDiagnosticData,
} from "@/app/metrics/departmentResolver";

export const dynamic = "force-dynamic";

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

interface DepartmentDayCount {
  departmentName: string;
  totalBillsCount: number;
  opBillsCount: number;
  ipBillsCount: number;
  totalUmrCount: number;
  opUmrCount: number;
  ipUmrCount: number;
  ruralBillsCount?: number;
  urbanBillsCount?: number;
  opRuralBillsCount?: number;
  opUrbanBillsCount?: number;
  ipRuralBillsCount?: number;
  ipUrbanBillsCount?: number;
  ruralUmrCount?: number;
  urbanUmrCount?: number;
  opRuralUmrCount?: number;
  opUrbanUmrCount?: number;
  ipRuralUmrCount?: number;
  ipUrbanUmrCount?: number;
}

interface ServiceGroupDayCount {
  serviceGroupName: string;
  totalBillsCount: number;
  opBillsCount: number;
  ipBillsCount: number;
  totalUmrCount: number;
  opUmrCount: number;
  ipUmrCount: number;
  ruralBillsCount?: number;
  urbanBillsCount?: number;
  opRuralBillsCount?: number;
  opUrbanBillsCount?: number;
  ipRuralBillsCount?: number;
  ipUrbanBillsCount?: number;
  ruralUmrCount?: number;
  urbanUmrCount?: number;
  opRuralUmrCount?: number;
  opUrbanUmrCount?: number;
  ipRuralUmrCount?: number;
  ipUrbanUmrCount?: number;
  departments: DepartmentDayCount[];
}

interface DayMasterRecord {
  date: string; // YYYY-MM-DD
  displayDate: string; // DD-MMM-YYYY
  year: number;
  month: number;
  day: number;
  monthKey: string; // YYYY-MM
  sourceFile?: string;
  updatedAt: string;
  serviceGroups: ServiceGroupDayCount[];
  totals: {
    totalBillsCount: number;
    opBillsCount: number;
    ipBillsCount: number;
    totalUmrCount: number;
    opUmrCount: number;
    ipUmrCount: number;
    ruralBillsCount?: number;
    urbanBillsCount?: number;
    opRuralBillsCount?: number;
    opUrbanBillsCount?: number;
    ipRuralBillsCount?: number;
    ipUrbanBillsCount?: number;
    ruralUmrCount?: number;
    urbanUmrCount?: number;
    opRuralUmrCount?: number;
    opUrbanUmrCount?: number;
    ipRuralUmrCount?: number;
    ipUrbanUmrCount?: number;
  };
}

interface MasterStore {
  version: string;
  updatedAt: string;
  dates: Record<string, DayMasterRecord>;
}

async function getStoredMasterData(): Promise<MasterStore> {
  const parsed = await getMetricsDocument<Partial<MasterStore> | null>(
    "masters-patient-count",
    null
  );
  if (!parsed || typeof parsed !== "object") {
    return { version: "1.0", updatedAt: new Date().toISOString(), dates: {} };
  }
  return {
    version: parsed.version || "1.0",
    updatedAt: parsed.updatedAt || new Date().toISOString(),
    dates: parsed.dates && typeof parsed.dates === "object" ? parsed.dates : {},
  };
}

async function saveMasterData(data: MasterStore): Promise<boolean> {
  try {
    data.updatedAt = new Date().toISOString();
    await saveMetricsDocument("masters-patient-count", data);
    return true;
  } catch (error) {
    console.error("Failed to write master patient count data:", error);
    return false;
  }
}

// GET: Returns stored master dates and list of available months
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const filterMonth = searchParams.get("month"); // e.g. "2026-11"

    let store = await getStoredMasterData();
    let dateEntries = Object.values(store.dates);

    const needsMigration =
      dateEntries.length === 0 ||
      dateEntries.some((d) => {
        return (
          !d.totals ||
          d.totals.ruralBillsCount === undefined ||
          d.totals.urbanBillsCount === undefined
        );
      });

    if (needsMigration) {
      try {
        const parsed = await getMetricsDocument<{ rows?: DiagnosticRow[]; fileName?: string } | null>(
          "patient-count-data",
          null
        );
        if (parsed && Array.isArray(parsed.rows) && parsed.rows.length > 0) {
          await syncRowsToMasterStore(parsed.rows, parsed.fileName || "Diagnostic Report");
          store = await getStoredMasterData();
          dateEntries = Object.values(store.dates);
        }
      } catch (syncError) {
        console.error("Auto-sync migration error in GET /api/masters/patient-count:", syncError);
      }
    }

    // Compute distinct available months (sorted descending)
    const monthSet = new Set<string>();
    dateEntries.forEach((d) => {
      if (d.monthKey) monthSet.add(d.monthKey);
    });
    const availableMonths = Array.from(monthSet).sort((a, b) => (a < b ? 1 : -1));

    // Filter dates if month is specified
    let filteredDates = store.dates;
    if (filterMonth && filterMonth !== "all") {
      const subset: Record<string, DayMasterRecord> = {};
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
    console.error("GET Master Patient Count error:", err);
    return NextResponse.json(
      { error: "Failed to fetch master patient count data." },
      { status: 500 }
    );
  }
}

// Helper function to process and sync rows into Master Store
export async function syncRowsToMasterStore(
  rows: DiagnosticRow[],
  fileName?: string
): Promise<{ success: boolean; message: string; dateKeys: string[] }> {
  const [store, configuredGroups, collapseRules, resolveDepartment] = await Promise.all([
    getStoredMasterData(),
    getServiceGroupsConfig(),
    getCollapseRulesConfig(),
    buildDoctorDepartmentResolver(),
  ]);

  // Active configured group names (lowercase)
  const activeSgSet = new Set(
    configuredGroups.filter(g => g.enabled).map(g => g.name.trim().toLowerCase())
  );

  // Collapse rules lookup
  const collapseLookup = new Map<string, string>();
  const activeCollapseSourceNames = new Set<string>();
  collapseRules.filter(r => r.enabled && Array.isArray(r.sourceGroups)).forEach(r => {
    const target = (r.displayName || "").trim();
    if (target) {
      r.sourceGroups.forEach(s => {
        if (s && s.trim()) {
          collapseLookup.set(s.trim().toLowerCase(), target);
          activeCollapseSourceNames.add(s.trim().toLowerCase());
        }
      });
    }
  });

  // Filter and map rows to only allowed service groups
  const filteredRows: DiagnosticRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i] as DiagnosticRow;
    if (!r.billNo && !r.umrNo && !r.patientName) continue;

    const rawSg = (r.serviceGroupName || "").trim().toLowerCase();

    // If service groups are configured, only allow added groups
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

  // 1. Divide rows per Bill Date (YYYY-MM-DD)
  const byDate: Record<string, { date: string; displayDate: string; year: number; month: number; day: number; monthKey: string; rows: DiagnosticRow[] }> = {};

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

  // 2. For each bill date, calculate patient count groupings
  dateKeys.forEach((dateIso) => {
    const dateInfo = byDate[dateIso];
    const dateRows = dateInfo.rows;

    const sgMap = new Map<
      string,
      {
        serviceGroupName: string;
        deptMap: Map<
          string,
          {
            departmentName: string;
            bills: Set<string>;
            umrs: Set<string>;
            opBills: Set<string>;
            ipBills: Set<string>;
            opUmrs: Set<string>;
            ipUmrs: Set<string>;
            ruralBills: Set<string>;
            urbanBills: Set<string>;
            opRuralBills: Set<string>;
            opUrbanBills: Set<string>;
            ipRuralBills: Set<string>;
            ipUrbanBills: Set<string>;
            ruralUmrs: Set<string>;
            urbanUmrs: Set<string>;
            opRuralUmrs: Set<string>;
            opUrbanUmrs: Set<string>;
            ipRuralUmrs: Set<string>;
            ipUrbanUmrs: Set<string>;
          }
        >;
        bills: Set<string>;
        umrs: Set<string>;
        opBills: Set<string>;
        ipBills: Set<string>;
        opUmrs: Set<string>;
        ipUmrs: Set<string>;
        ruralBills: Set<string>;
        urbanBills: Set<string>;
        opRuralBills: Set<string>;
        opUrbanBills: Set<string>;
        ipRuralBills: Set<string>;
        ipUrbanBills: Set<string>;
        ruralUmrs: Set<string>;
        urbanUmrs: Set<string>;
        opRuralUmrs: Set<string>;
        opUrbanUmrs: Set<string>;
        ipRuralUmrs: Set<string>;
        ipUrbanUmrs: Set<string>;
      }
    >();

    for (let j = 0; j < dateRows.length; j++) {
      const r = dateRows[j];
      const sg = (r.serviceGroupName || "Uncategorized").trim();
      const dept = resolveDepartment(r);
      const isIp = r.billType ? r.billType.toLowerCase().includes("ip") : false;
      const rtLower = (r.recordTypeName || "").toLowerCase();
      const isRural = rtLower.includes("rural");
      const isUrban = rtLower.includes("urban");
      const bill = (r.billNo || "").trim();
      const umr = (r.umrNo || "").trim();

      if (!sgMap.has(sg)) {
        sgMap.set(sg, {
          serviceGroupName: sg,
          deptMap: new Map(),
          bills: new Set(),
          umrs: new Set(),
          opBills: new Set(),
          ipBills: new Set(),
          opUmrs: new Set(),
          ipUmrs: new Set(),
          ruralBills: new Set(),
          urbanBills: new Set(),
          opRuralBills: new Set(),
          opUrbanBills: new Set(),
          ipRuralBills: new Set(),
          ipUrbanBills: new Set(),
          ruralUmrs: new Set(),
          urbanUmrs: new Set(),
          opRuralUmrs: new Set(),
          opUrbanUmrs: new Set(),
          ipRuralUmrs: new Set(),
          ipUrbanUmrs: new Set(),
        });
      }
      const sgEntry = sgMap.get(sg)!;

      if (bill) {
        sgEntry.bills.add(bill);
        if (isIp) {
          sgEntry.ipBills.add(bill);
          if (isRural) sgEntry.ipRuralBills.add(bill);
          if (isUrban) sgEntry.ipUrbanBills.add(bill);
        } else {
          sgEntry.opBills.add(bill);
          if (isRural) sgEntry.opRuralBills.add(bill);
          if (isUrban) sgEntry.opUrbanBills.add(bill);
        }
        if (isRural) sgEntry.ruralBills.add(bill);
        if (isUrban) sgEntry.urbanBills.add(bill);
      }
      if (umr) {
        sgEntry.umrs.add(umr);
        if (isIp) {
          sgEntry.ipUmrs.add(umr);
          if (isRural) sgEntry.ipRuralUmrs.add(umr);
          if (isUrban) sgEntry.ipUrbanUmrs.add(umr);
        } else {
          sgEntry.opUmrs.add(umr);
          if (isRural) sgEntry.opRuralUmrs.add(umr);
          if (isUrban) sgEntry.opUrbanUmrs.add(umr);
        }
        if (isRural) sgEntry.ruralUmrs.add(umr);
        if (isUrban) sgEntry.urbanUmrs.add(umr);
      }

      if (!sgEntry.deptMap.has(dept)) {
        sgEntry.deptMap.set(dept, {
          departmentName: dept,
          bills: new Set(),
          umrs: new Set(),
          opBills: new Set(),
          ipBills: new Set(),
          opUmrs: new Set(),
          ipUmrs: new Set(),
          ruralBills: new Set(),
          urbanBills: new Set(),
          opRuralBills: new Set(),
          opUrbanBills: new Set(),
          ipRuralBills: new Set(),
          ipUrbanBills: new Set(),
          ruralUmrs: new Set(),
          urbanUmrs: new Set(),
          opRuralUmrs: new Set(),
          opUrbanUmrs: new Set(),
          ipRuralUmrs: new Set(),
          ipUrbanUmrs: new Set(),
        });
      }
      const deptEntry = sgEntry.deptMap.get(dept)!;
      if (bill) {
        deptEntry.bills.add(bill);
        if (isIp) {
          deptEntry.ipBills.add(bill);
          if (isRural) deptEntry.ipRuralBills.add(bill);
          if (isUrban) deptEntry.ipUrbanBills.add(bill);
        } else {
          deptEntry.opBills.add(bill);
          if (isRural) deptEntry.opRuralBills.add(bill);
          if (isUrban) deptEntry.opUrbanBills.add(bill);
        }
        if (isRural) deptEntry.ruralBills.add(bill);
        if (isUrban) deptEntry.urbanBills.add(bill);
      }
      if (umr) {
        deptEntry.umrs.add(umr);
        if (isIp) {
          deptEntry.ipUmrs.add(umr);
          if (isRural) deptEntry.ipRuralUmrs.add(umr);
          if (isUrban) deptEntry.ipUrbanUmrs.add(umr);
        } else {
          deptEntry.opUmrs.add(umr);
          if (isRural) deptEntry.opRuralUmrs.add(umr);
          if (isUrban) deptEntry.opUrbanUmrs.add(umr);
        }
        if (isRural) deptEntry.ruralUmrs.add(umr);
        if (isUrban) deptEntry.urbanUmrs.add(umr);
      }
    }

    const serviceGroups: ServiceGroupDayCount[] = [];
    let totalOpBills = 0;
    let totalIpBills = 0;
    let totalBills = 0;
    let totalOpUmr = 0;
    let totalIpUmr = 0;
    let totalUmr = 0;

    let totalRuralBills = 0;
    let totalUrbanBills = 0;
    let totalOpRuralBills = 0;
    let totalOpUrbanBills = 0;
    let totalIpRuralBills = 0;
    let totalIpUrbanBills = 0;

    let totalRuralUmr = 0;
    let totalUrbanUmr = 0;
    let totalOpRuralUmr = 0;
    let totalOpUrbanUmr = 0;
    let totalIpRuralUmr = 0;
    let totalIpUrbanUmr = 0;

    sgMap.forEach((sgEntry) => {
      const departments: DepartmentDayCount[] = [];
      sgEntry.deptMap.forEach((deptEntry) => {
        departments.push({
          departmentName: deptEntry.departmentName,
          totalBillsCount: deptEntry.bills.size,
          opBillsCount: deptEntry.opBills.size,
          ipBillsCount: deptEntry.ipBills.size,
          totalUmrCount: deptEntry.umrs.size,
          opUmrCount: deptEntry.opUmrs.size,
          ipUmrCount: deptEntry.ipUmrs.size,
          ruralBillsCount: deptEntry.ruralBills.size,
          urbanBillsCount: deptEntry.urbanBills.size,
          opRuralBillsCount: deptEntry.opRuralBills.size,
          opUrbanBillsCount: deptEntry.opUrbanBills.size,
          ipRuralBillsCount: deptEntry.ipRuralBills.size,
          ipUrbanBillsCount: deptEntry.ipUrbanBills.size,
          ruralUmrCount: deptEntry.ruralUmrs.size,
          urbanUmrCount: deptEntry.urbanUmrs.size,
          opRuralUmrCount: deptEntry.opRuralUmrs.size,
          opUrbanUmrCount: deptEntry.opUrbanUmrs.size,
          ipRuralUmrCount: deptEntry.ipRuralUmrs.size,
          ipUrbanUmrCount: deptEntry.ipUrbanUmrs.size,
        });
      });

      departments.sort((a, b) => b.totalBillsCount - a.totalBillsCount);

      serviceGroups.push({
        serviceGroupName: sgEntry.serviceGroupName,
        totalBillsCount: sgEntry.bills.size,
        opBillsCount: sgEntry.opBills.size,
        ipBillsCount: sgEntry.ipBills.size,
        totalUmrCount: sgEntry.umrs.size,
        opUmrCount: sgEntry.opUmrs.size,
        ipUmrCount: sgEntry.ipUmrs.size,
        ruralBillsCount: sgEntry.ruralBills.size,
        urbanBillsCount: sgEntry.urbanBills.size,
        opRuralBillsCount: sgEntry.opRuralBills.size,
        opUrbanBillsCount: sgEntry.opUrbanBills.size,
        ipRuralBillsCount: sgEntry.ipRuralBills.size,
        ipUrbanBillsCount: sgEntry.ipUrbanBills.size,
        ruralUmrCount: sgEntry.ruralUmrs.size,
        urbanUmrCount: sgEntry.urbanUmrs.size,
        opRuralUmrCount: sgEntry.opRuralUmrs.size,
        opUrbanUmrCount: sgEntry.opUrbanUmrs.size,
        ipRuralUmrCount: sgEntry.ipRuralUmrs.size,
        ipUrbanUmrCount: sgEntry.ipUrbanUmrs.size,
        departments,
      });

      totalOpBills += sgEntry.opBills.size;
      totalIpBills += sgEntry.ipBills.size;
      totalBills += sgEntry.bills.size;
      totalOpUmr += sgEntry.opUmrs.size;
      totalIpUmr += sgEntry.ipUmrs.size;
      totalUmr += sgEntry.umrs.size;

      totalRuralBills += sgEntry.ruralBills.size;
      totalUrbanBills += sgEntry.urbanBills.size;
      totalOpRuralBills += sgEntry.opRuralBills.size;
      totalOpUrbanBills += sgEntry.opUrbanBills.size;
      totalIpRuralBills += sgEntry.ipRuralBills.size;
      totalIpUrbanBills += sgEntry.ipUrbanBills.size;

      totalRuralUmr += sgEntry.ruralUmrs.size;
      totalUrbanUmr += sgEntry.urbanUmrs.size;
      totalOpRuralUmr += sgEntry.opRuralUmrs.size;
      totalOpUrbanUmr += sgEntry.opUrbanUmrs.size;
      totalIpRuralUmr += sgEntry.ipRuralUmrs.size;
      totalIpUrbanUmr += sgEntry.ipUrbanUmrs.size;
    });

    // Ensure all configured active service groups exist in serviceGroups (even if count is 0)
    const existingGroupNames = new Set(serviceGroups.map(g => g.serviceGroupName.toLowerCase()));
    const expectedGroups = new Set<string>();
    configuredGroups.filter(g => g.enabled).forEach(g => {
      const lower = g.name.trim().toLowerCase();
      const collapsed = collapseLookup.get(lower);
      expectedGroups.add(collapsed || g.name.trim());
    });

    expectedGroups.forEach(expName => {
      if (!existingGroupNames.has(expName.toLowerCase())) {
        serviceGroups.push({
          serviceGroupName: expName,
          totalBillsCount: 0,
          opBillsCount: 0,
          ipBillsCount: 0,
          totalUmrCount: 0,
          opUmrCount: 0,
          ipUmrCount: 0,
          ruralBillsCount: 0,
          urbanBillsCount: 0,
          opRuralBillsCount: 0,
          opUrbanBillsCount: 0,
          ipRuralBillsCount: 0,
          ipUrbanBillsCount: 0,
          ruralUmrCount: 0,
          urbanUmrCount: 0,
          opRuralUmrCount: 0,
          opUrbanUmrCount: 0,
          ipRuralUmrCount: 0,
          ipUrbanUmrCount: 0,
          departments: [],
        });
      }
    });

    serviceGroups.sort((a, b) => b.totalBillsCount - a.totalBillsCount || a.serviceGroupName.localeCompare(b.serviceGroupName));

    // Save/Merge into master store by Date
    store.dates[dateIso] = {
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
        totalBillsCount: totalBills,
        opBillsCount: totalOpBills,
        ipBillsCount: totalIpBills,
        totalUmrCount: totalUmr,
        opUmrCount: totalOpUmr,
        ipUmrCount: totalIpUmr,
        ruralBillsCount: totalRuralBills,
        urbanBillsCount: totalUrbanBills,
        opRuralBillsCount: totalOpRuralBills,
        opUrbanBillsCount: totalOpUrbanBills,
        ipRuralBillsCount: totalIpRuralBills,
        ipUrbanBillsCount: totalIpUrbanBills,
        ruralUmrCount: totalRuralUmr,
        urbanUmrCount: totalUrbanUmr,
        opRuralUmrCount: totalOpRuralUmr,
        opUrbanUmrCount: totalOpUrbanUmr,
        ipRuralUmrCount: totalIpRuralUmr,
        ipUrbanUmrCount: totalIpUrbanUmr,
      },
    };
  });

  const success = await saveMasterData(store);
  return {
    success,
    message: `Successfully saved ${filteredRows.length} configured records across ${dateKeys.length} bill date(s) to Masters.`,
    dateKeys,
  };
}

// POST: Save and merge patient count rows, divided per bill date
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const rows = Array.isArray(body) ? body : body.rows;
    const fileName = body.fileName || "Uploaded Diagnostic Report";

    if (!rows || !Array.isArray(rows) || rows.length === 0) {
      return NextResponse.json(
        { error: "No diagnostic rows provided to save." },
        { status: 400 }
      );
    }

    try {
      await savePatientCountRows(rows, fileName, "OPD Reports / Diagnostic Services", "", "merge");
      await syncDoctorsFromDiagnosticData();
    } catch (patientSaveErr) {
      console.error("Warning: Failed to sync patient-count-data:", patientSaveErr);
    }

    // 2. Sync to master matrix store
    const result = await syncRowsToMasterStore(rows, fileName);
    if (!result.success) {
      return NextResponse.json(
        { error: result.message || "Failed to persist master data to storage." },
        { status: 500 }
      );
    }

    const store = await getStoredMasterData();

    return NextResponse.json(
      {
        success: true,
        message: result.message,
        savedDates: result.dateKeys,
        totalDatesInMaster: Object.keys(store.dates).length,
      },
      { status: 200 }
    );
  } catch (err: unknown) {
    console.error("POST Master Patient Count error:", err);
    return NextResponse.json(
      { error: "Failed to process and save master patient count data." },
      { status: 500 }
    );
  }
}

// DELETE: Clear all master data or delete specific dates/month
export async function DELETE(request: Request) {
  try {
    const body = await request.json();
    const store = await getStoredMasterData();

    if (body.action === "clear_all") {
      store.dates = {};
      await saveMasterData(store);
      await clearStoredPatientData();
      return NextResponse.json({
        success: true,
        message: "Cleared all master patient count data and raw records.",
      });
    }

    if (body.action === "delete_dates" && Array.isArray(body.dates) && body.dates.length > 0) {
      const datesToDelete: string[] = body.dates;
      datesToDelete.forEach((d) => {
        delete store.dates[d];
      });
      await saveMasterData(store);
      const { removedCount, remainingCount } = await deletePatientCountDates(datesToDelete);
      return NextResponse.json({
        success: true,
        message: `Deleted data for ${datesToDelete.length} date(s). Removed ${removedCount} raw rows (${remainingCount} rows remaining).`,
        deletedDates: datesToDelete,
        removedRowsCount: removedCount,
        remainingRowsCount: remainingCount,
      });
    }

    if (body.action === "delete_date" && body.date) {
      delete store.dates[body.date];
      await saveMasterData(store);
      const { removedCount, remainingCount } = await deletePatientCountDates([body.date]);
      return NextResponse.json({
        success: true,
        message: `Deleted data for date ${body.date}. Removed ${removedCount} raw rows (${remainingCount} rows remaining).`,
        deletedDates: [body.date],
        removedRowsCount: removedCount,
        remainingRowsCount: remainingCount,
      });
    }

    if (body.action === "delete_month" && body.month) {
      Object.keys(store.dates).forEach((k) => {
        if (store.dates[k].monthKey === body.month) {
          delete store.dates[k];
        }
      });
      await saveMasterData(store);
      const { removedCount, remainingCount } = await deletePatientCountMonth(body.month);
      return NextResponse.json({
        success: true,
        message: `Deleted data for month ${body.month}. Removed ${removedCount} raw rows (${remainingCount} rows remaining).`,
        removedRowsCount: removedCount,
        remainingRowsCount: remainingCount,
      });
    }

    return NextResponse.json({ error: "Invalid action specified." }, { status: 400 });
  } catch (err: unknown) {
    console.error("DELETE Master Patient Count error:", err);
    return NextResponse.json({ error: "Failed to delete master data." }, { status: 500 });
  }
}
