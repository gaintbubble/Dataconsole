"use client";

import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import * as XLSX from "xlsx";
import {
  Building2,
  Search,
  Plus,
  Trash2,
  Edit2,
  Check,
  X,
  AlertCircle,
  RefreshCw,
  CheckCircle2,
  Stethoscope,
  Sparkles,
  Upload,
} from "lucide-react";
import type {
  DepartmentConfigItem,
  DoctorDepartmentMapping,
} from "@/app/metrics/departmentResolver";

const SUGGESTED_DEPARTMENTS = [
  { name: "GENERAL MEDICINE", code: "MED" },
  { name: "GENERAL SURGERY", code: "SURG" },
  { name: "ORTHOPAEDICS", code: "ORTHO" },
  { name: "OBSTETRICS", code: "OBST" },
  { name: "GYNAECOLOGY", code: "GYN" },
  { name: "PAEDIATRICS", code: "PAED" },
  { name: "ENT", code: "ENT" },
  { name: "OPHTHALMOLOGY", code: "OPHTH" },
  { name: "DERMATOLOGY, VENEREOLOGY AND LEPROSY(DVL)", code: "DVL" },
  { name: "DENTAL AND ORAL SURGERY", code: "DENT" },
  { name: "RESPIRATORY MEDICINE", code: "RESP" },
  { name: "PSYCHIATRY", code: "PSYCH" },
  { name: "CARDIOLOGY", code: "CARD" },
  { name: "UROLOGY", code: "URO" },
  { name: "MEDICAL ONCOLOGY", code: "MEDONC" },
  { name: "SURGICAL ONCOLOGY", code: "SURGONC" },
  { name: "RADIATION ONCOLOGY", code: "RADONC" },
  { name: "NEURO SURGERY", code: "NEURO" },
  { name: "EMERGENCY MEDICINE", code: "EMERG" },
];

function notifyMetricsUpdated() {
  try {
    localStorage.setItem("metrics_patient_count_last_sync", Date.now().toString());
    window.dispatchEvent(new Event("patient-count-data-updated"));
  } catch {
    // ignore
  }
}

