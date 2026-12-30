import { prisma } from "@/app/lib/prisma";
import type {
  QcInstrument,
  QcLevel,
  QcLotConfig,
  QcParameterMaster,
  QcRunEntry,
  QcRunStatus,
  QcServiceGroup,
  QcStoreData,
  SavedQcFileMeta,
  SavedQcFileRecord,
  WestgardRuleCode,
} from "./qcTypes";
import { recalculateStoreWestgardRules } from "./qcEngine";

export async function getStoredQcData(): Promise<QcStoreData> {
  const [instrumentsRows, lotsRows, runsRows, paramRows, groupRows] = await Promise.all([
    prisma.qcInstrument.findMany({ orderBy: { createdAt: "asc" } }),
    prisma.qcLotConfig.findMany({ orderBy: { createdAt: "asc" } }),
    prisma.qcRunEntry.findMany({ orderBy: [{ runDate: "asc" }, { runTime: "asc" }] }),
    prisma.qcParameterMaster.findMany({ orderBy: [{ displayOrder: "asc" }, { parameterName: "asc" }] }),
    prisma.qcServiceGroup.findMany({ orderBy: { name: "asc" } }),
  ]);

  const instruments: QcInstrument[] = instrumentsRows.map((i) => ({
    id: i.id,
    name: i.name,
    code: i.code,
    manufacturer: i.manufacturer,
    department: i.department,
    serviceGroup: i.serviceGroup,
    serialNo: i.serialNo || "",
    enabled: i.enabled,
    createdAt: i.createdAt.toISOString(),
    updatedAt: i.updatedAt.toISOString(),
  }));

  const lots: QcLotConfig[] = lotsRows.map((l) => ({
    id: l.id,
    instrumentId: l.instrumentId,
    parameterName: l.parameterName,
    serviceGroup: l.serviceGroup,
    unit: l.unit,
    lotNumber: l.lotNumber,
    expiryDate: l.expiryDate,
    level: (l.level === "L2" || l.level === "L3" ? l.level : "L1") as QcLevel,
    targetMean: l.targetMean,
    targetSd: l.targetSd,
    enabled: l.enabled,
    createdAt: l.createdAt.toISOString(),
    updatedAt: l.updatedAt.toISOString(),
  }));

  const rawRuns: QcRunEntry[] = runsRows.map((r) => ({
    id: r.id,
    lotId: r.lotId,
    instrumentId: r.instrumentId,
    parameterName: r.parameterName,
    level: (r.level === "L2" || r.level === "L3" ? r.level : "L1") as QcLevel,
    runDate: r.runDate,
    runTime: r.runTime,
    value: r.value,
    zScore: r.zScore,
    westgardStatus: (
      r.westgardStatus === "WARN" || r.westgardStatus === "REJECT" ? r.westgardStatus : "PASS"
    ) as QcRunStatus,
    violatedRules: (r.violatedRules || []) as WestgardRuleCode[],
    operatorName: r.operatorName || "",
    comment: r.comment || "",
    correctiveAction: r.correctiveAction || "",
    reviewedBy: r.reviewedBy || "",
    reviewedAt: r.reviewedAt || "",
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  }));

  const parameterMasters: QcParameterMaster[] = paramRows.map((p) => ({
    id: p.id,
    parameterName: p.parameterName,
    serviceGroup: p.serviceGroup || "",
    method: p.method,
    unit: p.unit || "",
    decimals: p.decimals,
    displayOrder: p.displayOrder,
    cvMin: p.cvMin,
    cvMax: p.cvMax,
    sdLimit: p.sdLimit,
    targetMean: p.targetMean ?? undefined,
    targetSd: p.targetSd ?? undefined,
    targetCv: p.targetCv ?? undefined,
    showInSummary: p.showInSummary,
    instrumentCode: p.instrumentCode || "*",
    updatedAt: p.updatedAt.toISOString(),
  }));

  const serviceGroups: QcServiceGroup[] = groupRows.map((g) => ({
    id: g.id,
    name: g.name,
    code: g.code || "",
    description: g.description || "",
    enabled: g.enabled,
    createdAt: g.createdAt.toISOString(),
    updatedAt: g.updatedAt.toISOString(),
  }));

  return {
    version: "1.0.0",
    updatedAt: new Date().toISOString(),
    instruments,
    lots,
    runs: recalculateStoreWestgardRules(rawRuns, lots),
    parameterMasters,
    serviceGroups,
  };
}

