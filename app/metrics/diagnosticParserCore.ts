import * as XLSX from "xlsx";

export interface BaseDiagnosticRow {
  id: string;
  billType: string;
  umrNo: string;
  billNo: string;
  admnNo: string;
  billDt: string;
  patientName: string;
  resPersonName: string;
  imrDt: string;
  imrNo: string;
  gender: string;
  age: string;
  doctorName: string;
  departmentName: string;
  serviceGroupName: string;
  originalServiceGroupName?: string;
  serviceDeptName: string;
  serviceName: string;
  serviceTypeName: string;
  amount: number;
  concessionAmount: number;
  netAmount: number;
  createdBy: string;
  recordTypeName: string;
  companyName: string;
  locationName: string;
  specimenNo?: string;
  specimenName?: string;
  sampleType?: string;
  accessionNo?: string;
  barcode?: string;
}

const MONTH_NAMES = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * Normalizes any diagnostic date string, Excel serial number, or Date instance
 * to an ISO "YYYY-MM-DD" key and a display "DD-MMM-YYYY" string.
 */
export function normalizeDiagnosticDate(val: unknown): { iso: string; display: string } | null {
  if (val === null || val === undefined) return null;

  if (val instanceof Date) {
    if (isNaN(val.getTime())) return null;
    const y = val.getFullYear();
    const m = val.getMonth() + 1;
    const d = val.getDate();
    const iso = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const display = `${String(d).padStart(2, "0")}-${MONTH_SHORT[m - 1] || String(m).padStart(2, "0")}-${y}`;
    return { iso, display };
  }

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
      const displayMonth = MONTH_SHORT[mIdx];
      return {
        iso: `${year}-${month}-${day}`,
        display: `${day}-${displayMonth}-${year}`,
      };
    }
  }

  // Format 2: 2026-11-28 or 2026-11-28 17:04:16 or 2026-11-28T...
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

  // Format 3: 01/11/2026 or 01-11-2026 (or MM/DD/YY fallback like 11/28/26)
  const matchSlash = trimmed.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{2,4})/);
  if (matchSlash) {
    const p1 = parseInt(matchSlash[1], 10);
    const p2 = parseInt(matchSlash[2], 10);
    const yearStr = matchSlash[3].length === 2 ? `20${matchSlash[3]}` : matchSlash[3];
    // If second part > 12 and first <= 12, it's MM/DD/YY(YY)
    const isMdy = p1 <= 12 && p2 > 12;
    const day = String(isMdy ? p2 : p1).padStart(2, "0");
    const monthNum = isMdy ? p1 : p2;
    const month = String(monthNum).padStart(2, "0");
    const mIdx = monthNum - 1;
    if (mIdx >= 0 && mIdx < 12) {
      const mName = MONTH_SHORT[mIdx] || month;
      return {
        iso: `${yearStr}-${month}-${day}`,
        display: `${day}-${mName}-${yearStr}`,
      };
    }
  }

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

