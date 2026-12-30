"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import Link from "next/link";
import * as XLSX from "xlsx";
import {
  BarChart3,
  RefreshCw,
  Download,
  Printer,
  RotateCcw,
  Upload,
  FileSpreadsheet,
  Filter,
  Table,
} from "lucide-react";
import DateRangeFilter from "@/app/components/DateRangeFilter";
import type { AllMetricsDashboardResponse } from "@/app/metrics/dashboardTypes";
import type { TestCountMode } from "@/app/metrics/test-components";
import {
  DEFAULT_INSTITUTE_PROFILE,
  buildInstituteContactLine,
  type InstituteProfile,
} from "@/app/metrics/instituteProfile";
import {
  DashboardFilterModal,
  type DashboardFilterValues,
} from "@/app/metrics/components/DashboardFilterModal";
import {
  HeadlineKpiStrip,
  CrossMatrixSection,
  DailyTrendAndDemographics,
  ServiceGroupsUnifiedTable,
  SpecimenAndTestPanels,
  SpecimenTypesPanel,
  DiagnosticTestsPanel,
  DiagnosticComponentsPanel,
  DepartmentsAndDoctorsPanels,
  DepartmentsPanel,
  ConsultantsPanel,
  DailyVolumeTablePanel,
  DemographicsBillingTablePanel,
  SystemAndConfigFooter,
} from "@/app/metrics/components/DashboardWidgets";

type DetailedSectionKey =
  | "all"
  | "matrix"
  | "serviceGroups"
  | "specimens"
  | "tests"
  | "components"
  | "departments"
  | "consultants"
  | "daily"
  | "demographics";

