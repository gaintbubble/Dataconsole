const SHORT_MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/**
 * Formats an ISO date string (YYYY-MM-DD) as DD-MMM-YYYY (e.g. 05-Nov-2026),
 * safe for use in Excel/PDF filenames across all operating systems.
 */
export function formatIsoForFileName(iso: string): string {
  if (!iso) return "";
  const parts = iso.split("-");
  if (parts.length !== 3) return iso;
  const year = parts[0];
  const monthIdx = parseInt(parts[1], 10) - 1;
  const day = parts[2].padStart(2, "0");
  const monthName = SHORT_MONTHS[monthIdx] || parts[1];
  return `${day}-${monthName}-${year}`;
}

/**
 * Builds a clean report filename base (without extension) using:
 * - Single selected date OR single active data date -> "<sheetName> - 05-Nov-2026"
 * - Date range OR multiple active data dates -> "<sheetName> - 01-Nov-2026 to 15-Nov-2026"
 * - Fallback to monthDisplayTitle when no dates have data.
 */
export function buildMasterReportFileBaseName(options: {
  sheetName: string;
  dateFilterStart?: string;
  dateFilterEnd?: string;
  activeDataDates?: string[];
  monthDisplayTitle?: string;
}): string {
  const {
    sheetName,
    dateFilterStart = "",
    dateFilterEnd = "",
    activeDataDates = [],
    monthDisplayTitle = "",
  } = options;

  let datePart = "";
  if (dateFilterStart && dateFilterEnd) {
    if (dateFilterStart === dateFilterEnd) {
      datePart = formatIsoForFileName(dateFilterStart);
    } else {
      datePart = `${formatIsoForFileName(dateFilterStart)} to ${formatIsoForFileName(dateFilterEnd)}`;
    }
  } else if (dateFilterStart) {
    datePart = formatIsoForFileName(dateFilterStart);
  } else if (dateFilterEnd) {
    datePart = formatIsoForFileName(dateFilterEnd);
  } else if (activeDataDates.length === 1) {
    datePart = formatIsoForFileName(activeDataDates[0]);
  } else if (activeDataDates.length > 1) {
    const sorted = [...activeDataDates].sort();
    datePart = `${formatIsoForFileName(sorted[0])} to ${formatIsoForFileName(sorted[sorted.length - 1])}`;
  } else if (monthDisplayTitle) {
    datePart = monthDisplayTitle;
  }

  const raw = datePart ? `${sheetName} - ${datePart}` : sheetName;
  return raw.replace(/[\\/:*?"<>|]/g, "-");
}

/**
 * Temporarily updates document.title before triggering window.print() so
 * browser "Save as PDF" defaults to the report filename.
 */
export function printWithReportTitle(reportTitle: string): void {
  const prevTitle = document.title;
  document.title = reportTitle;

  const restore = () => {
    document.title = prevTitle;
  };
  window.addEventListener("afterprint", restore, { once: true });
  window.print();
  setTimeout(restore, 1000);
}
