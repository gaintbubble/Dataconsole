"use client";

import React, { useState, useRef, useEffect, useMemo, useCallback } from "react";
import Link from "next/link";
import { 
  Upload, 
  Layers, 
  Printer, 
  Download, 
  Search, 
  AlertCircle,
  ChevronRight,
  ChevronDown,
  Filter,
  X,
  RotateCcw,
  Check,
  RefreshCw,
  Table,
  SlidersHorizontal
} from "lucide-react";
import * as XLSX from "xlsx";
import DateRangeFilter from "@/app/components/DateRangeFilter";
import { 
  DiagnosticRow, 
  ServiceGroupTestSummary, 
  OverallTestSummary 
} from "./types";
import { 
  parseDiagnosticHtml, 
  parseDiagnosticWorkbook, 
  calculateServiceGroupTestSummaries, 
  applyServiceGroupCollapses, 
  normalizeDate, 
  ServiceGroupCollapseRule 
} from "./parser";
import { emitMetricsSync } from "../syncEvents";
import {
  type TestCountMode,
  type TestListItem,
  type ResolvedTestComponentInfo,
  buildTestComponentLookup,
  lookupTestComponentInfo,
} from "../test-components";

export default function TestCountContent({
  defaultView = "summary",
  pageMode = "all",
}: {
  defaultView?: "summary" | "raw";
  pageMode?: "day-count" | "raw-data" | "all";
}) {
  const [dataState, setDataState] = useState<{
    rows: DiagnosticRow[];
    serviceGroups: ServiceGroupTestSummary[];
    overall: OverallTestSummary | null;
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

  const [countMode, setCountMode] = useState<TestCountMode>("test");
  const [testListItems, setTestListItems] = useState<TestListItem[]>([]);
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
    dates: string,
    name: string
  ) => {
    try {
      const { serviceGroups: sgList, overall: ov } = calculateServiceGroupTestSummaries(loadedRows);
      if (title) ov.reportTitle = title;
      if (dates) ov.dateRange = dates;

      setDataState({
        rows: loadedRows,
        serviceGroups: sgList,
        overall: ov,
        reportTitle: title || "Diagnostic Test Count Report",
        dateRange: dates,
        fileName: name,
      });
      setError(null);
    } catch (err: unknown) {
      console.error(err);
      setError("Failed to calculate test summaries from dataset.");
    }
  }, []);

  // Fetch initial stored diagnostic records from /api/metrics/test-count
  useEffect(() => {
    let ignore = false;
    const loadStoredRecords = async () => {
      setIsLoading(true);
      try {
        const res = await fetch("/api/metrics/test-count", { cache: "no-store" });
        if (!ignore && res.ok) {
          const json = await res.json();
          if (Array.isArray(json.rows) && json.rows.length > 0) {
            processLoadedRows(
              json.rows,
              json.reportTitle || "Diagnostic Test Register",
              json.dateRange || "",
              json.fileName || "Stored Test Dataset"
            );
          }
        }
      } catch (err) {
        console.error("Failed to load stored test count data:", err);
      } finally {
        if (!ignore) setIsLoading(false);
      }
    };

    const loadConfiguredServiceGroups = async () => {
      try {
        const res = await fetch("/api/metrics/service-groups");
        if (!ignore && res.ok) {
          const data = await res.json();
          if (Array.isArray(data.serviceGroups)) {
            setConfiguredGroups(data.serviceGroups);
          }
        }
      } catch (err) {
        console.error("Failed to load service groups configuration:", err);
      }
    };

    const loadCollapseRules = async () => {
      try {
        const res = await fetch("/api/metrics/service-groups/collapse");
        if (!ignore && res.ok) {
          const data = await res.json();
          const rules = data.rules || data.collapseRules;
          if (Array.isArray(rules)) {
            setCollapseRules(rules);
          }
        }
      } catch (err) {
        console.error("Failed to load collapse rules:", err);
      }
    };

    const loadTestList = async () => {
      try {
        const res = await fetch("/api/test-list", { cache: "no-store" });
        if (!ignore && res.ok) {
          const data = await res.json();
          if (Array.isArray(data.tests)) {
            setTestListItems(data.tests);
          }
        }
      } catch (err) {
        console.error("Failed to load test component mappings:", err);
      }
    };

    loadStoredRecords();
    loadConfiguredServiceGroups();
    loadCollapseRules();
    loadTestList();

    return () => {
      ignore = true;
    };
  }, [processLoadedRows]);

  // Save to persistent API & Master store
  const saveToServer = async (
    rowsToSave: DiagnosticRow[],
    title?: string,
    dates?: string,
    name?: string,
    mode: "merge" | "replace" = "merge"
  ) => {
    if (!rowsToSave || rowsToSave.length === 0) return;
    setIsSaving(true);
    try {
      const res = await fetch("/api/metrics/test-count", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rows: rowsToSave,
          reportTitle: title || dataState.reportTitle,
          dateRange: dates || dataState.dateRange,
          fileName: name || dataState.fileName,
          mode,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.rows)) {
          processLoadedRows(
            data.rows,
            title || dataState.reportTitle,
            dates || dataState.dateRange,
            name || dataState.fileName
          );
        }
        emitMetricsSync();
        setSaveBannerMsg({
          type: "success",
          text: data.message || `Saved ${rowsToSave.length} test records to database.`,
        });
        setTimeout(() => setSaveBannerMsg(null), 5000);
      } else {
        const err = await res.json();
        setSaveBannerMsg({
          type: "error",
          text: err.error || "Failed to save records to database.",
        });
        setTimeout(() => setSaveBannerMsg(null), 6000);
      }
    } catch (err: unknown) {
      console.error("Save to server error:", err);
      setSaveBannerMsg({
        type: "error",
        text: "Network error saving to database.",
      });
      setTimeout(() => setSaveBannerMsg(null), 6000);
    } finally {
      setIsSaving(false);
    }
  };

  // Handle local file upload
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsLoading(true);
    setError(null);

    try {
      const fileName = file.name;
      const lower = fileName.toLowerCase();

      let parsedRows: DiagnosticRow[] = [];
      let rTitle = "";
      let rDates = "";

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
          const workbook = XLSX.read(buffer, { type: "array" });
          const parsed = parseDiagnosticWorkbook(workbook);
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
        setError("No valid diagnostic test records could be parsed from the uploaded file.");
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

  const testComponentLookup = useMemo<Map<string, ResolvedTestComponentInfo>>(() => {
    return buildTestComponentLookup(testListItems);
  }, [testListItems]);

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
        const directMatch =
          (r.serviceName || "").toLowerCase().includes(q) ||
          (r.serviceGroupName || "").toLowerCase().includes(q) ||
          (r.departmentName || "").toLowerCase().includes(q) ||
          (r.billNo || "").toLowerCase().includes(q) ||
          (r.umrNo || "").toLowerCase().includes(q) ||
          (r.patientName || "").toLowerCase().includes(q) ||
          (r.doctorName || "").toLowerCase().includes(q);
        if (directMatch) return true;
        if (countMode === "component") {
          const compInfo = lookupTestComponentInfo(r.serviceName || "", testComponentLookup);
          return compInfo.components.some((c) => c.toLowerCase().includes(q));
        }
        return false;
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
    countMode,
    testComponentLookup,
  ]);

  type RawDisplayRow = {
    row: DiagnosticRow;
    displayName: string;
    parentTestName: string;
    componentCount: number;
    componentIndex: number;
  };

  const rawDisplayRows = useMemo<RawDisplayRow[]>(() => {
    if (countMode === "test") {
      return filteredRows.map((r) => {
        const compInfo = lookupTestComponentInfo(r.serviceName || "", testComponentLookup);
        return {
          row: r,
          displayName: r.serviceName || "",
          parentTestName: "",
          componentCount: compInfo.componentCount,
          componentIndex: 0,
        };
      });
    }

    const q = searchTerm.toLowerCase().trim();
    const expanded: RawDisplayRow[] = [];

    for (const r of filteredRows) {
      const compInfo = lookupTestComponentInfo(r.serviceName || "", testComponentLookup);
      const directRowMatch =
        !q ||
        (r.serviceName || "").toLowerCase().includes(q) ||
        (r.serviceGroupName || "").toLowerCase().includes(q) ||
        (r.departmentName || "").toLowerCase().includes(q) ||
        (r.billNo || "").toLowerCase().includes(q) ||
        (r.umrNo || "").toLowerCase().includes(q) ||
        (r.patientName || "").toLowerCase().includes(q) ||
        (r.doctorName || "").toLowerCase().includes(q);

      const componentsToShow = directRowMatch
        ? compInfo.components
        : compInfo.components.filter((c) => c.toLowerCase().includes(q));

      componentsToShow.forEach((compName, idx) => {
        expanded.push({
          row: r,
          displayName: compName,
          parentTestName: compInfo.components.length > 1 ? (r.serviceName || "") : "",
          componentCount: compInfo.componentCount,
          componentIndex: idx,
        });
      });
    }

    return expanded;
  }, [filteredRows, countMode, testComponentLookup, searchTerm]);

  // Calculated summaries for Day Count view
  const currentSummary = useMemo(() => {
    if (countMode === "test") {
      return calculateServiceGroupTestSummaries(filteredRows);
    }
    return calculateServiceGroupTestSummaries(filteredRows, (r) => {
      return lookupTestComponentInfo(r.serviceName || "", testComponentLookup).componentCount;
    });
  }, [filteredRows, countMode, testComponentLookup]);

  // Pagination for raw data
  const totalRawPages = Math.ceil(rawDisplayRows.length / rawRowsPerPage) || 1;
  const paginatedRows = useMemo(() => {
    const start = (rawCurrentPage - 1) * rawRowsPerPage;
    return rawDisplayRows.slice(start, start + rawRowsPerPage);
  }, [rawDisplayRows, rawCurrentPage, rawRowsPerPage]);

  const toggleGroupCard = (groupName: string) => {
    setCollapsedGroupCards((prev) => ({
      ...prev,
      [groupName]: !prev[groupName],
    }));
  };

  const handlePrint = () => {
    window.print();
  };

  // Export filtered raw tests/components to Excel
  const handleExportRawExcel = () => {
    if (rawDisplayRows.length === 0) return;

    const data = rawDisplayRows.map((item, idx) => {
      const r = item.row;
      if (countMode === "component") {
        return {
          "S.No": idx + 1,
          "Bill Date": r.billDt || "",
          "Bill Type": r.billType || "",
          "Record Type": r.recordTypeName || "",
          "Bill No": r.billNo || "",
          "UMR No": r.umrNo || "",
          "Patient Name": r.patientName || "",
          "Gender": r.gender || "",
          "Age": r.age || "",
          "Service Group": r.serviceGroupName || "",
          "Department": r.departmentName || "",
          "Component Name": item.displayName,
          "Parent Test": item.parentTestName || r.serviceName || "",
          "Doctor Name": r.doctorName || "",
          "Amount": item.componentIndex === 0 ? r.netAmount || 0 : 0,
        };
      }
      return {
        "S.No": idx + 1,
        "Bill Date": r.billDt || "",
        "Bill Type": r.billType || "",
        "Record Type": r.recordTypeName || "",
        "Bill No": r.billNo || "",
        "UMR No": r.umrNo || "",
        "Patient Name": r.patientName || "",
        "Gender": r.gender || "",
        "Age": r.age || "",
        "Service Group": r.serviceGroupName || "",
        "Department": r.departmentName || "",
        "Test Name": r.serviceName || "",
        "Components": item.componentCount,
        "Doctor Name": r.doctorName || "",
        "Amount": r.netAmount || 0,
      };
    });

    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      ws,
      countMode === "component" ? "Diagnostic_Components" : "Diagnostic_Tests"
    );
    const prefix = countMode === "component" ? "Component_Count_Records" : "Test_Count_Records";
    XLSX.writeFile(wb, `${prefix}_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  return (
    <div className="flex flex-col h-full flex-1 min-h-0 max-h-full max-w-full mx-auto w-full p-2 sm:p-2.5 overflow-hidden print:p-0 print:h-auto print:overflow-visible">
      {/* PRINT-SPECIFIC CSS RULES */}
      <style jsx global>{`
        @media print {
          body {
            background-color: #ffffff !important;
            color: #000000 !important;
            font-size: 7.5pt !important;
            line-height: 1.15 !important;
            margin: 0 !important;
            padding: 4mm 6mm !important;
          }
          aside, nav, header, [data-sidebar="true"], .print\\:hidden {
            display: none !important;
          }
          table {
            border-collapse: collapse !important;
            width: 100% !important;
            font-size: 7pt !important;
          }
          th, td {
            padding: 2px 3px !important;
            border: 0.5pt solid #555555 !important;
            color: #000000 !important;
            background: transparent !important;
            background-color: transparent !important;
          }
          @page {
            size: A4 portrait;
            margin: 6mm 6mm 6mm 6mm;
          }
        }
      `}</style>

      {/* TOP CONTROLS BAR */}
      <div className="shrink-0 pb-1.5 z-20 print:hidden">
        <div className="bg-white rounded-lg border border-slate-200 shadow-xs px-2.5 py-1.5">
          <div className="flex items-center justify-between gap-1.5 flex-nowrap overflow-x-auto overflow-y-hidden">
            {/* Title & Mode */}
            <div className="flex items-center gap-2 shrink-0">
              <div className="flex items-center gap-1.5">
                <div className="p-1 rounded-md bg-emerald-600 text-white shadow-xs">
                  {viewMode === "summary" ? <Layers className="h-3.5 w-3.5" /> : <Table className="h-3.5 w-3.5" />}
                </div>
                <div>
                  <h1 className="text-xs sm:text-sm font-black text-slate-900 tracking-tight leading-none">
                    {pageMode === "day-count" ? "Day Count Summary" : pageMode === "raw-data" ? "Diagnostic Test Records" : "Test Count Module"}
                  </h1>
                  <span className="text-[9px] text-slate-500 font-medium">
                    {countMode === "component"
                      ? `${currentSummary.overall.totalTests.toLocaleString()} components (${currentSummary.overall.totalRecords.toLocaleString()} tests)`
                      : `${currentSummary.overall.totalTests.toLocaleString()} tests conducted`}
                  </span>
                </div>
              </div>

              {/* Count Mode Switcher: Test Wise vs Component Wise */}
              <div className="flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200 shrink-0 text-[8.5px] font-bold">
                <button
                  type="button"
                  onClick={() => {
                    setCountMode("test");
                    setRawCurrentPage(1);
                  }}
                  className={`px-1.5 py-0.5 rounded transition-all ${
                    countMode === "test"
                      ? "bg-white text-emerald-800 shadow-2xs font-black"
                      : "text-slate-600 hover:text-slate-900 font-semibold"
                  }`}
                  title="Count 1 per ordered test (e.g. CBP = 1 test)"
                >
                  Test Wise
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCountMode("component");
                    setRawCurrentPage(1);
                  }}
                  className={`px-1.5 py-0.5 rounded transition-all ${
                    countMode === "component"
                      ? "bg-white text-emerald-800 shadow-2xs font-black"
                      : "text-slate-600 hover:text-slate-900 font-semibold"
                  }`}
                  title="Count individual lab parameters/components inside panels (e.g. CBP = HB, RBC, WBC, DC...)"
                >
                  Component Wise
                </button>
              </div>

              {/* View Switcher if in unified view */}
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
                    Raw Tests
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
                href="/metrics/test-count/masters"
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
                  placeholder={countMode === "component" ? "Search component / test..." : "Search test / group..."}
                  value={searchTerm}
                  onChange={(e) => {
                    setSearchTerm(e.target.value);
                    setRawCurrentPage(1);
                  }}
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

              {/* Print */}
              <button
                type="button"
                onClick={handlePrint}
                className="p-1 text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md transition-colors shrink-0"
                title="Print Official Report"
              >
                <Printer className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ERROR BANNER */}
      {error && (
        <div className="shrink-0 mb-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-between bg-rose-50 text-rose-800 border border-rose-200 print:hidden">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError(null)} className="text-slate-400 hover:text-slate-600">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* SAVE BANNER NOTIFICATION */}
      {saveBannerMsg && (
        <div
          className={`shrink-0 mb-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-between print:hidden ${
            saveBannerMsg.type === "success"
              ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
              : "bg-rose-50 text-rose-800 border border-rose-200"
          }`}
        >
          <div className="flex items-center gap-2">
            {saveBannerMsg.type === "success" ? <Check className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
            <span>{saveBannerMsg.text}</span>
          </div>
          <button type="button" onClick={() => setSaveBannerMsg(null)} className="text-slate-400 hover:text-slate-600">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* PRINT-ONLY OFFICIAL REPORT HEADER */}
      <div className="hidden print:block mb-3 border-b-2 border-black pb-2">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {orgSettings?.logoUrl && (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={orgSettings.logoUrl}
                alt="Logo"
                className="h-14 sm:h-16 w-auto max-h-16 object-contain shrink-0"
              />
            )}
            <div>
              <h1 className="text-xl sm:text-2xl font-black uppercase tracking-wider text-black">
                {orgSettings?.orgName || "GEMS HOSPITAL"}
              </h1>
            </div>
          </div>
        </div>

        {/* Clean Report Name & Information Row (No Boxes) */}
        <div className="mt-2 pt-1 border-t border-slate-300 flex items-baseline justify-between">
          <div>
            <h2 className="text-sm font-black uppercase tracking-wide text-black">
              {countMode === "component" ? "TEST COMPONENT COUNT REPORT" : "TEST COUNT REPORT"}
              {billTypeFilter === "OP"
                ? " - OP"
                : billTypeFilter === "IP"
                ? " - IP"
                : " - OP & IP"}
              <span className="text-slate-700 font-bold ml-2 text-[10px]">
                ({dateFilterStart && dateFilterEnd
                  ? `${dateFilterStart} to ${dateFilterEnd}`
                  : dateRange || "All Records"})
              </span>
            </h2>
          </div>
          <div className="flex items-center gap-3 text-[9px] text-black font-semibold">
            <span>
              Service Groups: <strong className="text-black">{currentSummary.serviceGroups.length}</strong>
            </span>
            <span>
              Generated: <strong className="text-black">{new Date().toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true })}</strong>
            </span>
            <span>
              {countMode === "component" ? "Total Components" : "Total Tests"}: <strong className="text-black">{currentSummary.overall.totalTests.toLocaleString()}</strong>
            </span>
            {recordTypeFilter !== "all" && (
              <span className="uppercase text-[8px] bg-slate-100 px-1 py-0.5 rounded border border-slate-300">
                {recordTypeFilter}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* METRIC SUMMARY CARDS (DAY COUNT VIEW) */}
      {viewMode === "summary" && (
        <div className="shrink-0 grid grid-cols-2 sm:grid-cols-5 gap-1.5 pb-2 print:hidden">
          <div className="bg-white p-2 rounded-lg border border-slate-200 shadow-2xs">
            <span className="text-[9px] font-bold text-slate-500 uppercase">
              {countMode === "component" ? "Total Components" : "Total Tests"}
            </span>
            <div className="text-base sm:text-lg font-black text-slate-900 mt-0.5">
              {currentSummary.overall.totalTests.toLocaleString()}
            </div>
          </div>
          <div className="bg-white p-2 rounded-lg border border-slate-200 shadow-2xs">
            <span className="text-[9px] font-bold text-blue-600 uppercase">
              {countMode === "component" ? "OP Components" : "OP Tests"}
            </span>
            <div className="text-base sm:text-lg font-black text-blue-700 mt-0.5">
              {currentSummary.overall.totalOpTests.toLocaleString()}
            </div>
          </div>
          <div className="bg-white p-2 rounded-lg border border-slate-200 shadow-2xs">
            <span className="text-[9px] font-bold text-teal-600 uppercase">
              {countMode === "component" ? "IP Components" : "IP Tests"}
            </span>
            <div className="text-base sm:text-lg font-black text-teal-700 mt-0.5">
              {currentSummary.overall.totalIpTests.toLocaleString()}
            </div>
          </div>
          <div className="bg-white p-2 rounded-lg border border-slate-200 shadow-2xs">
            <span className="text-[9px] font-bold text-amber-600 uppercase">
              {countMode === "component" ? "Rural Components" : "Rural Tests"}
            </span>
            <div className="text-base sm:text-lg font-black text-amber-700 mt-0.5">
              {currentSummary.overall.totalRuralTests.toLocaleString()}
            </div>
          </div>
          <div className="bg-white p-2 rounded-lg border border-slate-200 shadow-2xs">
            <span className="text-[9px] font-bold text-indigo-600 uppercase">
              {countMode === "component" ? "Urban Components" : "Urban Tests"}
            </span>
            <div className="text-base sm:text-lg font-black text-indigo-700 mt-0.5">
              {currentSummary.overall.totalUrbanTests.toLocaleString()}
            </div>
          </div>
        </div>
      )}

      {/* MAIN CONTENT AREA */}
      <div className="flex-1 overflow-hidden min-h-0 bg-white rounded-lg border border-slate-200 shadow-xs flex flex-col print:border-none print:shadow-none">
        {filteredRows.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <Layers className="h-10 w-10 text-slate-300 mb-2" />
            <h3 className="text-sm font-bold text-slate-700">No Diagnostic Tests Available</h3>
            <p className="text-xs text-slate-400 max-w-sm mt-1">
              Upload a diagnostic report or adjust your active filters to display test records.
            </p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mt-3 px-3 py-1.5 rounded-md bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 shadow-2xs"
            >
              Upload Diagnostic File
            </button>
          </div>
        ) : viewMode === "summary" ? (
          /* SUMMARY TABLE (DAY COUNT) */
          <div className="flex-1 overflow-auto select-text">
            <table className="w-full border-collapse text-left text-slate-800 text-[9.5px]">
              <thead className="sticky top-0 z-20 bg-slate-900 text-slate-100 uppercase tracking-wider text-[8.5px]">
                <tr className="border-b border-slate-800">
                  <th className="px-3 py-2 font-black text-emerald-300">Service Group / Clinical Department</th>
                  <th className="px-3 py-2 text-right font-black text-blue-300">
                    {countMode === "component" ? "OP Comp" : "OP Tests"}
                  </th>
                  <th className="px-3 py-2 text-right font-black text-teal-300">
                    {countMode === "component" ? "IP Comp" : "IP Tests"}
                  </th>
                  <th className="px-3 py-2 text-right font-black text-amber-300">
                    {countMode === "component" ? "Rural Comp" : "Rural Tests"}
                  </th>
                  <th className="px-3 py-2 text-right font-black text-indigo-300">
                    {countMode === "component" ? "Urban Comp" : "Urban Tests"}
                  </th>
                  <th className="px-3 py-2 text-right font-black text-white">
                    {countMode === "component" ? "Total Components" : "Total Tests"}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70">
                {currentSummary.serviceGroups.map((sg) => {
                  const isCardCollapsed = Boolean(collapsedGroupCards[sg.serviceGroupName]);
                  return (
                    <React.Fragment key={sg.serviceGroupName}>
                      {/* Service Group Header Row */}
                      <tr className="bg-slate-50/80 hover:bg-slate-100/80 transition-colors font-bold">
                        <td className="px-3 py-1.5">
                          <button
                            type="button"
                            onClick={() => toggleGroupCard(sg.serviceGroupName)}
                            className="flex items-center gap-1.5 text-left text-emerald-700 font-bold hover:text-emerald-800 print:pointer-events-none"
                          >
                            <span className="print:hidden">
                              {isCardCollapsed ? <ChevronRight className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                            </span>
                            <span>{sg.serviceGroupName}</span>
                          </button>
                        </td>
                        <td className="px-3 py-1.5 text-right font-bold text-black">{sg.totalOp.toLocaleString()}</td>
                        <td className="px-3 py-1.5 text-right font-bold text-black">{sg.totalIp.toLocaleString()}</td>
                        <td className="px-3 py-1.5 text-right font-bold text-black">{sg.ruralTests.toLocaleString()}</td>
                        <td className="px-3 py-1.5 text-right font-bold text-black">{sg.urbanTests.toLocaleString()}</td>
                        <td className="px-3 py-1.5 text-right font-black text-black">{sg.totalTests.toLocaleString()}</td>
                      </tr>

                      {/* Department Breakdown Rows */}
                      {!isCardCollapsed &&
                        sg.departments.map((d) => (
                          <tr key={`${sg.serviceGroupName}-${d.departmentName}`} className="hover:bg-slate-50 transition-colors text-[9px]">
                            <td className="px-3 py-1 pl-7 text-slate-700">
                              <span className="text-slate-400 mr-1.5">↳</span>
                              <span className="text-indigo-700 font-semibold">{d.departmentName}</span>
                            </td>
                            <td className="px-3 py-1 text-right text-black">{d.opTests.toLocaleString()}</td>
                            <td className="px-3 py-1 text-right text-black">{d.ipTests.toLocaleString()}</td>
                            <td className="px-3 py-1 text-right text-black">{d.ruralTests.toLocaleString()}</td>
                            <td className="px-3 py-1 text-right text-black">{d.urbanTests.toLocaleString()}</td>
                            <td className="px-3 py-1 text-right font-bold text-black">{d.totalTests.toLocaleString()}</td>
                          </tr>
                        ))}
                    </React.Fragment>
                  );
                })}
              </tbody>
              <tfoot className="sticky bottom-0 z-20 bg-slate-900 text-white font-black text-[9px] border-t-2 border-slate-700">
                <tr>
                  <td className="px-3 py-2 uppercase">
                    {countMode === "component" ? "TOTAL COMPONENTS" : "TOTAL TESTS"}
                  </td>
                  <td className="px-3 py-2 text-right">{currentSummary.overall.totalOpTests.toLocaleString()}</td>
                  <td className="px-3 py-2 text-right">{currentSummary.overall.totalIpTests.toLocaleString()}</td>
                  <td className="px-3 py-2 text-right">{currentSummary.overall.totalRuralTests.toLocaleString()}</td>
                  <td className="px-3 py-2 text-right">{currentSummary.overall.totalUrbanTests.toLocaleString()}</td>
                  <td className="px-3 py-2 text-right text-[10px]">{currentSummary.overall.totalTests.toLocaleString()}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          /* RAW DATA TABLE */
          <div className="flex-1 flex flex-col overflow-hidden min-h-0">
            <div className="flex-1 overflow-auto select-text">
              <table className="w-full border-collapse text-left text-slate-800 text-[9px]">
                <thead className="sticky top-0 z-20 bg-slate-900 text-slate-100 uppercase tracking-wider text-[8px]">
                  <tr className="border-b border-slate-800">
                    <th className="px-2 py-1.5 font-bold">#</th>
                    <th className="px-2 py-1.5 font-bold">Bill Date</th>
                    <th className="px-2 py-1.5 font-bold">Type</th>
                    <th className="px-2 py-1.5 font-bold">Record</th>
                    <th className="px-2 py-1.5 font-bold">Bill No</th>
                    <th className="px-2 py-1.5 font-bold">UMR No</th>
                    <th className="px-2 py-1.5 font-bold">Patient Name</th>
                    <th className="px-2 py-1.5 font-bold text-emerald-300">Service Group</th>
                    <th className="px-2 py-1.5 font-bold text-indigo-300">Department</th>
                    <th className="px-2 py-1.5 font-bold text-white">
                      {countMode === "component" ? "Component Name" : "Test Name"}
                    </th>
                    <th className="px-2 py-1.5 font-bold">Doctor</th>
                    <th className="px-2 py-1.5 text-right font-bold">Net Amt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {paginatedRows.map((item, idx) => {
                    const r = item.row;
                    const rowNumber = (rawCurrentPage - 1) * rawRowsPerPage + idx + 1;
                    return (
                      <tr key={`${r.id || `raw-${idx}`}-${item.componentIndex}`} className="hover:bg-slate-50 transition-colors">
                        <td className="px-2 py-1 text-slate-400 font-mono text-[8px]">{rowNumber}</td>
                        <td className="px-2 py-1 whitespace-nowrap text-slate-700">{r.billDt}</td>
                        <td className="px-2 py-1 whitespace-nowrap">
                          <span
                            className={`px-1 py-0.5 rounded text-[7.5px] font-bold ${
                              (r.billType || "").toLowerCase().includes("ip")
                                ? "bg-teal-100 text-teal-800"
                                : "bg-blue-100 text-blue-800"
                            }`}
                          >
                            {r.billType || "OP"}
                          </span>
                        </td>
                        <td className="px-2 py-1 whitespace-nowrap text-[8px] text-slate-600">
                          {r.recordTypeName || "General"}
                        </td>
                        <td className="px-2 py-1 font-mono text-[8.5px] text-slate-700">{r.billNo}</td>
                        <td className="px-2 py-1 font-mono text-[8.5px] text-slate-700">{r.umrNo}</td>
                        <td className="px-2 py-1 font-medium text-slate-900 max-w-[120px] truncate" title={r.patientName}>
                          {r.patientName}
                        </td>
                        <td className="px-2 py-1 text-emerald-700 font-semibold max-w-[110px] truncate" title={r.serviceGroupName}>
                          {r.serviceGroupName}
                        </td>
                        <td className="px-2 py-1 text-indigo-700 font-semibold max-w-[110px] truncate" title={r.departmentName}>
                          {r.departmentName}
                        </td>
                        <td
                          className="px-2 py-1 font-bold text-slate-900 max-w-[180px] truncate"
                          title={item.parentTestName ? `${item.displayName} (from ${item.parentTestName})` : item.displayName}
                        >
                          <span>{item.displayName}</span>
                          {item.parentTestName && (
                            <span className="ml-1 text-[7.5px] font-semibold text-indigo-600">
                              ({item.parentTestName})
                            </span>
                          )}
                          {countMode === "test" && item.componentCount > 1 && (
                            <span className="ml-1 px-1 py-0 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[7px] font-bold">
                              {item.componentCount} comp
                            </span>
                          )}
                        </td>
                        <td className="px-2 py-1 text-slate-600 max-w-[100px] truncate" title={r.doctorName}>
                          {r.doctorName}
                        </td>
                        <td className="px-2 py-1 text-right font-mono text-black font-semibold">
                          {item.componentIndex === 0 ? `₹${r.netAmount?.toFixed(2) || "0.00"}` : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            <div className="shrink-0 px-3 py-1.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[9.5px] text-slate-600 print:hidden">
              <div className="flex items-center gap-2">
                <span>
                  Showing {Math.min(rawDisplayRows.length, (rawCurrentPage - 1) * rawRowsPerPage + 1)}–
                  {Math.min(rawDisplayRows.length, rawCurrentPage * rawRowsPerPage)} of {rawDisplayRows.length}{" "}
                  {countMode === "component" ? "components" : "records"}
                </span>
                <select
                  value={rawRowsPerPage}
                  onChange={(e) => {
                    setRawRowsPerPage(parseInt(e.target.value, 10));
                    setRawCurrentPage(1);
                  }}
                  className="px-1.5 py-0.5 rounded border border-slate-200 bg-white text-[9px] font-bold"
                >
                  <option value={50}>50 / page</option>
                  <option value={100}>100 / page</option>
                  <option value={200}>200 / page</option>
                  <option value={500}>500 / page</option>
                </select>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setRawCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={rawCurrentPage === 1}
                  className="px-2 py-0.5 rounded border border-slate-200 bg-white font-bold disabled:opacity-40"
                >
                  Prev
                </button>
                <span className="font-bold px-1.5">
                  Page {rawCurrentPage} of {totalRawPages}
                </span>
                <button
                  type="button"
                  onClick={() => setRawCurrentPage((p) => Math.min(totalRawPages, p + 1))}
                  disabled={rawCurrentPage === totalRawPages}
                  className="px-2 py-0.5 rounded border border-slate-200 bg-white font-bold disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* FILTER MODAL */}
      {isFilterModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-2xs p-2 sm:p-4 print:hidden">
          <div className="bg-white rounded-lg shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-150">
            
            {/* Modal Header */}
            <div className="flex items-center justify-between px-3 py-2 border-b border-slate-200 bg-slate-50 shrink-0">
              <div className="flex items-center gap-1.5">
                <div className="p-1 rounded bg-emerald-100 text-emerald-800">
                  <Filter className="h-3.5 w-3.5" />
                </div>
                <div>
                  <h3 className="text-xs font-bold text-slate-900">Test Count Filters</h3>
                  <p className="text-[9px] text-slate-500">Configure parameters, service groups, and departments</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsFilterModalOpen(false)}
                className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-200 transition-colors"
                title="Close"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 overflow-y-auto max-h-[68vh] text-slate-700">
              
              {/* Left Column: Groups & Departments */}
              <div className="space-y-3 flex flex-col min-h-0 border-b sm:border-b-0 sm:border-r border-slate-200 pb-3 sm:pb-0 sm:pr-3">
                {/* Service Groups */}
                <div className="space-y-1.5 flex flex-col">
                  <div className="flex items-center justify-between">
                    <span className="text-[9.5px] font-bold text-slate-800">Service Groups:</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setDraftServiceGroups([])}
                        className="text-[8px] text-emerald-700 hover:underline font-bold"
                      >
                        All
                      </button>
                      <span className="text-slate-300">|</span>
                      <button
                        type="button"
                        onClick={() => setDraftServiceGroups(["__NONE__"])}
                        className="text-[8px] text-slate-500 hover:underline"
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5">
                    <Search className="h-2.5 w-2.5 text-slate-400 shrink-0" />
                    <input
                      type="text"
                      placeholder="Filter groups..."
                      value={sgModalSearch}
                      onChange={(e) => setSgModalSearch(e.target.value)}
                      className="bg-transparent border-none outline-none text-[8.5px] w-full text-slate-700 placeholder-slate-400"
                    />
                  </div>
                  <div className="max-h-28 overflow-y-auto space-y-0.5 border border-slate-200 rounded p-1 bg-slate-50/50">
                    {allAvailableServiceGroups
                      .filter((sg) => !sgModalSearch || sg.toLowerCase().includes(sgModalSearch.toLowerCase()))
                      .map((sg) => {
                        const checked = isSgDraftChecked(sg);
                        return (
                          <label key={sg} className="flex items-center gap-1.5 px-1 py-0.5 rounded hover:bg-white text-[8.5px] cursor-pointer select-none transition-colors">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleDraftSg(sg)}
                              className="h-2.5 w-2.5 rounded text-emerald-600 border-slate-300 accent-emerald-600 cursor-pointer"
                            />
                            <span className={`truncate ${checked ? "font-bold text-slate-900" : "text-slate-500"}`}>{sg}</span>
                          </label>
                        );
                      })}
                  </div>
                  <div className="text-[7.5px] text-slate-400 text-right">
                    {allAvailableServiceGroups.filter(g => isSgDraftChecked(g)).length} of {allAvailableServiceGroups.length} selected
                  </div>
                </div>

                {/* Departments */}
                <div className="space-y-1.5 flex flex-col pt-2 border-t border-slate-100">
                  <div className="flex items-center justify-between">
                    <span className="text-[9.5px] font-bold text-slate-800">Departments:</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setDraftDepartments([])}
                        className="text-[8px] text-emerald-700 hover:underline font-bold"
                      >
                        All
                      </button>
                      <span className="text-slate-300">|</span>
                      <button
                        type="button"
                        onClick={() => setDraftDepartments(["__NONE__"])}
                        className="text-[8px] text-slate-500 hover:underline"
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5">
                    <Search className="h-2.5 w-2.5 text-slate-400 shrink-0" />
                    <input
                      type="text"
                      placeholder="Filter departments..."
                      value={deptModalSearch}
                      onChange={(e) => setDeptModalSearch(e.target.value)}
                      className="bg-transparent border-none outline-none text-[8.5px] w-full text-slate-700 placeholder-slate-400"
                    />
                  </div>
                  <div className="max-h-28 overflow-y-auto space-y-0.5 border border-slate-200 rounded p-1 bg-slate-50/50">
                    {allAvailableDepartments
                      .filter((d) => !deptModalSearch || d.toLowerCase().includes(deptModalSearch.toLowerCase()))
                      .map((d) => {
                        const checked = isDeptDraftChecked(d);
                        return (
                          <label key={d} className="flex items-center gap-1.5 px-1 py-0.5 rounded hover:bg-white text-[8.5px] cursor-pointer select-none transition-colors">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleDraftDept(d)}
                              className="h-2.5 w-2.5 rounded text-emerald-600 border-slate-300 accent-emerald-600 cursor-pointer"
                            />
                            <span className={`truncate ${checked ? "font-bold text-slate-900" : "text-slate-500"}`}>{d}</span>
                          </label>
                        );
                      })}
                  </div>
                  <div className="text-[7.5px] text-slate-400 text-right">
                    {allAvailableDepartments.filter(d => isDeptDraftChecked(d)).length} of {allAvailableDepartments.length} selected
                  </div>
                </div>
              </div>

              {/* Right Column: Parameters */}
              <div className="space-y-3 flex flex-col min-h-0 pl-0 sm:pl-1">
                {/* Date Range Filter */}
                <div className="space-y-1">
                  <label className="text-[9.5px] font-bold text-slate-800">Date Range:</label>
                  <DateRangeFilter
                    onFilterChange={(range) => {
                      const s = range.from ? formatDateToIso(range.from) : "";
                      const e = range.to ? formatDateToIso(range.to) : "";
                      setDraftDateStart(s);
                      setDraftDateEnd(e);
                      setDateFilterLabel(range.label);
                    }}
                    initialRange={{
                      from: draftDateStart ? new Date(draftDateStart) : null,
                      to: draftDateEnd ? new Date(draftDateEnd) : null,
                      label: dateFilterLabel || "All Time",
                    }}
                    align="start"
                  />
                </div>

                {/* Bill Type Filter */}
                <div className="space-y-1">
                  <label className="text-[9.5px] font-bold text-slate-800">Bill Type:</label>
                  <div className="grid grid-cols-3 gap-1">
                    {(["Both", "OP", "IP"] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setDraftBillType(m)}
                        className={`px-1.5 py-1 rounded text-[9px] font-bold border transition-colors text-center ${
                          draftBillType === m
                            ? "bg-emerald-600 text-white border-emerald-600 shadow-2xs"
                            : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Record Type Filter */}
                <div className="space-y-1">
                  <label className="text-[9.5px] font-bold text-slate-800">Record Type:</label>
                  <div className="grid grid-cols-3 gap-1">
                    {(["all", "rural", "urban"] as const).map((rt) => (
                      <button
                        key={rt}
                        type="button"
                        onClick={() => setDraftRecordType(rt)}
                        className={`px-1.5 py-1 rounded text-[9px] font-bold border uppercase transition-colors text-center ${
                          draftRecordType === rt
                            ? "bg-slate-800 text-white border-slate-800 shadow-2xs"
                            : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        {rt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

            </div>

            {/* Modal Footer */}
            <div className="px-3 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between shrink-0">
              <button
                type="button"
                onClick={() => {
                  setDraftServiceGroups([]);
                  setDraftDepartments([]);
                  setDraftDateStart("");
                  setDraftDateEnd("");
                  setDraftRecordType("all");
                  setDraftBillType("Both");
                  setDateFilterLabel("All Time");
                }}
                className="flex items-center gap-1 text-[9px] font-bold text-slate-600 hover:text-slate-900"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reset to Defaults</span>
              </button>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setIsFilterModalOpen(false)}
                  className="px-2.5 py-1 text-[9.5px] font-bold rounded border border-slate-300 text-slate-700 hover:bg-slate-100"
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
                  className="px-3 py-1 text-[9.5px] font-bold rounded bg-emerald-600 text-white hover:bg-emerald-700 shadow-2xs"
                >
                  Apply Filters
                </button>
              </div>
            </div>

          </div>
        </div>
      )}

    </div>
  );
}
