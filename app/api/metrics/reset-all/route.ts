import { NextResponse } from "next/server";
import { saveMetricsDocument } from "@/app/lib/metricsStore";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const now = new Date().toISOString();
    await Promise.all([
      saveMetricsDocument("patient-count-data", {
        version: "1.0",
        updatedAt: now,
        reportTitle: "",
        dateRange: "",
        fileName: "",
        rows: [],
      }),
      saveMetricsDocument("masters-patient-count", {
        version: "1.0",
        updatedAt: now,
        dates: {},
      }),
      saveMetricsDocument("masters-specimen-count", {
        version: "2.0",
        updatedAt: now,
        deletedDates: [],
        dates: {},
      }),
      saveMetricsDocument("masters-test-count", {
        version: "1.0",
        updatedAt: now,
        dates: {},
      }),
    ]);

    return NextResponse.json({
      success: true,
      message: "All Patient Count, Specimen Count, and Test Count data has been reset.",
    });
  } catch (err: unknown) {
    console.error("POST /api/metrics/reset-all error:", err);
    return NextResponse.json(
      { error: "Failed to reset metrics data." },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  return POST();
}
