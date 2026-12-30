import * as XLSX from "xlsx";
import {
  DiagnosticRow,
  ServiceGroupSpecimenSummary,
  DepartmentSpecimenCount,
  OverallSpecimenSummary,
  ServiceGroupCollapseRule,
} from "./types";
import {
  extractDiagnosticHtmlRows,
  extractDiagnosticWorkbookRows,
  formatDiagnosticIsoToDisplay,
  normalizeDiagnosticDate,
} from "../diagnosticParserCore";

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
    minCells: 3,
  });
  return { rows: rows as DiagnosticRow[], reportTitle, dateRange };
}

export function parseDiagnosticWorkbook(buffer: ArrayBuffer): {
  rows: DiagnosticRow[];
  reportTitle: string;
  dateRange: string;
} {
  const wb = XLSX.read(buffer, { type: "array", cellFormula: false, cellHTML: false, cellText: false });
  const { rows, reportTitle, dateRange } = extractDiagnosticWorkbookRows(wb, {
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

function getSpecimenKey(r: DiagnosticRow): string {
  if (r.specimenNo && r.specimenNo.trim()) return r.specimenNo.trim();
  if (r.barcode && r.barcode.trim()) return r.barcode.trim();
  if (r.accessionNo && r.accessionNo.trim()) return r.accessionNo.trim();
  if (r.billNo && r.billNo.trim()) return r.billNo.trim();
  if (r.umrNo && r.umrNo.trim()) return r.umrNo.trim();
  return r.id;
}

export function calculateServiceGroupSpecimenSummaries(rows: DiagnosticRow[]): {
  serviceGroups: ServiceGroupSpecimenSummary[];
  overall: OverallSpecimenSummary;
} {
  const sgMap = new Map<
    string,
    {
      serviceGroupName: string;
      deptMap: Map<
        string,
        {
          departmentName: string;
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
      >;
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
  >();

  const grandAllSpecimens = new Set<string>();
  const grandOpSpecimens = new Set<string>();
  const grandIpSpecimens = new Set<string>();
  const grandRuralSpecimens = new Set<string>();
  const grandUrbanSpecimens = new Set<string>();
  const deptSet = new Set<string>();

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const sg = (r.serviceGroupName || "Uncategorized").trim();
    const dept = (r.departmentName || "General").trim();
    const isIp = r.billType ? r.billType.toLowerCase().includes("ip") : false;
    const isRural = r.recordTypeName ? r.recordTypeName.toLowerCase().includes("rural") : false;
    const specKey = getSpecimenKey(r);

    deptSet.add(dept);
    grandAllSpecimens.add(specKey);
    if (isIp) grandIpSpecimens.add(specKey);
    else grandOpSpecimens.add(specKey);

    if (isRural) grandRuralSpecimens.add(specKey);
    else grandUrbanSpecimens.add(specKey);

    if (!sgMap.has(sg)) {
      sgMap.set(sg, {
        serviceGroupName: sg,
        deptMap: new Map(),
        allSpecimens: new Set(),
        opSpecimens: new Set(),
        ipSpecimens: new Set(),
        ruralSpecimens: new Set(),
        urbanSpecimens: new Set(),
        opRuralSpecimens: new Set(),
        opUrbanSpecimens: new Set(),
        ipRuralSpecimens: new Set(),
        ipUrbanSpecimens: new Set(),
      });
    }

    const sgEntry = sgMap.get(sg)!;
    sgEntry.allSpecimens.add(specKey);
    if (isIp) sgEntry.ipSpecimens.add(specKey);
    else sgEntry.opSpecimens.add(specKey);

    if (isRural) {
      sgEntry.ruralSpecimens.add(specKey);
      if (isIp) sgEntry.ipRuralSpecimens.add(specKey);
      else sgEntry.opRuralSpecimens.add(specKey);
    } else {
      sgEntry.urbanSpecimens.add(specKey);
      if (isIp) sgEntry.ipUrbanSpecimens.add(specKey);
      else sgEntry.opUrbanSpecimens.add(specKey);
    }

    if (!sgEntry.deptMap.has(dept)) {
      sgEntry.deptMap.set(dept, {
        departmentName: dept,
        allSpecimens: new Set(),
        opSpecimens: new Set(),
        ipSpecimens: new Set(),
        ruralSpecimens: new Set(),
        urbanSpecimens: new Set(),
        opRuralSpecimens: new Set(),
        opUrbanSpecimens: new Set(),
        ipRuralSpecimens: new Set(),
        ipUrbanSpecimens: new Set(),
      });
    }

    const deptEntry = sgEntry.deptMap.get(dept)!;
    deptEntry.allSpecimens.add(specKey);
    if (isIp) deptEntry.ipSpecimens.add(specKey);
    else deptEntry.opSpecimens.add(specKey);

    if (isRural) {
      deptEntry.ruralSpecimens.add(specKey);
      if (isIp) deptEntry.ipRuralSpecimens.add(specKey);
      else deptEntry.opRuralSpecimens.add(specKey);
    } else {
      deptEntry.urbanSpecimens.add(specKey);
      if (isIp) deptEntry.ipUrbanSpecimens.add(specKey);
      else deptEntry.opUrbanSpecimens.add(specKey);
    }
  }

  const serviceGroups: ServiceGroupSpecimenSummary[] = Array.from(sgMap.values()).map((sg) => {
    const departments: DepartmentSpecimenCount[] = Array.from(sg.deptMap.values()).map((d) => ({
      departmentName: d.departmentName,
      totalSpecimens: d.allSpecimens.size,
      opSpecimens: d.opSpecimens.size,
      ipSpecimens: d.ipSpecimens.size,
      ruralSpecimens: d.ruralSpecimens.size,
      urbanSpecimens: d.urbanSpecimens.size,
      opRuralSpecimens: d.opRuralSpecimens.size,
      opUrbanSpecimens: d.opUrbanSpecimens.size,
      ipRuralSpecimens: d.ipRuralSpecimens.size,
      ipUrbanSpecimens: d.ipUrbanSpecimens.size,
    }));
    departments.sort((a, b) => b.totalSpecimens - a.totalSpecimens);

    return {
      serviceGroupName: sg.serviceGroupName,
      totalSpecimens: sg.allSpecimens.size,
      totalOp: sg.opSpecimens.size,
      totalIp: sg.ipSpecimens.size,
      ruralSpecimens: sg.ruralSpecimens.size,
      urbanSpecimens: sg.urbanSpecimens.size,
      opRuralSpecimens: sg.opRuralSpecimens.size,
      opUrbanSpecimens: sg.opUrbanSpecimens.size,
      ipRuralSpecimens: sg.ipRuralSpecimens.size,
      ipUrbanSpecimens: sg.ipUrbanSpecimens.size,
      departments,
    };
  });

  serviceGroups.sort((a, b) => b.totalSpecimens - a.totalSpecimens);

  const overall: OverallSpecimenSummary = {
    totalRecords: rows.length,
    totalSpecimens: grandAllSpecimens.size,
    totalOpSpecimens: grandOpSpecimens.size,
    totalIpSpecimens: grandIpSpecimens.size,
    totalRuralSpecimens: grandRuralSpecimens.size,
    totalUrbanSpecimens: grandUrbanSpecimens.size,
    totalServiceGroups: serviceGroups.length,
    totalDepartments: deptSet.size,
  };

  return { serviceGroups, overall };
}