export function formatDiagnosticIsoToDisplay(iso: string): string {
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

type DiagnosticColTarget = keyof BaseDiagnosticRow | "collectionDt";

function normalizeHeaderToken(col: string): string {
  return col.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * Detects whether a row represents the diagnostic table header in either
 * the legacy template (Bill Type + Umr No / Service Group) or the new
 * specimen-collection template (UMR_NO + COLLECTION_DT / BILL_NO / SERVICE_NAME / SERVICE_GROUP_NAME).
 */
export function isDiagnosticHeaderRow(cells: Array<string | number | boolean | null | undefined>): boolean {
  const tokens = new Set(cells.map((c) => normalizeHeaderToken(String(c ?? ""))).filter(Boolean));
  if (tokens.size === 0) return false;

  const hasLegacyBillType = tokens.has("billtype") && (tokens.has("umrno") || tokens.has("servicegroup") || tokens.has("servicegroupname"));
  const hasNewSchema =
    (tokens.has("umrno") || tokens.has("umr")) &&
    (tokens.has("collectiondt") || tokens.has("billno") || tokens.has("servicename") || tokens.has("servicegroupname"));

  return hasLegacyBillType || hasNewSchema;
}

/**
 * Maps header column indices to DiagnosticRow fields, supporting both legacy
 * report exports and the new UPPER_SNAKE_CASE template.
 */
export function buildDiagnosticColMap(headerCols: string[]): Record<number, DiagnosticColTarget> {
  const colMap: Record<number, DiagnosticColTarget> = {};
  const hasConsultationCol = headerCols.some((col) => {
    const t = normalizeHeaderToken(col);
    return t === "consultationname" || t.includes("consultation");
  });

  headerCols.forEach((col, idx) => {
    const c = normalizeHeaderToken(col);
    if (!c) return;

    if (c === "collectiondt" || c === "collectiondate") colMap[idx] = "collectionDt";
    else if (c === "billtype" || c.includes("billtype")) colMap[idx] = "billType";
    else if (c === "umrno" || c === "umr" || c.includes("umrno")) colMap[idx] = "umrNo";
    else if (c === "billno" || c.includes("billno")) colMap[idx] = "billNo";
    else if (c === "admnno" || c.includes("admnno") || c.includes("admission")) colMap[idx] = "admnNo";
    else if (c === "billdt" || c === "billdate" || c.includes("billdt") || c.includes("billdate")) colMap[idx] = "billDt";
    else if (c === "patientname" || c === "name" || c.includes("patientname")) colMap[idx] = "patientName";
    else if (c === "respersonname" || c.includes("resperson")) colMap[idx] = "resPersonName";
    else if (c === "imrdt" || c.includes("imrdt")) colMap[idx] = "imrDt";
    else if (c === "imrno" || c.includes("imrno")) colMap[idx] = "imrNo";
    else if (c === "gender" || c === "sex") colMap[idx] = "gender";
    else if (c === "age") colMap[idx] = "age";
    else if (c === "doctorname" || c === "consultationname" || c.includes("doctor") || c.includes("consultation")) colMap[idx] = "doctorName";
    // In the new template (which has CONSULTATION_NAME), DEPARTMENT holds the lab section
    // (e.g. LABORATORY MEDICINE / MICROBIOLOGY), so clinical Department comes from
    // CONSULTATION_NAME mapping instead of the DEPARTMENT column.
    else if (!hasConsultationCol && (c === "departmentname" || c === "department")) colMap[idx] = "departmentName";
    else if (c === "servicegroupname" || c === "servicegroup" || c.includes("servicegroup")) colMap[idx] = "serviceGroupName";
    else if (c === "servicedeptname" || c.includes("servicedept")) colMap[idx] = "serviceDeptName";
    else if (c === "servicename" || c === "testname" || c.includes("servicename")) colMap[idx] = "serviceName";
    else if (c === "servicetypename" || c.includes("servicetype")) colMap[idx] = "serviceTypeName";
    else if (c === "amount") colMap[idx] = "amount";
    else if (c === "concessionamount" || c.includes("concession")) colMap[idx] = "concessionAmount";
    else if (c === "netamount" || c.includes("netamount")) colMap[idx] = "netAmount";
    else if (c === "createby" || c === "createdby" || c.includes("createby") || c.includes("createdby")) colMap[idx] = "createdBy";
    else if (c === "recordtypename" || c.includes("recordtype")) colMap[idx] = "recordTypeName";
    else if (c === "companyname" || c.includes("company")) colMap[idx] = "companyName";
    else if (c === "locationname" || c === "location") colMap[idx] = "locationName";
    else if (c === "specimenno" || c === "specimenid" || c === "sampleno" || c === "sampleid") colMap[idx] = "specimenNo";
    else if (c === "specimenname" || c === "specimentype" || c === "specimen" || c === "sample") colMap[idx] = "specimenName";
    else if (c === "sampletype") colMap[idx] = "sampleType";
    else if (c === "accessionno") colMap[idx] = "accessionNo";
    else if (c === "barcode") colMap[idx] = "barcode";
  });

  return colMap;
}

const NUMERIC_FIELDS = new Set<DiagnosticColTarget>(["amount", "concessionAmount", "netAmount"]);

/**
 * Extracts a normalized BaseDiagnosticRow from a raw HTML/Excel/CSV row.
 * Prioritizes COLLECTION_DT over BILL_DT for billDt, and derives recordTypeName
 * from CREATEBY ("MVR" -> "Urban", any other non-empty ID -> "Rural") when absent.
 */
export function buildDiagnosticRowFromCells(
  cells: Array<string | number | boolean | null | undefined>,
  colMap: Record<number, DiagnosticColTarget>,
  rowIndex: number,
  defaults: { departmentName?: string; serviceGroupName?: string; idSuffix?: string } = {}
): BaseDiagnosticRow | null {
  const rowObj: BaseDiagnosticRow = {
    id: defaults.idSuffix ? `row-${rowIndex}-${defaults.idSuffix}` : `row-${rowIndex}`,
    billType: "",
    umrNo: "",
    billNo: "",
    admnNo: "",
    billDt: "",
    patientName: "",
    resPersonName: "",
    imrDt: "",
    imrNo: "",
    gender: "",
    age: "",
    doctorName: "",
    departmentName: defaults.departmentName ?? "",
    serviceGroupName: defaults.serviceGroupName ?? "",
    serviceDeptName: "",
    serviceName: "",
    serviceTypeName: "",
    amount: 0,
    concessionAmount: 0,
    netAmount: 0,
    createdBy: "",
    recordTypeName: "",
    companyName: "",
    locationName: "",
  };

  let rawCollectionDt: unknown = "";
  let rawBillDt: unknown = "";
  let rawImrDt: unknown = "";

  const rowRecord = rowObj as unknown as Record<string, unknown>;
  for (const [idxStr, field] of Object.entries(colMap)) {
    const idx = Number(idxStr);
    const cell = cells[idx];
    if (cell === undefined || cell === null) continue;
    const strVal = String(cell).trim();
    if (!strVal) continue;

    if (field === "collectionDt") {
      rawCollectionDt = cell;
    } else if (field === "billDt") {
      rawBillDt = cell;
    } else if (field === "imrDt") {
      rawImrDt = cell;
    } else if (NUMERIC_FIELDS.has(field)) {
      rowRecord[field] = parseFloat(strVal.replace(/[^0-9.-]/g, "")) || 0;
    } else {
      rowRecord[field] = strVal;
    }
  }

  // COLLECTION_DT takes precedence over BILL_DT as the primary row date
  const primaryDateInput = rawCollectionDt !== "" ? rawCollectionDt : rawBillDt;
  if (primaryDateInput !== "") {
    const norm = normalizeDiagnosticDate(primaryDateInput);
    rowObj.billDt = norm ? norm.display : String(primaryDateInput).trim();
  }

  if (rawImrDt !== "") {
    const norm = normalizeDiagnosticDate(rawImrDt);
    rowObj.imrDt = norm ? norm.display : String(rawImrDt).trim();
  }

  const hasMappedDeptCol = Object.values(colMap).includes("departmentName");
  if (!hasMappedDeptCol && rowObj.doctorName.trim()) {
    rowObj.departmentName = "";
  }
  if (rowObj.departmentName) rowObj.departmentName = rowObj.departmentName.trim();
  if (rowObj.serviceGroupName) rowObj.serviceGroupName = rowObj.serviceGroupName.trim();

  // Derive Rural / Urban from CREATEBY when Record Type Name is not explicitly provided:
  // "MVR" -> Urban; any other non-empty ID -> Rural.
  if (!rowObj.recordTypeName.trim()) {
    const creator = rowObj.createdBy.trim();
    if (creator) {
      rowObj.recordTypeName = creator.toUpperCase() === "MVR" ? "Urban" : "Rural";
    }
  }

  // Derive OP / IP from ADMN_NO when Bill Type is not explicitly provided:
  // Any admission number containing "IP" (e.g. IP261128207) -> "IP"; otherwise -> "OP".
  if (!rowObj.billType.trim()) {
    const admn = rowObj.admnNo.trim();
    rowObj.billType = admn.toUpperCase().includes("IP") ? "IP" : "OP";
  }

  if (!rowObj.umrNo && !rowObj.billNo && !rowObj.patientName && !rowObj.serviceName) {
    return null;
  }

  return rowObj;
}

export function extractDiagnosticHtmlRows(
  htmlText: string,
  defaults: { departmentName?: string; serviceGroupName?: string; idSuffix?: string; minCells?: number } = {}
): { rows: BaseDiagnosticRow[]; reportTitle: string; dateRange: string } {
  let reportTitle = "OPD Reports / Diagnostic Services";
  let dateRange = "";
  let headerIndex = -1;
  let headerCols: string[] = [];

  const trRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  const tdRegex = /<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi;

  const rawRows: string[][] = [];
  let trMatch: RegExpExecArray | null;

  while ((trMatch = trRegex.exec(htmlText)) !== null) {
    const trContent = trMatch[1];
    const cells: string[] = [];
    let tdMatch: RegExpExecArray | null;

    while ((tdMatch = tdRegex.exec(trContent)) !== null) {
      let c = tdMatch[1];
      if (c.indexOf("<") !== -1) c = c.replace(/<[^>]+>/g, "");
      if (c.indexOf("&") !== -1) {
        c = c
          .replace(/&amp;/g, "&")
          .replace(/&nbsp;/g, " ")
          .replace(/&#39;/g, "'")
          .replace(/&quot;/g, '"')
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">");
      }
      cells.push(c.trim());
    }

    if (cells.length === 0) continue;

    if (headerIndex === -1) {
      if (isDiagnosticHeaderRow(cells)) {
        headerIndex = rawRows.length;
        headerCols = cells;
      } else if (cells.length === 1) {
        const txt = cells[0];
        if (txt.includes("OPD") || txt.includes("DIAGNOSTIC")) reportTitle = txt;
        else if (txt.includes("To") || txt.includes("202")) dateRange = txt;
      }
    }

    rawRows.push(cells);
  }

  if (headerIndex === -1) {
    throw new Error("Could not find table header row with diagnostic columns (e.g. 'UMR_NO' / 'COLLECTION_DT' or 'Bill Type' / 'Umr No').");
  }

  const colMap = buildDiagnosticColMap(headerCols);
  const rows: BaseDiagnosticRow[] = [];
  const minCells = defaults.minCells ?? 1;

  for (let r = headerIndex + 1; r < rawRows.length; r++) {
    const cells = rawRows[r];
    if (cells.length < minCells) continue;

    const firstText = cells[0]?.toLowerCase() || "";
    if (firstText.startsWith("total") || firstText === "grand total") continue;

    const rowObj = buildDiagnosticRowFromCells(cells, colMap, r, defaults);
    if (rowObj) rows.push(rowObj);
  }

  return { rows, reportTitle, dateRange };
}

export function extractDiagnosticWorkbookRows(
  workbook: XLSX.WorkBook,
  defaults: { departmentName?: string; serviceGroupName?: string; idSuffix?: string } = {}
): { rows: BaseDiagnosticRow[]; reportTitle: string; dateRange: string } {
  const sheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) throw new Error("Excel sheet is empty.");

  const rawJson: Array<Array<string | number | boolean | null>> = XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    defval: "",
    raw: true,
  });

  let reportTitle = "OPD Reports / Diagnostic Services";
  let dateRange = "";
  let headerIndex = -1;
  let headerCols: string[] = [];

  for (let i = 0; i < Math.min(rawJson.length, 25); i++) {
    const row = rawJson[i];
    if (!Array.isArray(row) || row.length === 0) continue;

    if (isDiagnosticHeaderRow(row)) {
      headerIndex = i;
      headerCols = row.map((c) => String(c ?? "").trim());
      break;
    }

    if (row.length === 1 || row.filter(Boolean).length === 1) {
      const txt = String(row.find(Boolean) || "").trim();
      if (txt.includes("OPD") || txt.includes("DIAGNOSTIC")) reportTitle = txt;
      else if (txt.includes("To") || txt.includes("202")) dateRange = txt;
    }
  }

  if (headerIndex === -1) {
    throw new Error("Could not find table header row in file with diagnostic columns (e.g. 'UMR_NO' / 'COLLECTION_DT' or 'Bill Type' / 'Umr No').");
  }

  const colMap = buildDiagnosticColMap(headerCols);
  const rows: BaseDiagnosticRow[] = [];

  for (let i = headerIndex + 1; i < rawJson.length; i++) {
    const row = rawJson[i];
    if (!Array.isArray(row) || row.length === 0) continue;

    const firstText = String(row[0] ?? "").trim().toLowerCase();
    if (firstText.startsWith("total") || firstText === "grand total") continue;

    const rowObj = buildDiagnosticRowFromCells(row, colMap, i, defaults);
    if (rowObj) rows.push(rowObj);
  }

  return { rows, reportTitle, dateRange };
}
