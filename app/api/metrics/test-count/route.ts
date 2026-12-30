import { NextResponse } from "next/server";
import { getMetricsDocument } from "@/app/lib/metricsStore";
import { DiagnosticRow } from "@/app/metrics/test-count/types";
import { syncRowsToMasterTestStore } from "@/app/api/masters/test-count/route";
import { savePatientCountRows } from "@/app/api/metrics/patient-count/route";
import {
  applyDoctorDepartmentMappings,
  syncDoctorsFromDiagnosticData,
} from "@/app/metrics/departmentResolver";

export const dynamic = "force-dynamic";

interface StoredData {
  version: string;
  updatedAt: string;
  reportTitle: string;
  dateRange: string;
  fileName: string;
  rows: DiagnosticRow[];
}

async function getStoredData(): Promise<StoredData> {
  const parsed = await getMetricsDocument<Partial<StoredData> | null>("patient-count-data", null);
  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.rows)) {
    return {
      version: "1.0",
      updatedAt: new Date().toISOString(),
      reportTitle: "",
      dateRange: "",
      fileName: "",
      rows: [],
    };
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

export async function GET() {
  try {
    const data = await getStoredData();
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
    console.error("GET Test Count Data error:", err);
    return NextResponse.json(
      { error: "Failed to retrieve stored test count data." },
      { status: 500 }
    );
  }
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
    await syncRowsToMasterTestStore(toStore.rows, fileName);
    const resolvedRows = await applyDoctorDepartmentMappings(toStore.rows);

    return NextResponse.json(
      {
        success: true,
        count: resolvedRows.length,
        message: `Successfully stored and synchronized ${resolvedRows.length} test records.`,
        rows: resolvedRows,
      },
      { status: 200 }
    );
  } catch (err: unknown) {
    console.error("POST Test Count Data error:", err);
    return NextResponse.json(
      { error: "Failed to save test count data." },
      { status: 500 }
    );
  }
}