function formatDateToIso(d: Date | null): string {
  if (!d) return "";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function MetricsReportView({ mode }: { mode: "dashboard" | "data-summary" }) {
  const isDataSummary = mode === "data-summary";
  const [data, setData] = useState<AllMetricsDashboardResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Unified Dashboard / Data Summary Filters
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [dateLabel, setDateLabel] = useState("All Time");
  const [patientType, setPatientType] = useState<"all" | "op" | "ip">("all");
  const [recordType, setRecordType] = useState<"all" | "rural" | "urban" | "total">("all");
  const [dataSummaryScope, setDataSummaryScope] = useState<"summary" | "detailed">("summary");
  const [detailedSection, setDetailedSection] = useState<DetailedSectionKey>("all");
  const [countMode, setCountMode] = useState<TestCountMode>("test");
  const [serviceGroupViewMode, setServiceGroupViewMode] = useState<"summary" | "detailed">("summary");
  const [departmentViewMode, setDepartmentViewMode] = useState<"summary" | "detailed">("summary");
  const [selectedServiceGroups, setSelectedServiceGroups] = useState<string[]>([]);
  const [selectedDepartments, setSelectedDepartments] = useState<string[]>([]);
  const [selectedSpecimens, setSelectedSpecimens] = useState<string[]>([]);
  const [isFilterModalOpen, setIsFilterModalOpen] = useState(false);
  const [instituteProfile, setInstituteProfile] = useState<InstituteProfile>({
    ...DEFAULT_INSTITUTE_PROFILE,
  });
  const printSheetRef = useRef<HTMLDivElement>(null);

  const applySinglePagePrintScale = useCallback(() => {
    const el = printSheetRef.current;
    if (!el) return;
    el.style.removeProperty("--print-zoom");
    el.classList.add("print-measure");
    const naturalHeight = el.scrollHeight;
    el.classList.remove("print-measure");
    if (naturalHeight > 0) {
      // Fit onto 1 A4 page cleanly when it fits at readable scale (>= 0.78);
      // for taller multi-table reports, keep legible size so intact tables flow cleanly across pages.
      const singlePageScale = 1040 / naturalHeight;
      const scale = singlePageScale >= 0.78 ? Math.min(1, singlePageScale) : 1;
      el.style.setProperty("--print-zoom", scale.toFixed(4));
    }
  }, []);

  const clearSinglePagePrintScale = useCallback(() => {
    printSheetRef.current?.style.removeProperty("--print-zoom");
  }, []);

  useEffect(() => {
    window.addEventListener("beforeprint", applySinglePagePrintScale);
    window.addEventListener("afterprint", clearSinglePagePrintScale);
    return () => {
      window.removeEventListener("beforeprint", applySinglePagePrintScale);
      window.removeEventListener("afterprint", clearSinglePagePrintScale);
    };
  }, [applySinglePagePrintScale, clearSinglePagePrintScale]);

  const handlePrintReport = () => {
    applySinglePagePrintScale();
    window.print();
  };

  const buildQueryString = useCallback(() => {
    const params = new URLSearchParams();
    if (dateFrom) params.set("from", dateFrom);
    if (dateTo) params.set("to", dateTo);
    if (patientType !== "all") params.set("patientType", patientType);
    if (recordType !== "all") params.set("recordType", recordType);
    selectedServiceGroups.forEach((sg) => params.append("serviceGroup", sg));
    selectedDepartments.forEach((dept) => params.append("department", dept));
    selectedSpecimens.forEach((sp) => params.append("specimen", sp));
    return params.toString();
  }, [
    dateFrom,
    dateTo,
    patientType,
    recordType,
    selectedServiceGroups,
    selectedDepartments,
    selectedSpecimens,
  ]);

  const fetchMetrics = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/metrics?${buildQueryString()}`, { cache: "no-store" });
      if (!res.ok) {
        throw new Error(`Metrics request failed (${res.status})`);
      }
      const json: AllMetricsDashboardResponse = await res.json();
      setData(json);
    } catch (err: unknown) {
      console.error("Failed to load all-in-one metrics:", err);
      setError(err instanceof Error ? err.message : "Failed to load metrics data.");
    } finally {
      setIsLoading(false);
    }
  }, [buildQueryString]);

  useEffect(() => {
    let ignore = false;
    async function load() {
      await Promise.resolve();
      if (ignore) return;
      setIsLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/metrics?${buildQueryString()}`, { cache: "no-store" });
        if (!res.ok) {
          throw new Error(`Metrics request failed (${res.status})`);
        }
        const json: AllMetricsDashboardResponse = await res.json();
        if (!ignore) setData(json);
      } catch (err: unknown) {
        if (!ignore) {
          console.error("Failed to load all-in-one metrics:", err);
          setError(err instanceof Error ? err.message : "Failed to load metrics data.");
        }
      } finally {
        if (!ignore) setIsLoading(false);
      }
    }
    void load();
    return () => {
      ignore = true;
    };
  }, [buildQueryString]);

  // Load institute profile & listen for sync / reset events from other tabs or sub-pages
  const fetchProfile = useCallback(async () => {
    try {
      const res = await fetch("/api/metrics/profile", { cache: "no-store" });
      if (!res.ok) return;
      const json = await res.json();
      if (json.profile) {
        setInstituteProfile(json.profile as InstituteProfile);
      }
    } catch {
      // ignore profile load failures
    }
  }, []);

  useEffect(() => {
    let ignore = false;
    async function initProfile() {
      try {
        const res = await fetch("/api/metrics/profile", { cache: "no-store" });
        if (!res.ok) return;
        const json = await res.json();
        if (!ignore && json.profile) {
          setInstituteProfile(json.profile as InstituteProfile);
        }
      } catch {
        // ignore profile load failures
      }
    }
    void initProfile();

    const handleSync = () => void fetchMetrics();
    const handleProfileSync = () => void fetchProfile();
    const handleStorage = (e: StorageEvent) => {
      if (e.key === "metrics_patient_count_last_sync") void fetchMetrics();
      else if (e.key === "metrics_profile_last_sync") void fetchProfile();
    };
    window.addEventListener("patient-count-data-updated", handleSync);
    window.addEventListener("metrics-data-reset", handleSync);
    window.addEventListener("institute-profile-updated", handleProfileSync);
    window.addEventListener("storage", handleStorage);
    return () => {
      ignore = true;
      window.removeEventListener("patient-count-data-updated", handleSync);
      window.removeEventListener("metrics-data-reset", handleSync);
      window.removeEventListener("institute-profile-updated", handleProfileSync);
      window.removeEventListener("storage", handleStorage);
    };
  }, [fetchMetrics, fetchProfile]);

  const dateRangeValue = useMemo(() => {
    const parseIso = (iso: string) => {
      if (!iso) return null;
      const [y, m, d] = iso.split("-").map(Number);
      return new Date(y, m - 1, d);
    };
    return {
      from: parseIso(dateFrom),
      to: parseIso(dateTo),
      label: dateLabel,
    };
  }, [dateFrom, dateTo, dateLabel]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (dateFrom || dateTo) count++;
    if (patientType !== "all") count++;
    if (recordType !== "all") count++;
    if (isDataSummary && dataSummaryScope !== "summary") count++;
    if (serviceGroupViewMode !== "summary") count++;
    if (departmentViewMode !== "summary") count++;
    if (selectedServiceGroups.length > 0) count++;
    if (selectedDepartments.length > 0) count++;
    if (selectedSpecimens.length > 0) count++;
    return count;
  }, [
    dateFrom,
    dateTo,
    patientType,
    recordType,
    isDataSummary,
    dataSummaryScope,
    serviceGroupViewMode,
    departmentViewMode,
    selectedServiceGroups,
    selectedDepartments,
    selectedSpecimens,
  ]);

  const resetFilters = () => {
    setDateFrom("");
    setDateTo("");
    setDateLabel("All Time");
    setPatientType("all");
    setRecordType("all");
    setCountMode("test");
    setDataSummaryScope("summary");
    setDetailedSection("all");
    setServiceGroupViewMode("summary");
    setDepartmentViewMode("summary");
    setSelectedServiceGroups([]);
    setSelectedDepartments([]);
    setSelectedSpecimens([]);
  };

  const applyFilterModalValues = (vals: DashboardFilterValues) => {
    setDateFrom(vals.dateFrom);
    setDateTo(vals.dateTo);
    setDateLabel(vals.dateLabel);
    setPatientType(vals.patientType);
    setRecordType(vals.recordType);
    setServiceGroupViewMode(vals.serviceGroupViewMode);
    setDepartmentViewMode(vals.departmentViewMode);
    setSelectedServiceGroups(vals.serviceGroups);
    setSelectedDepartments(vals.departments);
    setSelectedSpecimens(vals.specimens);
  };

  const handleExportWorkbook = () => {
    if (!data) return;
    const wb = XLSX.utils.book_new();

    const summarySheet = XLSX.utils.json_to_sheet([
      {
        Metric: "Unique Patients (UMR)",
        Total: data.summary.uniquePatients.total,
        OP: data.summary.uniquePatients.op,
        IP: data.summary.uniquePatients.ip,
        Rural: data.summary.uniquePatients.rural,
        Urban: data.summary.uniquePatients.urban,
      },
      {
        Metric: "Unique Bills",
        Total: data.summary.uniqueBills.total,
        OP: data.summary.uniqueBills.op,
        IP: data.summary.uniqueBills.ip,
        Rural: data.summary.uniqueBills.rural,
        Urban: data.summary.uniqueBills.urban,
      },
      {
        Metric: "Total Specimens",
        Total: data.summary.totalSpecimens.total,
        OP: data.summary.totalSpecimens.op,
        IP: data.summary.totalSpecimens.ip,
        Rural: data.summary.totalSpecimens.rural,
        Urban: data.summary.totalSpecimens.urban,
      },
      {
        Metric: "Total Tests",
        Total: data.summary.totalTests.total,
        OP: data.summary.totalTests.op,
        IP: data.summary.totalTests.ip,
        Rural: data.summary.totalTests.rural,
        Urban: data.summary.totalTests.urban,
      },
      {
        Metric: "Total Components",
        Total: (data.summary.totalComponents ?? data.summary.totalTests).total,
        OP: (data.summary.totalComponents ?? data.summary.totalTests).op,
        IP: (data.summary.totalComponents ?? data.summary.totalTests).ip,
        Rural: (data.summary.totalComponents ?? data.summary.totalTests).rural,
        Urban: (data.summary.totalComponents ?? data.summary.totalTests).urban,
      },
    ]);
    XLSX.utils.book_append_sheet(wb, summarySheet, "Summary");

    const sgSheet = XLSX.utils.json_to_sheet(
      data.serviceGroups.map((sg) => ({
        "Service Group": sg.name,
        "Patients (UMR)": sg.patients.total,
        "OP Patients": sg.patients.op,
        "IP Patients": sg.patients.ip,
        Bills: sg.bills.total,
        "OP Bills": sg.bills.op,
        "IP Bills": sg.bills.ip,
        Specimens: sg.specimens.total,
        "OP Specimens": sg.specimens.op,
        "IP Specimens": sg.specimens.ip,
        Tests: sg.tests.total,
        "OP Tests": sg.tests.op,
        "IP Tests": sg.tests.ip,
        "Rural Tests": sg.tests.rural,
        "Urban Tests": sg.tests.urban,
        Components: (sg.components ?? sg.tests).total,
        "OP Components": (sg.components ?? sg.tests).op,
        "IP Components": (sg.components ?? sg.tests).ip,
        "Rural Components": (sg.components ?? sg.tests).rural,
        "Urban Components": (sg.components ?? sg.tests).urban,
      }))
    );
    XLSX.utils.book_append_sheet(wb, sgSheet, "Service Groups");

    const deptSheet = XLSX.utils.json_to_sheet(
      data.departments.map((d) => ({
        Department: d.name,
        "Patients (UMR)": d.patients.total,
        Bills: d.bills.total,
        Specimens: d.specimens.total,
        Tests: d.tests.total,
        "OP Tests": d.tests.op,
        "IP Tests": d.tests.ip,
        "Rural Tests": d.tests.rural,
        "Urban Tests": d.tests.urban,
        Components: (d.components ?? d.tests).total,
        "OP Components": (d.components ?? d.tests).op,
        "IP Components": (d.components ?? d.tests).ip,
        Doctors: d.doctorsCount,
      }))
    );
    XLSX.utils.book_append_sheet(wb, deptSheet, "Departments");

    const groupDeptRows: Array<Record<string, string | number>> = [];
    data.serviceGroups.forEach((sg) => {
      (sg.departments || []).forEach((d) => {
        groupDeptRows.push({
          "Service Group": sg.name,
          Department: d.name,
          "Patients (UMR)": d.patients.total,
          "OP Patients": d.patients.op,
          "IP Patients": d.patients.ip,
          Bills: d.bills.total,
          "OP Bills": d.bills.op,
          "IP Bills": d.bills.ip,
          Specimens: d.specimens.total,
          "OP Specimens": d.specimens.op,
          "IP Specimens": d.specimens.ip,
          Tests: d.tests.total,
          "OP Tests": d.tests.op,
          "IP Tests": d.tests.ip,
          "Rural Tests": d.tests.rural,
          "Urban Tests": d.tests.urban,
          Components: (d.components ?? d.tests).total,
          "OP Components": (d.components ?? d.tests).op,
          "IP Components": (d.components ?? d.tests).ip,
          Doctors: d.doctorsCount,
        });
      });
    });
    if (groupDeptRows.length > 0) {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(groupDeptRows), "Group x Dept");
    }

    const specSheet = XLSX.utils.json_to_sheet(
      data.specimens.map((s) => ({
        "Specimen Type": s.name,
        Code: s.code,
        "Total Specimens": s.count.total,
        "OP Specimens": s.count.op,
        "IP Specimens": s.count.ip,
        "Rural Specimens": s.count.rural,
        "Urban Specimens": s.count.urban,
        "Tests Covered": s.testsCount,
        "Components Covered": s.componentsCount ?? s.testsCount,
      }))
    );
    XLSX.utils.book_append_sheet(wb, specSheet, "Specimens");

    const testsSheet = XLSX.utils.json_to_sheet(
      data.tests.map((t) => ({
        "Test Name": t.testName,
        "Service Group": t.serviceGroupName,
        Specimen: t.specimenName,
        "Total Tests": t.count.total,
        "Components / Test": t.componentCount ?? 1,
        "Total Components": t.count.total * (t.componentCount ?? 1),
        "OP Tests": t.count.op,
        "IP Tests": t.count.ip,
        "Rural Tests": t.count.rural,
        "Urban Tests": t.count.urban,
        "Unique Bills": t.uniqueBills,
        "Unique Patients": t.uniquePatients,
      }))
    );
    XLSX.utils.book_append_sheet(wb, testsSheet, "Tests");

    if (Array.isArray(data.components) && data.components.length > 0) {
      const componentsSheet = XLSX.utils.json_to_sheet(
        data.components.map((c) => ({
          "Component Name": c.componentName,
          "Service Group": c.serviceGroupName,
          "Source Tests": c.sourceTests.join(", "),
          "Total Components": c.count.total,
          "OP Components": c.count.op,
          "IP Components": c.count.ip,
          "Rural Components": c.count.rural,
          "Urban Components": c.count.urban,
          "Unique Bills": c.uniqueBills,
          "Unique Patients": c.uniquePatients,
        }))
      );
      XLSX.utils.book_append_sheet(wb, componentsSheet, "Components");
    }

    const dailySheet = XLSX.utils.json_to_sheet(
      data.dailyTrend.map((d) => ({
        Date: d.displayDate,
        "Patients (UMR)": d.patients,
        "OP Patients": d.opPatients,
        "IP Patients": d.ipPatients,
        Bills: d.bills,
        Specimens: d.specimens,
        Tests: d.tests,
        "OP Tests": d.opTests,
        "IP Tests": d.ipTests,
        "Rural Tests": d.ruralTests,
        "Urban Tests": d.urbanTests,
        Components: d.components ?? d.tests,
        "OP Components": d.opComponents ?? d.opTests,
        "IP Components": d.ipComponents ?? d.ipTests,
        "Rural Components": d.ruralComponents ?? d.ruralTests,
        "Urban Components": d.urbanComponents ?? d.urbanTests,
      }))
    );
    XLSX.utils.book_append_sheet(wb, dailySheet, "Daily Trend");

    const docSheet = XLSX.utils.json_to_sheet(
      data.topDoctors.map((doc) => ({
        Doctor: doc.doctorName,
        Department: doc.departmentName,
        Mapped: doc.isMapped ? "Yes" : "No",
        Patients: doc.patients,
        Bills: doc.bills,
        Specimens: doc.specimens,
        Tests: doc.tests,
        "OP Tests": doc.opTests,
        "IP Tests": doc.ipTests,
        Components: doc.components ?? doc.tests,
        "OP Components": doc.opComponents ?? doc.opTests,
        "IP Components": doc.ipComponents ?? doc.ipTests,
      }))
    );
    XLSX.utils.book_append_sheet(wb, docSheet, "Consultants");

    const stamp = new Date().toISOString().slice(0, 10);
    const prefix = isDataSummary ? "Data-Summary-Tables" : "All-Metrics-Dashboard";
    XLSX.writeFile(wb, `${prefix}-${stamp}.xlsx`);
  };

  const hasData = (data?.datasetMeta.totalRawRowsInStore ?? 0) > 0;

  return (
    <div className="flex flex-col h-full flex-1 min-h-0 max-h-full max-w-full mx-auto w-full p-2 sm:p-2.5 overflow-hidden print:p-0 print:h-auto print:overflow-visible">
      {/* PINNED COMPACT TOP CONTROLS BAR */}
      <div className="shrink-0 pb-1.5 z-20 print:hidden">
        <div className="bg-white rounded-lg border border-slate-200 shadow-xs px-2.5 py-1.5">
          <div className="flex items-center justify-between gap-1.5 flex-nowrap overflow-x-auto overflow-y-hidden">
            {/* Left: Module Icon + Title + Compact Filters */}
            <div className="flex items-center gap-1.5 shrink-0">
              <div
                className="h-6 w-6 rounded-md bg-emerald-600/10 border border-emerald-600/20 flex items-center justify-center text-emerald-600 shrink-0"
                title={isDataSummary ? "Data Summary (All Tables)" : "All-in-One Metrics Dashboard"}
              >
                {isDataSummary ? (
                  <Table className="h-3.5 w-3.5" />
                ) : (
                  <BarChart3 className="h-3.5 w-3.5" />
                )}
              </div>

              <span className="text-[10.5px] font-black text-slate-800 tracking-tight whitespace-nowrap mr-0.5">
                {isDataSummary ? "Data Summary" : "Dashboard"}
              </span>

              <DateRangeFilter
                initialRange={dateRangeValue}
                align="start"
                onFilterChange={(range) => {
                  setDateFrom(formatDateToIso(range.from));
                  setDateTo(formatDateToIso(range.to));
                  setDateLabel(range.label);
                }}
                buttonClassName="flex items-center justify-between gap-1 px-2 py-0.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md text-[8.5px] font-bold text-slate-700 transition-colors shadow-2xs shrink-0"
              />

              {/* OP / IP Toggle */}
              <div className="flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200 shrink-0 text-[8.5px] font-bold">
                {(["all", "op", "ip"] as const).map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setPatientType(val)}
                    className={`px-1.5 py-0.5 rounded transition-all uppercase ${
                      patientType === val
                        ? "bg-white text-emerald-800 shadow-2xs font-black"
                        : "text-slate-600 hover:text-slate-900 font-semibold"
                    }`}
                  >
                    {val === "all" ? "Both" : val.toUpperCase()}
                  </button>
                ))}
              </div>

              {/* Rural / Urban / Total Toggle */}
              <div className="flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200 shrink-0 text-[8.5px] font-bold">
                {(["all", "rural", "urban", "total"] as const).map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setRecordType(val)}
                    className={`px-1.5 py-0.5 rounded transition-all capitalize ${
                      recordType === val
                        ? "bg-white text-teal-800 shadow-2xs font-black"
                        : "text-slate-600 hover:text-slate-900 font-semibold"
                    }`}
                  >
                    {val === "all" ? "All" : val}
                  </button>
                ))}
              </div>

              {/* Count Mode Toggle: Test Wise vs Component Wise */}
              <div className="flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200 shrink-0 text-[8.5px] font-bold">
                <button
                  type="button"
                  onClick={() => setCountMode("test")}
                  className={`px-1.5 py-0.5 rounded transition-all ${
                    countMode === "test"
                      ? "bg-white text-emerald-800 shadow-2xs font-black"
                      : "text-slate-600 hover:text-slate-900 font-semibold"
                  }`}
                  title="Show counts by ordered tests (e.g. CBP = 1)"
                >
                  Test Wise
                </button>
                <button
                  type="button"
                  onClick={() => setCountMode("component")}
                  className={`px-1.5 py-0.5 rounded transition-all ${
                    countMode === "component"
                      ? "bg-white text-emerald-800 shadow-2xs font-black"
                      : "text-slate-600 hover:text-slate-900 font-semibold"
                  }`}
                  title="Show counts by lab components inside panels (e.g. CBP = HB, RBC, WBC, DC...)"
                >
                  Component Wise
                </button>
              </div>

              {/* Data Summary View Toggle: Summary (Cross-Metric Matrix only) vs Detailed (All Sections) */}
              {isDataSummary && (
                <div className="flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200 shrink-0 text-[8.5px] font-bold">
                  {(["summary", "detailed"] as const).map((scope) => (
                    <button
                      key={scope}
                      type="button"
                      onClick={() => setDataSummaryScope(scope)}
                      className={`px-1.5 py-0.5 rounded transition-all capitalize ${
                        dataSummaryScope === scope
                          ? "bg-white text-emerald-800 shadow-2xs font-black"
                          : "text-slate-600 hover:text-slate-900 font-semibold"
                      }`}
                      title={
                        scope === "summary"
                          ? "Summary: OP / IP & Rural / Urban Cross-Metric Matrix only"
                          : "Detailed: Includes Service Groups, Specimen Types, Diagnostic Tests Volume, Departments, Consultants, Daily Volume & Demographics"
                      }
                    >
                      {scope}
                    </button>
                  ))}
                </div>
              )}

              {/* Filters Modal Button */}
              <button
                type="button"
                onClick={() => setIsFilterModalOpen(true)}
                className="flex items-center gap-1 px-2 py-0.5 bg-white border border-slate-300 hover:border-slate-400 text-slate-700 rounded-md text-[8.5px] font-bold shadow-2xs transition-colors shrink-0"
                title="Open comprehensive filters (Service Groups, Departments, Specimens, Date Range, OP/IP, Area)"
              >
                <Filter className="h-3 w-3 text-slate-500" />
                <span>Filters</span>
                {activeFilterCount > 0 && (
                  <span className="ml-0.5 px-1 py-0 rounded-full bg-emerald-600 text-white text-[7.5px] font-black">
                    {activeFilterCount}
                  </span>
                )}
              </button>

              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="flex items-center gap-0.5 px-1.5 py-0.5 text-[8.5px] font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-md hover:bg-rose-100 transition-colors shrink-0"
                  title="Clear all active filters"
                >
                  <RotateCcw className="h-2.5 w-2.5" />
                  <span>Reset ({activeFilterCount})</span>
                </button>
              )}
            </div>

            {/* Right: Date Coverage Pill + Export, Print, Refresh Icon Buttons */}
            <div className="flex items-center gap-1 shrink-0">
              {data?.datasetMeta.availableDates && data.datasetMeta.availableDates.length > 0 && (
                <span className="hidden xl:inline-flex px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[8.5px] font-bold whitespace-nowrap">
                  {data.datasetMeta.availableDates.length === 1
                    ? data.datasetMeta.availableDates[0].display
                    : `${data.datasetMeta.availableDates[0].display} – ${
                        data.datasetMeta.availableDates[data.datasetMeta.availableDates.length - 1].display
                      }`}
                </span>
              )}

              <button
                type="button"
                onClick={handleExportWorkbook}
                disabled={!data || !hasData}
                className="p-1 text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md transition-colors shrink-0 disabled:opacity-40"
                title="Export All Tables to Excel (.xlsx)"
              >
                <Download className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={handlePrintReport}
                disabled={!data || !hasData}
                className="p-1 text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md transition-colors shrink-0 disabled:opacity-40"
                title="Print All Metrics (Fit to Single Page)"
              >
                <Printer className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => void fetchMetrics()}
                disabled={isLoading}
                className="p-1 text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md transition-colors shrink-0"
                title="Refresh Metrics"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin text-emerald-600" : ""}`} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* SCROLLABLE MAIN CONTENT AREA */}
      <div className="flex-1 min-h-0 overflow-y-auto pr-0.5 print:overflow-visible print:h-auto print:pr-0">
        {/* Error State */}
        {error && (
          <div className="px-2.5 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-[10px] font-semibold flex items-center justify-between mb-2">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void fetchMetrics()}
              className="px-2 py-0.5 rounded bg-rose-600 text-white text-[9px] font-bold hover:bg-rose-700"
            >
              Retry
            </button>
          </div>
        )}

        {/* Initial Loading State */}
        {isLoading && !data && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="h-24 bg-white rounded-lg border border-slate-200 animate-pulse p-2.5 space-y-2"
              >
                <div className="h-2.5 w-20 bg-slate-200 rounded" />
                <div className="h-5 w-16 bg-slate-200 rounded" />
                <div className="h-2 w-24 bg-slate-100 rounded" />
              </div>
            ))}
          </div>
        )}

        {/* Empty Dataset Guidance */}
        {data && !hasData && (
          <div className="bg-white rounded-lg border border-dashed border-slate-300 p-8 text-center space-y-2">
            <FileSpreadsheet className="h-8 w-8 text-emerald-500 mx-auto" />
            <h2 className="text-xs font-bold text-slate-800">No Diagnostic Metrics Uploaded Yet</h2>
            <p className="text-[10px] text-slate-500 max-w-md mx-auto">
              Upload your diagnostic report in Patient Count, Test Count, or Specimen Count to populate all metrics here.
            </p>
            <div className="pt-1 flex items-center justify-center gap-2 flex-wrap">
              <Link
                href="/metrics/patient-count/day-count"
                className="inline-flex items-center gap-1 px-3 py-1 rounded-md bg-emerald-600 text-white text-[10px] font-bold hover:bg-emerald-700"
              >
                <Upload className="h-3 w-3" /> Upload in Patient Count
              </Link>
              <Link
                href="/metrics/service-groups"
                className="inline-flex items-center gap-1 px-3 py-1 rounded-md bg-slate-100 text-slate-700 text-[10px] font-bold hover:bg-slate-200"
              >
                Configure Service Groups
              </Link>
            </div>
          </div>
        )}

        {/* Content */}
        {data && hasData && (
          <div ref={printSheetRef} className="metrics-print-sheet space-y-2 pb-1 print:space-y-1 print:pb-0">
            {/* Print Report Header */}
            <div className="hidden print:block mb-1.5 border-b-2 border-slate-900 pb-1.5">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-2.5 min-w-0">
                  {instituteProfile.logoDataUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={instituteProfile.logoDataUrl}
                      alt={instituteProfile.instituteName}
                      className="h-10 w-10 object-contain shrink-0 border border-slate-300 rounded p-0.5 bg-white"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-black uppercase tracking-wide text-slate-950 leading-tight">
                        {instituteProfile.instituteName || "Hospital Diagnostic Services"}
                      </span>
                      {instituteProfile.shortCode && (
                        <span className="px-1 py-0 bg-slate-900 text-white text-[7px] font-black rounded-xs">
                          {instituteProfile.shortCode}
                        </span>
                      )}
                    </div>
                    {instituteProfile.subHeading && (
                      <div className="text-[8.5px] font-bold text-slate-600 leading-tight">
                        {instituteProfile.subHeading}
                      </div>
                    )}
                    {buildInstituteContactLine(instituteProfile) && (
                      <div className="text-[7.5px] text-slate-500 leading-tight mt-0.5">
                        {buildInstituteContactLine(instituteProfile)}
                      </div>
                    )}
                  </div>
                </div>
                <div className="text-right text-[8px] text-slate-700 leading-snug shrink-0">
                  <div className="font-black uppercase text-slate-950 text-[9px]">
                    {instituteProfile.reportHeaderTitle ||
                      (isDataSummary
                        ? `Data Summary Report (${dataSummaryScope === "summary" ? "Summary" : "Detailed"})`
                        : "All-in-One Metrics Report")}
                  </div>
                  <div className="font-semibold text-slate-700">
                    Generated: {new Date(data.generatedAt).toLocaleString("en-GB")}
                  </div>
                  <div>Dataset: {data.datasetMeta.reportTitle || "OPD / IP Diagnostic Services"}</div>
                </div>
              </div>

              <div className="mt-1 grid grid-cols-4 gap-2 border border-slate-300 bg-slate-50 px-2 py-1 text-[8px] text-slate-700">
                <div>
                  <span className="font-bold uppercase text-slate-500 block text-[7px]">Period / Date Range</span>
                  <span className="font-bold text-slate-900">
                    {dateFrom || dateTo
                      ? `${dateFrom || "Start"} to ${dateTo || "End"}`
                      : data.datasetMeta.availableDates.length > 0
                      ? `${data.datasetMeta.availableDates[0].display} – ${
                          data.datasetMeta.availableDates[data.datasetMeta.availableDates.length - 1].display
                        }`
                      : "All Time"}
                  </span>
                </div>
                <div>
                  <span className="font-bold uppercase text-slate-500 block text-[7px]">Category &amp; Area</span>
                  <span className="font-bold text-slate-900">
                    {patientType === "all" ? "OP & IP (Both)" : patientType.toUpperCase()} ·{" "}
                    {recordType === "all"
                      ? "Rural & Urban"
                      : recordType === "total"
                      ? "Total (Rural + Urban)"
                      : recordType.charAt(0).toUpperCase() + recordType.slice(1)}
                  </span>
                </div>
                <div>
                  <span className="font-bold uppercase text-slate-500 block text-[7px]">Applied Scope</span>
                  <span className="font-bold text-slate-900">
                    {countMode === "component" ? "Component Wise" : "Test Wise"} · SG:{" "}
                    {serviceGroupViewMode} ({selectedServiceGroups.length || "All"}) · Dept:{" "}
                    {departmentViewMode} ({selectedDepartments.length || "All"})
                  </span>
                </div>
                <div>
                  <span className="font-bold uppercase text-slate-500 block text-[7px]">Volume Summary</span>
                  <span className="font-bold text-slate-900 tabular-nums">
                    {data.summary.uniquePatients.total.toLocaleString()} UMR ·{" "}
                    {data.summary.uniqueBills.total.toLocaleString()} Bills ·{" "}
                    {data.summary.totalTests.total.toLocaleString()} Tests ·{" "}
                    {(data.summary.totalComponents ?? data.summary.totalTests).total.toLocaleString()} Comp
                  </span>
                </div>
              </div>
            </div>
            {isDataSummary ? (
              <>
                {dataSummaryScope === "detailed" && (
                  <div className="bg-white rounded-lg border border-slate-200 shadow-xs px-2.5 py-1.5 flex items-center gap-1 flex-wrap print:hidden">
                    <span className="text-[8.5px] font-black uppercase tracking-wider text-slate-500 mr-1">
                      Section:
                    </span>
                    {(
                      [
                        { key: "all", label: "All Sections" },
                        { key: "matrix", label: "Cross-Metric Matrix" },
                        { key: "serviceGroups", label: `Service Groups (${data.serviceGroups.length})` },
                        { key: "specimens", label: `Specimen Types (${data.specimens.length})` },
                        { key: "tests", label: `Diagnostic Tests Volume (${data.tests.length})` },
                        {
                          key: "components",
                          label: `Components Volume (${(data.components ?? []).length})`,
                        },
                        { key: "departments", label: `Departments (${data.departments.length})` },
                        { key: "consultants", label: `Consultants (${data.topDoctors.length})` },
                        { key: "daily", label: `Daily Volume (${data.dailyTrend.length})` },
                        { key: "demographics", label: "Demographics & Billing" },
                      ] as const
                    ).map((sec) => (
                      <button
                        key={sec.key}
                        type="button"
                        onClick={() => setDetailedSection(sec.key)}
                        className={`px-2 py-0.5 rounded-md text-[8.5px] font-bold border transition-colors ${
                          detailedSection === sec.key
                            ? "bg-emerald-600 text-white border-emerald-600 shadow-2xs"
                            : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        {sec.label}
                      </button>
                    ))}
                  </div>
                )}

                {(dataSummaryScope === "summary" ||
                  detailedSection === "all" ||
                  detailedSection === "matrix") && (
                  <CrossMatrixSection
                    summary={data.summary}
                    serviceGroups={data.serviceGroups}
                    departments={data.departments}
                    patientType={patientType}
                    recordType={recordType}
                    serviceGroupViewMode={serviceGroupViewMode}
                    departmentViewMode={departmentViewMode}
                  />
                )}

                {dataSummaryScope === "detailed" && (
                  <>
                    {(detailedSection === "all" || detailedSection === "serviceGroups") && (
                      <ServiceGroupsUnifiedTable
                        serviceGroups={data.serviceGroups}
                        summary={data.summary}
                        patientType={patientType}
                        recordType={recordType}
                        countMode={countMode}
                        viewMode={serviceGroupViewMode}
                        departmentViewMode={departmentViewMode}
                        onViewModeChange={setServiceGroupViewMode}
                      />
                    )}

                    {(detailedSection === "all" || detailedSection === "specimens") && (
                      <SpecimenTypesPanel
                        specimens={data.specimens}
                        totalSpecimens={data.summary.totalSpecimens.total}
                        countMode={countMode}
                        serviceGroups={data.serviceGroups}
                        serviceGroupViewMode={serviceGroupViewMode}
                        departmentViewMode={departmentViewMode}
                      />
                    )}

                    {(detailedSection === "all" || detailedSection === "tests") && (
                      <DiagnosticTestsPanel
                        tests={data.tests}
                        totalTests={data.summary.totalTests.total}
                        isExpandedHeight={
                          serviceGroupViewMode === "detailed" || departmentViewMode === "detailed"
                        }
                      />
                    )}

                    {(detailedSection === "all" || detailedSection === "components") && (
                      <DiagnosticComponentsPanel
                        components={data.components ?? []}
                        totalComponents={
                          (data.summary.totalComponents ?? data.summary.totalTests).total
                        }
                        isExpandedHeight={
                          serviceGroupViewMode === "detailed" || departmentViewMode === "detailed"
                        }
                      />
                    )}

                    {(detailedSection === "all" || detailedSection === "departments") && (
                      <DepartmentsPanel
                        departments={data.departments}
                        totalTests={
                          countMode === "component"
                            ? (data.summary.totalComponents ?? data.summary.totalTests).total
                            : data.summary.totalTests.total
                        }
                        patientType={patientType}
                        recordType={recordType}
                        countMode={countMode}
                        viewMode={departmentViewMode}
                        serviceGroupViewMode={serviceGroupViewMode}
                        onViewModeChange={setDepartmentViewMode}
                      />
                    )}

                    {(detailedSection === "all" || detailedSection === "consultants") && (
                      <ConsultantsPanel
                        topDoctors={data.topDoctors}
                        unmappedConsultants={data.configurations.unmappedConsultants}
                        countMode={countMode}
                      />
                    )}

                    {(detailedSection === "all" || detailedSection === "daily") && (
                      <DailyVolumeTablePanel
                        dailyTrend={data.dailyTrend}
                        recordType={recordType}
                        countMode={countMode}
                      />
                    )}

                    {(detailedSection === "all" || detailedSection === "demographics") && (
                      <DemographicsBillingTablePanel
                        demographics={data.demographics}
                        summary={data.summary}
                        countMode={countMode}
                      />
                    )}
                  </>
                )}
              </>
            ) : (
              <>
                <HeadlineKpiStrip data={data} recordType={recordType} countMode={countMode} />

                <CrossMatrixSection
                  summary={data.summary}
                  serviceGroups={data.serviceGroups}
                  departments={data.departments}
                  patientType={patientType}
                  recordType={recordType}
                  serviceGroupViewMode={serviceGroupViewMode}
                  departmentViewMode={departmentViewMode}
                />

                <DailyTrendAndDemographics
                  dailyTrend={data.dailyTrend}
                  demographics={data.demographics}
                  summary={data.summary}
                  recordType={recordType}
                  countMode={countMode}
                />

                <ServiceGroupsUnifiedTable
                  serviceGroups={data.serviceGroups}
                  summary={data.summary}
                  patientType={patientType}
                  recordType={recordType}
                  countMode={countMode}
                  viewMode={serviceGroupViewMode}
                  departmentViewMode={departmentViewMode}
                  onViewModeChange={setServiceGroupViewMode}
                />

                <SpecimenAndTestPanels
                  specimens={data.specimens}
                  tests={data.tests}
                  components={data.components ?? []}
                  totalSpecimens={data.summary.totalSpecimens.total}
                  totalTests={data.summary.totalTests.total}
                  totalComponents={(data.summary.totalComponents ?? data.summary.totalTests).total}
                  countMode={countMode}
                  serviceGroups={data.serviceGroups}
                  departments={data.departments}
                  serviceGroupViewMode={serviceGroupViewMode}
                  departmentViewMode={departmentViewMode}
                />

                <DepartmentsAndDoctorsPanels
                  departments={data.departments}
                  topDoctors={data.topDoctors}
                  unmappedConsultants={data.configurations.unmappedConsultants}
                  totalTests={
                    countMode === "component"
                      ? (data.summary.totalComponents ?? data.summary.totalTests).total
                      : data.summary.totalTests.total
                  }
                  patientType={patientType}
                  recordType={recordType}
                  countMode={countMode}
                  viewMode={departmentViewMode}
                  serviceGroupViewMode={serviceGroupViewMode}
                  onViewModeChange={setDepartmentViewMode}
                />

                <SystemAndConfigFooter data={data} />
              </>
            )}

            {/* Print Signatories */}
            {(instituteProfile.preparedBy ||
              instituteProfile.verifiedBy ||
              instituteProfile.authorizedSignatory) && (
              <div className="hidden print:grid grid-cols-3 gap-4 pt-5 mt-2 text-center text-[8px] text-slate-700 print-no-break">
                <div>
                  {instituteProfile.preparedBy && (
                    <>
                      <div className="border-t border-slate-400 pt-1 font-bold text-slate-900">
                        {instituteProfile.preparedBy}
                      </div>
                      <div className="text-slate-500 text-[7px]">Prepared By</div>
                    </>
                  )}
                </div>
                <div>
                  {instituteProfile.verifiedBy && (
                    <>
                      <div className="border-t border-slate-400 pt-1 font-bold text-slate-900">
                        {instituteProfile.verifiedBy}
                      </div>
                      <div className="text-slate-500 text-[7px]">Verified By</div>
                    </>
                  )}
                </div>
                <div>
                  {instituteProfile.authorizedSignatory && (
                    <>
                      <div className="border-t border-slate-400 pt-1 font-bold text-slate-900">
                        {instituteProfile.authorizedSignatory}
                      </div>
                      <div className="text-slate-500 text-[7px]">Authorized Signatory</div>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* Print Report Footer */}
            <div className="hidden print:flex items-center justify-between border-t border-slate-300 pt-1.5 mt-2 text-[8px] text-slate-500">
              <span>
                {instituteProfile.reportFooterNote ||
                  `${instituteProfile.instituteName} · ${isDataSummary ? "Data Summary Report" : "Metrics Report"}`}
              </span>
              <span>
                Records analyzed: {data.datasetMeta.configuredRowsMatched.toLocaleString()} · Generated{" "}
                {new Date(data.generatedAt).toLocaleDateString("en-GB")}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* COMPREHENSIVE FILTER MODAL */}
      {isFilterModalOpen && (
        <DashboardFilterModal
          isOpen={isFilterModalOpen}
          onClose={() => setIsFilterModalOpen(false)}
          initialValues={{
            dateFrom,
            dateTo,
            dateLabel,
            patientType,
            recordType,
            serviceGroupViewMode,
            departmentViewMode,
            serviceGroups: selectedServiceGroups,
            departments: selectedDepartments,
            specimens: selectedSpecimens,
          }}
          serviceGroupOptions={data?.filterOptions.serviceGroups ?? []}
          departmentOptions={data?.filterOptions.departments ?? []}
          specimenOptions={data?.filterOptions.specimens ?? []}
          onApply={applyFilterModalValues}
        />
      )}
    </div>
  );
}
