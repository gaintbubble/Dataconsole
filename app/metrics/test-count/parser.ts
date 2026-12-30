import * as XLSX from "xlsx";
import {
  DiagnosticRow,
  ServiceGroupTestSummary,
  DepartmentTestCount,
  OverallTestSummary,
} from "./types";
import {
  extractDiagnosticHtmlRows,
  extractDiagnosticWorkbookRows,
  formatDiagnosticIsoToDisplay,
  normalizeDiagnosticDate,
} from "../diagnosticParserCore";

export interface ServiceGroupCollapseRule {
  id: string;
  displayName: string;
  sourceGroups: string[];
  enabled: boolean;
}

export function normalizeDate(val: unknown): { iso: string; display: string } | null {
  return normalizeDiagnosticDate(val);
}

export function formatIsoToDisplay(isoStr: string): string {
  return formatDiagnosticIsoToDisplay(isoStr);
}

export function parseDiagnosticHtml(htmlText: string): {
  rows: DiagnosticRow[];
  reportTitle: string;
  dateRange: string;
} {
  const { rows, reportTitle, dateRange } = extractDiagnosticHtmlRows(htmlText, {
    idSuffix: String(Date.now()),
    minCells: 5,
  });
  return { rows: rows as DiagnosticRow[], reportTitle, dateRange };
}

export function parseDiagnosticWorkbook(workbook: XLSX.WorkBook): {
  rows: DiagnosticRow[];
  reportTitle: string;
  dateRange: string;
} {
  const { rows, reportTitle, dateRange } = extractDiagnosticWorkbookRows(workbook, {
    idSuffix: String(Date.now()),
  });
  return { rows: rows as DiagnosticRow[], reportTitle, dateRange };
}

export function applyServiceGroupCollapses(
  rows: DiagnosticRow[],
  collapseRules: ServiceGroupCollapseRule[]
): DiagnosticRow[] {
  if (!collapseRules || collapseRules.length === 0) return rows;

  const lookup = new Map<string, string>();
  collapseRules.forEach((rule) => {
    if (rule.enabled && Array.isArray(rule.sourceGroups)) {
      const target = rule.displayName.trim();
      rule.sourceGroups.forEach((src) => {
        if (src && src.trim()) {
          lookup.set(src.trim().toLowerCase(), target);
        }
      });
    }
  });

  if (lookup.size === 0) return rows;

  return rows.map((r) => {
    const rawSg = (r.serviceGroupName || "").trim().toLowerCase();
    const collapsedName = lookup.get(rawSg);
    if (collapsedName) {
      return {
        ...r,
        serviceGroupName: collapsedName,
        originalServiceGroupName: r.serviceGroupName,
      };
    }
    return r;
  });
}

export function calculateServiceGroupTestSummaries(
  rows: DiagnosticRow[],
  getRowWeight?: (row: DiagnosticRow) => number
): {
  serviceGroups: ServiceGroupTestSummary[];
  overall: OverallTestSummary;
} {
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
        }
      >;
      totalTests: number;
      totalOp: number;
      totalIp: number;
      ruralTests: number;
      urbanTests: number;
      opRuralTests: number;
      opUrbanTests: number;
      ipRuralTests: number;
      ipUrbanTests: number;
    }
  >();

  let grandTotalTests = 0;
  let grandOpTests = 0;
  let grandIpTests = 0;
  let grandRuralTests = 0;
  let grandUrbanTests = 0;
  const deptSet = new Set<string>();

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const sg = (r.serviceGroupName || "Uncategorized").trim();
    const dept = (r.departmentName || "General").trim();
    const isIp = r.billType ? r.billType.toLowerCase().includes("ip") : false;
    const isRural = r.recordTypeName ? r.recordTypeName.toLowerCase().includes("rural") : false;
    const rawWeight = getRowWeight ? getRowWeight(r) : 1;
    const weight = Number.isFinite(rawWeight) && rawWeight >= 1 ? Math.floor(rawWeight) : 1;

    deptSet.add(dept);
    grandTotalTests += weight;
    if (isIp) grandIpTests += weight;
    else grandOpTests += weight;

    if (isRural) grandRuralTests += weight;
    else grandUrbanTests += weight;

    if (!sgMap.has(sg)) {
      sgMap.set(sg, {
        serviceGroupName: sg,
        deptMap: new Map(),
        totalTests: 0,
        totalOp: 0,
        totalIp: 0,
        ruralTests: 0,
        urbanTests: 0,
        opRuralTests: 0,
        opUrbanTests: 0,
        ipRuralTests: 0,
        ipUrbanTests: 0,
      });
    }

    const sgEntry = sgMap.get(sg)!;
    sgEntry.totalTests += weight;
    if (isIp) sgEntry.totalIp += weight;
    else sgEntry.totalOp += weight;

    if (isRural) {
      sgEntry.ruralTests += weight;
      if (isIp) sgEntry.ipRuralTests += weight;
      else sgEntry.opRuralTests += weight;
    } else {
      sgEntry.urbanTests += weight;
      if (isIp) sgEntry.ipUrbanTests += weight;
      else sgEntry.opUrbanTests += weight;
    }

    if (!sgEntry.deptMap.has(dept)) {
      sgEntry.deptMap.set(dept, {
        departmentName: dept,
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
    deptEntry.totalTests += weight;
    if (isIp) deptEntry.ipTests += weight;
    else deptEntry.opTests += weight;

    if (isRural) {
      deptEntry.ruralTests += weight;
      if (isIp) deptEntry.ipRuralTests += weight;
      else deptEntry.opRuralTests += weight;
    } else {
      deptEntry.urbanTests += weight;
      if (isIp) deptEntry.ipUrbanTests += weight;
      else deptEntry.opUrbanTests += weight;
    }
  }

  const serviceGroups: ServiceGroupTestSummary[] = Array.from(sgMap.values()).map((sg) => {
    const departments: DepartmentTestCount[] = Array.from(sg.deptMap.values()).map((d) => ({
      departmentName: d.departmentName,
      totalTests: d.totalTests,
      opTests: d.opTests,
      ipTests: d.ipTests,
      ruralTests: d.ruralTests,
      urbanTests: d.urbanTests,
      opRuralTests: d.opRuralTests,
      opUrbanTests: d.opUrbanTests,
      ipRuralTests: d.ipRuralTests,
      ipUrbanTests: d.ipUrbanTests,
    }));
    departments.sort((a, b) => b.totalTests - a.totalTests);

    return {
      serviceGroupName: sg.serviceGroupName,
      totalTests: sg.totalTests,
      totalOp: sg.totalOp,
      totalIp: sg.totalIp,
      ruralTests: sg.ruralTests,
      urbanTests: sg.urbanTests,
      opRuralTests: sg.opRuralTests,
      opUrbanTests: sg.opUrbanTests,
      ipRuralTests: sg.ipRuralTests,
      ipUrbanTests: sg.ipUrbanTests,
      departments,
    };
  });

  serviceGroups.sort((a, b) => b.totalTests - a.totalTests);

  const overall: OverallTestSummary = {
    totalRecords: rows.length,
    totalTests: grandTotalTests,
    totalOpTests: grandOpTests,
    totalIpTests: grandIpTests,
    totalRuralTests: grandRuralTests,
    totalUrbanTests: grandUrbanTests,
    totalServiceGroups: serviceGroups.length,
    totalDepartments: deptSet.size,
  };

  return { serviceGroups, overall };
}
