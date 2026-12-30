import * as XLSX from "xlsx";
import { DiagnosticRow, ServiceGroupSummary, DepartmentGroupCount, OverallSummary, ServiceGroupCollapseRule } from "./types";
import {
  extractDiagnosticHtmlRows,
  extractDiagnosticWorkbookRows,
  formatDiagnosticIsoToDisplay,
  normalizeDiagnosticDate,
} from "../diagnosticParserCore";

export function parseDiagnosticHtml(htmlText: string): {
  rows: DiagnosticRow[];
  reportTitle: string;
  dateRange: string;
} {
  const { rows, reportTitle, dateRange } = extractDiagnosticHtmlRows(htmlText, {
    departmentName: "GENERAL",
    serviceGroupName: "GENERAL",
  });
  return { rows: rows as DiagnosticRow[], reportTitle, dateRange };
}

export function parseDiagnosticWorkbook(buffer: ArrayBuffer): {
  rows: DiagnosticRow[];
  reportTitle: string;
  dateRange: string;
} {
  const workbook = XLSX.read(buffer, { type: "array", cellFormula: false, cellHTML: false, cellText: false });
  const { rows, reportTitle, dateRange } = extractDiagnosticWorkbookRows(workbook, {
    departmentName: "GENERAL",
    serviceGroupName: "GENERAL",
  });
  return { rows: rows as DiagnosticRow[], reportTitle, dateRange };
}

export function calculateServiceGroupSummaries(rows: DiagnosticRow[]): {
  serviceGroups: ServiceGroupSummary[];
  overall: OverallSummary;
} {
  const globalBills = new Set<string>();
  const globalUmrs = new Set<string>();
  const globalIpBills = new Set<string>();
  const globalOpBills = new Set<string>();
  const globalIpUmrs = new Set<string>();
  const globalOpUmrs = new Set<string>();
  const globalDepts = new Set<string>();

  interface DeptStats {
    deptName: string;
    deptBills: Set<string>;
    deptUmrs: Set<string>;
    deptIpBills: Set<string>;
    deptOpBills: Set<string>;
    deptIpUmrs: Set<string>;
    deptOpUmrs: Set<string>;
    totalTests: number;
  }

  const sgMap = new Map<string, Map<string, DeptStats>>();

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const sg = row.serviceGroupName || "Uncategorized";
    const dept = row.departmentName || "General";
    const bill = row.billNo;
    const umr = row.umrNo;
    const isIp = row.billType ? row.billType.toLowerCase().includes("ip") : false;

    if (bill) {
      globalBills.add(bill);
      if (isIp) globalIpBills.add(bill);
      else globalOpBills.add(bill);
    }
    if (umr) {
      globalUmrs.add(umr);
      if (isIp) globalIpUmrs.add(umr);
      else globalOpUmrs.add(umr);
    }
    if (dept) globalDepts.add(dept);

    let deptMap = sgMap.get(sg);
    if (!deptMap) {
      deptMap = new Map();
      sgMap.set(sg, deptMap);
    }
    let stats = deptMap.get(dept);
    if (!stats) {
      stats = {
        deptName: dept,
        deptBills: new Set(),
        deptUmrs: new Set(),
        deptIpBills: new Set(),
        deptOpBills: new Set(),
        deptIpUmrs: new Set(),
        deptOpUmrs: new Set(),
        totalTests: 0,
      };
      deptMap.set(dept, stats);
    }
    stats.totalTests++;
    if (bill) {
      stats.deptBills.add(bill);
      if (isIp) stats.deptIpBills.add(bill);
      else stats.deptOpBills.add(bill);
    }
    if (umr) {
      stats.deptUmrs.add(umr);
      if (isIp) stats.deptIpUmrs.add(umr);
      else stats.deptOpUmrs.add(umr);
    }
  }

  const serviceGroups: ServiceGroupSummary[] = [];

  sgMap.forEach((deptMap, sgName) => {
    const departments: DepartmentGroupCount[] = [];
    const sgBills = new Set<string>();
    const sgUmrs = new Set<string>();
    let sgTests = 0;
    let sgOp = 0;
    let sgIp = 0;

    deptMap.forEach((stats, deptName) => {
      const opCount = stats.deptOpUmrs.size;
      const ipCount = stats.deptIpUmrs.size;
      sgOp += opCount;
      sgIp += ipCount;
      sgTests += stats.totalTests;

      stats.deptBills.forEach(b => sgBills.add(b));
      stats.deptUmrs.forEach(u => sgUmrs.add(u));

      departments.push({
        departmentName: deptName,
        uniqueBillCount: stats.deptBills.size,
        uniqueUmrCount: stats.deptUmrs.size,
        totalTests: stats.totalTests,
        ipBillsCount: stats.deptIpBills.size,
        opBillsCount: stats.deptOpBills.size,
        ipUmrCount: ipCount,
        opUmrCount: opCount,
        bills: [],
        umrs: [],
        patientList: [],
      });
    });

    departments.sort((a, b) => (b.opUmrCount + b.ipUmrCount) - (a.opUmrCount + a.ipUmrCount) || a.departmentName.localeCompare(b.departmentName));

    serviceGroups.push({
      serviceGroupName: sgName,
      totalUniqueBills: sgBills.size,
      totalUniqueUmrs: sgUmrs.size,
      totalTests: sgTests,
      totalOp: sgOp,
      totalIp: sgIp,
      totalCount: sgOp + sgIp,
      departments,
    });
  });

  serviceGroups.sort((a, b) => a.serviceGroupName.localeCompare(b.serviceGroupName));

  const overall: OverallSummary = {
    totalRecords: rows.length,
    overallUniqueBills: globalBills.size,
    overallUniqueUmrs: globalUmrs.size,
    totalServiceGroups: sgMap.size,
    totalDepartments: globalDepts.size,
    totalIpBills: globalIpBills.size,
    totalOpBills: globalOpBills.size,
    totalIpUmrs: globalIpUmrs.size,
    totalOpUmrs: globalOpUmrs.size,
    reportTitle: "OPD Reports / Diagnostic Services",
    dateRange: "01-Nov-2026",
  };

  return { serviceGroups, overall };
}

