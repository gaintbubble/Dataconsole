"use client";

import React, { useState, useRef, useEffect, useMemo, useCallback } from "react";
import Link from "next/link";
import { 
  Upload, 
  Printer, 
  Download, 
  Search, 
  AlertCircle, 
  ChevronRight, 
  ChevronDown, 
  Filter, 
  X, 
  RotateCcw, 
  RefreshCw, 
  SlidersHorizontal,
  TestTube2 
} from "lucide-react";
import * as XLSX from "xlsx";
import DateRangeFilter from "@/app/components/DateRangeFilter";
import { 
  DiagnosticRow, 
  ServiceGroupSpecimenSummary, 
  DepartmentSpecimenCount,
  OverallSpecimenSummary,
  ServiceGroupCollapseRule 
} from "./types";
import { 
  parseDiagnosticHtml, 
  parseDiagnosticWorkbook, 
  calculateServiceGroupSpecimenSummaries, 
  applyServiceGroupCollapses, 
  normalizeDate 
} from "./parser";
import { emitMetricsSync } from "../syncEvents";

export default function SpecimenCountContent({
  defaultView = "summary",
  pageMode = "all",
}: {
  defaultView?: "summary" | "raw";
  pageMode?: "day-count" | "raw-data" | "all";
}) {
  const [dataState, setDataState] = useState<{
    rows: DiagnosticRow[];
    serviceGroups: ServiceGroupSpecimenSummary[];
    overall: OverallSpecimenSummary | null;
    reportTitle: string;
    dateRange: string;
    fileName: string;
  }>({
    rows: [],
    serviceGroups: [],
    overall: null,
    reportTitle: "",
    dateRange: "",
    fileName: "",
  });

  const [activeTab, setActiveTab] = useState<"summary" | "raw">(defaultView);
  const viewMode = pageMode === "day-count" ? "summary" : pageMode === "raw-data" ? "raw" : activeTab;

  const [searchTerm, setSearchTerm] = useState("");
  const [configuredGroups, setConfiguredGroups] = useState<Array<{ id: string; name: string; enabled: boolean }>>([]);
  const [collapseRules, setCollapseRules] = useState<ServiceGroupCollapseRule[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Filters: Bill Type (Both, OP, IP), Record Type (all, rural, urban)
  const [billTypeFilter, setBillTypeFilter] = useState<string>("Both");
  const [recordTypeFilter, setRecordTypeFilter] = useState<string>("all");
  const [selectedServiceGroups, setSelectedServiceGroups] = useState<string[]>([]);
  const [selectedDepartments, setSelectedDepartments] = useState<string[]>([]);
  const [rawRowsPerPage, setRawRowsPerPage] = useState<number>(100);
  const [rawCurrentPage, setRawCurrentPage] = useState<number>(1);
  const [collapsedGroupCards, setCollapsedGroupCards] = useState<Record<string, boolean>>({});

  // Filter Modal & Draft States
  const [isFilterModalOpen, setIsFilterModalOpen] = useState(false);
  const [draftBillType, setDraftBillType] = useState<string>("Both");
  const [draftRecordType, setDraftRecordType] = useState<string>("all");
  const [draftServiceGroups, setDraftServiceGroups] = useState<string[]>([]);
  const [draftDepartments, setDraftDepartments] = useState<string[]>([]);
  const [deptModalSearch, setDeptModalSearch] = useState("");
  const [sgModalSearch, setSgModalSearch] = useState("");

  // Checkbox helpers for Service Groups in Modal
  const isSgDraftChecked = (sgName: string) => {
    if (draftServiceGroups.includes("__NONE__")) return false;
    if (draftServiceGroups.length === 0) return true;
    return draftServiceGroups.includes(sgName);
  };

  const toggleDraftSg = (sgName: string) => {
    if (draftServiceGroups.includes("__NONE__")) {
      setDraftServiceGroups([sgName]);
    } else if (draftServiceGroups.length === 0) {
      setDraftServiceGroups(allAvailableServiceGroups.filter((g) => g !== sgName));
    } else if (draftServiceGroups.includes(sgName)) {
      const next = draftServiceGroups.filter((g) => g !== sgName);
      setDraftServiceGroups(next.length === 0 ? ["__NONE__"] : next);
    } else {
      const next = [...draftServiceGroups, sgName];
      setDraftServiceGroups(next.length === allAvailableServiceGroups.length ? [] : next);
    }
  };

  // Checkbox helpers for Departments in Modal
  const isDeptDraftChecked = (deptName: string) => {
    if (draftDepartments.includes("__NONE__")) return false;
    if (draftDepartments.length === 0) return true;
    return draftDepartments.includes(deptName);
  };

  const toggleDraftDept = (deptName: string) => {
    if (draftDepartments.includes("__NONE__")) {
      setDraftDepartments([deptName]);
    } else if (draftDepartments.length === 0) {
      setDraftDepartments(allAvailableDepartments.filter((d) => d !== deptName));
    } else if (draftDepartments.includes(deptName)) {
      const next = draftDepartments.filter((d) => d !== deptName);
      setDraftDepartments(next.length === 0 ? ["__NONE__"] : next);
    } else {
      const next = [...draftDepartments, deptName];
      setDraftDepartments(next.length === allAvailableDepartments.length ? [] : next);
    }
  };

  // Date Range Filter
  const [dateFilterStart, setDateFilterStart] = useState<string>("");
  const [dateFilterEnd, setDateFilterEnd] = useState<string>("");
  const [dateFilterLabel, setDateFilterLabel] = useState<string>("All Time");
  const [draftDateStart, setDraftDateStart] = useState<string>("");
  const [draftDateEnd, setDraftDateEnd] = useState<string>("");

  const openFilterModal = () => {
    setDraftBillType(billTypeFilter);
    setDraftRecordType(recordTypeFilter);
    setDraftServiceGroups(selectedServiceGroups);
    setDraftDepartments(selectedDepartments);
    setDraftDateStart(dateFilterStart);
    setDraftDateEnd(dateFilterEnd);
    setSgModalSearch("");
    setDeptModalSearch("");
    setIsFilterModalOpen(true);
  };

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (selectedServiceGroups.length > 0 && !selectedServiceGroups.includes("__NONE__")) count += selectedServiceGroups.length;
    else if (selectedServiceGroups.includes("__NONE__")) count++;
    if (selectedDepartments.length > 0 && !selectedDepartments.includes("__NONE__")) count += selectedDepartments.length;
    else if (selectedDepartments.includes("__NONE__")) count++;
    if (dateFilterStart || dateFilterEnd) count++;
    if (recordTypeFilter !== "all") count++;
    return count;
  }, [selectedServiceGroups, selectedDepartments, dateFilterStart, dateFilterEnd, recordTypeFilter]);

  // Hospital settings for print
  const [orgSettings, setOrgSettings] = useState<{
    orgName?: string;
    address?: string;
    phone?: string;
    email?: string;
    logoUrl?: string;
  } | null>(null);

  useEffect(() => {
    fetch("/api/settings", { cache: "no-store" })
      .then((r) => r.json())
      .then((s) => {
        if (s && !s.error) {
          setOrgSettings(s);
        }
      })
      .catch((err) => console.error("Failed to load org settings:", err));
  }, []);

  const formatDateToIso = (d: Date | null): string => {
    if (!d) return "";
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  };

  const handleDateRangeFilterChange = (range: { from: Date | null; to: Date | null; label: string }) => {
    const startIso = range.from ? formatDateToIso(range.from) : "";
    const endIso = range.to ? formatDateToIso(range.to) : "";
    setDateFilterStart(startIso);
    setDateFilterEnd(endIso);
    setDateFilterLabel(range.label);
    setDraftDateStart(startIso);
    setDraftDateEnd(endIso);
  };

  const dateRangeValue = useMemo(() => {
    const parseIsoToDate = (iso: string) => {
      if (!iso) return null;
      const [y, m, d] = iso.split("-").map(Number);
      return new Date(y, m - 1, d);
    };
    return {
      from: dateFilterStart ? parseIsoToDate(dateFilterStart) : null,
      to: dateFilterEnd ? parseIsoToDate(dateFilterEnd) : null,
      label: dateFilterLabel || "All Time",
    };
  }, [dateFilterStart, dateFilterEnd, dateFilterLabel]);

  const [isSaving, setIsSaving] = useState(false);
  const [saveBannerMsg, setSaveBannerMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const { rows, dateRange } = dataState;

  // Process rows & recalculate summaries
  const processLoadedRows = useCallback((
    loadedRows: DiagnosticRow[],
    title: string,
    dRange: string,
    fName: string
  ) => {
    let effective = loadedRows;
    if (collapseRules.length > 0) {
      effective = applyServiceGroupCollapses(loadedRows, collapseRules);
    }
    const { serviceGroups, overall } = calculateServiceGroupSpecimenSummaries(effective);
    setDataState({
      rows: loadedRows,
      serviceGroups,
      overall,
      reportTitle: title || "OPD Reports / Diagnostic Services",
      dateRange: dRange,
      fileName: fName,
    });
  }, [collapseRules]);

  // Load configuration & cached data on mount
  useEffect(() => {
    const loadInit = async () => {
      setIsLoading(true);
      try {
        let loadedCollapse: ServiceGroupCollapseRule[] = [];

        try {
          const sgRes = await fetch("/api/metrics/service-groups", { cache: "no-store" });
          if (sgRes.ok) {
            const sgData = await sgRes.json();
            if (Array.isArray(sgData)) {
              setConfiguredGroups(sgData);
            }
          }
        } catch {
          // ignore
        }

        try {
          const colRes = await fetch("/api/metrics/service-groups/collapse", { cache: "no-store" });
          if (colRes.ok) {
            const colData = await colRes.json();
            if (Array.isArray(colData)) {
              loadedCollapse = colData;
              setCollapseRules(colData);
            }
          }
        } catch {
          // ignore
        }

        // Fetch stored specimen count records
        const dataRes = await fetch("/api/metrics/specimen-count", { cache: "no-store" });
        if (dataRes.ok) {
          const stored = await dataRes.json();
          if (stored.rows && Array.isArray(stored.rows) && stored.rows.length > 0) {
            let eff = stored.rows;
            if (loadedCollapse.length > 0) {
              eff = applyServiceGroupCollapses(stored.rows, loadedCollapse);
            }
            const { serviceGroups, overall } = calculateServiceGroupSpecimenSummaries(eff);
            setDataState({
              rows: stored.rows,
              serviceGroups,
              overall,
              reportTitle: stored.reportTitle || "OPD Reports / Diagnostic Services",
              dateRange: stored.dateRange || "",
              fileName: stored.fileName || "Stored Diagnostic Dataset",
            });
          }
        }
      } catch (e) {
        console.error("Failed to load specimen count initial data:", e);
      } finally {
        setIsLoading(false);
      }
    };

    loadInit();
  }, []);

  const saveToServer = async (
    targetRows: DiagnosticRow[],
    title: string,
    dRange: string,
    fName: string,
    mode: "merge" | "replace" = "merge"
  ) => {
    setIsSaving(true);
    setSaveBannerMsg(null);
    try {
      const res = await fetch("/api/metrics/specimen-count", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rows: targetRows,
          reportTitle: title,
          dateRange: dRange,
          fileName: fName,
          mode,
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || "Failed to save specimen count data to server.");
      }

      const result = await res.json();
      if (Array.isArray(result.rows)) {
        processLoadedRows(
          result.rows,
          result.reportTitle || title,
          result.dateRange || dRange,
          result.fileName || fName
        );
      }
      emitMetricsSync();
      setSaveBannerMsg({
        type: "success",
        text: `Successfully synced ${result.count || targetRows.length} diagnostic specimen records.`,
      });
      setTimeout(() => setSaveBannerMsg(null), 4000);
    } catch (e: unknown) {
      console.error(e);
      setSaveBannerMsg({
        type: "error",
        text: e instanceof Error ? e.message : "Error saving specimen count data.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  // Upload handler
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsLoading(true);
    setError(null);
    const fileName = file.name;

    try {
      let parsedRows: DiagnosticRow[] = [];
      let rTitle = "OPD Reports / Diagnostic Services";
      let rDates = "";

      const lower = fileName.toLowerCase();
      if (lower.endsWith(".html") || lower.endsWith(".htm") || lower.endsWith(".txt")) {
        const text = await file.text();
        const parsed = parseDiagnosticHtml(text);
        parsedRows = parsed.rows;
        rTitle = parsed.reportTitle;
        rDates = parsed.dateRange;
      } else if (lower.endsWith(".xlsx") || lower.endsWith(".xls") || lower.endsWith(".csv")) {
        const buffer = await file.arrayBuffer();
        const textCheck = new TextDecoder("utf-8").decode(new Uint8Array(buffer.slice(0, 500)));
        if (textCheck.includes("<table") || textCheck.includes("<html") || textCheck.includes("<tr")) {
          const fullText = new TextDecoder("utf-8").decode(new Uint8Array(buffer));
          const parsed = parseDiagnosticHtml(fullText);
          parsedRows = parsed.rows;
          rTitle = parsed.reportTitle;
          rDates = parsed.dateRange;
        } else {
          const parsed = parseDiagnosticWorkbook(buffer);
          parsedRows = parsed.rows;
          rTitle = parsed.reportTitle;
          rDates = parsed.dateRange;
        }
      } else {
        setError("Unsupported file format. Please upload an HTML, Excel, or CSV diagnostic export.");
        setIsLoading(false);
        return;
      }

      if (parsedRows.length === 0) {
        setError("No valid diagnostic specimen records could be parsed from the uploaded file.");
        setIsLoading(false);
        return;
      }

      processLoadedRows(parsedRows, rTitle, rDates, fileName);
      await saveToServer(parsedRows, rTitle, rDates, fileName, "merge");
    } catch (err: unknown) {
      console.error(err);
      setError(err instanceof Error ? err.message : "Error reading uploaded file.");
    } finally {
      setIsLoading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  // Distinct groups & departments
  const { allAvailableServiceGroups, allAvailableDepartments } = useMemo(() => {
    const sgSet = new Set<string>();
    const deptSet = new Set<string>();

    rows.forEach((r) => {
      if (r.serviceGroupName) sgSet.add(r.serviceGroupName.trim());
      if (r.departmentName) deptSet.add(r.departmentName.trim());
    });

    return {
      allAvailableServiceGroups: Array.from(sgSet).sort((a, b) => a.localeCompare(b)),
      allAvailableDepartments: Array.from(deptSet).sort((a, b) => a.localeCompare(b)),
    };
  }, [rows]);

  // Collapsed & Filtered Rows according to all active criteria
  const filteredRows = useMemo(() => {
    if (!rows || rows.length === 0) return [];

    let processed = rows;
    if (collapseRules.length > 0) {
      processed = applyServiceGroupCollapses(rows, collapseRules);
    }

    if (configuredGroups.length > 0) {
      const allowedNames = new Set(
        configuredGroups.filter((g) => g.enabled).map((g) => g.name.trim().toLowerCase())
      );
      if (allowedNames.size > 0) {
        processed = processed.filter((r) => {
          const sgName = (r.serviceGroupName || "").trim().toLowerCase();
          return allowedNames.has(sgName);
        });
      }
    }

    // Bill Type Filter: Both, OP, IP
    if (billTypeFilter !== "Both" && billTypeFilter !== "all") {
      const matchIp = billTypeFilter.toLowerCase() === "ip";
      processed = processed.filter((r) => {
        const isIp = r.billType ? r.billType.toLowerCase().includes("ip") : false;
        return matchIp ? isIp : !isIp;
      });
    }

    // Record Type Filter: all, rural, urban
    if (recordTypeFilter !== "all") {
      const isRural = recordTypeFilter === "rural";
      processed = processed.filter((r) => {
        const recType = (r.recordTypeName || "").toLowerCase();
        return isRural ? recType.includes("rural") : !recType.includes("rural");
      });
    }

    // Date Range Filter
    if (dateFilterStart && dateFilterEnd) {
      processed = processed.filter((r) => {
        const norm = normalizeDate(r.billDt);
        if (!norm) return false;
        return norm.iso >= dateFilterStart && norm.iso <= dateFilterEnd;
      });
    }

    // Selected Service Groups
    if (selectedServiceGroups.includes("__NONE__")) {
      processed = [];
    } else if (selectedServiceGroups.length > 0) {
      const selectedSet = new Set(selectedServiceGroups.map((s) => s.toLowerCase()));
      processed = processed.filter((r) => {
        const sg = (r.serviceGroupName || "").trim().toLowerCase();
        return selectedSet.has(sg);
      });
    }

    // Selected Departments
    if (selectedDepartments.includes("__NONE__")) {
      processed = [];
    } else if (selectedDepartments.length > 0) {
      const selectedDeptSet = new Set(selectedDepartments.map((d) => d.toLowerCase()));
      processed = processed.filter((r) => {
        const dept = (r.departmentName || "").trim().toLowerCase();
        return selectedDeptSet.has(dept);
      });
    }

    // Search query
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase().trim();
      processed = processed.filter((r) => {
        return (
          (r.serviceName || "").toLowerCase().includes(q) ||
          (r.serviceGroupName || "").toLowerCase().includes(q) ||
          (r.departmentName || "").toLowerCase().includes(q) ||
          (r.patientName || "").toLowerCase().includes(q) ||
          (r.billNo || "").toLowerCase().includes(q) ||
          (r.specimenNo || "").toLowerCase().includes(q) ||
          (r.umrNo || "").toLowerCase().includes(q)
        );
      });
    }

    return processed;
  }, [
    rows,
    collapseRules,
    configuredGroups,
    billTypeFilter,
    recordTypeFilter,
    dateFilterStart,
    dateFilterEnd,
    selectedServiceGroups,
    selectedDepartments,
    searchTerm,
  ]);

  // Recalculate Summaries for Filtered Rows
  const { serviceGroups: filteredSummaries, overall: filteredOverall } = useMemo(() => {
    return calculateServiceGroupSpecimenSummaries(filteredRows);
  }, [filteredRows]);

  // Expand / Collapse all group cards
  const allCardsExpanded = useMemo(() => {
    if (filteredSummaries.length === 0) return true;
    return filteredSummaries.every((sg: ServiceGroupSpecimenSummary) => !collapsedGroupCards[sg.serviceGroupName]);
  }, [filteredSummaries, collapsedGroupCards]);

  const toggleAllCards = () => {
    const nextState = !allCardsExpanded;
    const updated: Record<string, boolean> = {};
    filteredSummaries.forEach((sg: ServiceGroupSpecimenSummary) => {
      updated[sg.serviceGroupName] = !nextState;
    });
    setCollapsedGroupCards(updated);
  };

  const toggleCard = (sgName: string) => {
    setCollapsedGroupCards((prev) => ({
      ...prev,
      [sgName]: !prev[sgName],
    }));
  };

  // Raw rows pagination
  const rawTotalPages = Math.ceil(filteredRows.length / rawRowsPerPage) || 1;
  const currentRawRows = useMemo(() => {
    const start = (rawCurrentPage - 1) * rawRowsPerPage;
    return filteredRows.slice(start, start + rawRowsPerPage);
  }, [filteredRows, rawCurrentPage, rawRowsPerPage]);

  // Export raw data to Excel
  const handleExportRawExcel = () => {
    if (filteredRows.length === 0) return;
    const worksheet = XLSX.utils.json_to_sheet(filteredRows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Specimen_Records");
    XLSX.writeFile(workbook, `specimen_count_records_${new Date().toISOString().split("T")[0]}.xlsx`);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="flex flex-col h-full bg-slate-50 text-slate-800">
      {/* Save / Status Toast */}
      {saveBannerMsg && (
        <div
          className={`px-4 py-2 text-xs font-semibold flex items-center justify-between transition-all ${
            saveBannerMsg.type === "success"
              ? "bg-emerald-600 text-white"
              : "bg-rose-600 text-white"
          }`}
        >
          <span>{saveBannerMsg.text}</span>
          <button
            type="button"
            onClick={() => setSaveBannerMsg(null)}
            className="hover:opacity-80"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* HEADER SECTION (Print Hidden) */}
      <div className="bg-white border-b border-slate-200 px-4 py-1.5 shadow-2xs print:hidden shrink-0">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-1.5">
          {/* Top Left Title and Quick Actions */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <div className="flex items-center gap-1">
              <TestTube2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
              <span className="font-bold text-[11px] text-slate-800 tracking-tight">
                Specimen Count
              </span>
            </div>

            {/* Quick Summary / Raw Toggle */}
            {pageMode === "all" && (
              <div className="flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200 shrink-0 text-[8.5px] font-bold">
                <button
                  type="button"
                  onClick={() => setActiveTab("summary")}
                  className={`px-1.5 py-0.5 rounded transition-all ${
                    activeTab === "summary"
                      ? "bg-white text-emerald-800 shadow-2xs font-black"
                      : "text-slate-600 hover:text-slate-900 font-semibold"
                  }`}
                >
                  Day Summary
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("raw")}
                  className={`px-1.5 py-0.5 rounded transition-all ${
                    activeTab === "raw"
                      ? "bg-white text-emerald-800 shadow-2xs font-black"
                      : "text-slate-600 hover:text-slate-900 font-semibold"
                  }`}
                >
                  Raw Specimens
                </button>
              </div>
            )}

            {/* Bill Type Quick Toggle */}
            <div className="flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200 shrink-0 text-[8.5px] font-bold">
              {(["Both", "OP", "IP"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setBillTypeFilter(m)}
                  className={`px-1.5 py-0.5 rounded transition-all ${
                    billTypeFilter === m
                      ? "bg-white text-emerald-800 shadow-2xs font-black"
                      : "text-slate-600 hover:text-slate-900 font-semibold"
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            {/* Date Range Filter in top bar */}
            <DateRangeFilter
              onFilterChange={handleDateRangeFilterChange}
              initialRange={dateRangeValue}
              align="start"
              buttonClassName="flex items-center justify-between gap-1 px-2 py-0.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md text-[8.5px] font-bold text-slate-700 transition-colors shadow-2xs shrink-0"
            />

            {/* Filter Button */}
            <button
              type="button"
              onClick={openFilterModal}
              className="flex items-center gap-1 px-2 py-0.5 bg-white border border-slate-300 hover:border-slate-400 text-slate-700 rounded-md text-[8.5px] font-bold shadow-2xs transition-colors shrink-0"
              title="Open comprehensive filters"
            >
              <Filter className="h-3 w-3 text-slate-500" />
              <span>Filters</span>
              {activeFiltersCount > 0 && (
                <span className="ml-0.5 px-1 py-0 rounded-full bg-emerald-600 text-white text-[7.5px] font-black">
                  {activeFiltersCount}
                </span>
              )}
            </button>

            {/* Master Sheet Link */}
            <Link
              href="/metrics/specimen-count/masters"
              className="flex items-center gap-1 px-2 py-0.5 bg-emerald-50 border border-emerald-300 hover:bg-emerald-100 text-emerald-800 rounded-md text-[8.5px] font-bold shadow-2xs transition-colors shrink-0"
              title="Open 1-31 Days Master Sheet"
            >
              <SlidersHorizontal className="h-3 w-3 text-emerald-600" />
              <span>Master Sheet</span>
            </Link>
          </div>

          {/* Right Buttons */}
          <div className="flex items-center gap-1 shrink-0">
            {/* Search */}
            <div className="flex items-center gap-1 bg-slate-100 rounded-md px-1.5 py-0.5 border border-slate-200 w-28 sm:w-36 shrink-0">
              <Search className="h-3 w-3 text-slate-400 shrink-0" />
              <input
                type="text"
                placeholder="Search specimen / group..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="bg-transparent border-none outline-none text-[9.5px] w-full text-slate-700 placeholder-slate-400 font-medium"
              />
            </div>

            {/* Upload Diagnostic File */}
            <input
              ref={fileInputRef}
              type="file"
              accept=".html,.htm,.xlsx,.xls,.csv,.txt"
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isLoading || isSaving}
              className="p-1 text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md transition-colors shrink-0 disabled:opacity-50"
              title="Upload diagnostic HTML, Excel, or CSV file"
              aria-label="Upload Report"
            >
              {isLoading || isSaving ? <RefreshCw className="h-3.5 w-3.5 animate-spin text-emerald-600" /> : <Upload className="h-3.5 w-3.5" />}
            </button>

            {/* Export Excel */}
            <button
              type="button"
              onClick={handleExportRawExcel}
              className="p-1 text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md transition-colors shrink-0"
              title="Export filtered records to Excel"
            >
              <Download className="h-3.5 w-3.5" />
            </button>

            {/* Print Button */}
            <button
              type="button"
              onClick={handlePrint}
              className="p-1 text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md transition-colors shrink-0"
              title="Print specimen count report"
            >
              <Printer className="h-3.5 w-3.5" />
            </button>

            {/* Collapse/Expand All Groups */}
            {viewMode === "summary" && (
              <button
                type="button"
                onClick={toggleAllCards}
                className="p-1 text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md transition-colors shrink-0"
                title={allCardsExpanded ? "Collapse All Service Groups" : "Expand All Service Groups"}
              >
                {allCardsExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* FILTER MODAL */}
      {isFilterModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-1.5 font-bold text-xs text-slate-800">
                <Filter className="h-3.5 w-3.5 text-emerald-600" />
                <span>Filter Specimen Records</span>
              </div>
              <button
                type="button"
                onClick={() => setIsFilterModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-md"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-3.5 text-xs">
              {/* Bill Type Selector */}
              <div>
                <label className="block text-[10px] font-extrabold text-slate-500 uppercase tracking-wider mb-1">
                  Bill Type
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(["Both", "OP", "IP"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setDraftBillType(t)}
                      className={`py-1.5 px-2 rounded-lg font-semibold text-center text-xs transition-all border ${
                        draftBillType === t
                          ? "bg-emerald-50 border-emerald-500 text-emerald-800 shadow-2xs font-bold"
                          : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              {/* Record Type Selector */}
              <div>
                <label className="block text-[10px] font-extrabold text-slate-500 uppercase tracking-wider mb-1">
                  Record Type
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: "all", label: "All Records" },
                    { id: "rural", label: "Rural Only" },
                    { id: "urban", label: "Urban Only" },
                  ].map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setDraftRecordType(r.id)}
                      className={`py-1.5 px-2 rounded-lg font-semibold text-center text-xs transition-all border ${
                        draftRecordType === r.id
                          ? "bg-emerald-50 border-emerald-500 text-emerald-800 shadow-2xs font-bold"
                          : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Service Groups Multi-Select */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider">
                    Service Groups ({allAvailableServiceGroups.length})
                  </label>
                  <div className="flex items-center gap-2 text-[10.5px]">
                    <button
                      type="button"
                      onClick={() => setDraftServiceGroups([])}
                      className="text-emerald-700 hover:underline font-bold"
                    >
                      All ({allAvailableServiceGroups.length})
                    </button>
                    <span className="text-slate-300">|</span>
                    <button
                      type="button"
                      onClick={() => setDraftServiceGroups(["__NONE__"])}
                      className="text-slate-500 hover:underline"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                <div className="mb-1.5 relative">
                  <Search className="h-3 w-3 absolute left-2 top-2 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Search groups..."
                    value={sgModalSearch}
                    onChange={(e) => setSgModalSearch(e.target.value)}
                    className="w-full pl-6 pr-2 py-1 bg-slate-50 border border-slate-200 rounded-md text-[11px] outline-none"
                  />
                </div>

                <div className="max-h-28 overflow-y-auto border border-slate-200 rounded-lg p-1.5 space-y-0.5 bg-slate-50/50">
                  {allAvailableServiceGroups
                    .filter((sg) => sg.toLowerCase().includes(sgModalSearch.toLowerCase()))
                    .map((sg) => {
                      const checked = isSgDraftChecked(sg);
                      return (
                        <label
                          key={sg}
                          className="flex items-center gap-2 px-1.5 py-1 rounded hover:bg-white text-[11px] text-slate-700 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleDraftSg(sg)}
                            className="h-3.5 w-3.5 rounded text-emerald-600 focus:ring-emerald-500 border-slate-300"
                          />
                          <span className="truncate">{sg}</span>
                        </label>
                      );
                    })}
                </div>
              </div>

              {/* Departments Multi-Select */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider">
                    Departments ({allAvailableDepartments.length})
                  </label>
                  <div className="flex items-center gap-2 text-[10.5px]">
                    <button
                      type="button"
                      onClick={() => setDraftDepartments([])}
                      className="text-emerald-700 hover:underline font-bold"
                    >
                      All ({allAvailableDepartments.length})
                    </button>
                    <span className="text-slate-300">|</span>
                    <button
                      type="button"
                      onClick={() => setDraftDepartments(["__NONE__"])}
                      className="text-slate-500 hover:underline"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                <div className="mb-1.5 relative">
                  <Search className="h-3 w-3 absolute left-2 top-2 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Search departments..."
                    value={deptModalSearch}
                    onChange={(e) => setDeptModalSearch(e.target.value)}
                    className="w-full pl-6 pr-2 py-1 bg-slate-50 border border-slate-200 rounded-md text-[11px] outline-none"
                  />
                </div>

                <div className="max-h-28 overflow-y-auto border border-slate-200 rounded-lg p-1.5 space-y-0.5 bg-slate-50/50">
                  {allAvailableDepartments
                    .filter((d) => d.toLowerCase().includes(deptModalSearch.toLowerCase()))
                    .map((dept) => {
                      const checked = isDeptDraftChecked(dept);
                      return (
                        <label
                          key={dept}
                          className="flex items-center gap-2 px-1.5 py-1 rounded hover:bg-white text-[11px] text-slate-700 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleDraftDept(dept)}
                            className="h-3.5 w-3.5 rounded text-emerald-600 focus:ring-emerald-500 border-slate-300"
                          />
                          <span className="truncate">{dept}</span>
                        </label>
                      );
                    })}
                </div>
              </div>
            </div>

            {/* Footer Actions */}
            <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  setDraftBillType("Both");
                  setDraftRecordType("all");
                  setDraftServiceGroups([]);
                  setDraftDepartments([]);
                  setDraftDateStart("");
                  setDraftDateEnd("");
                }}
                className="flex items-center gap-1 text-slate-500 hover:text-slate-800 text-xs font-semibold"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset Defaults</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsFilterModalOpen(false)}
                  className="px-3 py-1.5 border border-slate-300 text-slate-700 rounded-lg text-xs font-semibold hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBillTypeFilter(draftBillType);
                    setRecordTypeFilter(draftRecordType);
                    setSelectedServiceGroups(draftServiceGroups);
                    setSelectedDepartments(draftDepartments);
                    setDateFilterStart(draftDateStart);
                    setDateFilterEnd(draftDateEnd);
                    setIsFilterModalOpen(false);
                  }}
                  className="px-4 py-1.5 bg-emerald-600 text-white rounded-lg text-xs font-bold hover:bg-emerald-700 shadow-xs"
                >
                  Apply Filters
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PRINT-ONLY HEADER */}
      <div className="hidden print:block mb-4 border-b border-slate-300 pb-3">
        <div className="flex items-center justify-between mb-2">
          {orgSettings?.logoUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img src={orgSettings.logoUrl} alt="Logo" className="h-14 object-contain" />
          ) : (
            <div className="h-10 w-10 bg-slate-200 rounded flex items-center justify-center font-bold text-slate-700">
              MED
            </div>
          )}
          <div className="text-right">
            <h1 className="text-lg font-black tracking-tight text-slate-900 uppercase">
              {orgSettings?.orgName || "ALLURI SITA RAMARAJU ACADEMY OF MEDICAL SCIENCES"}
            </h1>
            <p className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              DAILY SPECIMEN COUNT SUMMARY
            </p>
            <p className="text-[10px] text-slate-500">
              {dateRange || "All Available Dates"}
            </p>
          </div>
        </div>
        <div className="flex justify-between items-center text-[9.5px] text-slate-500 pt-1 border-t border-slate-200">
          <span>Filter: Bill Type ({billTypeFilter}), Record Type ({recordTypeFilter})</span>
          <span>Generated: {new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
        </div>
      </div>

      {/* MAIN CONTENT AREA */}
      <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-4">
        {/* SUMMARY OVERVIEW CARDS (Screen only) */}
        {filteredOverall && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 print:hidden">
            <div className="bg-white border border-slate-200/80 rounded-lg p-2.5 shadow-2xs">
              <span className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wider block">
                Total Specimens
              </span>
              <span className="text-xl font-black text-slate-800 block mt-0.5">
                {filteredOverall.totalSpecimens.toLocaleString()}
              </span>
              <span className="text-[9px] text-slate-400 block mt-0.5">
                {filteredOverall.totalRecords.toLocaleString()} test records
              </span>
            </div>

            <div className="bg-white border border-slate-200/80 rounded-lg p-2.5 shadow-2xs">
              <span className="text-[9.5px] font-bold text-emerald-600 uppercase tracking-wider block">
                OP Specimens
              </span>
              <span className="text-xl font-black text-emerald-700 block mt-0.5">
                {filteredOverall.totalOpSpecimens.toLocaleString()}
              </span>
              <span className="text-[9px] text-slate-400 block mt-0.5">
                Outpatient samples
              </span>
            </div>

            <div className="bg-white border border-slate-200/80 rounded-lg p-2.5 shadow-2xs">
              <span className="text-[9.5px] font-bold text-blue-600 uppercase tracking-wider block">
                IP Specimens
              </span>
              <span className="text-xl font-black text-blue-700 block mt-0.5">
                {filteredOverall.totalIpSpecimens.toLocaleString()}
              </span>
              <span className="text-[9px] text-slate-400 block mt-0.5">
                Inpatient samples
              </span>
            </div>

            <div className="bg-white border border-slate-200/80 rounded-lg p-2.5 shadow-2xs">
              <span className="text-[9.5px] font-bold text-amber-600 uppercase tracking-wider block">
                Rural Specimens
              </span>
              <span className="text-xl font-black text-amber-700 block mt-0.5">
                {filteredOverall.totalRuralSpecimens.toLocaleString()}
              </span>
              <span className="text-[9px] text-slate-400 block mt-0.5">
                Rural patients
              </span>
            </div>

            <div className="bg-white border border-slate-200/80 rounded-lg p-2.5 shadow-2xs">
              <span className="text-[9.5px] font-bold text-purple-600 uppercase tracking-wider block">
                Urban Specimens
              </span>
              <span className="text-xl font-black text-purple-700 block mt-0.5">
                {filteredOverall.totalUrbanSpecimens.toLocaleString()}
              </span>
              <span className="text-[9px] text-slate-400 block mt-0.5">
                Urban patients
              </span>
            </div>

            <div className="bg-white border border-slate-200/80 rounded-lg p-2.5 shadow-2xs">
              <span className="text-[9.5px] font-bold text-teal-600 uppercase tracking-wider block">
                Service Groups
              </span>
              <span className="text-xl font-black text-teal-700 block mt-0.5">
                {filteredOverall.totalServiceGroups}
              </span>
              <span className="text-[9px] text-slate-400 block mt-0.5">
                Across {filteredOverall.totalDepartments} depts
              </span>
            </div>
          </div>
        )}

        {/* ERROR NOTICE */}
        {error && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 text-xs flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
        )}

        {/* LOADING INDICATOR */}
        {isLoading && (
          <div className="flex items-center justify-center p-8 text-xs text-slate-500 font-medium">
            <RefreshCw className="h-4 w-4 animate-spin mr-2 text-emerald-600" />
            <span>Loading specimen records...</span>
          </div>
        )}

        {/* EMPTY STATE */}
        {!isLoading && filteredRows.length === 0 && (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center max-w-md mx-auto my-6 space-y-3 shadow-2xs">
            <TestTube2 className="h-10 w-10 text-slate-300 mx-auto" />
            <h3 className="font-bold text-sm text-slate-700">No Specimen Records Found</h3>
            <p className="text-xs text-slate-500">
              Upload a diagnostic report or adjust your active filters to inspect daily specimen counts.
            </p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold shadow-xs inline-flex items-center gap-1.5"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Upload Diagnostic Report</span>
            </button>
          </div>
        )}

        {/* VIEW 1: SUMMARY BREAKDOWN CARDS */}
        {viewMode === "summary" && filteredSummaries.length > 0 && (
          <div className="space-y-3">
            {filteredSummaries.map((sg: ServiceGroupSpecimenSummary) => {
              const isCollapsed = Boolean(collapsedGroupCards[sg.serviceGroupName]);
              return (
                <div
                  key={sg.serviceGroupName}
                  className="bg-white border border-slate-200 rounded-lg shadow-2xs overflow-hidden print:border-slate-300 print:shadow-none print:break-inside-avoid"
                >
                  {/* Service Group Header Row */}
                  <div
                    onClick={() => toggleCard(sg.serviceGroupName)}
                    className="px-3 py-2 bg-slate-50/80 hover:bg-slate-100 border-b border-slate-200 cursor-pointer flex items-center justify-between transition-colors print:bg-white print:border-b-2 print:border-slate-900"
                  >
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        className="p-0.5 text-slate-400 hover:text-slate-700 print:hidden"
                      >
                        {isCollapsed ? (
                          <ChevronRight className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <h3 className="font-black text-xs text-slate-900 tracking-tight uppercase">
                        {sg.serviceGroupName}
                      </h3>
                      <span className="text-[10px] text-slate-400 font-semibold print:hidden">
                        ({sg.departments.length} depts)
                      </span>
                    </div>

                    {/* Group Counters */}
                    <div className="flex items-center gap-3 text-xs font-bold">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[9.5px] text-slate-400 font-semibold uppercase">
                          Total Specimens:
                        </span>
                        <span className="font-black text-slate-900">
                          {sg.totalSpecimens.toLocaleString()}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 border-l border-slate-200 pl-3">
                        <span className="text-[9.5px] text-emerald-600 font-semibold">
                          OP: {sg.totalOp.toLocaleString()}
                        </span>
                        <span className="text-[9.5px] text-blue-600 font-semibold">
                          IP: {sg.totalIp.toLocaleString()}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Department Breakdown Table */}
                  {!isCollapsed && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="bg-slate-50/50 text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200 print:bg-transparent print:border-slate-400">
                            <th className="py-1.5 px-3">Department</th>
                            <th className="py-1.5 px-2 text-right">Total Specimens</th>
                            <th className="py-1.5 px-2 text-right">OP Specimens</th>
                            <th className="py-1.5 px-2 text-right">IP Specimens</th>
                            <th className="py-1.5 px-2 text-right">Rural</th>
                            <th className="py-1.5 px-2 text-right">Urban</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 print:divide-slate-200">
                          {sg.departments.map((dept: DepartmentSpecimenCount) => (
                            <tr
                              key={dept.departmentName}
                              className="hover:bg-slate-50/80 transition-colors"
                            >
                              <td className="py-1 px-3 font-semibold text-slate-800">
                                {dept.departmentName}
                              </td>
                              <td className="py-1 px-2 text-right font-black text-slate-900">
                                {dept.totalSpecimens.toLocaleString()}
                              </td>
                              <td className="py-1 px-2 text-right font-medium text-emerald-700">
                                {dept.opSpecimens.toLocaleString()}
                              </td>
                              <td className="py-1 px-2 text-right font-medium text-blue-700">
                                {dept.ipSpecimens.toLocaleString()}
                              </td>
                              <td className="py-1 px-2 text-right font-medium text-amber-700">
                                {dept.ruralSpecimens.toLocaleString()}
                              </td>
                              <td className="py-1 px-2 text-right font-medium text-purple-700">
                                {dept.urbanSpecimens.toLocaleString()}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* VIEW 2: RAW SPECIMEN RECORDS TABLE */}
        {viewMode === "raw" && filteredRows.length > 0 && (
          <div className="bg-white border border-slate-200 rounded-lg shadow-2xs overflow-hidden">
            <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
              <span className="font-bold text-slate-700">
                Showing {currentRawRows.length} of {filteredRows.length} records (Page {rawCurrentPage} of {rawTotalPages})
              </span>
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-slate-500 font-medium">Rows per page:</span>
                <select
                  value={rawRowsPerPage}
                  onChange={(e) => {
                    setRawRowsPerPage(Number(e.target.value));
                    setRawCurrentPage(1);
                  }}
                  className="bg-white border border-slate-200 rounded px-1.5 py-0.5 text-xs outline-none"
                >
                  <option value={50}>50</option>
                  <option value={100}>100</option>
                  <option value={200}>200</option>
                  <option value={500}>500</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto max-h-[65vh]">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="sticky top-0 bg-slate-100 text-[10px] font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200">
                  <tr>
                    <th className="py-1.5 px-2">#</th>
                    <th className="py-1.5 px-2">Bill Dt</th>
                    <th className="py-1.5 px-2">Bill No</th>
                    <th className="py-1.5 px-2">Specimen / Barcode</th>
                    <th className="py-1.5 px-2">UMR No</th>
                    <th className="py-1.5 px-2">Patient Name</th>
                    <th className="py-1.5 px-2">Type</th>
                    <th className="py-1.5 px-2">Service Group</th>
                    <th className="py-1.5 px-2">Department</th>
                    <th className="py-1.5 px-2">Investigation</th>
                    <th className="py-1.5 px-2">Record Type</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {currentRawRows.map((r, idx) => (
                    <tr key={r.id || idx} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-1 px-2 text-slate-400 font-mono text-[10.5px]">
                        {(rawCurrentPage - 1) * rawRowsPerPage + idx + 1}
                      </td>
                      <td className="py-1 px-2 whitespace-nowrap text-slate-700">
                        {r.billDt}
                      </td>
                      <td className="py-1 px-2 font-mono text-[11px] font-semibold text-slate-800">
                        {r.billNo}
                      </td>
                      <td className="py-1 px-2 font-mono text-[11px] text-emerald-800 font-semibold">
                        {r.specimenNo || r.barcode || r.accessionNo || "-"}
                      </td>
                      <td className="py-1 px-2 font-mono text-[11px] text-slate-600">
                        {r.umrNo}
                      </td>
                      <td className="py-1 px-2 font-medium text-slate-900 truncate max-w-[140px]">
                        {r.patientName}
                      </td>
                      <td className="py-1 px-2">
                        <span
                          className={`px-1 py-0.2 rounded text-[9px] font-bold ${
                            r.billType?.toLowerCase().includes("ip")
                              ? "bg-blue-50 text-blue-700 border border-blue-200"
                              : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          }`}
                        >
                          {r.billType || "OP"}
                        </span>
                      </td>
                      <td className="py-1 px-2 font-medium text-slate-800 truncate max-w-[130px]">
                        {r.serviceGroupName}
                      </td>
                      <td className="py-1 px-2 text-slate-700 truncate max-w-[130px]">
                        {r.departmentName}
                      </td>
                      <td className="py-1 px-2 text-slate-800 truncate max-w-[160px]">
                        {r.serviceName}
                      </td>
                      <td className="py-1 px-2 text-[10.5px] text-slate-500">
                        {r.recordTypeName || "General"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            {rawTotalPages > 1 && (
              <div className="px-3 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs">
                <button
                  type="button"
                  disabled={rawCurrentPage === 1}
                  onClick={() => setRawCurrentPage((p) => Math.max(1, p - 1))}
                  className="px-2 py-1 border border-slate-200 rounded bg-white hover:bg-slate-50 disabled:opacity-40"
                >
                  Previous
                </button>
                <span className="font-semibold text-slate-600">
                  Page {rawCurrentPage} of {rawTotalPages}
                </span>
                <button
                  type="button"
                  disabled={rawCurrentPage === rawTotalPages}
                  onClick={() => setRawCurrentPage((p) => Math.min(rawTotalPages, p + 1))}
                  className="px-2 py-1 border border-slate-200 rounded bg-white hover:bg-slate-50 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
