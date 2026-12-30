import { NextResponse } from "next/server";
import {
  getStoredMetricsServiceGroups,
  saveStoredMetricsServiceGroups,
  type MetricsServiceGroupItem,
} from "@/app/lib/metricsStore";

export const dynamic = "force-dynamic";

export type ServiceGroupConfig = MetricsServiceGroupItem;

const DEFAULT_SERVICE_GROUPS: ServiceGroupConfig[] = [
  { id: "sg-1", name: "BIOCHEMISTRY", enabled: true, createdAt: new Date().toISOString() },
  { id: "sg-2", name: "HAEMATOLOGY", enabled: true, createdAt: new Date().toISOString() },
  { id: "sg-3", name: "PATHOLOGY", enabled: true, createdAt: new Date().toISOString() },
  { id: "sg-4", name: "MICROBIOLOGY", enabled: true, createdAt: new Date().toISOString() },
  { id: "sg-5", name: "CARDIOLOGY", enabled: true, createdAt: new Date().toISOString() },
  { id: "sg-6", name: "ULTRASOUND", enabled: true, createdAt: new Date().toISOString() },
  { id: "sg-7", name: "X-RAY", enabled: true, createdAt: new Date().toISOString() },
  { id: "sg-8", name: "CT", enabled: true, createdAt: new Date().toISOString() },
  { id: "sg-9", name: "MRI", enabled: true, createdAt: new Date().toISOString() },
  { id: "sg-10", name: "BLOOD CENTER", enabled: true, createdAt: new Date().toISOString() },
  { id: "sg-11", name: "SEROLOGY", enabled: true, createdAt: new Date().toISOString() },
  { id: "sg-12", name: "Clinical Pathology", enabled: true, createdAt: new Date().toISOString() },
];

export async function GET() {
  try {
    let groups = await getStoredMetricsServiceGroups();
    if (groups.length === 0) {
      groups = await saveStoredMetricsServiceGroups(DEFAULT_SERVICE_GROUPS);
    }
    return NextResponse.json({ serviceGroups: groups });
  } catch (error) {
    console.error("Failed to fetch service groups:", error);
    return NextResponse.json({ error: "Failed to load service groups." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const current = await getStoredMetricsServiceGroups();

    if (Array.isArray(body.serviceGroups)) {
      const saved = await saveStoredMetricsServiceGroups(body.serviceGroups);
      return NextResponse.json({ success: true, serviceGroups: saved });
    }

    if (body.name && typeof body.name === "string") {
      const trimmedName = body.name.trim();
      if (!trimmedName) {
        return NextResponse.json({ error: "Group name cannot be empty" }, { status: 400 });
      }
      const exists = current.some((g) => g.name.toLowerCase() === trimmedName.toLowerCase());
      if (exists) {
        return NextResponse.json({ error: "Service group already exists" }, { status: 400 });
      }
      const newGroup: ServiceGroupConfig = {
        id: `sg-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        name: trimmedName,
        enabled: body.enabled !== undefined ? Boolean(body.enabled) : true,
        createdAt: new Date().toISOString(),
      };
      const updated = [newGroup, ...current];
      await saveStoredMetricsServiceGroups(updated);
      return NextResponse.json({ success: true, serviceGroup: newGroup, serviceGroups: updated });
    }

    if (body.id && body.action === "toggle") {
      const updated = current.map((g) =>
        g.id === body.id ? { ...g, enabled: !g.enabled } : g
      );
      await saveStoredMetricsServiceGroups(updated);
      return NextResponse.json({ success: true, serviceGroups: updated });
    }

    if (body.action === "reset") {
      await saveStoredMetricsServiceGroups(DEFAULT_SERVICE_GROUPS);
      return NextResponse.json({ success: true, serviceGroups: DEFAULT_SERVICE_GROUPS });
    }

    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  } catch (error) {
    console.error("Error saving service group:", error);
    return NextResponse.json({ error: "Failed to process request" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Missing service group ID" }, { status: 400 });
    }
    const current = await getStoredMetricsServiceGroups();
    const updated = current.filter((g) => g.id !== id);
    await saveStoredMetricsServiceGroups(updated);
    return NextResponse.json({ success: true, serviceGroups: updated });
  } catch (error) {
    console.error("Error deleting service group:", error);
    return NextResponse.json({ error: "Failed to delete service group" }, { status: 500 });
  }
}