export default function DepartmentsPage() {
  const [activeTab, setActiveTab] = useState<"mappings" | "departments">("mappings");
  const [departments, setDepartments] = useState<DepartmentConfigItem[]>([]);
  const [mappings, setMappings] = useState<DoctorDepartmentMapping[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);

  // Mapping Tab Filters
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "mapped" | "unmapped">("all");
  const [departmentFilter, setDepartmentFilter] = useState<string>("all");
  const [rowsPerPage, setRowsPerPage] = useState<number>(100);
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Bulk Selection & Saving
  const [selectedMappingIds, setSelectedMappingIds] = useState<Set<string>>(new Set());
  const [bulkDepartmentId, setBulkDepartmentId] = useState<string>("");
  const [isBulkAssigning, setIsBulkAssigning] = useState(false);
  const [savingRowId, setSavingRowId] = useState<string | null>(null);
  const [savedRowSuccessId, setSavedRowSuccessId] = useState<string | null>(null);

  // Add Doctor Mapping Modal
  const [isAddDoctorModalOpen, setIsAddDoctorModalOpen] = useState(false);
  const [newDoctorName, setNewDoctorName] = useState("");
  const [newDoctorDeptId, setNewDoctorDeptId] = useState("");
  const [addDoctorError, setAddDoctorError] = useState<string | null>(null);
  const [isAddingDoctor, setIsAddingDoctor] = useState(false);

  // Departments Master Tab State
  const [newDeptName, setNewDeptName] = useState("");
  const [newDeptCode, setNewDeptCode] = useState("");
  const [deptSearchTerm, setDeptSearchTerm] = useState("");
  const [editingDeptId, setEditingDeptId] = useState<string | null>(null);
  const [editDeptName, setEditDeptName] = useState("");
  const [editDeptCode, setEditDeptCode] = useState("");

  const [notification, setNotification] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const showNotify = (type: "success" | "error", text: string) => {
    setNotification({ type, text });
    setTimeout(() => setNotification(null), 3500);
  };

  const fetchDepartmentsData = useCallback(async () => {
    try {
      const res = await fetch("/api/metrics/departments", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setDepartments(data.departments || []);
        setMappings(data.mappings || []);
      }
    } catch (err) {
      console.error("Failed to fetch departments data:", err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let ignore = false;
    const applyQueryStatus = () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const st = params.get("status");
        if (st === "unmapped" || st === "mapped" || st === "all") {
          setActiveTab("mappings");
          setStatusFilter(st);
          setCurrentPage(1);
        }
      } catch {
        // ignore
      }
    };

    const load = async () => {
      await Promise.resolve();
      if (ignore) return;
      applyQueryStatus();
      try {
        const res = await fetch("/api/metrics/departments", { cache: "no-store" });
        if (!ignore && res.ok) {
          const data = await res.json();
          setDepartments(data.departments || []);
          setMappings(data.mappings || []);
        }
      } catch (err) {
        console.error("Failed to initialize departments page:", err);
      } finally {
        if (!ignore) setIsLoading(false);
      }
    };
    void load();

    const handleExternalUpdate = () => {
      void fetchDepartmentsData();
    };
    const handleOpenUnmapped = () => {
      setActiveTab("mappings");
      setStatusFilter("unmapped");
      setCurrentPage(1);
    };
    window.addEventListener("patient-count-data-updated", handleExternalUpdate);
    window.addEventListener("open-unmapped-departments", handleOpenUnmapped);

    return () => {
      ignore = true;
      window.removeEventListener("patient-count-data-updated", handleExternalUpdate);
      window.removeEventListener("open-unmapped-departments", handleOpenUnmapped);
    };
  }, [fetchDepartmentsData]);

  const enabledDepartments = useMemo(
    () => departments.filter((d) => d.enabled).sort((a, b) => a.name.localeCompare(b.name)),
    [departments]
  );

  const deptById = useMemo(() => {
    const map = new Map<string, DepartmentConfigItem>();
    departments.forEach((d) => map.set(d.id, d));
    return map;
  }, [departments]);

  const { totalDoctors, mappedCount, unmappedCount } = useMemo(() => {
    let m = 0;
    mappings.forEach((item) => {
      if (item.departmentId && item.departmentName) m++;
    });
    return {
      totalDoctors: mappings.length,
      mappedCount: m,
      unmappedCount: mappings.length - m,
    };
  }, [mappings]);

  // Filtered doctor mappings
  const filteredMappings = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return mappings.filter((m) => {
      if (statusFilter === "mapped" && (!m.departmentId || !m.departmentName)) return false;
      if (statusFilter === "unmapped" && m.departmentId && m.departmentName) return false;
      if (departmentFilter === "none" && m.departmentId) return false;
      if (departmentFilter !== "all" && departmentFilter !== "none" && m.departmentId !== departmentFilter) {
        return false;
      }
      if (q) {
        const matchDoc = m.doctorName.toLowerCase().includes(q);
        const matchDept = (m.departmentName || "").toLowerCase().includes(q);
        const matchSrc = (m.sourceDepartment || "").toLowerCase().includes(q);
        if (!matchDoc && !matchDept && !matchSrc) return false;
      }
      return true;
    });
  }, [mappings, searchTerm, statusFilter, departmentFilter]);

  const effectiveLimit = rowsPerPage === -1 ? Math.max(1, filteredMappings.length) : rowsPerPage;
  const totalPages = Math.max(1, Math.ceil(filteredMappings.length / effectiveLimit));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedMappings = useMemo(() => {
    if (rowsPerPage === -1) return filteredMappings;
    const start = (safePage - 1) * rowsPerPage;
    return filteredMappings.slice(start, start + rowsPerPage);
  }, [filteredMappings, safePage, rowsPerPage]);

  const filteredDepartmentsList = useMemo(() => {
    const q = deptSearchTerm.trim().toLowerCase();
    return departments.filter((d) => {
      if (!q) return true;
      return d.name.toLowerCase().includes(q) || (d.code || "").toLowerCase().includes(q);
    });
  }, [departments, deptSearchTerm]);

  // Sync doctors from uploaded data
  const handleSyncFromDiagnostics = async () => {
    setIsSyncing(true);
    try {
      const res = await fetch("/api/metrics/departments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync_from_diagnostics" }),
      });
      const data = await res.json();
      if (res.ok) {
        showNotify("success", data.message || "Synced doctor/consultation list.");
        await fetchDepartmentsData();
        notifyMetricsUpdated();
      } else {
        showNotify("error", data.error || "Failed to sync from diagnostic data.");
      }
    } catch {
      showNotify("error", "Network error syncing diagnostic data.");
    } finally {
      setIsSyncing(false);
    }
  };

  // Bulk import Doctor Name -> Department Name from CSV / Excel
  const handleBulkImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsImporting(true);
    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: "array" });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Array<string | number>>(ws, { header: 1, defval: "" });
      if (rows.length === 0) {
        showNotify("error", "Uploaded file is empty.");
        return;
      }

      let docCol = 0;
      let deptCol = 1;
      let startRow = 0;

      for (let i = 0; i < Math.min(rows.length, 5); i++) {
        const norm = rows[i].map((c) => String(c ?? "").toLowerCase().replace(/[^a-z0-9]/g, ""));
        const dIdx = norm.findIndex((c) => c.includes("doctor") || c.includes("consultation"));
        const depIdx = norm.findIndex((c) => c.includes("department"));
        if (dIdx !== -1 && depIdx !== -1) {
          docCol = dIdx;
          deptCol = depIdx;
          startRow = i + 1;
          break;
        }
      }

      const entries: Array<{ doctorName: string; departmentName: string }> = [];
      for (let r = startRow; r < rows.length; r++) {
        const doctorName = String(rows[r][docCol] ?? "").trim();
        const departmentName = String(rows[r][deptCol] ?? "").trim();
        if (doctorName && departmentName) {
          entries.push({ doctorName, departmentName });
        }
      }

      if (entries.length === 0) {
        showNotify("error", "No valid Doctor Name & Department Name rows found.");
        return;
      }

      const res = await fetch("/api/metrics/departments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "bulk_import", entries, overwrite: true }),
      });
      const data = await res.json();
      if (res.ok) {
        showNotify("success", data.message || `Imported ${entries.length} mappings.`);
        await fetchDepartmentsData();
        notifyMetricsUpdated();
      } else {
        showNotify("error", data.error || "Failed to import mappings.");
      }
    } catch {
      showNotify("error", "Failed to read CSV/Excel mapping file.");
    } finally {
      setIsImporting(false);
      if (importInputRef.current) importInputRef.current.value = "";
    }
  };

  // Single row department assignment
  const handleDepartmentChange = async (mappingId: string, newDeptId: string) => {
    setSavingRowId(mappingId);
    const matched = deptById.get(newDeptId);
    const deptName = matched ? matched.name : "";

    setMappings((prev) =>
      prev.map((m) =>
        m.id === mappingId ? { ...m, departmentId: newDeptId, departmentName: deptName } : m
      )
    );

    try {
      const res = await fetch("/api/metrics/departments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "assign_department",
          mappingId,
          departmentId: newDeptId,
          departmentName: deptName,
        }),
      });
      if (!res.ok) throw new Error("Failed to save department mapping");
      setSavedRowSuccessId(mappingId);
      setTimeout(() => setSavedRowSuccessId((curr) => (curr === mappingId ? null : curr)), 1800);
      notifyMetricsUpdated();
    } catch {
      showNotify("error", "Failed to save department assignment.");
      fetchDepartmentsData();
    } finally {
      setSavingRowId((curr) => (curr === mappingId ? null : curr));
    }
  };

  // Bulk assign department
  const handleBulkAssign = async () => {
    if (selectedMappingIds.size === 0 || !bulkDepartmentId) return;
    setIsBulkAssigning(true);
    const matched = deptById.get(bulkDepartmentId);
    const deptName = matched ? matched.name : "";
    const ids = Array.from(selectedMappingIds);

    try {
      const res = await fetch("/api/metrics/departments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "bulk_assign_department",
          mappingIds: ids,
          departmentId: bulkDepartmentId,
          departmentName: deptName,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setMappings((prev) =>
          prev.map((m) =>
            selectedMappingIds.has(m.id)
              ? { ...m, departmentId: bulkDepartmentId, departmentName: deptName }
              : m
          )
        );
        setSelectedMappingIds(new Set());
        setBulkDepartmentId("");
        showNotify("success", data.message || `Assigned "${deptName}" to ${ids.length} items.`);
        notifyMetricsUpdated();
      } else {
        showNotify("error", data.error || "Bulk assignment failed.");
      }
    } catch {
      showNotify("error", "Network error during bulk assignment.");
    } finally {
      setIsBulkAssigning(false);
    }
  };

  const handleAddDoctorMapping = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDoctorName.trim()) {
      setAddDoctorError("Doctor / Consultation Name is required.");
      return;
    }
    setIsAddingDoctor(true);
    setAddDoctorError(null);
    const matched = deptById.get(newDoctorDeptId);
    try {
      const res = await fetch("/api/metrics/departments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_mapping",
          doctorName: newDoctorName.trim(),
          departmentId: newDoctorDeptId,
          departmentName: matched ? matched.name : "",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAddDoctorError(data.error || "Failed to add mapping.");
        return;
      }
      setIsAddDoctorModalOpen(false);
      setNewDoctorName("");
      setNewDoctorDeptId("");
      showNotify("success", data.message || "Doctor mapping added.");
      await fetchDepartmentsData();
      notifyMetricsUpdated();
    } catch {
      setAddDoctorError("Network error adding mapping.");
    } finally {
      setIsAddingDoctor(false);
    }
  };

  const handleDeleteMapping = async (mappingId: string, doctorName: string) => {
    if (!window.confirm(`Remove "${doctorName}" from doctor mappings?`)) return;
    try {
      const res = await fetch("/api/metrics/departments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete_mapping", mappingId }),
      });
      if (res.ok) {
        setMappings((prev) => prev.filter((m) => m.id !== mappingId));
        setSelectedMappingIds((prev) => {
          const next = new Set(prev);
          next.delete(mappingId);
          return next;
        });
        showNotify("success", `Removed "${doctorName}".`);
        notifyMetricsUpdated();
      }
    } catch {
      showNotify("error", "Failed to delete mapping.");
    }
  };

  // Departments Master CRUD
  const handleAddDepartment = async (nameOverride?: string, codeOverride?: string) => {
    const name = (nameOverride ?? newDeptName).trim();
    const code = (codeOverride ?? newDeptCode).trim();
    if (!name) {
      showNotify("error", "Department name cannot be empty.");
      return;
    }
    try {
      const res = await fetch("/api/metrics/departments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "add_department", name, code }),
      });
      const data = await res.json();
      if (!res.ok) {
        showNotify("error", data.error || "Failed to add department.");
        return;
      }
      if (!nameOverride) {
        setNewDeptName("");
        setNewDeptCode("");
      }
      showNotify("success", data.message || `Added "${name}".`);
      await fetchDepartmentsData();
      notifyMetricsUpdated();
    } catch {
      showNotify("error", "Network error adding department.");
    }
  };

  const handleToggleDepartmentEnabled = async (dept: DepartmentConfigItem) => {
    try {
      const res = await fetch("/api/metrics/departments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_department",
          id: dept.id,
          enabled: !dept.enabled,
        }),
      });
      if (res.ok) {
        setDepartments((prev) =>
          prev.map((d) => (d.id === dept.id ? { ...d, enabled: !dept.enabled } : d))
        );
        notifyMetricsUpdated();
      }
    } catch {
      showNotify("error", "Failed to update department status.");
    }
  };

  const handleSaveDepartmentEdit = async (id: string) => {
    if (!editDeptName.trim()) {
      showNotify("error", "Department name cannot be empty.");
      return;
    }
    try {
      const res = await fetch("/api/metrics/departments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_department",
          id,
          name: editDeptName.trim(),
          code: editDeptCode.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showNotify("error", data.error || "Failed to update department.");
        return;
      }
      setEditingDeptId(null);
      showNotify("success", "Department updated.");
      await fetchDepartmentsData();
      notifyMetricsUpdated();
    } catch {
      showNotify("error", "Network error updating department.");
    }
  };

  const handleDeleteDepartment = async (dept: DepartmentConfigItem) => {
    if (!window.confirm(`Delete department "${dept.name}"? Any mapped doctors will become unmapped.`)) return;
    try {
      const res = await fetch("/api/metrics/departments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete_department", id: dept.id }),
      });
      if (res.ok) {
        showNotify("success", `Deleted "${dept.name}".`);
        await fetchDepartmentsData();
        notifyMetricsUpdated();
      }
    } catch {
      showNotify("error", "Failed to delete department.");
    }
  };

  const toggleSelectAllOnPage = () => {
    const pageIds = paginatedMappings.map((m) => m.id);
    const allSelected = pageIds.length > 0 && pageIds.every((id) => selectedMappingIds.has(id));
    setSelectedMappingIds((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        pageIds.forEach((id) => next.delete(id));
      } else {
        pageIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const availableSuggestions = useMemo(() => {
    const existingLower = new Set(departments.map((d) => d.name.trim().toLowerCase()));
    return SUGGESTED_DEPARTMENTS.filter((s) => !existingLower.has(s.name.toLowerCase()));
  }, [departments]);

  const areAllOnPageSelected =
    paginatedMappings.length > 0 && paginatedMappings.every((m) => selectedMappingIds.has(m.id));

  return (
    <div className="flex flex-col h-full flex-1 min-h-0 max-h-full max-w-full mx-auto w-full p-2 sm:p-2.5 overflow-hidden print:p-0 print:h-auto print:overflow-visible">
      {/* Hidden CSV / Excel Import Input */}
      <input
        ref={importInputRef}
        type="file"
        accept=".csv,.xlsx,.xls"
        onChange={handleBulkImportFile}
        className="hidden"
      />

      {/* TOP CONTROLS BAR */}
      <div className="shrink-0 pb-1.5 z-20 print:hidden">
        <div className="bg-white rounded-lg border border-slate-200 shadow-xs px-3 py-2.5 min-h-[50px] flex items-center">
          <div className="w-full flex items-center justify-between gap-2 flex-wrap">
            {/* Left Side: Tabs & Quick Filters */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {/* View Switcher: Doctor Mapping vs Departments Master */}
              <div className="h-7 flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200 shrink-0 text-[9px] font-bold">
                <button
                  type="button"
                  onClick={() => setActiveTab("mappings")}
                  className={`h-full px-2 flex items-center rounded transition-all border ${
                    activeTab === "mappings"
                      ? "bg-white text-emerald-800 shadow-2xs border-slate-200 font-black"
                      : "border-transparent text-slate-600 hover:text-slate-900 font-semibold"
                  }`}
                >
                  Doctor Mapping ({totalDoctors})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("departments")}
                  className={`h-full px-2 flex items-center rounded transition-all border ${
                    activeTab === "departments"
                      ? "bg-white text-emerald-800 shadow-2xs border-slate-200 font-black"
                      : "border-transparent text-slate-600 hover:text-slate-900 font-semibold"
                  }`}
                >
                  Departments ({departments.length})
                </button>
              </div>

              {/* Mapping Tab Quick Filters */}
              {activeTab === "mappings" && (
                <>
                  <div className="h-7 flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200 shrink-0 text-[9px] font-bold">
                    <button
                      type="button"
                      onClick={() => {
                        setStatusFilter("all");
                        setCurrentPage(1);
                      }}
                      className={`h-full px-2 flex items-center rounded transition-all border ${
                        statusFilter === "all"
                          ? "bg-white text-emerald-800 shadow-2xs border-slate-200 font-black"
                          : "border-transparent text-slate-600 hover:text-slate-900 font-semibold"
                      }`}
                    >
                      All
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setStatusFilter("mapped");
                        setCurrentPage(1);
                      }}
                      className={`h-full px-2 flex items-center rounded transition-all border ${
                        statusFilter === "mapped"
                          ? "bg-white text-emerald-800 shadow-2xs border-slate-200 font-black"
                          : "border-transparent text-slate-600 hover:text-slate-900 font-semibold"
                      }`}
                    >
                      Mapped ({mappedCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setStatusFilter("unmapped");
                        setCurrentPage(1);
                      }}
                      className={`h-full px-2 flex items-center rounded transition-all border ${
                        statusFilter === "unmapped"
                          ? "bg-white text-amber-800 shadow-2xs border-slate-200 font-black"
                          : "border-transparent text-slate-600 hover:text-slate-900 font-semibold"
                      }`}
                    >
                      Unmapped ({unmappedCount})
                    </button>
                  </div>

                  <select
                    value={departmentFilter}
                    onChange={(e) => {
                      setDepartmentFilter(e.target.value);
                      setCurrentPage(1);
                    }}
                    className="h-7 bg-slate-50 border border-slate-200 rounded-md px-2 text-[9px] font-bold text-slate-700 outline-none max-w-[165px]"
                  >
                    <option value="all">All Departments ({departments.length})</option>
                    <option value="none">Unassigned / None</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </>
              )}
            </div>

            {/* Right Side Controls */}
            <div className="flex items-center gap-1.5 shrink-0">
              {activeTab === "mappings" && (
                <div className="h-7 flex items-center gap-1 text-[9px] shrink-0">
                  <span className="text-slate-500 font-medium text-[9px]">Show:</span>
                  <select
                    value={rowsPerPage}
                    onChange={(e) => {
                      setRowsPerPage(Number(e.target.value));
                      setCurrentPage(1);
                    }}
                    className="h-7 bg-slate-50 border border-slate-200 rounded-md px-1.5 text-[9px] font-semibold text-slate-700 outline-none"
                  >
                    <option value={50}>50</option>
                    <option value={100}>100</option>
                    <option value={200}>200</option>
                    <option value={-1}>All ({filteredMappings.length})</option>
                  </select>
                </div>
              )}

              {/* Search Box */}
              <div className="h-7 flex items-center gap-1.5 bg-slate-100 rounded-md px-2 border border-slate-200 w-32 sm:w-44 shrink-0">
                <Search className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                <input
                  type="text"
                  placeholder={activeTab === "mappings" ? "Search doctor / dept..." : "Search department..."}
                  value={activeTab === "mappings" ? searchTerm : deptSearchTerm}
                  onChange={(e) => {
                    if (activeTab === "mappings") {
                      setSearchTerm(e.target.value);
                      setCurrentPage(1);
                    } else {
                      setDeptSearchTerm(e.target.value);
                    }
                  }}
                  className="bg-transparent border-none outline-none text-[10px] w-full text-slate-700 placeholder-slate-400 font-medium"
                />
                {(activeTab === "mappings" ? searchTerm : deptSearchTerm) && (
                  <button
                    type="button"
                    onClick={() => {
                      if (activeTab === "mappings") setSearchTerm("");
                      else setDeptSearchTerm("");
                    }}
                    className="text-slate-400 hover:text-slate-600"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>

              {/* Sync from Uploaded Diagnostic Data */}
              <button
                type="button"
                onClick={handleSyncFromDiagnostics}
                disabled={isSyncing}
                className="h-7 w-7 flex items-center justify-center text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md transition-colors shrink-0 disabled:opacity-50"
                title="Sync doctors / consultations from uploaded diagnostic data"
                aria-label="Sync from Data"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? "animate-spin text-emerald-600" : ""}`} />
              </button>

              {/* Import CSV / Excel (Icon Only) */}
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                disabled={isImporting}
                className="h-7 w-7 flex items-center justify-center bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 hover:text-slate-900 rounded-md transition-colors shrink-0 disabled:opacity-50"
                title="Import Doctor Name & Department Name CSV or Excel"
                aria-label="Import CSV or Excel"
              >
                <Upload className={`h-3.5 w-3.5 text-emerald-600 ${isImporting ? "animate-pulse" : ""}`} />
              </button>

              {/* Add Doctor Mapping (Icon Only) */}
              <button
                type="button"
                onClick={() => {
                  setAddDoctorError(null);
                  setIsAddDoctorModalOpen(true);
                }}
                className="h-7 w-7 flex items-center justify-center bg-emerald-600 hover:bg-emerald-700 text-white rounded-md transition-colors shadow-xs shrink-0"
                title="Add Doctor / Consultation Mapping"
                aria-label="Add Doctor"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* NOTIFICATION BANNER */}
      {notification && (
        <div
          className={`shrink-0 mb-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-between print:hidden ${
            notification.type === "success"
              ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
              : "bg-rose-50 text-rose-800 border border-rose-200"
          }`}
        >
          <div className="flex items-center gap-2">
            {notification.type === "success" ? (
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <AlertCircle className="h-3.5 w-3.5 text-rose-600" />
            )}
            <span>{notification.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotification(null)}
            className="text-slate-400 hover:text-slate-600"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* BULK SELECTION ACTION TOOLBAR */}
      {activeTab === "mappings" && selectedMappingIds.size > 0 && (
        <div className="shrink-0 pb-1.5 z-10 print:hidden">
          <div className="bg-emerald-50 border border-emerald-300 rounded-lg px-2.5 py-1 flex items-center justify-between gap-2 shadow-xs text-[8.5px]">
            <div className="flex items-center gap-1.5 font-bold text-emerald-900">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
              <span>{selectedMappingIds.size} doctors selected</span>
              <button
                type="button"
                onClick={() => setSelectedMappingIds(new Set())}
                className="text-slate-500 hover:text-slate-800 underline ml-2 text-[8px]"
              >
                Deselect all
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-emerald-900">Assign:</span>
              <select
                value={bulkDepartmentId}
                onChange={(e) => setBulkDepartmentId(e.target.value)}
                className="bg-white border border-emerald-300 rounded px-1.5 py-0.5 text-[8.5px] font-semibold text-slate-800 outline-none"
              >
                <option value="">— Select Department —</option>
                {enabledDepartments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={handleBulkAssign}
                disabled={isBulkAssigning || !bulkDepartmentId}
                className="px-2 py-0.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[8.5px] font-bold shadow-xs disabled:opacity-50 transition-colors"
              >
                {isBulkAssigning ? "Applying..." : "Apply to Selected"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 1: DOCTOR / CONSULTATION MAPPING TABLE CARD */}
      {activeTab === "mappings" && (
        <div className="flex-1 overflow-hidden min-h-0 bg-white rounded-lg border border-slate-200 shadow-xs flex flex-col">
          {isLoading ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
              <RefreshCw className="h-8 w-8 animate-spin text-emerald-600 mb-2" />
              <h3 className="text-xs font-bold text-slate-700">Loading Doctor & Department Mappings...</h3>
              <p className="text-[10px] text-slate-400 mt-0.5">Fetching consultation list and department rules</p>
            </div>
          ) : paginatedMappings.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
              <Stethoscope className="h-8 w-8 text-slate-300 mb-2" />
              <h3 className="text-xs font-bold text-slate-700">No Doctor Mappings Found</h3>
              <p className="text-[10px] text-slate-400 max-w-sm mt-0.5">
                No doctor / consultation names match your current filter. Click Refresh to sync from uploaded diagnostic data or Import a CSV/Excel list.
              </p>
            </div>
          ) : (
            <div className="flex-1 overflow-auto min-h-0">
              <table className="w-full border-collapse text-left text-slate-800 text-[9px] sm:text-[9.5px]">
                <thead className="sticky top-0 z-20 bg-slate-900 text-slate-100 uppercase tracking-wider text-[8px] sm:text-[8.5px]">
                  <tr className="border-b border-slate-800">
                    <th className="px-2 py-1.5 w-8 text-center">
                      <input
                        type="checkbox"
                        checked={areAllOnPageSelected}
                        onChange={toggleSelectAllOnPage}
                        className="h-3 w-3 rounded text-emerald-600 focus:ring-emerald-500 border-slate-300 cursor-pointer"
                        title="Select / Deselect all on current page"
                      />
                    </th>
                    <th className="px-2 py-1.5 w-10 text-center text-slate-400 font-bold">#</th>
                    <th className="px-2.5 py-1.5 font-bold text-white">Doctor / Consultation Name</th>
                    <th className="px-2.5 py-1.5 font-bold text-emerald-300">File Department</th>
                    <th className="px-2.5 py-1.5 font-bold text-amber-300 w-80">
                      <div className="flex items-center gap-1">
                        <Building2 className="h-3 w-3 text-amber-300" />
                        <span>Mapped Department</span>
                      </div>
                    </th>
                    <th className="px-2 py-1.5 text-center w-12 text-slate-300">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70">
                  {paginatedMappings.map((item, idx) => {
                    const rowNumber = (rowsPerPage === -1 ? 0 : (safePage - 1) * rowsPerPage) + idx + 1;
                    const isChecked = selectedMappingIds.has(item.id);
                    const isSavingRow = savingRowId === item.id;
                    const isSavedRow = savedRowSuccessId === item.id;

                    return (
                      <tr
                        key={item.id}
                        className={`hover:bg-slate-50 transition-colors ${
                          isChecked ? "bg-emerald-50/50" : ""
                        }`}
                      >
                        <td className="px-2 py-1 text-center">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() =>
                              setSelectedMappingIds((prev) => {
                                const next = new Set(prev);
                                if (next.has(item.id)) next.delete(item.id);
                                else next.add(item.id);
                                return next;
                              })
                            }
                            className="h-3 w-3 rounded text-emerald-600 focus:ring-emerald-500 border-slate-300 cursor-pointer"
                          />
                        </td>
                        <td className="px-2 py-1 text-center text-slate-400 font-mono text-[8.5px]">
                          {rowNumber}
                        </td>
                        <td className="px-2.5 py-1 font-bold text-slate-900 text-[9.5px] leading-tight">
                          {item.doctorName}
                        </td>
                        <td className="px-2.5 py-1 text-slate-700">
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[8.5px] font-semibold text-slate-700 border border-slate-200">
                            {item.sourceDepartment || "—"}
                          </span>
                        </td>
                        <td className="px-2.5 py-1">
                          <div className="flex items-center gap-1.5">
                            <select
                              value={item.departmentId || ""}
                              onChange={(e) => handleDepartmentChange(item.id, e.target.value)}
                              disabled={isSavingRow}
                              className={`w-full text-[9px] font-semibold rounded px-1.5 py-0.5 border transition-all outline-none cursor-pointer ${
                                item.departmentId
                                  ? "bg-emerald-50/80 border-emerald-300 text-emerald-950 font-bold focus:border-emerald-500 shadow-2xs"
                                  : "bg-white border-slate-300 text-slate-500 hover:border-slate-400 focus:border-emerald-500"
                              }`}
                            >
                              <option value="" className="text-slate-400 font-normal">
                                — Unassigned (Use File Dept) —
                              </option>
                              {enabledDepartments.map((d) => (
                                <option key={d.id} value={d.id} className="text-slate-900 font-semibold">
                                  {d.name} {d.code ? `(${d.code})` : ""}
                                </option>
                              ))}
                            </select>
                            {isSavingRow && (
                              <RefreshCw className="h-2.5 w-2.5 animate-spin text-emerald-600 shrink-0" />
                            )}
                            {isSavedRow && (
                              <span className="flex items-center text-[8px] text-emerald-700 font-bold shrink-0">
                                <Check className="h-2.5 w-2.5 text-emerald-600 mr-0.5" />
                                <span>Saved</span>
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-2 py-1 text-center">
                          <button
                            type="button"
                            onClick={() => handleDeleteMapping(item.id, item.doctorName)}
                            className="p-0.5 text-slate-400 hover:text-rose-600 rounded transition-colors"
                            title="Delete mapping"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Compact Footer Pagination Bar */}
          <div className="shrink-0 px-3 py-1.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[9.5px] text-slate-600 print:hidden">
            <div>
              Showing{" "}
              {filteredMappings.length === 0
                ? 0
                : (rowsPerPage === -1 ? 0 : (safePage - 1) * rowsPerPage) + 1}
              –
              {rowsPerPage === -1
                ? filteredMappings.length
                : Math.min(filteredMappings.length, safePage * rowsPerPage)}{" "}
              of {filteredMappings.length} doctor mappings
            </div>

            {totalPages > 1 && rowsPerPage !== -1 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage === 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="px-2 py-0.5 border border-slate-200 rounded bg-white hover:bg-slate-100 disabled:opacity-40 font-bold text-[9px]"
                >
                  Previous
                </button>
                <span className="font-bold text-slate-700">
                  Page {safePage} of {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage === totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="px-2 py-0.5 border border-slate-200 rounded bg-white hover:bg-slate-100 disabled:opacity-40 font-bold text-[9px]"
                >
                  Next
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: DEPARTMENTS MASTER TABLE CARD */}
      {activeTab === "departments" && (
        <div className="flex-1 overflow-hidden min-h-0 bg-white rounded-lg border border-slate-200 shadow-xs flex flex-col">
          {/* Quick Add Bar */}
          <div className="shrink-0 p-2.5 border-b border-slate-200 bg-slate-50/70 space-y-2">
            <div className="flex flex-col sm:flex-row gap-1.5">
              <input
                type="text"
                value={newDeptName}
                onChange={(e) => setNewDeptName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleAddDepartment();
                }}
                placeholder="New Department Name (e.g. GENERAL MEDICINE)"
                className="flex-1 bg-white text-black placeholder:text-slate-400 border border-slate-200 rounded-md px-2.5 py-1 text-[10px] outline-none focus:border-emerald-500"
              />
              <input
                type="text"
                value={newDeptCode}
                onChange={(e) => setNewDeptCode(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleAddDepartment();
                }}
                placeholder="Code (e.g. MED)"
                className="w-full sm:w-28 bg-white text-black placeholder:text-slate-400 border border-slate-200 rounded-md px-2.5 py-1 text-[10px] uppercase outline-none focus:border-emerald-500"
              />
              <button
                type="button"
                onClick={() => handleAddDepartment()}
                className="flex items-center justify-center gap-1 px-2.5 py-1 rounded-md text-[9.5px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white shrink-0 shadow-xs"
              >
                <Plus className="h-3 w-3" />
                <span>Add Department</span>
              </button>
            </div>

            {availableSuggestions.length > 0 && (
              <div className="flex flex-wrap items-center gap-1">
                <span className="text-[9px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1 mr-1">
                  <Sparkles className="h-2.5 w-2.5 text-emerald-600" /> Quick Add:
                </span>
                {availableSuggestions.slice(0, 10).map((s) => (
                  <button
                    key={s.name}
                    type="button"
                    onClick={() => handleAddDepartment(s.name, s.code)}
                    className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-white hover:bg-emerald-50 text-slate-700 hover:text-emerald-700 border border-slate-200 hover:border-emerald-300 transition-colors"
                  >
                    + {s.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex-1 overflow-auto min-h-0">
            <table className="w-full border-collapse text-left text-slate-800 text-[9px] sm:text-[9.5px]">
              <thead className="sticky top-0 z-20 bg-slate-900 text-slate-100 uppercase tracking-wider text-[8px] sm:text-[8.5px]">
                <tr className="border-b border-slate-800">
                  <th className="px-2 py-1.5 w-10 text-center text-slate-400 font-bold">#</th>
                  <th className="px-2.5 py-1.5 font-bold text-white">Department Name</th>
                  <th className="px-2.5 py-1.5 w-28 font-bold text-emerald-300">Code</th>
                  <th className="px-2.5 py-1.5 w-28 text-center font-bold text-amber-300">Mapped Doctors</th>
                  <th className="px-2.5 py-1.5 w-24 text-center font-bold text-slate-200">Status</th>
                  <th className="px-2.5 py-1.5 w-24 text-right font-bold text-slate-300">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70">
                {filteredDepartmentsList.map((dept, idx) => {
                  const isEditing = editingDeptId === dept.id;
                  const mappedDoctorsCount = mappings.filter((m) => m.departmentId === dept.id).length;
                  return (
                    <tr key={dept.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-2 py-1 text-center text-slate-400 font-mono text-[8.5px]">
                        {idx + 1}
                      </td>
                      <td className="px-2.5 py-1 font-bold text-slate-900 text-[9.5px]">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editDeptName}
                            onChange={(e) => setEditDeptName(e.target.value)}
                            className="w-full border border-emerald-400 rounded px-1.5 py-0.5 text-[9.5px] outline-none"
                          />
                        ) : (
                          dept.name
                        )}
                      </td>
                      <td className="px-2.5 py-1 font-mono text-slate-600 text-[9px]">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editDeptCode}
                            onChange={(e) => setEditDeptCode(e.target.value)}
                            className="w-24 border border-emerald-400 rounded px-1.5 py-0.5 text-[9px] uppercase outline-none"
                          />
                        ) : (
                          dept.code || "—"
                        )}
                      </td>
                      <td className="px-2.5 py-1 text-center font-bold text-slate-800">
                        {mappedDoctorsCount}
                      </td>
                      <td className="px-2.5 py-1 text-center">
                        <button
                          type="button"
                          onClick={() => handleToggleDepartmentEnabled(dept)}
                          className={`px-1.5 py-0.5 rounded text-[8.5px] font-bold border ${
                            dept.enabled
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : "bg-slate-100 text-slate-500 border-slate-200"
                          }`}
                        >
                          {dept.enabled ? "Enabled" : "Disabled"}
                        </button>
                      </td>
                      <td className="px-2.5 py-1 text-right">
                        <div className="flex items-center justify-end gap-1">
                          {isEditing ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleSaveDepartmentEdit(dept.id)}
                                className="p-0.5 text-emerald-600 hover:bg-emerald-50 rounded"
                                title="Save"
                              >
                                <Check className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingDeptId(null)}
                                className="p-0.5 text-slate-400 hover:bg-slate-100 rounded"
                                title="Cancel"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingDeptId(dept.id);
                                  setEditDeptName(dept.name);
                                  setEditDeptCode(dept.code || "");
                                }}
                                className="p-0.5 text-slate-400 hover:text-blue-600 rounded"
                                title="Edit department"
                              >
                                <Edit2 className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteDepartment(dept)}
                                className="p-0.5 text-slate-400 hover:text-rose-600 rounded"
                                title="Delete department"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="shrink-0 px-3 py-1.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[9.5px] text-slate-600">
            <span>Showing {filteredDepartmentsList.length} of {departments.length} departments</span>
            <span>{enabledDepartments.length} active</span>
          </div>
        </div>
      )}

      {/* Add Doctor Mapping Modal */}
      {isAddDoctorModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white text-black rounded-xl border border-slate-200 shadow-xl w-full max-w-md p-4">
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
              <h2 className="text-xs font-bold text-black">Add Doctor / Consultation Mapping</h2>
              <button
                type="button"
                onClick={() => setIsAddDoctorModalOpen(false)}
                className="text-slate-500 hover:text-black"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleAddDoctorMapping} className="mt-3 space-y-3">
              {addDoctorError && (
                <div className="p-2 rounded bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
                  {addDoctorError}
                </div>
              )}
              <div>
                <label className="block text-[10px] font-bold text-black mb-1">
                  Doctor / Consultation Name *
                </label>
                <input
                  type="text"
                  value={newDoctorName}
                  onChange={(e) => setNewDoctorName(e.target.value)}
                  placeholder="e.g. SRINIVAS GUNTUPALLI"
                  className="w-full bg-white text-black placeholder:text-slate-400 border border-slate-300 rounded-md px-2.5 py-1.5 text-xs outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-black mb-1">
                  Assign Department
                </label>
                <select
                  value={newDoctorDeptId}
                  onChange={(e) => setNewDoctorDeptId(e.target.value)}
                  className="w-full bg-white text-black border border-slate-300 rounded-md px-2.5 py-1.5 text-xs outline-none focus:border-emerald-500"
                >
                  <option value="" className="bg-white text-black">-- Leave Unmapped --</option>
                  {enabledDepartments.map((d) => (
                    <option key={d.id} value={d.id} className="bg-white text-black">
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddDoctorModalOpen(false)}
                  className="px-3 py-1.5 rounded-md text-xs font-bold text-black bg-slate-100 hover:bg-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isAddingDoctor}
                  className="px-3 py-1.5 rounded-md text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50"
                >
                  {isAddingDoctor ? "Saving..." : "Save Mapping"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
