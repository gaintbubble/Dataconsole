import { NextResponse } from "next/server";
import {
  getMappedMetricsServiceGroupNames,
  getMetricsDocument,
  getStoredMetricsSpecimens,
  saveMetricsDocument,
} from "@/app/lib/metricsStore";
import {
  type TestListItem,
  normalizeComponentList,
  resolveTestComponentInfo,
} from "@/app/metrics/test-components";

export const dynamic = "force-dynamic";

async function syncTestsFromDiagnosticData(): Promise<TestListItem[]> {
  try {
    const [mappedSgNames, rawTests, rawData, specimens] = await Promise.all([
      getMappedMetricsServiceGroupNames(),
      getMetricsDocument<TestListItem[]>("test-list", []),
      getMetricsDocument<{
        rows?: Array<{ serviceName?: string; serviceGroupName?: string; departmentName?: string }>;
      } | null>("patient-count-data", null),
      getStoredMetricsSpecimens(),
    ]);

    let existing: TestListItem[] = Array.isArray(rawTests) ? rawTests : [];
    if (mappedSgNames.size > 0) {
      existing = existing.filter((t) =>
        mappedSgNames.has((t.serviceGroupName || "").trim().toLowerCase())
      );
    }

    const existingMap = new Map<string, TestListItem>();
    existing.forEach((t) => existingMap.set(t.testName.toLowerCase().trim(), t));

    const rows = rawData && Array.isArray(rawData.rows) ? rawData.rows : [];
    if (rows.length === 0) return existing;

    const specMap = new Map<string, { id: string; name: string }>();
    specimens.forEach((s) => specMap.set(s.name.toLowerCase().trim(), { id: s.id, name: s.name }));

    let addedCount = 0;
    rows.forEach((r) => {
      const tName = (r.serviceName || "").trim();
      const sgName = (r.serviceGroupName || "General").trim();
      if (!tName) return;

      if (mappedSgNames.size > 0 && !mappedSgNames.has(sgName.toLowerCase())) {
        return;
      }

      const key = tName.toLowerCase();
      if (!existingMap.has(key)) {
        let matchedSpec = null;
        if (key.includes("urine")) matchedSpec = specMap.get("urine");
        else if (key.includes("stool")) matchedSpec = specMap.get("stool");
        else if (key.includes("sputum")) matchedSpec = specMap.get("sputum");
        else if (key.includes("csf")) matchedSpec = specMap.get("cerebrospinal fluid (csf)");
        else if (
          key.includes("cbp") ||
          key.includes("cbc") ||
          key.includes("hemoglobin") ||
          key.includes("blood grouping") ||
          key.includes("esr")
        ) {
          matchedSpec = specMap.get("edta whole blood");
        } else if (key.includes("pt") || key.includes("inr") || key.includes("aptt")) {
          matchedSpec = specMap.get("sodium citrate plasma");
        } else if (key.includes("rbs") || key.includes("fbs") || key.includes("glucose")) {
          matchedSpec = specMap.get("fluoride blood / plasma") || specMap.get("serum");
        } else if (key.includes("biopsy") || key.includes("histopath")) {
          matchedSpec = specMap.get("biopsy / tissue");
        } else if (key.includes("swab")) {
          matchedSpec = specMap.get("swab");
        } else if (
          (r.serviceGroupName || "").toLowerCase().includes("biochem") ||
          (r.serviceGroupName || "").toLowerCase().includes("serol")
        ) {
          matchedSpec = specMap.get("serum");
        }

        const info = resolveTestComponentInfo(tName, null);
        const newItem: TestListItem = {
          id: `test-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
          testName: tName,
          serviceGroupName: sgName,
          departmentName: (r.departmentName || "").trim(),
          specimenId: matchedSpec ? matchedSpec.id : "",
          specimenName: matchedSpec ? matchedSpec.name : "",
          components: info.components,
          componentCount: info.componentCount,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        existingMap.set(key, newItem);
        addedCount++;
      }
    });

    const result = Array.from(existingMap.values()).sort((a, b) =>
      a.testName.localeCompare(b.testName)
    );
    if (addedCount > 0 || existing.length === 0) {
      await saveMetricsDocument("test-list", result);
    }
    return result;
  } catch (err) {
    console.error("Error in syncTestsFromDiagnosticData:", err);
    return [];
  }
}

async function getStoredTestList(): Promise<TestListItem[]> {
  try {
    const [mappedSgNames, parsed] = await Promise.all([
      getMappedMetricsServiceGroupNames(),
      getMetricsDocument<TestListItem[]>("test-list", []),
    ]);

    if (Array.isArray(parsed) && parsed.length > 0) {
      const list = parsed.map((t) => {
        const info = resolveTestComponentInfo(t.testName, t);
        return {
          ...t,
          components: info.components,
          componentCount: info.componentCount,
        };
      });
      if (mappedSgNames.size > 0) {
        return list.filter((t) =>
          mappedSgNames.has((t.serviceGroupName || "").trim().toLowerCase())
        );
      }
      return list;
    }

    return syncTestsFromDiagnosticData();
  } catch (err) {
    console.error("Error reading test-list:", err);
    return [];
  }
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const search = (searchParams.get("search") || "").trim().toLowerCase();
    const serviceGroup = searchParams.get("serviceGroup") || "";
    const department = searchParams.get("department") || "";
    const specimenId = searchParams.get("specimenId") || "";
    const status = searchParams.get("status") || "all";

    const allTests = await getStoredTestList();

    const sgSet = new Set<string>();
    const deptSet = new Set<string>();
    let mappedCount = 0;
    let unmappedCount = 0;

    allTests.forEach((t) => {
      if (t.serviceGroupName) sgSet.add(t.serviceGroupName);
      if (t.departmentName) deptSet.add(t.departmentName);
      if (t.specimenId && t.specimenId.trim()) mappedCount++;
      else unmappedCount++;
    });

    let filtered = allTests;

    if (search) {
      filtered = filtered.filter(
        (t) =>
          t.testName.toLowerCase().includes(search) ||
          t.serviceGroupName.toLowerCase().includes(search) ||
          t.departmentName.toLowerCase().includes(search) ||
          (t.specimenName && t.specimenName.toLowerCase().includes(search)) ||
          (Array.isArray(t.components) &&
            t.components.some((c) => c.toLowerCase().includes(search)))
      );
    }

    if (serviceGroup && serviceGroup !== "all") {
      filtered = filtered.filter((t) => t.serviceGroupName === serviceGroup);
    }

    if (department && department !== "all") {
      filtered = filtered.filter((t) => t.departmentName === department);
    }

    if (specimenId && specimenId !== "all") {
      if (specimenId === "none") {
        filtered = filtered.filter((t) => !t.specimenId);
      } else {
        filtered = filtered.filter((t) => t.specimenId === specimenId);
      }
    }

    if (status === "mapped") {
      filtered = filtered.filter((t) => Boolean(t.specimenId && t.specimenId.trim()));
    } else if (status === "unmapped") {
      filtered = filtered.filter((t) => !t.specimenId || !t.specimenId.trim());
    }

    return NextResponse.json({
      success: true,
      totalCount: allTests.length,
      filteredCount: filtered.length,
      mappedCount,
      unmappedCount,
      serviceGroups: Array.from(sgSet).sort((a, b) => a.localeCompare(b)),
      departments: Array.from(deptSet).sort((a, b) => a.localeCompare(b)),
      tests: filtered,
    });
  } catch (err: unknown) {
    console.error("GET /api/test-list error:", err);
    return NextResponse.json({ error: "Failed to fetch test list." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const action = body.action || "assign_specimen";

    if (action === "assign_specimen") {
      const { testId, specimenId, specimenName } = body;
      if (!testId) {
        return NextResponse.json({ error: "testId is required." }, { status: 400 });
      }
      const list = await getStoredTestList();
      const index = list.findIndex((t) => t.id === testId);
      if (index === -1) {
        return NextResponse.json({ error: "Test not found." }, { status: 404 });
      }
      list[index].specimenId = specimenId ? String(specimenId).trim() : "";
      list[index].specimenName = specimenName ? String(specimenName).trim() : "";
      list[index].updatedAt = new Date().toISOString();
      await saveMetricsDocument("test-list", list);
      return NextResponse.json({
        success: true,
        message: "Specimen assigned successfully.",
        test: list[index],
      });
    }

    if (action === "bulk_assign") {
      const { testIds, specimenId, specimenName } = body;
      if (!Array.isArray(testIds) || testIds.length === 0) {
        return NextResponse.json({ error: "testIds array is required." }, { status: 400 });
      }
      const idSet = new Set(testIds);
      const list = await getStoredTestList();
      let updatedCount = 0;
      const now = new Date().toISOString();
      list.forEach((t) => {
        if (idSet.has(t.id)) {
          t.specimenId = specimenId ? String(specimenId).trim() : "";
          t.specimenName = specimenName ? String(specimenName).trim() : "";
          t.updatedAt = now;
          updatedCount++;
        }
      });
      await saveMetricsDocument("test-list", list);
      return NextResponse.json({
        success: true,
        message: `Updated specimen for ${updatedCount} tests.`,
        updatedCount,
      });
    }

    if (action === "add_test") {
      const { testName, serviceGroupName, departmentName, specimenId, specimenName, components } =
        body;
      if (!testName || !testName.trim()) {
        return NextResponse.json({ error: "testName is required." }, { status: 400 });
      }
      const list = await getStoredTestList();
      const trimmed = testName.trim();
      const duplicate = list.find((t) => t.testName.toLowerCase() === trimmed.toLowerCase());
      if (duplicate) {
        return NextResponse.json(
          { error: `A test named "${trimmed}" already exists.` },
          { status: 400 }
        );
      }
      const customComponents = normalizeComponentList(components);
      const info =
        customComponents.length > 0
          ? { components: customComponents, componentCount: customComponents.length }
          : resolveTestComponentInfo(trimmed, null);
      const newItem: TestListItem = {
        id: `test-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        testName: trimmed,
        serviceGroupName: (serviceGroupName || "General").trim(),
        departmentName: (departmentName || "General").trim(),
        specimenId: specimenId ? String(specimenId).trim() : "",
        specimenName: specimenName ? String(specimenName).trim() : "",
        components: info.components,
        componentCount: info.componentCount,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      list.push(newItem);
      list.sort((a, b) => a.testName.localeCompare(b.testName));
      await saveMetricsDocument("test-list", list);
      return NextResponse.json({
        success: true,
        message: "Test added successfully.",
        test: newItem,
      });
    }

    if (action === "update_components") {
      const { testId, components } = body;
      if (!testId) {
        return NextResponse.json({ error: "testId is required." }, { status: 400 });
      }
      const list = await getStoredTestList();
      const index = list.findIndex((t) => t.id === testId);
      if (index === -1) {
        return NextResponse.json({ error: "Test not found." }, { status: 404 });
      }
      const normalized = normalizeComponentList(components, list[index].testName);
      list[index].components = normalized;
      list[index].componentCount = normalized.length;
      list[index].updatedAt = new Date().toISOString();
      await saveMetricsDocument("test-list", list);
      return NextResponse.json({
        success: true,
        message: `Updated ${normalized.length} component(s) for "${list[index].testName}".`,
        test: list[index],
      });
    }

    if (action === "delete_test") {
      const { testId } = body;
      if (!testId) {
        return NextResponse.json({ error: "testId is required." }, { status: 400 });
      }
      const list = await getStoredTestList();
      const nextList = list.filter((t) => t.id !== testId);
      if (list.length === nextList.length) {
        return NextResponse.json({ error: "Test not found." }, { status: 404 });
      }
      await saveMetricsDocument("test-list", nextList);
      return NextResponse.json({ success: true, message: "Test deleted successfully." });
    }

    if (action === "sync_from_diagnostics") {
      const synced = await syncTestsFromDiagnosticData();
      return NextResponse.json({
        success: true,
        message: `Synced test list. Total unique tests: ${synced.length}.`,
        totalCount: synced.length,
      });
    }

    return NextResponse.json({ error: `Unknown action "${action}"` }, { status: 400 });
  } catch (err: unknown) {
    console.error("POST /api/test-list error:", err);
    return NextResponse.json({ error: "Failed to process test list request." }, { status: 500 });
  }
}