/**
 * Collapses (merges) specified Service Groups according to user-defined collapse rules.
 * Department data across collapsed groups is merged and summed (OP & IP),
 * and the group is displayed under the user's custom Display Name.
 */
export function applyServiceGroupCollapses(
  serviceGroups: ServiceGroupSummary[],
  collapseRules: ServiceGroupCollapseRule[]
): ServiceGroupSummary[] {
  if (!collapseRules || collapseRules.length === 0) {
    return serviceGroups;
  }

  const activeRules = collapseRules.filter(
    r => r.enabled && r.displayName.trim() && Array.isArray(r.sourceGroups) && r.sourceGroups.length >= 2
  );

  if (activeRules.length === 0) {
    return serviceGroups;
  }

  // Set of original group names consumed by active collapse rules
  const consumedOriginalNames = new Set<string>();
  const collapsedGroups: ServiceGroupSummary[] = [];

  for (const rule of activeRules) {
    const sourceSet = new Set(rule.sourceGroups.map(s => s.trim().toLowerCase()));

    // Find all matching groups present in this report
    const matchedGroups = serviceGroups.filter(sg =>
      sourceSet.has(sg.serviceGroupName.trim().toLowerCase())
    );

    if (matchedGroups.length === 0) {
      continue;
    }

    // Mark these original names as consumed
    matchedGroups.forEach(sg => {
      consumedOriginalNames.add(sg.serviceGroupName.trim().toLowerCase());
    });

    // Merge departments across the matched groups: sum OP and IP
    const deptMap = new Map<string, DepartmentGroupCount>();
    const allBills = new Set<string>();
    const allUmrs = new Set<string>();
    let totalTests = 0;
    let totalOp = 0;
    let totalIp = 0;

    matchedGroups.forEach(sg => {
      sg.departments.forEach(dept => {
        const key = dept.departmentName.trim().toLowerCase();

        dept.bills.forEach(b => allBills.add(b));
        dept.umrs.forEach(u => allUmrs.add(u));
        totalTests += dept.totalTests;

        if (!deptMap.has(key)) {
          deptMap.set(key, {
            departmentName: dept.departmentName.trim(),
            uniqueBillCount: dept.uniqueBillCount,
            uniqueUmrCount: dept.uniqueUmrCount,
            totalTests: dept.totalTests,
            ipBillsCount: dept.ipBillsCount,
            opBillsCount: dept.opBillsCount,
            ipUmrCount: dept.ipUmrCount,
            opUmrCount: dept.opUmrCount,
            bills: [],
            umrs: [],
            patientList: [],
          });
        } else {
          const existing = deptMap.get(key)!;
          // SUM OP and IP counts as requested:
          // e.g. X: OP 10, IP 20 and Y: OP 6, IP 8 => OP 16, IP 28
          existing.opUmrCount += dept.opUmrCount;
          existing.ipUmrCount += dept.ipUmrCount;
          existing.totalTests += dept.totalTests;
          existing.ipBillsCount += dept.ipBillsCount;
          existing.opBillsCount += dept.opBillsCount;
          existing.uniqueBillCount += dept.uniqueBillCount;
          existing.uniqueUmrCount += dept.uniqueUmrCount;
        }
      });
    });

    const mergedDepartments = Array.from(deptMap.values());
    mergedDepartments.sort((a, b) =>
      (b.opUmrCount + b.ipUmrCount) - (a.opUmrCount + a.ipUmrCount) ||
      a.departmentName.localeCompare(b.departmentName)
    );

    mergedDepartments.forEach(d => {
      totalOp += d.opUmrCount;
      totalIp += d.ipUmrCount;
    });

    collapsedGroups.push({
      serviceGroupName: rule.displayName.trim(),
      totalUniqueBills: allBills.size,
      totalUniqueUmrs: allUmrs.size,
      totalTests,
      totalOp,
      totalIp,
      totalCount: totalOp + totalIp,
      departments: mergedDepartments,
    });
  }

  // Include original groups that were not consumed by any collapse rule
  const remainingOriginalGroups = serviceGroups.filter(
    sg => !consumedOriginalNames.has(sg.serviceGroupName.trim().toLowerCase())
  );

  const result = [...collapsedGroups, ...remainingOriginalGroups];
  result.sort((a, b) => a.serviceGroupName.localeCompare(b.serviceGroupName));

  return result;
}

