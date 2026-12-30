import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { getStoredMetricsSpecimens, type MetricsSpecimenItem } from "@/app/lib/metricsStore";

export type SpecimenItem = MetricsSpecimenItem;

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const list = await getStoredMetricsSpecimens();
    return NextResponse.json({ success: true, count: list.length, specimens: list });
  } catch (err: unknown) {
    console.error("GET /api/specimens error:", err);
    return NextResponse.json({ error: "Failed to fetch specimens" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { id, name, code, color, description, department } = body;

    if (!name || typeof name !== "string" || !name.trim()) {
      return NextResponse.json({ error: "Specimen name is required." }, { status: 400 });
    }

    const trimmedName = name.trim();
    const all = await getStoredMetricsSpecimens();
    const duplicate = all.find(
      (s) => s.name.toLowerCase() === trimmedName.toLowerCase() && s.id !== id
    );
    if (duplicate) {
      return NextResponse.json(
        { error: `A specimen named "${trimmedName}" already exists.` },
        { status: 400 }
      );
    }

    if (id) {
      const existing = all.find((s) => s.id === id);
      if (!existing) {
        return NextResponse.json({ error: "Specimen not found." }, { status: 404 });
      }
      const updated = await prisma.metricsSpecimen.update({
        where: { id },
        data: {
          name: trimmedName,
          code: code ? String(code).trim().toUpperCase() : existing.code || "",
          color: color ? String(color).trim() : existing.color || "#64748b",
          description:
            description !== undefined ? String(description).trim() : existing.description || "",
          department:
            department !== undefined ? String(department).trim() : existing.department || "",
        },
      });
      return NextResponse.json({
        success: true,
        specimen: {
          ...updated,
          createdAt: updated.createdAt.toISOString(),
          updatedAt: updated.updatedAt.toISOString(),
        },
      });
    }

    const created = await prisma.metricsSpecimen.create({
      data: {
        id: `spec-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        name: trimmedName,
        code: code ? String(code).trim().toUpperCase() : "",
        color: color ? String(color).trim() : "#64748b",
        description: description ? String(description).trim() : "",
        department: department ? String(department).trim() : "",
      },
    });
    return NextResponse.json(
      {
        success: true,
        specimen: {
          ...created,
          createdAt: created.createdAt.toISOString(),
          updatedAt: created.updatedAt.toISOString(),
        },
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    console.error("POST /api/specimens error:", err);
    return NextResponse.json({ error: "Failed to save specimen" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Specimen ID is required." }, { status: 400 });
    }
    const existing = await prisma.metricsSpecimen.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Specimen not found." }, { status: 404 });
    }
    await prisma.metricsSpecimen.delete({ where: { id } });
    return NextResponse.json({ success: true, message: "Specimen deleted successfully." });
  } catch (err: unknown) {
    console.error("DELETE /api/specimens error:", err);
    return NextResponse.json({ error: "Failed to delete specimen" }, { status: 500 });
  }
}
