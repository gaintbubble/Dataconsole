import { NextResponse } from "next/server";
import {
  deleteSavedQcFiles,
  getAllSavedQcFileRecords,
  getSavedQcFileRecordsByIds,
  getSavedQcFilesMeta,
  markSavedQcFilesImported,
  updateSavedQcFileById,
  upsertSavedQcFiles,
} from "@/app/quality-control/qcStore";
import type { SavedQcFileRecord } from "@/app/quality-control/qcTypes";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const idsParam = searchParams.get("ids");
    if (idsParam) {
      const ids = idsParam
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const records = await getSavedQcFileRecordsByIds(ids);
      return NextResponse.json({
        success: true,
        files: records,
      });
    }

    if (searchParams.get("includeRaw") === "1") {
      const records = await getAllSavedQcFileRecords();
      return NextResponse.json({
        success: true,
        count: records.length,
        files: records,
      });
    }

    const files = await getSavedQcFilesMeta();
    return NextResponse.json({
      success: true,
      count: files.length,
      files,
    });
  } catch (err) {
    console.error("GET /api/quality-control/files error:", err);
    return NextResponse.json(
      { error: "Failed to load saved QC files." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const action = String(body?.action || "save_files");

    if (action === "save_files") {
      const incoming = Array.isArray(body.files)
        ? (body.files as Array<Omit<SavedQcFileRecord, "id" | "uploadedAt">>)
        : [];
      if (incoming.length === 0) {
        return NextResponse.json({ error: "No QC files provided to save." }, { status: 400 });
      }

      const valid = incoming.filter(
        (f) => f && typeof f.fileName === "string" && typeof f.rawText === "string" && f.rawText.trim().length > 0
      );
      if (valid.length === 0) {
        return NextResponse.json({ error: "No valid QC file content to save." }, { status: 400 });
      }

      const result = await upsertSavedQcFiles(valid);
      const allMeta = await getSavedQcFilesMeta();
      return NextResponse.json({
        success: true,
        addedCount: result.addedCount,
        updatedCount: result.updatedCount,
        savedIds: result.saved.map((f) => f.id),
        files: allMeta,
        message: `Saved ${valid.length} QC file(s) (${result.addedCount} new, ${result.updatedCount} updated).`,
      });
    }

    if (action === "get_contents") {
      const ids: string[] = Array.isArray(body.ids) ? body.ids.map(String) : [];
      if (ids.length === 0) {
        return NextResponse.json({ error: "No file IDs provided." }, { status: 400 });
      }
      const records = await getSavedQcFileRecordsByIds(ids);
      return NextResponse.json({
        success: true,
        files: records,
      });
    }

    if (action === "update_saved_file") {
      const id = String(body.id || "").trim();
      const rawText = typeof body.rawText === "string" ? body.rawText : "";
      if (!id || !rawText.trim()) {
        return NextResponse.json(
          { error: "File ID and updated QCF text are required." },
          { status: 400 }
        );
      }

      const updatedMeta = await updateSavedQcFileById({
        id,
        rawText,
        size: Number(body.size) || new TextEncoder().encode(rawText).length,
        analyzerId: String(body.analyzerId || "SYSMEX-QC"),
        lotNumber: String(body.lotNumber || ""),
        version: String(body.version || ""),
        runsCount: Number(body.runsCount) || 0,
        paramsCount: Number(body.paramsCount) || 0,
        minDate: String(body.minDate || ""),
        maxDate: String(body.maxDate || ""),
      });

      if (!updatedMeta) {
        return NextResponse.json({ error: "Saved QC file not found." }, { status: 404 });
      }

      return NextResponse.json({
        success: true,
        file: updatedMeta,
        message: `Saved modifications to ${updatedMeta.fileName}.`,
      });
    }

    if (action === "mark_imported") {
      const ids: string[] = Array.isArray(body.ids) ? body.ids.map(String) : [];
      await markSavedQcFilesImported(ids);
      return NextResponse.json({
        success: true,
        files: await getSavedQcFilesMeta(),
      });
    }

    if (action === "delete_files") {
      const ids: string[] = Array.isArray(body.ids) ? body.ids.map(String) : [];
      if (ids.length === 0) {
        return NextResponse.json({ error: "No file IDs provided for deletion." }, { status: 400 });
      }
      const removedCount = await deleteSavedQcFiles(ids);
      return NextResponse.json({
        success: true,
        removedCount,
        files: await getSavedQcFilesMeta(),
        message: `Removed ${removedCount} saved QC file(s).`,
      });
    }

    if (action === "clear_all") {
      const removedCount = await deleteSavedQcFiles();
      return NextResponse.json({
        success: true,
        removedCount,
        files: [],
        message: `Cleared ${removedCount} saved QC file(s).`,
      });
    }

    return NextResponse.json({ error: `Unknown action "${action}"` }, { status: 400 });
  } catch (err) {
    console.error("POST /api/quality-control/files error:", err);
    return NextResponse.json(
      { error: "Failed to process saved QC files." },
      { status: 500 }
    );
  }
}
