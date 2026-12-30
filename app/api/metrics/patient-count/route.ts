import { NextResponse } from "next/server";
import { getMetricsDocument, saveMetricsDocument } from "@/app/lib/metricsStore";
import { DiagnosticRow } from "@/app/metrics/patient-count/types";
import { normalizeDate } from "@/app/metrics/patient-count/parser";
import { syncRowsToMasterStore } from "@/app/api/masters/patient-count/route";
import {
  applyDoctorDepartmentMappings,
  syncDoctorsFromDiagnosticData,
} from "@/app/metrics/departmentResolver";

export const dynamic = "force-dynamic";

interface StoredPatientCountData {
  version: string;
  updatedAt: string;
  reportTitle: string;
  dateRange: string;
  fileName: string;
  rows: DiagnosticRow[];
}

const EMPTY_PATIENT_DATA: StoredPatientCountData = {
  version: "1.0",
  updatedAt: "",
  reportTitle: "",
  dateRange: "",
  fileName: "",
  rows: [],
};

async function getStoredPatientData(): Promise<StoredPatientCountData> {
  const parsed = await getMetricsDocument<Partial<StoredPatientCountData> | null>(
    "patient-count-data",
    null
  );
  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.rows)) {
    return { ...EMPTY_PATIENT_DATA, updatedAt: new Date().toISOString(), rows: [] };
  }
  return {
    version: parsed.version || "1.0",
    updatedAt: parsed.updatedAt || new Date().toISOString(),
    reportTitle: parsed.reportTitle || "",
    dateRange: parsed.dateRange || "",
    fileName: parsed.fileName || "",
    rows: parsed.rows,
  };
}

async function saveStoredPatientData(data: StoredPatientCountData): Promise<boolean> {
  try {
    data.updatedAt = new Date().toISOString();
    await saveMetricsDocument("patient-count-data", data);
    return true;
  } catch (err: unknown) {
    console.error("Failed to save patient count data:", err);
    return false;
  }
}

export async function GET() {
  try {
    const data = await getStoredPatientData();
    const resolvedRows = await applyDoctorDepartmentMappings(data.rows);
    return NextResponse.json({
      success: true,
      count: resolvedRows.length,
      reportTitle: data.reportTitle,
      dateRange: data.dateRange,
      fileName: data.fileName,
      updatedAt: data.updatedAt,
      rows: resolvedRows,
    });
  } catch (err: unknown) {
    console.error("GET Patient Count Data error:", err);
    return NextResponse.json(
      { error: "Failed to retrieve stored patient count data." },
      { status: 500 }
    );
  }
}

export async function savePatientCountRows(
  rows: DiagnosticRow[],
  fileName?: string,
  reportTitle?: string,
  dateRange?: string,
  mode: "merge" | "replace" = "merge"
): Promise<StoredPatientCountData> {
  const current = await getStoredPatientData();
  let finalRows: DiagnosticRow[] = [];

  if (mode === "replace" || current.rows.length === 0) {
    finalRows = rows;
  } else {
    const map = new Map<string, DiagnosticRow>();
    current.rows.forEach((r) => {
      const key = `${r.billNo || ""}|${r.umrNo || ""}|${r.serviceGroupName || ""}|${r.departmentName || ""}|${r.serviceName || ""}|${r.billDt || ""}`;
      map.set(key, r);
    });
    rows.forEach((r: DiagnosticRow) => {
      const key = `${r.billNo || ""}|${r.umrNo || ""}|${r.serviceGroupName || ""}|${r.departmentName || ""}|${r.serviceName || ""}|${r.billDt || ""}`;
      map.set(key, r);
    });
    finalRows = Array.from(map.values());
  }

  const toStore: StoredPatientCountData = {
    version: "1.0",
    updatedAt: new Date().toISOString(),
    reportTitle: reportTitle || current.reportTitle || "OPD Reports / Diagnostic Services",
    dateRange: dateRange || current.dateRange || "",
    fileName: fileName || current.fileName || "Uploaded Diagnostic Report",
    rows: finalRows,
  };

  await saveStoredPatientData(toStore);
  return toStore;
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const rows = Array.isArray(body) ? body : body.rows;
    const reportTitle = body.reportTitle || "OPD Reports / Diagnostic Services";
    const dateRange = body.dateRange || "";
    const fileName = body.fileName || "Uploaded Diagnostic Report";
    const mode = body.mode || "merge";

    if (!rows || !Array.isArray(rows)) {
      return NextResponse.json({ error: "No diagnostic rows provided." }, { status: 400 });
    }

    const toStore = await savePatientCountRows(rows, fileName, reportTitle, dateRange, mode);

    try {
      await syncDoctorsFromDiagnosticData();
    } catch {
      // ignore
    }
    try {
      await syncRowsToMasterStore(toStore.rows, fileName);
    } catch (syncErr) {
      console.error("Warning: Failed to sync master matrix store:", syncErr);
    }

    const resolvedRows = await applyDoctorDepartmentMappings(toStore.rows);

    return NextResponse.json({
      success: true,
      message: `Successfully saved ${resolvedRows.length} patient count records.`,
      count: resolvedRows.length,
      updatedAt: toStore.updatedAt,
      rows: resolvedRows,
    });
  } catch (err: unknown) {
    console.error("POST Patient Count Data error:", err);
    return NextResponse.json(
      { error: "Failed to save patient count data." },
      { status: 500 }
    );
  }
}

export async function deletePatientCountDates(
  datesToDelete: string[]
): Promise<{ removedCount: number; remainingCount: number }> {
  try {
    const data = await getStoredPatientData();
    if (!data.rows || data.rows.length === 0) {
      return { removedCount: 0, remainingCount: 0 };
    }
    const deleteSet = new Set(datesToDelete);
    const initialCount = data.rows.length;
    data.rows = data.rows.filter((r) => {
      const norm = normalizeDate(r.billDt);
      if (!norm) return true;
      return !deleteSet.has(norm.iso);
    });
    const removedCount = initialCount - data.rows.length;
    await saveStoredPatientData(data);
    return { removedCount, remainingCount: data.rows.length };
  } catch (err: unknown) {
    console.error("Failed to delete dates from patient count data:", err);
    return { removedCount: 0, remainingCount: 0 };
  }
}

export async function deletePatientCountMonth(
  monthKey: string
): Promise<{ removedCount: number; remainingCount: number }> {
  try {
    const data = await getStoredPatientData();
    if (!data.rows || data.rows.length === 0) {
      return { removedCount: 0, remainingCount: 0 };
    }
    const initialCount = data.rows.length;
    data.rows = data.rows.filter((r) => {
      const norm = normalizeDate(r.billDt);
      if (!norm) return true;
      return !norm.iso.startsWith(monthKey);
    });
    const removedCount = initialCount - data.rows.length;
    await saveStoredPatientData(data);
    return { removedCount, remainingCount: data.rows.length };
  } catch (err: unknown) {
    console.error("Failed to delete month from patient count data:", err);
    return { removedCount: 0, remainingCount: 0 };
  }
}

export async function clearStoredPatientData(): Promise<boolean> {
  return saveStoredPatientData({
    version: "1.0",
    updatedAt: new Date().toISOString(),
    reportTitle: "",
    dateRange: "",
    fileName: "",
    rows: [],
  });
}

export async function DELETE() {
  try {
    await clearStoredPatientData();
    return NextResponse.json({
      success: true,
      message: "Cleared all stored patient count records.",
    });
  } catch (err: unknown) {
    console.error("DELETE Patient Count Data error:", err);
    return NextResponse.json(
      { error: "Failed to clear patient count data." },
      { status: 500 }
    );
  }
}
