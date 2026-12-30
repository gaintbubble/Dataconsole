/**
 * One-time idempotent migration script: imports all existing data/*.json files
 * into PostgreSQL via Prisma WITHOUT touching any Roster portal tables.
 *
 * Usage (after updating .env and running `npx prisma db push`):
 *   node prisma/migrate-json-to-db.mjs
 */
import fs from "fs";
import path from "path";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const { PrismaClient } = require("@prisma/client");
const { Pool } = require("pg");
const { PrismaPg } = require("@prisma/adapter-pg");

function loadDotEnv() {
  const envPath = path.join(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;
  for (const rawLine of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim().replace(/^['"]|['"]$/g, "");
    if (!process.env[key]) process.env[key] = val;
  }
}

function readJsonIfExists(fileName) {
  const fullPath = path.join(process.cwd(), "data", fileName);
  if (!fs.existsSync(fullPath)) return null;
  return JSON.parse(fs.readFileSync(fullPath, "utf8"));
}

loadDotEnv();
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function main() {
  console.log("Starting idempotent JSON -> PostgreSQL migration (Roster tables untouched)...");

  // 1. Institute Profile
  const profile = readJsonIfExists("institute-profile.json");
  if (profile && typeof profile === "object") {
    await prisma.instituteProfile.upsert({
      where: { id: "singleton" },
      update: {
        instituteName: profile.instituteName || "Hospital Diagnostic Services",
        subHeading: profile.subHeading || "",
        shortCode: profile.shortCode || "HDS",
        logoDataUrl: profile.logoDataUrl || "",
        address: profile.address || "",
        phone: profile.phone || "",
        email: profile.email || "",
        website: profile.website || "",
        registrationNo: profile.registrationNo || "",
        reportHeaderTitle: profile.reportHeaderTitle || "",
        reportFooterNote: profile.reportFooterNote || "",
        preparedBy: profile.preparedBy || "",
        verifiedBy: profile.verifiedBy || "",
        authorizedSignatory: profile.authorizedSignatory || "",
      },
      create: {
        id: "singleton",
        instituteName: profile.instituteName || "Hospital Diagnostic Services",
        subHeading: profile.subHeading || "",
        shortCode: profile.shortCode || "HDS",
        logoDataUrl: profile.logoDataUrl || "",
        address: profile.address || "",
        phone: profile.phone || "",
        email: profile.email || "",
        website: profile.website || "",
        registrationNo: profile.registrationNo || "",
        reportHeaderTitle: profile.reportHeaderTitle || "",
        reportFooterNote: profile.reportFooterNote || "",
        preparedBy: profile.preparedBy || "",
        verifiedBy: profile.verifiedBy || "",
        authorizedSignatory: profile.authorizedSignatory || "",
      },
    });
    console.log("  [OK] InstituteProfile migrated");
  }

  // 2. Metrics Service Groups
  const serviceGroups = readJsonIfExists("service-groups.json");
  if (Array.isArray(serviceGroups)) {
    for (let i = 0; i < serviceGroups.length; i++) {
      const sg = serviceGroups[i];
      if (!sg?.name) continue;
      await prisma.metricsServiceGroup.upsert({
        where: { name: sg.name },
        update: { enabled: sg.enabled !== false, sortOrder: i },
        create: {
          id: sg.id || `sg-${i + 1}`,
          name: sg.name,
          enabled: sg.enabled !== false,
          sortOrder: i,
          createdAt: sg.createdAt ? new Date(sg.createdAt) : new Date(),
        },
      });
    }
    console.log(`  [OK] MetricsServiceGroup migrated (${serviceGroups.length})`);
  }

  // 3. Metrics Specimens
  const specimens = readJsonIfExists("specimens.json");
  if (Array.isArray(specimens)) {
    for (const sp of specimens) {
      if (!sp?.name) continue;
      await prisma.metricsSpecimen.upsert({
        where: { name: sp.name },
        update: {
          code: sp.code || "",
          color: sp.color || "#64748b",
          description: sp.description || "",
          department: sp.department || "",
        },
        create: {
          id: sp.id,
          name: sp.name,
          code: sp.code || "",
          color: sp.color || "#64748b",
          description: sp.description || "",
          department: sp.department || "",
          createdAt: sp.createdAt ? new Date(sp.createdAt) : new Date(),
        },
      });
    }
    console.log(`  [OK] MetricsSpecimen migrated (${specimens.length})`);
  }

  // 4. Metrics JSONB Store Documents
  const docFiles = [
    ["patient-count-data", "patient-count-data.json"],
    ["masters-patient-count", "masters-patient-count.json"],
    ["masters-specimen-count", "masters-specimen-count.json"],
    ["masters-test-count", "masters-test-count.json"],
    ["metrics-departments", "metrics-departments.json"],
    ["test-list", "test-list.json"],
    ["service-group-collapse", "service-group-collapse.json"],
  ];
  for (const [key, fileName] of docFiles) {
    const payload = readJsonIfExists(fileName);
    if (payload === null) continue;
    await prisma.metricsStoreDocument.upsert({
      where: { key },
      update: { payload },
      create: { key, payload },
    });
    console.log(`  [OK] MetricsStoreDocument(${key}) migrated`);
  }

  // 5. Quality Control Store
  const qcStore = readJsonIfExists("qc-store.json");
  if (qcStore && typeof qcStore === "object") {
    for (const sg of qcStore.serviceGroups || []) {
      await prisma.qcServiceGroup.upsert({
        where: { name: sg.name },
        update: {
          code: sg.code || "",
          description: sg.description || "",
          enabled: sg.enabled !== false,
        },
        create: {
          id: sg.id,
          name: sg.name,
          code: sg.code || "",
          description: sg.description || "",
          enabled: sg.enabled !== false,
          createdAt: sg.createdAt ? new Date(sg.createdAt) : new Date(),
        },
      });
    }
    for (const inst of qcStore.instruments || []) {
      await prisma.qcInstrument.upsert({
        where: { id: inst.id },
        update: {
          name: inst.name,
          code: inst.code,
          manufacturer: inst.manufacturer || "SYSMEX",
          department: inst.department || "Haematology",
          serviceGroup: inst.serviceGroup || "HAEMATOLOGY",
          serialNo: inst.serialNo || "",
          enabled: inst.enabled !== false,
        },
        create: {
          id: inst.id,
          name: inst.name,
          code: inst.code,
          manufacturer: inst.manufacturer || "SYSMEX",
          department: inst.department || "Haematology",
          serviceGroup: inst.serviceGroup || "HAEMATOLOGY",
          serialNo: inst.serialNo || "",
          enabled: inst.enabled !== false,
          createdAt: inst.createdAt ? new Date(inst.createdAt) : new Date(),
        },
      });
    }
    for (const pm of qcStore.parameterMasters || []) {
      const scope = (pm.instrumentCode || "*").trim() || "*";
      await prisma.qcParameterMaster.upsert({
        where: {
          parameterName_instrumentCode: {
            parameterName: pm.parameterName,
            instrumentCode: scope,
          },
        },
        update: {
          serviceGroup: pm.serviceGroup || "",
          method: pm.method || "—",
          unit: pm.unit || "",
          decimals: pm.decimals ?? 2,
          displayOrder: pm.displayOrder ?? 1,
          cvMin: pm.cvMin ?? 1.0,
          cvMax: pm.cvMax ?? 1.5,
          sdLimit: pm.sdLimit ?? 2.0,
          targetMean: pm.targetMean ?? null,
          targetSd: pm.targetSd ?? null,
          targetCv: pm.targetCv ?? null,
          showInSummary: pm.showInSummary !== false,
        },
        create: {
          id: pm.id,
          parameterName: pm.parameterName,
          serviceGroup: pm.serviceGroup || "",
          method: pm.method || "—",
          unit: pm.unit || "",
          decimals: pm.decimals ?? 2,
          displayOrder: pm.displayOrder ?? 1,
          cvMin: pm.cvMin ?? 1.0,
          cvMax: pm.cvMax ?? 1.5,
          sdLimit: pm.sdLimit ?? 2.0,
          targetMean: pm.targetMean ?? null,
          targetSd: pm.targetSd ?? null,
          targetCv: pm.targetCv ?? null,
          showInSummary: pm.showInSummary !== false,
          instrumentCode: scope,
        },
      });
    }
    for (const lot of qcStore.lots || []) {
      await prisma.qcLotConfig.upsert({
        where: { id: lot.id },
        update: {
          instrumentId: lot.instrumentId,
          parameterName: lot.parameterName,
          serviceGroup: lot.serviceGroup,
          unit: lot.unit || "",
          lotNumber: lot.lotNumber,
          expiryDate: lot.expiryDate || "",
          level: lot.level,
          targetMean: lot.targetMean,
          targetSd: lot.targetSd,
          enabled: lot.enabled !== false,
        },
        create: {
          id: lot.id,
          instrumentId: lot.instrumentId,
          parameterName: lot.parameterName,
          serviceGroup: lot.serviceGroup,
          unit: lot.unit || "",
          lotNumber: lot.lotNumber,
          expiryDate: lot.expiryDate || "",
          level: lot.level,
          targetMean: lot.targetMean,
          targetSd: lot.targetSd,
          enabled: lot.enabled !== false,
          createdAt: lot.createdAt ? new Date(lot.createdAt) : new Date(),
        },
      });
    }
    for (const run of qcStore.runs || []) {
      await prisma.qcRunEntry.upsert({
        where: { id: run.id },
        update: {
          lotId: run.lotId,
          instrumentId: run.instrumentId,
          parameterName: run.parameterName,
          level: run.level,
          runDate: run.runDate,
          runTime: run.runTime,
          value: run.value,
          zScore: run.zScore,
          westgardStatus: run.westgardStatus,
          violatedRules: run.violatedRules || [],
          operatorName: run.operatorName || "",
          comment: run.comment || "",
          correctiveAction: run.correctiveAction || "",
          reviewedBy: run.reviewedBy || "",
          reviewedAt: run.reviewedAt || "",
        },
        create: {
          id: run.id,
          lotId: run.lotId,
          instrumentId: run.instrumentId,
          parameterName: run.parameterName,
          level: run.level,
          runDate: run.runDate,
          runTime: run.runTime,
          value: run.value,
          zScore: run.zScore,
          westgardStatus: run.westgardStatus,
          violatedRules: run.violatedRules || [],
          operatorName: run.operatorName || "",
          comment: run.comment || "",
          correctiveAction: run.correctiveAction || "",
          reviewedBy: run.reviewedBy || "",
          reviewedAt: run.reviewedAt || "",
          createdAt: run.createdAt ? new Date(run.createdAt) : new Date(),
        },
      });
    }
    console.log(
      `  [OK] QC Store migrated (groups=${(qcStore.serviceGroups || []).length}, inst=${(qcStore.instruments || []).length}, params=${(qcStore.parameterMasters || []).length}, lots=${(qcStore.lots || []).length}, runs=${(qcStore.runs || []).length})`
    );
  }

  // 6. Saved QCF Files
  const qcFiles = readJsonIfExists("qc-saved-files.json");
  if (qcFiles && Array.isArray(qcFiles.files)) {
    for (const f of qcFiles.files) {
      await prisma.qcSavedFile.upsert({
        where: { id: f.id },
        update: {
          fileName: f.fileName,
          relativePath: f.relativePath || "",
          folderName: f.folderName || "Root",
          size: f.size || 0,
          analyzerId: f.analyzerId || "",
          lotNumber: f.lotNumber || "",
          version: f.version || "",
          runsCount: f.runsCount || 0,
          paramsCount: f.paramsCount || 0,
          minDate: f.minDate || "",
          maxDate: f.maxDate || "",
          importedToIqc: Boolean(f.importedToIqc),
          importedAt: f.importedAt || null,
          rawText: f.rawText || "",
        },
        create: {
          id: f.id,
          fileName: f.fileName,
          relativePath: f.relativePath || "",
          folderName: f.folderName || "Root",
          size: f.size || 0,
          analyzerId: f.analyzerId || "",
          lotNumber: f.lotNumber || "",
          version: f.version || "",
          runsCount: f.runsCount || 0,
          paramsCount: f.paramsCount || 0,
          minDate: f.minDate || "",
          maxDate: f.maxDate || "",
          uploadedAt: f.uploadedAt ? new Date(f.uploadedAt) : new Date(),
          importedToIqc: Boolean(f.importedToIqc),
          importedAt: f.importedAt || null,
          rawText: f.rawText || "",
        },
      });
    }
    console.log(`  [OK] QcSavedFile migrated (${qcFiles.files.length})`);
  }

  console.log("Migration completed successfully.");
}

main()
  .catch((err) => {
    console.error("Migration failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });
