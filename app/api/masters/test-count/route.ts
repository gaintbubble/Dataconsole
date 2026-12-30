import { NextResponse } from "next/server";
import {
  getMetricsDocument,
  getStoredMetricsServiceGroups,
  saveMetricsDocument,
} from "@/app/lib/metricsStore";
import {
  DiagnosticRow,
  MasterDepartmentDayCount,
  MasterServiceGroupDayCount,
  MasterTestItemDayCount,
  DayMasterTestRecord,
  TestMasterStore,
} from "@/app/metrics/test-count/types";
import { buildDoctorDepartmentResolver } from "@/app/metrics/departmentResolver";

export const dynamic = "force-dynamic";

const MONTH_NAMES = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function normalizeDate(val: unknown): { iso: string; display: string } | null {
  if (!val) return null;
  const trimmed = typeof val === "string" ? val.trim() : String(val).trim();
  if (!trimmed) return null;

  // Format: 01-Nov-2026
  const matchDmy = trimmed.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})/);
  if (matchDmy) {
    const day = matchDmy[1].padStart(2, "0");
    const mIdx = MONTH_NAMES.indexOf(matchDmy[2].toLowerCase());
    if (mIdx !== -1) {
      const month = String(mIdx + 1).padStart(2, "0");
      const displayMonth = MONTH_SHORT[mIdx];
      const year = matchDmy[3];
      return { iso: `${year}-${month}-${day}`, display: `${day}-${displayMonth}-${year}` };
    }
  }

  // Format: 2026-11-01
  const matchIso = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (matchIso) {
    const year = matchIso[1];
    const month = matchIso[2].padStart(2, "0");
    const day = matchIso[3].padStart(2, "0");
    const mIdx = parseInt(month, 10) - 1;
    const displayMonth = MONTH_SHORT[mIdx] || month;
    return { iso: `${year}-${month}-${day}`, display: `${day}-${displayMonth}-${year}` };
  }

  return null;
}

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

export async function getStoredMasterTestData(): Promise<TestMasterStore> {
  const parsed = await getMetricsDocument<TestMasterStore | null>("masters-test-count", null);
  if (parsed && typeof parsed === "object" && parsed.dates && Object.keys(parsed.dates).length > 0) {
    return parsed;
  }

  try {
    const parsedData = await getMetricsDocument<{ rows?: DiagnosticRow[]; fileName?: string } | null>(
      "patient-count-data",
      null
    );
    if (parsedData && Array.isArray(parsedData.rows) && parsedData.rows.length > 0) {
      const store: TestMasterStore = {
        version: "1.0",
        updatedAt: new Date().toISOString(),
        dates: {},
      };
      await syncRowsToMasterTestStore(
        parsedData.rows,
        parsedData.fileName || "Diagnostic Dataset",
        store
      );
      await saveMetricsDocument("masters-test-count", store);
      return store;
    }
  } catch (e) {
    console.error("Failed to auto-seed test count master:", e);
  }

  const initial: TestMasterStore = {
    version: "1.0",
    updatedAt: new Date().toISOString(),
    dates: {},
  };
  await saveMetricsDocument("masters-test-count", initial);
  return initial;
}

export async function saveStoredMasterTestData(store: TestMasterStore): Promise<void> {
  store.updatedAt = new Date().toISOString();
  await saveMetricsDocument("masters-test-count", store);
}

// GET: Returns partitioned daily test count records with optional month filtering
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const filterMonth = searchParams.get("month"); // YYYY-MM or "all"

    const store = await getStoredMasterTestData();
    const dateEntries = Object.values(store.dates || {});

    // Compute distinct months available
    const monthSet = new Set<string>();
    dateEntries.forEach((d) => {
      if (d.monthKey) monthSet.add(d.monthKey);
    });
    const availableMonths = Array.from(monthSet).sort((a, b) => (a < b ? 1 : -1));

    let filteredDates = store.dates;
    if (filterMonth && filterMonth !== "all") {
      const subset: Record<string, DayMasterTestRecord> = {};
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
    console.error("GET Master Test Count error:", err);
    return NextResponse.json(
      { error: "Failed to fetch master test count data." },
      { status: 500 }
    );
  }
}