export async function saveStoredQcData(store: QcStoreData): Promise<QcStoreData> {
  const normalizedRuns = recalculateStoreWestgardRules(store.runs || [], store.lots || []);
  const instruments = store.instruments || [];
  const lots = store.lots || [];
  const parameterMasters = Array.isArray(store.parameterMasters) ? store.parameterMasters : [];
  const serviceGroups = Array.isArray(store.serviceGroups) ? store.serviceGroups : [];

  await prisma.$transaction(async (tx) => {
    await tx.qcRunEntry.deleteMany();
    await tx.qcLotConfig.deleteMany();
    await tx.qcParameterMaster.deleteMany();
    await tx.qcInstrument.deleteMany();
    await tx.qcServiceGroup.deleteMany();

    if (serviceGroups.length > 0) {
      await tx.qcServiceGroup.createMany({
        data: serviceGroups.map((g) => ({
          id: g.id,
          name: g.name,
          code: g.code || "",
          description: g.description || "",
          enabled: g.enabled !== false,
          createdAt: g.createdAt ? new Date(g.createdAt) : new Date(),
        })),
        skipDuplicates: true,
      });
    }

    if (instruments.length > 0) {
      await tx.qcInstrument.createMany({
        data: instruments.map((i) => ({
          id: i.id,
          name: i.name,
          code: i.code,
          manufacturer: i.manufacturer || "SYSMEX",
          department: i.department || "Haematology",
          serviceGroup: i.serviceGroup || "HAEMATOLOGY",
          serialNo: i.serialNo || "",
          enabled: i.enabled !== false,
          createdAt: i.createdAt ? new Date(i.createdAt) : new Date(),
        })),
        skipDuplicates: true,
      });
    }

    if (parameterMasters.length > 0) {
      await tx.qcParameterMaster.createMany({
        data: parameterMasters.map((p) => ({
          id: p.id,
          parameterName: p.parameterName,
          serviceGroup: p.serviceGroup || "",
          method: p.method || "—",
          unit: p.unit || "",
          decimals: p.decimals ?? 2,
          displayOrder: p.displayOrder ?? 1,
          cvMin: p.cvMin ?? 1.0,
          cvMax: p.cvMax ?? 1.5,
          sdLimit: p.sdLimit ?? 2.0,
          targetMean: p.targetMean ?? null,
          targetSd: p.targetSd ?? null,
          targetCv: p.targetCv ?? null,
          showInSummary: p.showInSummary !== false,
          instrumentCode: (p.instrumentCode || "*").trim() || "*",
        })),
        skipDuplicates: true,
      });
    }

    if (lots.length > 0) {
      await tx.qcLotConfig.createMany({
        data: lots.map((l) => ({
          id: l.id,
          instrumentId: l.instrumentId,
          parameterName: l.parameterName,
          serviceGroup: l.serviceGroup,
          unit: l.unit || "",
          lotNumber: l.lotNumber,
          expiryDate: l.expiryDate || "",
          level: l.level,
          targetMean: l.targetMean,
          targetSd: l.targetSd,
          enabled: l.enabled !== false,
          createdAt: l.createdAt ? new Date(l.createdAt) : new Date(),
        })),
        skipDuplicates: true,
      });
    }

    if (normalizedRuns.length > 0) {
      await tx.qcRunEntry.createMany({
        data: normalizedRuns.map((r) => ({
          id: r.id,
          lotId: r.lotId,
          instrumentId: r.instrumentId,
          parameterName: r.parameterName,
          level: r.level,
          runDate: r.runDate,
          runTime: r.runTime,
          value: r.value,
          zScore: r.zScore,
          westgardStatus: r.westgardStatus,
          violatedRules: r.violatedRules || [],
          operatorName: r.operatorName || "",
          comment: r.comment || "",
          correctiveAction: r.correctiveAction || "",
          reviewedBy: r.reviewedBy || "",
          reviewedAt: r.reviewedAt || "",
          createdAt: r.createdAt ? new Date(r.createdAt) : new Date(),
        })),
        skipDuplicates: true,
      });
    }
  });

  return {
    version: store.version || "1.0.0",
    updatedAt: new Date().toISOString(),
    instruments,
    lots,
    runs: normalizedRuns,
    parameterMasters,
    serviceGroups,
  };
}

function mapFileMeta(row: {
  id: string;
  fileName: string;
  relativePath: string;
  folderName: string;
  size: number;
  analyzerId: string;
  lotNumber: string;
  version: string;
  runsCount: number;
  paramsCount: number;
  minDate: string;
  maxDate: string;
  uploadedAt: Date;
  importedToIqc: boolean;
  importedAt: string | null;
}): SavedQcFileMeta {
  return {
    id: row.id,
    fileName: row.fileName,
    relativePath: row.relativePath,
    folderName: row.folderName,
    size: row.size,
    analyzerId: row.analyzerId,
    lotNumber: row.lotNumber,
    version: row.version,
    runsCount: row.runsCount,
    paramsCount: row.paramsCount,
    minDate: row.minDate,
    maxDate: row.maxDate,
    uploadedAt: row.uploadedAt.toISOString(),
    importedToIqc: row.importedToIqc,
    importedAt: row.importedAt ?? undefined,
  };
}

export function toSavedQcFileMeta(rec: SavedQcFileRecord): SavedQcFileMeta {
  const { rawText: _rawText, ...meta } = rec;
  void _rawText;
  return meta;
}