const MONTH_NAMES = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// Normalizes any diagnostic date string, serial number, or Date instance to a comparable "YYYY-MM-DD" key and display "DD-MMM-YYYY"
export function normalizeDate(val: unknown): { iso: string; display: string } | null {
  if (val === null || val === undefined) return null;

  // Handle Date instance
  if (val instanceof Date) {
    if (isNaN(val.getTime())) return null;
    const y = val.getFullYear();
    const m = val.getMonth() + 1;
    const d = val.getDate();
    const iso = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const display = `${String(d).padStart(2, "0")}-${MONTH_SHORT[m - 1] || String(m).padStart(2, "0")}-${y}`;
    return { iso, display };
  }

  // Handle Excel serial date numbers (e.g. 46327 or 46327.091782407406) or numeric string
  let numVal: number | null = null;
  if (typeof val === "number") {
    numVal = val;
  } else if (typeof val === "string") {
    const trimmed = val.trim();
    if (/^\d+(\.\d+)?$/.test(trimmed)) {
      const parsedNum = parseFloat(trimmed);
      if (!isNaN(parsedNum)) numVal = parsedNum;
    }
  }

  if (numVal !== null && numVal >= 20000 && numVal <= 80000) {
    try {
      const parsed = XLSX.SSF.parse_date_code(numVal);
      if (parsed && parsed.y && parsed.m && parsed.d) {
        const y = parsed.y;
        const m = parsed.m;
        const d = parsed.d;
        const iso = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
        const display = `${String(d).padStart(2, "0")}-${MONTH_SHORT[m - 1] || String(m).padStart(2, "0")}-${y}`;
        return { iso, display };
      }
    } catch {
      // Fall through to string parsing
    }
  }

  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  
  // Format 1: 01-Nov-2026 or 01-Nov-2026 02:12:00
  const matchDmyAlpha = trimmed.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})/);
  if (matchDmyAlpha) {
    const day = matchDmyAlpha[1].padStart(2, "0");
    const mStr = matchDmyAlpha[2].toLowerCase();
    const mIdx = MONTH_NAMES.indexOf(mStr);
    const year = matchDmyAlpha[3];
    if (mIdx !== -1) {
      const month = String(mIdx + 1).padStart(2, "0");
      const displayMonth = matchDmyAlpha[2].charAt(0).toUpperCase() + matchDmyAlpha[2].slice(1).toLowerCase();
      return {
        iso: `${year}-${month}-${day}`,
        display: `${day}-${displayMonth}-${year}`,
      };
    }
  }

  // Format 2: 2026-11-01 or 2026-11-01T...
  const matchIso = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (matchIso) {
    const year = matchIso[1];
    const month = matchIso[2].padStart(2, "0");
    const day = matchIso[3].padStart(2, "0");
    const mIdx = parseInt(month, 10) - 1;
    const mName = MONTH_SHORT[mIdx] || month;
    return {
      iso: `${year}-${month}-${day}`,
      display: `${day}-${mName}-${year}`,
    };
  }

  // Format 3: 01/11/2026 or 01-11-2026
  const matchSlash = trimmed.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})/);
  if (matchSlash) {
    const day = matchSlash[1].padStart(2, "0");
    const month = matchSlash[2].padStart(2, "0");
    const year = matchSlash[3];
    const mIdx = parseInt(month, 10) - 1;
    if (mIdx >= 0 && mIdx < 12) {
      const mName = MONTH_SHORT[mIdx] || month;
      return {
        iso: `${year}-${month}-${day}`,
        display: `${day}-${mName}-${year}`,
      };
    }
  }

  // Fallback: standard Date parsing
  const parsedDate = new Date(trimmed);
  if (!isNaN(parsedDate.getTime()) && parsedDate.getFullYear() > 1990 && parsedDate.getFullYear() < 2100) {
    const y = parsedDate.getFullYear();
    const m = parsedDate.getMonth() + 1;
    const d = parsedDate.getDate();
    const iso = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const display = `${String(d).padStart(2, "0")}-${MONTH_SHORT[m - 1] || String(m).padStart(2, "0")}-${y}`;
    return { iso, display };
  }

  return null;
}

export function formatIsoToDisplay(iso: string): string {
  if (!iso) return "";
  const parts = iso.split("-");
  if (parts.length === 3) {
    const year = parts[0];
    const monthIdx = parseInt(parts[1], 10) - 1;
    const day = parts[2].padStart(2, "0");
    const month = MONTH_SHORT[monthIdx] || parts[1];
    return `${day}-${month}-${year}`;
  }
  return iso;
}
