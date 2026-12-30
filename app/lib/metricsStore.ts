import { prisma } from "@/app/lib/prisma";
import type { Prisma } from "@prisma/client";

export interface MetricsSpecimenItem {
  id: string;
  name: string;
  code?: string;
  color?: string;
  description?: string;
  department?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MetricsServiceGroupItem {
  id: string;
  name: string;
  enabled: boolean;
  createdAt: string;
}

export async function getMetricsDocument<T>(key: string, fallback: T): Promise<T> {
  try {
    const row = await prisma.metricsStoreDocument.findUnique({ where: { key } });
    if (!row || row.payload === null || row.payload === undefined) {
      return fallback;
    }
    return row.payload as unknown as T;
  } catch (err) {
    console.error(`Error reading MetricsStoreDocument(${key}):`, err);
    return fallback;
  }
}

export async function saveMetricsDocument<T>(key: string, payload: T): Promise<T> {
  await prisma.metricsStoreDocument.upsert({
    where: { key },
    update: { payload: payload as unknown as Prisma.InputJsonValue },
    create: { key, payload: payload as unknown as Prisma.InputJsonValue },
  });
  return payload;
}

export async function getStoredMetricsSpecimens(): Promise<MetricsSpecimenItem[]> {
  try {
    const rows = await prisma.metricsSpecimen.findMany({
      orderBy: { name: "asc" },
    });
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      code: r.code,
      color: r.color,
      description: r.description,
      department: r.department,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    }));
  } catch (err) {
    console.error("Error reading MetricsSpecimen:", err);
    return [];
  }
}

export async function getStoredMetricsServiceGroups(): Promise<MetricsServiceGroupItem[]> {
  try {
    const rows = await prisma.metricsServiceGroup.findMany({
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    });
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      enabled: r.enabled,
      createdAt: r.createdAt.toISOString(),
    }));
  } catch (err) {
    console.error("Error reading MetricsServiceGroup:", err);
    return [];
  }
}

export async function saveStoredMetricsServiceGroups(
  groups: MetricsServiceGroupItem[]
): Promise<MetricsServiceGroupItem[]> {
  await prisma.$transaction(async (tx) => {
    await tx.metricsServiceGroup.deleteMany();
    if (groups.length > 0) {
      await tx.metricsServiceGroup.createMany({
        data: groups.map((g, idx) => ({
          id: g.id,
          name: g.name,
          enabled: g.enabled !== false,
          sortOrder: idx,
          createdAt: g.createdAt ? new Date(g.createdAt) : new Date(),
        })),
        skipDuplicates: true,
      });
    }
  });
  return groups;
}

export async function getMappedMetricsServiceGroupNames(): Promise<Set<string>> {
  const groups = await getStoredMetricsServiceGroups();
  return new Set(
    groups
      .filter((g) => g.enabled !== false)
      .map((g) => g.name.trim().toLowerCase())
  );
}