export async function getSavedQcFilesMeta(): Promise<SavedQcFileMeta[]> {
  const rows = await prisma.qcSavedFile.findMany({
    select: {
      id: true,
      fileName: true,
      relativePath: true,
      folderName: true,
      size: true,
      analyzerId: true,
      lotNumber: true,
      version: true,
      runsCount: true,
      paramsCount: true,
      minDate: true,
      maxDate: true,
      uploadedAt: true,
      importedToIqc: true,
      importedAt: true,
    },
    orderBy: { uploadedAt: "desc" },
  });
  return rows.map(mapFileMeta);
}

export async function getAllSavedQcFileRecords(): Promise<SavedQcFileRecord[]> {
  const rows = await prisma.qcSavedFile.findMany({
    orderBy: { uploadedAt: "desc" },
  });
  return rows.map((r) => ({ ...mapFileMeta(r), rawText: r.rawText }));
}

export async function getSavedQcFileRecordsByIds(ids: string[]): Promise<SavedQcFileRecord[]> {
  if (ids.length === 0) return [];
  const rows = await prisma.qcSavedFile.findMany({
    where: { id: { in: ids } },
  });
  return rows.map((r) => ({ ...mapFileMeta(r), rawText: r.rawText }));
}

export async function upsertSavedQcFiles(
  incoming: Array<Omit<SavedQcFileRecord, "id" | "uploadedAt">>
): Promise<{ saved: SavedQcFileMeta[]; addedCount: number; updatedCount: number }> {
  const existing = await prisma.qcSavedFile.findMany({
    select: { id: true, relativePath: true, fileName: true, analyzerId: true, lotNumber: true },
  });

  const existingByKey = new Map<string, string>();
  for (const f of existing) {
    const k = `${(f.relativePath || f.fileName).trim().toLowerCase()}||${(f.analyzerId || "").trim().toLowerCase()}||${(f.lotNumber || "").trim().toLowerCase()}`;
    existingByKey.set(k, f.id);
  }

  let addedCount = 0;
  let updatedCount = 0;
  const affected: SavedQcFileMeta[] = [];
  const now = new Date();

  for (const item of incoming) {
    const key = `${(item.relativePath || item.fileName).trim().toLowerCase()}||${(item.analyzerId || "").trim().toLowerCase()}||${(item.lotNumber || "").trim().toLowerCase()}`;
    const existingId = existingByKey.get(key);

    if (existingId) {
      const updated = await prisma.qcSavedFile.update({
        where: { id: existingId },
        data: {
          fileName: item.fileName,
          relativePath: item.relativePath || "",
          folderName: item.folderName || "Root",
          size: item.size || 0,
          analyzerId: item.analyzerId || "",
          lotNumber: item.lotNumber || "",
          version: item.version || "",
          runsCount: item.runsCount || 0,
          paramsCount: item.paramsCount || 0,
          minDate: item.minDate || "",
          maxDate: item.maxDate || "",
          rawText: item.rawText,
          uploadedAt: now,
        },
      });
      affected.push(mapFileMeta(updated));
      updatedCount++;
    } else {
      const createdId = `qcf-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const created = await prisma.qcSavedFile.create({
        data: {
          id: createdId,
          fileName: item.fileName,
          relativePath: item.relativePath || "",
          folderName: item.folderName || "Root",
          size: item.size || 0,
          analyzerId: item.analyzerId || "",
          lotNumber: item.lotNumber || "",
          version: item.version || "",
          runsCount: item.runsCount || 0,
          paramsCount: item.paramsCount || 0,
          minDate: item.minDate || "",
          maxDate: item.maxDate || "",
          rawText: item.rawText,
          uploadedAt: now,
          importedToIqc: false,
        },
      });
      existingByKey.set(key, createdId);
      affected.push(mapFileMeta(created));
      addedCount++;
    }
  }

  return { saved: affected, addedCount, updatedCount };
}

export async function markSavedQcFilesImported(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await prisma.qcSavedFile.updateMany({
    where: { id: { in: ids } },
    data: { importedToIqc: true, importedAt: new Date().toISOString() },
  });
}

export async function updateSavedQcFileById(params: {
  id: string;
  rawText: string;
  size: number;
  analyzerId: string;
  lotNumber: string;
  version: string;
  runsCount: number;
  paramsCount: number;
  minDate: string;
  maxDate: string;
}): Promise<SavedQcFileMeta | null> {
  const existing = await prisma.qcSavedFile.findUnique({ where: { id: params.id } });
  if (!existing) return null;

  const updated = await prisma.qcSavedFile.update({
    where: { id: params.id },
    data: {
      rawText: params.rawText,
      size: params.size,
      analyzerId: params.analyzerId,
      lotNumber: params.lotNumber,
      version: params.version,
      runsCount: params.runsCount,
      paramsCount: params.paramsCount,
      minDate: params.minDate,
      maxDate: params.maxDate,
      uploadedAt: new Date(),
    },
  });
  return mapFileMeta(updated);
}

export async function deleteSavedQcFiles(ids?: string[]): Promise<number> {
  if (!ids || ids.length === 0) {
    const res = await prisma.qcSavedFile.deleteMany();
    return res.count;
  }
  const res = await prisma.qcSavedFile.deleteMany({
    where: { id: { in: ids } },
  });
  return res.count;
}