// Process and sync diagnostic rows into Test Master Store
export async function syncRowsToMasterTestStore(
  rows: DiagnosticRow[],
  fileName?: string,
  targetStore?: TestMasterStore
): Promise<{ success: boolean; message: string; dateKeys: string[] }> {
  const store = targetStore || (await getStoredMasterTestData());
  const [configuredGroups, collapseRules, resolveDepartment] = await Promise.all([
    getServiceGroupsConfig(),
    getCollapseRulesConfig(),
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

  // Aggregate TEST COUNTS for each date
  dateKeys.forEach((dateIso) => {
    const dateInfo = byDate[dateIso];
    const dateRows = dateInfo.rows;

    type TestAgg = {
      testName: string;
      totalTests: number;
      opTests: number;
      ipTests: number;
      ruralTests: number;
      urbanTests: number;
      opRuralTests: number;
      opUrbanTests: number;
      ipRuralTests: number;
      ipUrbanTests: number;
    };

    const sgMap = new Map<
      string,
      {
        serviceGroupName: string;
        deptMap: Map<
          string,
          {
            departmentName: string;
            totalTests: number;
            opTests: number;
            ipTests: number;
            ruralTests: number;
            urbanTests: number;
            opRuralTests: number;
            opUrbanTests: number;
            ipRuralTests: number;
            ipUrbanTests: number;
            testMap: Map<string, TestAgg>;
          }
        >;
        testMap: Map<string, TestAgg>;
        totalTests: number;
        opTests: number;
        ipTests: number;
        ruralTests: number;
        urbanTests: number;
        opRuralTests: number;
        opUrbanTests: number;
        ipRuralTests: number;
        ipUrbanTests: number;
      }
    >();

    let dayTotalTests = 0;
    let dayOpTests = 0;
    let dayIpTests = 0;
    let dayRuralTests = 0;
    let dayUrbanTests = 0;
    let dayOpRuralTests = 0;
    let dayOpUrbanTests = 0;
    let dayIpRuralTests = 0;
    let dayIpUrbanTests = 0;

    for (let j = 0; j < dateRows.length; j++) {
      const r = dateRows[j];
      const sg = (r.serviceGroupName || "Uncategorized").trim();
      const dept = resolveDepartment(r);
      const test = (r.serviceName || "Other Investigation").trim();
      const isIp = r.billType ? r.billType.toLowerCase().includes("ip") : false;
      const isRural = r.recordTypeName ? r.recordTypeName.toLowerCase().includes("rural") : false;

      dayTotalTests++;
      if (isIp) dayIpTests++;
      else dayOpTests++;

      if (isRural) {
        dayRuralTests++;
        if (isIp) dayIpRuralTests++;
        else dayOpRuralTests++;
      } else {
        dayUrbanTests++;
        if (isIp) dayIpUrbanTests++;
        else dayOpUrbanTests++;
      }

      if (!sgMap.has(sg)) {
        sgMap.set(sg, {
          serviceGroupName: sg,
          deptMap: new Map(),
          testMap: new Map(),
          totalTests: 0,
          opTests: 0,
          ipTests: 0,
          ruralTests: 0,
          urbanTests: 0,
          opRuralTests: 0,
          opUrbanTests: 0,
          ipRuralTests: 0,
          ipUrbanTests: 0,
        });
      }

      const sgEntry = sgMap.get(sg)!;
      sgEntry.totalTests++;
      if (isIp) sgEntry.ipTests++;
      else sgEntry.opTests++;

      if (isRural) {
        sgEntry.ruralTests++;
        if (isIp) sgEntry.ipRuralTests++;
        else sgEntry.opRuralTests++;
      } else {
        sgEntry.urbanTests++;
        if (isIp) sgEntry.ipUrbanTests++;
        else sgEntry.opUrbanTests++;
      }

      // Track test in Service Group
      if (!sgEntry.testMap.has(test)) {
        sgEntry.testMap.set(test, {
          testName: test,
          totalTests: 0,
          opTests: 0,
          ipTests: 0,
          ruralTests: 0,
          urbanTests: 0,
          opRuralTests: 0,
          opUrbanTests: 0,
          ipRuralTests: 0,
          ipUrbanTests: 0,
        });
      }
      const sgTestEntry = sgEntry.testMap.get(test)!;
      sgTestEntry.totalTests++;
      if (isIp) sgTestEntry.ipTests++;
      else sgTestEntry.opTests++;
      if (isRural) {
        sgTestEntry.ruralTests++;
        if (isIp) sgTestEntry.ipRuralTests++;
        else sgTestEntry.opRuralTests++;
      } else {
        sgTestEntry.urbanTests++;
        if (isIp) sgTestEntry.ipUrbanTests++;
        else sgTestEntry.opUrbanTests++;
      }

      if (!sgEntry.deptMap.has(dept)) {
        sgEntry.deptMap.set(dept, {
          departmentName: dept,
          testMap: new Map(),
          totalTests: 0,
          opTests: 0,
          ipTests: 0,
          ruralTests: 0,
          urbanTests: 0,
          opRuralTests: 0,
          opUrbanTests: 0,
          ipRuralTests: 0,
          ipUrbanTests: 0,
        });
      }

      const deptEntry = sgEntry.deptMap.get(dept)!;
      deptEntry.totalTests++;
      if (isIp) deptEntry.ipTests++;
      else deptEntry.opTests++;

      if (isRural) {
        deptEntry.ruralTests++;
        if (isIp) deptEntry.ipRuralTests++;
        else deptEntry.opRuralTests++;
      } else {
        deptEntry.urbanTests++;
        if (isIp) deptEntry.ipUrbanTests++;
        else deptEntry.opUrbanTests++;
      }

      // Track test in Department
      if (!deptEntry.testMap.has(test)) {
        deptEntry.testMap.set(test, {
          testName: test,
          totalTests: 0,
          opTests: 0,
          ipTests: 0,
          ruralTests: 0,
          urbanTests: 0,
          opRuralTests: 0,
          opUrbanTests: 0,
          ipRuralTests: 0,
          ipUrbanTests: 0,
        });
      }
      const deptTestEntry = deptEntry.testMap.get(test)!;
      deptTestEntry.totalTests++;
      if (isIp) deptTestEntry.ipTests++;
      else deptTestEntry.opTests++;
      if (isRural) {
        deptTestEntry.ruralTests++;
        if (isIp) deptTestEntry.ipRuralTests++;
        else deptTestEntry.opRuralTests++;
      } else {
        deptTestEntry.urbanTests++;
        if (isIp) deptTestEntry.ipUrbanTests++;
        else deptTestEntry.opUrbanTests++;
      }
    }

    const serviceGroups: MasterServiceGroupDayCount[] = Array.from(sgMap.values()).map((sg) => {
      const departments: MasterDepartmentDayCount[] = Array.from(sg.deptMap.values()).map((d) => {
        const deptTests: MasterTestItemDayCount[] = Array.from(d.testMap.values()).map((t) => ({
          testName: t.testName,
          totalTestsCount: t.totalTests,
          opTestsCount: t.opTests,
          ipTestsCount: t.ipTests,
          ruralTestsCount: t.ruralTests,
          urbanTestsCount: t.urbanTests,
          opRuralTestsCount: t.opRuralTests,
          opUrbanTestsCount: t.opUrbanTests,
          ipRuralTestsCount: t.ipRuralTests,
          ipUrbanTestsCount: t.ipUrbanTests,
        }));
        deptTests.sort((a, b) => b.totalTestsCount - a.totalTestsCount);

        return {
          departmentName: d.departmentName,
          totalTestsCount: d.totalTests,
          opTestsCount: d.opTests,
          ipTestsCount: d.ipTests,
          ruralTestsCount: d.ruralTests,
          urbanTestsCount: d.urbanTests,
          opRuralTestsCount: d.opRuralTests,
          opUrbanTestsCount: d.opUrbanTests,
          ipRuralTestsCount: d.ipRuralTests,
          ipUrbanTestsCount: d.ipUrbanTests,
          tests: deptTests,
        };
      });

      departments.sort((a, b) => b.totalTestsCount - a.totalTestsCount);

      const sgTests: MasterTestItemDayCount[] = Array.from(sg.testMap.values()).map((t) => ({
        testName: t.testName,
        totalTestsCount: t.totalTests,
        opTestsCount: t.opTests,
        ipTestsCount: t.ipTests,
        ruralTestsCount: t.ruralTests,
        urbanTestsCount: t.urbanTests,
        opRuralTestsCount: t.opRuralTests,
        opUrbanTestsCount: t.opUrbanTests,
        ipRuralTestsCount: t.ipRuralTests,
        ipUrbanTestsCount: t.ipUrbanTests,
      }));
      sgTests.sort((a, b) => b.totalTestsCount - a.totalTestsCount);

      return {
        serviceGroupName: sg.serviceGroupName,
        totalTestsCount: sg.totalTests,
        opTestsCount: sg.opTests,
        ipTestsCount: sg.ipTests,
        ruralTestsCount: sg.ruralTests,
        urbanTestsCount: sg.urbanTests,
        opRuralTestsCount: sg.opRuralTests,
        opUrbanTestsCount: sg.opUrbanTests,
        ipRuralTestsCount: sg.ipRuralTests,
        ipUrbanTestsCount: sg.ipUrbanTests,
        departments,
        tests: sgTests,
      };
    });

    serviceGroups.sort((a, b) => b.totalTestsCount - a.totalTestsCount);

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
        totalTestsCount: dayTotalTests,
        opTestsCount: dayOpTests,
        ipTestsCount: dayIpTests,
        ruralTestsCount: dayRuralTests,
        urbanTestsCount: dayUrbanTests,
        opRuralTestsCount: dayOpRuralTests,
        opUrbanTestsCount: dayOpUrbanTests,
        ipRuralTestsCount: dayIpRuralTests,
        ipUrbanTestsCount: dayIpUrbanTests,
      },
    };
  });

  if (!targetStore) {
    await saveStoredMasterTestData(store);
  }

  return {
    success: true,
    message: `Synchronized ${dateKeys.length} dates into Test Count Master Sheet.`,
    dateKeys,
  };
}

