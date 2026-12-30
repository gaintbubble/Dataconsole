import { NextResponse } from "next/server";
import {
  bulkImportDoctorMappings,
  DepartmentConfigItem,
  DoctorDepartmentMapping,
  getStoredMetricsDepartments,
  getUnmappedConsultantsSummary,
  normalizeDoctorKey,
  saveStoredMetricsDepartments,
  syncDoctorsFromDiagnosticData,
} from "@/app/metrics/departmentResolver";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const store = await getStoredMetricsDepartments();
    const sortedDepartments = [...store.departments].sort((a, b) => a.name.localeCompare(b.name));
    const sortedMappings = [...store.mappings].sort((a, b) => a.doctorName.localeCompare(b.doctorName));

    let mappedCount = 0;
    sortedMappings.forEach((m) => {
      if (m.departmentId && m.departmentName) mappedCount++;
    });
    const unmappedConsultants = await getUnmappedConsultantsSummary(store);

    return NextResponse.json({
      success: true,
      departments: sortedDepartments,
      mappings: sortedMappings,
      unmappedConsultants,
      totalDoctors: sortedMappings.length,
      mappedCount,
      unmappedCount: sortedMappings.length - mappedCount,
      updatedAt: store.updatedAt,
    });
  } catch (err: unknown) {
    console.error("GET /api/metrics/departments error:", err);
    return NextResponse.json({ error: "Failed to load departments." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const action = body.action || "";
    const store = await getStoredMetricsDepartments();
    const now = new Date().toISOString();

    if (action === "add_department") {
      const name = String(body.name || "").trim();
      const code = String(body.code || "").trim().toUpperCase();
      if (!name) {
        return NextResponse.json({ error: "Department name is required." }, { status: 400 });
      }
      if (store.departments.some((d) => d.name.toLowerCase() === name.toLowerCase())) {
        return NextResponse.json({ error: `Department "${name}" already exists.` }, { status: 400 });
      }
      const newDept: DepartmentConfigItem = {
        id: `dept-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        name,
        code,
        enabled: body.enabled !== undefined ? Boolean(body.enabled) : true,
        createdAt: now,
        updatedAt: now,
      };
      store.departments.push(newDept);
      await saveStoredMetricsDepartments(store);
      return NextResponse.json({ success: true, department: newDept, message: `Added department "${name}".` });
    }

    if (action === "update_department") {
      const { id, name, code, enabled } = body;
      if (!id) {
        return NextResponse.json({ error: "Department id is required." }, { status: 400 });
      }
      const idx = store.departments.findIndex((d) => d.id === id);
      if (idx === -1) {
        return NextResponse.json({ error: "Department not found." }, { status: 404 });
      }
      const nextName = name !== undefined ? String(name).trim() : store.departments[idx].name;
      if (!nextName) {
        return NextResponse.json({ error: "Department name cannot be empty." }, { status: 400 });
      }
      if (store.departments.some((d) => d.id !== id && d.name.toLowerCase() === nextName.toLowerCase())) {
        return NextResponse.json({ error: `Department "${nextName}" already exists.` }, { status: 400 });
      }
      store.departments[idx] = {
        ...store.departments[idx],
        name: nextName,
        code: code !== undefined ? String(code).trim().toUpperCase() : store.departments[idx].code,
        enabled: enabled !== undefined ? Boolean(enabled) : store.departments[idx].enabled,
        updatedAt: now,
      };
      // Propagate renamed department name to linked mappings
      store.mappings.forEach((m) => {
        if (m.departmentId === id) {
          m.departmentName = nextName;
          m.updatedAt = now;
        }
      });
      await saveStoredMetricsDepartments(store);
      return NextResponse.json({ success: true, department: store.departments[idx] });
    }

    if (action === "delete_department") {
      const { id } = body;
      if (!id) {
        return NextResponse.json({ error: "Department id is required." }, { status: 400 });
      }
      const before = store.departments.length;
      store.departments = store.departments.filter((d) => d.id !== id);
      if (store.departments.length === before) {
        return NextResponse.json({ error: "Department not found." }, { status: 404 });
      }
      store.mappings.forEach((m) => {
        if (m.departmentId === id) {
          m.departmentId = "";
          m.departmentName = "";
          m.updatedAt = now;
        }
      });
      await saveStoredMetricsDepartments(store);
      return NextResponse.json({ success: true, message: "Department deleted." });
    }

    if (action === "assign_department") {
      const { mappingId, departmentId, departmentName } = body;
      if (!mappingId) {
        return NextResponse.json({ error: "mappingId is required." }, { status: 400 });
      }
      const idx = store.mappings.findIndex((m) => m.id === mappingId);
      if (idx === -1) {
        return NextResponse.json({ error: "Mapping not found." }, { status: 404 });
      }
      const deptObj = departmentId ? store.departments.find((d) => d.id === departmentId) : undefined;
      store.mappings[idx].departmentId = departmentId ? String(departmentId).trim() : "";
      store.mappings[idx].departmentName = deptObj
        ? deptObj.name
        : departmentName
        ? String(departmentName).trim()
        : "";
      store.mappings[idx].updatedAt = now;
      await saveStoredMetricsDepartments(store);
      return NextResponse.json({ success: true, mapping: store.mappings[idx] });
    }

    if (action === "bulk_assign_department") {
      const { mappingIds, departmentId, departmentName } = body;
      if (!Array.isArray(mappingIds) || mappingIds.length === 0) {
        return NextResponse.json({ error: "mappingIds array is required." }, { status: 400 });
      }
      const idSet = new Set(mappingIds);
      const deptObj = departmentId ? store.departments.find((d) => d.id === departmentId) : undefined;
      const resolvedName = deptObj
        ? deptObj.name
        : departmentName
        ? String(departmentName).trim()
        : "";

      let updatedCount = 0;
      store.mappings.forEach((m) => {
        if (idSet.has(m.id)) {
          m.departmentId = departmentId ? String(departmentId).trim() : "";
          m.departmentName = resolvedName;
          m.updatedAt = now;
          updatedCount++;
        }
      });
      await saveStoredMetricsDepartments(store);
      return NextResponse.json({
        success: true,
        updatedCount,
        message: `Updated department for ${updatedCount} consultation(s).`,
      });
    }

    if (action === "add_mapping") {
      const doctorName = String(body.doctorName || "").trim();
      if (!doctorName) {
        return NextResponse.json({ error: "Doctor / Consultation name is required." }, { status: 400 });
      }
      if (store.mappings.some((m) => normalizeDoctorKey(m.doctorName) === normalizeDoctorKey(doctorName))) {
        return NextResponse.json({ error: `"${doctorName}" already exists.` }, { status: 400 });
      }
      const departmentId = body.departmentId ? String(body.departmentId).trim() : "";
      const deptObj = departmentId ? store.departments.find((d) => d.id === departmentId) : undefined;
      const newMapping: DoctorDepartmentMapping = {
        id: `docmap-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        doctorName,
        sourceDepartment: String(body.sourceDepartment || "").trim(),
        departmentId,
        departmentName: deptObj ? deptObj.name : String(body.departmentName || "").trim(),
        createdAt: now,
        updatedAt: now,
      };
      store.mappings.push(newMapping);
      store.mappings.sort((a, b) => a.doctorName.localeCompare(b.doctorName));
      await saveStoredMetricsDepartments(store);
      return NextResponse.json({ success: true, mapping: newMapping, message: `Added "${doctorName}".` });
    }

    if (action === "delete_mapping") {
      const { mappingId } = body;
      if (!mappingId) {
        return NextResponse.json({ error: "mappingId is required." }, { status: 400 });
      }
      const before = store.mappings.length;
      store.mappings = store.mappings.filter((m) => m.id !== mappingId);
      if (store.mappings.length === before) {
        return NextResponse.json({ error: "Mapping not found." }, { status: 404 });
      }
      await saveStoredMetricsDepartments(store);
      return NextResponse.json({ success: true, message: "Mapping deleted." });
    }

    if (action === "bulk_import") {
      const entries = body.entries;
      if (!Array.isArray(entries) || entries.length === 0) {
        return NextResponse.json({ error: "entries array is required." }, { status: 400 });
      }
      const overwrite = body.overwrite !== undefined ? Boolean(body.overwrite) : true;
      const result = await bulkImportDoctorMappings(entries, overwrite);
      return NextResponse.json({
        success: true,
        addedDepartments: result.addedDepartments,
        addedMappings: result.addedMappings,
        updatedMappings: result.updatedMappings,
        totalDoctors: result.store.mappings.length,
        message: `Imported mappings: ${result.addedMappings} added, ${result.updatedMappings} updated, ${result.addedDepartments} new department(s) created.`,
      });
    }

    if (action === "sync_from_diagnostics") {
      const { store: synced, addedCount } = await syncDoctorsFromDiagnosticData();
      return NextResponse.json({
        success: true,
        addedCount,
        totalDoctors: synced.mappings.length,
        message:
          addedCount > 0
            ? `Synced ${addedCount} new doctor/consultation entries from uploaded data.`
            : `All ${synced.mappings.length} doctor/consultation entries are already synced.`,
      });
    }

    return NextResponse.json({ error: `Unknown action "${action}"` }, { status: 400 });
  } catch (err: unknown) {
    console.error("POST /api/metrics/departments error:", err);
    return NextResponse.json({ error: "Failed to process departments request." }, { status: 500 });
  }
}