// POST: Save or merge diagnostic rows into Test Master Sheet
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const rows = Array.isArray(body) ? body : body.rows;
    const fileName = body.fileName || "Uploaded Diagnostic Report";

    if (!rows || !Array.isArray(rows) || rows.length === 0) {
      return NextResponse.json({ error: "No diagnostic rows provided." }, { status: 400 });
    }

    const result = await syncRowsToMasterTestStore(rows, fileName);
    return NextResponse.json(result, { status: 200 });
  } catch (err: unknown) {
    console.error("POST Master Test Count error:", err);
    return NextResponse.json(
      { error: "Failed to process test count diagnostic rows." },
      { status: 500 }
    );
  }
}

// DELETE: Delete specific date columns or month from Test Master Sheet
export async function DELETE(request: Request) {
  try {
    const body = await request.json();
    const { dates, month, clearAll } = body;
    const store = await getStoredMasterTestData();

    if (clearAll) {
      store.dates = {};
      await saveStoredMasterTestData(store);
      return NextResponse.json({ success: true, message: "Cleared all test master data." });
    }

    if (Array.isArray(dates) && dates.length > 0) {
      dates.forEach((d: string) => {
        delete store.dates[d];
      });
      await saveStoredMasterTestData(store);
      return NextResponse.json({
        success: true,
        message: `Deleted ${dates.length} date(s) from Test Count Master Sheet.`,
      });
    }

    if (month) {
      Object.entries(store.dates).forEach(([k, v]) => {
        if (v.monthKey === month) {
          delete store.dates[k];
        }
      });
      await saveStoredMasterTestData(store);
      return NextResponse.json({
        success: true,
        message: `Deleted month ${month} from Test Count Master Sheet.`,
      });
    }

    return NextResponse.json({ error: "No dates or month specified for deletion." }, { status: 400 });
  } catch (err: unknown) {
    console.error("DELETE Master Test Count error:", err);
    return NextResponse.json(
      { error: "Failed to delete from test count master sheet." },
      { status: 500 }
    );
  }
}
