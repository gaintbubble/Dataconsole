"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import {
  SlidersHorizontal,
  Search,
  Upload,
  Download,
  Printer,
  RefreshCw,
  ChevronRight,
  ChevronDown,
  Calendar,
  Check,
  AlertCircle,
  Trash2,
  ExternalLink,
  Settings,
  Filter,
  RotateCcw,
  X
} from "lucide-react";
import * as XLSX from "xlsx";
import DateRangeFilter from "@/app/components/DateRangeFilter";
import { parseDiagnosticHtml, parseDiagnosticWorkbook, formatIsoToDisplay } from "@/app/metrics/patient-count/parser";
import { DiagnosticRow } from "@/app/metrics/patient-count/types";
import { buildMasterReportFileBaseName, printWithReportTitle } from "@/app/metrics/reportFileName";

interface DepartmentDayCount {
  departmentName: string;
  totalBillsCount: number;
  opBillsCount: number;
  ipBillsCount: number;
  totalUmrCount: number;
  opUmrCount: number;
  ipUmrCount: number;
  ruralBillsCount?: number;
  urbanBillsCount?: number;
  opRuralBillsCount?: number;
  opUrbanBillsCount?: number;
  ipRuralBillsCount?: number;
  ipUrbanBillsCount?: number;
  ruralUmrCount?: number;
  urbanUmrCount?: number;
  opRuralUmrCount?: number;
  opUrbanUmrCount?: number;
  ipRuralUmrCount?: number;
  ipUrbanUmrCount?: number;
}

interface ServiceGroupDayCount {
  serviceGroupName: string;
  totalBillsCount: number;
  opBillsCount: number;
  ipBillsCount: number;
  totalUmrCount: number;
  opUmrCount: number;
  ipUmrCount: number;
  ruralBillsCount?: number;
  urbanBillsCount?: number;
  opRuralBillsCount?: number;
  opUrbanBillsCount?: number;
  ipRuralBillsCount?: number;
  ipUrbanBillsCount?: number;
  ruralUmrCount?: number;
  urbanUmrCount?: number;
  opRuralUmrCount?: number;
  opUrbanUmrCount?: number;
  ipRuralUmrCount?: number;
  ipUrbanUmrCount?: number;
  departments: DepartmentDayCount[];
}

interface MatrixSubRow {
  name: string;
  departmentName?: string;
  dayCounts: number[];
  total: number;
  clearBreakdown?: {
    op: { dayCounts: number[]; total: number };
    ip: { dayCounts: number[]; total: number };
    total: { dayCounts: number[]; total: number };
  };
}

interface MatrixRow {
  id: string;
  name: string;
  serviceGroupName: string;
  dayCounts: number[];
  total: number;
  avg: string;
  subRows: MatrixSubRow[];
  departments: MatrixSubRow[];
  matchesSearch: boolean;
  clearBreakdown?: {
    op: { dayCounts: number[]; total: number; avg: string };
    ip: { dayCounts: number[]; total: number; avg: string };
    total: { dayCounts: number[]; total: number; avg: string };
  };
}

interface DayMasterRecord {
  date: string; // YYYY-MM-DD
  displayDate: string; // DD-MMM-YYYY
  year: number;
  month: number;
  day: number;
  monthKey: string; // YYYY-MM
  sourceFile?: string;
  updatedAt: string;
  serviceGroups: ServiceGroupDayCount[];
  totals: {
    totalBillsCount: number;
    opBillsCount: number;
    ipBillsCount: number;
    totalUmrCount: number;
    opUmrCount: number;
    ipUmrCount: number;
    ruralBillsCount?: number;
    urbanBillsCount?: number;
    opRuralBillsCount?: number;
    opUrbanBillsCount?: number;
    ipRuralBillsCount?: number;
    ipUrbanBillsCount?: number;
    ruralUmrCount?: number;
    urbanUmrCount?: number;
    opRuralUmrCount?: number;
    opUrbanUmrCount?: number;
    ipRuralUmrCount?: number;
    ipUrbanUmrCount?: number;
  };
}

function getMasterDayCount(
  data: {
    totalBillsCount: number;
    opBillsCount: number;
    ipBillsCount: number;
    totalUmrCount: number;
    opUmrCount: number;
    ipUmrCount: number;
    ruralBillsCount?: number;
    urbanBillsCount?: number;
    opRuralBillsCount?: number;
    opUrbanBillsCount?: number;
    ipRuralBillsCount?: number;
    ipUrbanBillsCount?: number;
    ruralUmrCount?: number;
    urbanUmrCount?: number;
    opRuralUmrCount?: number;
    opUrbanUmrCount?: number;
    ipRuralUmrCount?: number;
    ipUrbanUmrCount?: number;
  } | undefined,
  patientType: "Both" | "OP" | "IP" | "Clear" | "Total",
  uniqueBy: "bill" | "umr",
  recordType: string
): number {
  if (!data) return 0;
  const rt = recordType.toLowerCase();
  const isOp = patientType === "OP";
  const isIp = patientType === "IP";

  if (rt === "all" || !rt) {
    if (uniqueBy === "bill") {
      if (isOp) return data.opBillsCount || 0;
      if (isIp) return data.ipBillsCount || 0;
      return data.totalBillsCount || 0;
    } else {
      if (isOp) return data.opUmrCount || 0;
      if (isIp) return data.ipUmrCount || 0;
      return data.totalUmrCount || 0;
    }
  } else if (rt === "rural") {
    if (uniqueBy === "bill") {
      if (isOp) return data.opRuralBillsCount ?? 0;
      if (isIp) return data.ipRuralBillsCount ?? 0;
      return data.ruralBillsCount ?? ((data.opRuralBillsCount || 0) + (data.ipRuralBillsCount || 0));
    } else {
      if (isOp) return data.opRuralUmrCount ?? 0;
      if (isIp) return data.ipRuralUmrCount ?? 0;
      return data.ruralUmrCount ?? ((data.opRuralUmrCount || 0) + (data.ipRuralUmrCount || 0));
    }
  } else if (rt === "urban") {
    if (uniqueBy === "bill") {
      if (isOp) return data.opUrbanBillsCount ?? 0;
      if (isIp) return data.ipUrbanBillsCount ?? 0;
      return data.urbanBillsCount ?? ((data.opUrbanBillsCount || 0) + (data.ipUrbanBillsCount || 0));
    } else {
      if (isOp) return data.opUrbanUmrCount ?? 0;
      if (isIp) return data.ipUrbanUmrCount ?? 0;
      return data.urbanUmrCount ?? ((data.opUrbanUmrCount || 0) + (data.ipUrbanUmrCount || 0));
    }
  }
  return 0;
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];
const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

export default function MastersPage() {
  const [datesData, setDatesData] = useState<Record<string, DayMasterRecord>>({});
  const [availableMonths, setAvailableMonths] = useState<string[]>([]);
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>("");
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [notification, setNotification] = useState<{ type: "success" | "error"; message: string } | null>(null);

  // Configured Service Groups & Collapse Rules (only allowed groups show in sheet)
  const [configuredGroups, setConfiguredGroups] = useState<Array<{ id: string; name: string; enabled: boolean }>>([]);
  const [collapseRules, setCollapseRules] = useState<Array<{ id: string; displayName: string; sourceGroups: string[]; enabled: boolean }>>([]);

  // View Controls
  const [uniqueBy, setUniqueBy] = useState<"bill" | "umr">("bill");
  const [patientType, setPatientType] = useState<"Both" | "OP" | "IP" | "Clear">("Both");
  const [recordTypeFilter, setRecordTypeFilter] = useState<string>("all");
  // Grouping Mode: "serviceGroup" (Service Group as heading, Departments as list) vs "department" (Department as heading, Service Groups as list)
  const [groupBy, setGroupBy] = useState<"serviceGroup" | "department">("serviceGroup");
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});

  // Filter Modal & Filter Selection States
  const [selectedServiceGroups, setSelectedServiceGroups] = useState<string[]>([]);
  const [selectedDepartments, setSelectedDepartments] = useState<string[]>([]);
  const [isFilterModalOpen, setIsFilterModalOpen] = useState(false);
  const [draftMonthKey, setDraftMonthKey] = useState<string>("");
  const [draftUniqueBy, setDraftUniqueBy] = useState<"bill" | "umr">("bill");
  const [draftPatientType, setDraftPatientType] = useState<"Both" | "OP" | "IP" | "Clear">("Both");
  const [draftRecordType, setDraftRecordType] = useState<string>("all");
  const [draftGroupBy, setDraftGroupBy] = useState<"serviceGroup" | "department">("serviceGroup");
  const [draftServiceGroups, setDraftServiceGroups] = useState<string[]>([]);
  const [draftDepartments, setDraftDepartments] = useState<string[]>([]);
  const [draftSgSearch, setDraftSgSearch] = useState<string>("");
  const [draftDeptSearch, setDraftDeptSearch] = useState<string>("");

  // Date Range Filter States
  const [dateFilterStart, setDateFilterStart] = useState<string>("");
  const [dateFilterEnd, setDateFilterEnd] = useState<string>("");
  const [dateFilterLabel, setDateFilterLabel] = useState<string>("All Time");
  const [draftDateStart, setDraftDateStart] = useState<string>("");
  const [draftDateEnd, setDraftDateEnd] = useState<string>("");

  // Selected date columns for deletion
  const [selectedDates, setSelectedDates] = useState<string[]>([]);

  // Hospital / Organization settings for professional print reports
  const [orgSettings, setOrgSettings] = useState<{
    orgName?: string;
    address?: string;
    phone?: string;
    email?: string;
    logoUrl?: string;
  } | null>(null);

  useEffect(() => {
    let ignore = false;
    const loadOrgSettings = async () => {
      await Promise.resolve();
      if (ignore) return;
      try {
        const cached = localStorage.getItem("hospital_org_settings");
        if (cached) {
          const parsed = JSON.parse(cached);
          if (parsed && typeof parsed === "object") setOrgSettings(parsed);
        }
      } catch {
        // ignore
      }
      try {
        const r = await fetch("/api/settings", { cache: "no-store" });
        const s = await r.json();
        if (!ignore && s && !s.error) {
          setOrgSettings(s);
          try {
            localStorage.setItem("hospital_org_settings", JSON.stringify(s));
          } catch {
            // ignore
          }
        }
      } catch (err) {
        console.error("Failed to load org settings:", err);
      }
    };
    void loadOrgSettings();
    return () => {
      ignore = true;
    };
  }, []);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const showNotification = (type: "success" | "error", message: string) => {
    setNotification({ type, message });
    setTimeout(() => {
      setNotification(null);
    }, 4500);
  };

  // Fetch master data from API
  const fetchMasterData = async (targetMonth?: string) => {
    setIsLoading(true);
    try {
      const url = targetMonth && targetMonth !== "all"
        ? `/api/masters/patient-count?month=${targetMonth}`
        : `/api/masters/patient-count`;
      const res = await fetch(url, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setDatesData(data.dates || {});
        setAvailableMonths(data.availableMonths || []);

        // If no month selected yet, default to the latest available month
        if (!selectedMonthKey) {
          if (data.availableMonths && data.availableMonths.length > 0) {
            setSelectedMonthKey(data.availableMonths[0]);
          } else {
            const now = new Date();
            const y = now.getFullYear();
            const m = String(now.getMonth() + 1).padStart(2, "0");
            setSelectedMonthKey(`${y}-${m}`);
          }
        }
      }
    } catch (err) {
      console.error("Failed to load master data:", err);
      showNotification("error", "Failed to load master patient count data.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchMasterData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load configured Service Groups and Collapse Rules
  useEffect(() => {
    let ignore = false;
    const loadConfigs = async () => {
      try {
        const [sgRes, colRes] = await Promise.all([
          fetch("/api/metrics/service-groups", { cache: "no-store" }),
          fetch("/api/metrics/service-groups/collapse", { cache: "no-store" })
        ]);
        if (!ignore && sgRes.ok) {
          const sgData = await sgRes.json();
          if (Array.isArray(sgData.serviceGroups)) {
            setConfiguredGroups(sgData.serviceGroups);
          }
        }
        if (!ignore && colRes.ok) {
          const colData = await colRes.json();
          const rules = colData.rules || colData.collapseRules;
          if (Array.isArray(rules)) {
            setCollapseRules(rules);
          }
        }
      } catch (err) {
        console.error("Failed to load service group configurations in masters:", err);
      }
    };
    loadConfigs();

    const handleFocus = () => loadConfigs();
    window.addEventListener("focus", handleFocus);
    return () => {
      ignore = true;
      window.removeEventListener("focus", handleFocus);
    };
  }, []);

  // List of all distinct departments present in the month's data
  const allAvailableDepartments = useMemo(() => {
    const set = new Set<string>();
    Object.values(datesData).forEach((dayRecord) => {
      dayRecord.serviceGroups?.forEach((sg) => {
        sg.departments?.forEach((dept) => {
          if (dept.departmentName && dept.departmentName.trim()) {
            set.add(dept.departmentName.trim());
          }
        });
      });
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [datesData]);

  // List of all allowed target service groups
  const allAllowedServiceGroups = useMemo(() => {
    const set = new Set<string>();
    configuredGroups.filter(g => g.enabled).forEach(g => {
      const lower = g.name.trim().toLowerCase();
      const col = collapseRules.find(r => r.enabled && r.sourceGroups.some(s => s.trim().toLowerCase() === lower));
      set.add(col ? col.displayName.trim() : g.name.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [configuredGroups, collapseRules]);

  // Filtered lists in modal for search
  const filteredModalGroups = useMemo(() => {
    if (!draftSgSearch.trim()) return allAllowedServiceGroups;
    const term = draftSgSearch.toLowerCase();
    return allAllowedServiceGroups.filter(g => g.toLowerCase().includes(term));
  }, [allAllowedServiceGroups, draftSgSearch]);

  const filteredModalDepts = useMemo(() => {
    if (!draftDeptSearch.trim()) return allAvailableDepartments;
    const term = draftDeptSearch.toLowerCase();
    return allAvailableDepartments.filter(d => d.toLowerCase().includes(term));
  }, [allAvailableDepartments, draftDeptSearch]);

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

    // If start date belongs to a different month, sync month
    if (startIso) {
      const monthKey = startIso.slice(0, 7);
      if (monthKey !== selectedMonthKey) {
        setSelectedMonthKey(monthKey);
        setSelectedDates([]);
        fetchMasterData(monthKey);
      }
    }
  };

  const masterDateRangeValue = useMemo(() => {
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

  // Active filters count for badge
  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (uniqueBy !== "bill") count++;
    if (patientType !== "Both" && (patientType as string) !== "Total") count++;
    if (recordTypeFilter !== "all") count++;
    if (groupBy !== "serviceGroup") count++;
    if (selectedServiceGroups.length > 0) count++;
    if (selectedDepartments.length > 0) count++;
    if (dateFilterStart || dateFilterEnd) count++;
    return count;
  }, [uniqueBy, patientType, recordTypeFilter, groupBy, selectedServiceGroups, selectedDepartments, dateFilterStart, dateFilterEnd]);

  // Open Filter Modal
  const openFilterModal = () => {
    setDraftMonthKey(selectedMonthKey);
    setDraftUniqueBy(uniqueBy);
    setDraftPatientType(patientType);
    setDraftRecordType(recordTypeFilter);
    setDraftGroupBy(groupBy);
    setDraftServiceGroups(selectedServiceGroups);
    setDraftDepartments(selectedDepartments);
    setDraftDateStart(dateFilterStart);
    setDraftDateEnd(dateFilterEnd);
    setDraftSgSearch("");
    setDraftDeptSearch("");
    setIsFilterModalOpen(true);
  };

  // Apply Modal Filters
  const applyModalFilters = () => {
    if (draftMonthKey && draftMonthKey !== selectedMonthKey) {
      setSelectedMonthKey(draftMonthKey);
      setSelectedDates([]);
      fetchMasterData(draftMonthKey);
    }
    setUniqueBy(draftUniqueBy);
    setPatientType(draftPatientType);
    setRecordTypeFilter(draftRecordType);
    setGroupBy(draftGroupBy);
    setSelectedServiceGroups(draftServiceGroups);
    setSelectedDepartments(draftDepartments);
    setDateFilterStart(draftDateStart);
    setDateFilterEnd(draftDateEnd);

    if (draftDateStart || draftDateEnd) {
      if (draftDateStart && draftDateEnd) {
        setDateFilterLabel(draftDateStart === draftDateEnd ? formatIsoToDisplay(draftDateStart) : `${formatIsoToDisplay(draftDateStart)} - ${formatIsoToDisplay(draftDateEnd)}`);
      } else if (draftDateStart) {
        setDateFilterLabel(`From ${formatIsoToDisplay(draftDateStart)}`);
      } else {
        setDateFilterLabel(`To ${formatIsoToDisplay(draftDateEnd)}`);
      }
    } else {
      setDateFilterLabel("All Time");
    }

    setIsFilterModalOpen(false);
  };

  // Reset All Filters
  const resetAllFilters = () => {
    setDraftUniqueBy("bill");
    setDraftPatientType("Both");
    setDraftRecordType("all");
    setDraftGroupBy("serviceGroup");
    setDraftServiceGroups([]);
    setDraftDepartments([]);
    setDraftDateStart("");
    setDraftDateEnd("");
    setDraftSgSearch("");
    setDraftDeptSearch("");
    setUniqueBy("bill");
    setPatientType("Both");
    setRecordTypeFilter("all");
    setGroupBy("serviceGroup");
    setSelectedServiceGroups([]);
    setSelectedDepartments([]);
    setDateFilterStart("");
    setDateFilterEnd("");
    setDateFilterLabel("All Time");
  };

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
      setDraftServiceGroups(allAllowedServiceGroups.filter(g => g !== sgName));
    } else if (draftServiceGroups.includes(sgName)) {
      const next = draftServiceGroups.filter(g => g !== sgName);
      setDraftServiceGroups(next.length === 0 ? ["__NONE__"] : next);
    } else {
      const next = [...draftServiceGroups, sgName];
      setDraftServiceGroups(next.length === allAllowedServiceGroups.length ? [] : next);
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
      setDraftDepartments(allAvailableDepartments.filter(d => d !== deptName));
    } else if (draftDepartments.includes(deptName)) {
      const next = draftDepartments.filter(d => d !== deptName);
      setDraftDepartments(next.length === 0 ? ["__NONE__"] : next);
    } else {
      const next = [...draftDepartments, deptName];
      setDraftDepartments(next.length === allAvailableDepartments.length ? [] : next);
    }
  };

  // Determine year and month from selectedMonthKey (e.g. "2026-11")
  const { currentYear, currentMonth, daysInMonth, monthDisplayTitle } = useMemo(() => {
    let y = new Date().getFullYear();
    let m = new Date().getMonth() + 1;
    if (selectedMonthKey && selectedMonthKey.includes("-")) {
      const parts = selectedMonthKey.split("-");
      y = parseInt(parts[0], 10) || y;
      m = parseInt(parts[1], 10) || m;
    }
    const days = new Date(y, m, 0).getDate();
    const title = `${MONTH_NAMES[m - 1]} ${y}`;
    return { currentYear: y, currentMonth: m, daysInMonth: days, monthDisplayTitle: title };
  }, [selectedMonthKey]);

  // Generate weekday headers for days 1 .. daysInMonth (filtered by date range if active)
  const daysHeader = useMemo(() => {
    const list: Array<{ day: number; weekday: string; isSunday: boolean; isToday: boolean; dateIso: string; hasData: boolean }> = [];
    const today = new Date();
    const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;

    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${currentYear}-${String(currentMonth).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      if (dateFilterStart && iso < dateFilterStart) continue;
      if (dateFilterEnd && iso > dateFilterEnd) continue;

      const dateObj = new Date(currentYear, currentMonth - 1, d);
      const dayOfWeek = dateObj.getDay(); // 0 is Sunday
      const isSunday = dayOfWeek === 0;
      const isToday = iso === todayIso;
      const hasData = Boolean(datesData[iso]);

      list.push({
        day: d,
        weekday: WEEKDAYS[dayOfWeek],
        isSunday,
        isToday,
        dateIso: iso,
        hasData,
      });
    }
    return list;
  }, [currentYear, currentMonth, daysInMonth, datesData, dateFilterStart, dateFilterEnd]);

  // Aggregate all unique Service Groups and their Departments across the current month's data
  const { matrixRows, dailyTotals, grandTotalMonth, dailyOpTotals, dailyIpTotals, grandOpMonth, grandIpMonth } = useMemo(() => {
    // 1. Determine active configured groups & collapse lookup
    const activeConfiguredMap = new Map<string, string>(); // lowercase -> display name
    configuredGroups.filter(g => g.enabled).forEach(g => {
      activeConfiguredMap.set(g.name.trim().toLowerCase(), g.name.trim());
    });

    const collapseLookup = new Map<string, string>(); // lowercase source -> display target
    collapseRules.filter(r => r.enabled && Array.isArray(r.sourceGroups)).forEach(r => {
      const target = (r.displayName || "").trim();
      if (target) {
        r.sourceGroups.forEach(s => {
          if (s && s.trim()) {
            collapseLookup.set(s.trim().toLowerCase(), target);
          }
        });
      }
    });

    // Target service groups to show:
    // ONLY service groups added in Service Group settings should be displayed!
    const targetGroupMap = new Map<string, { serviceGroupName: string; departments: Set<string>; matchedRawNames: Set<string> }>();

    activeConfiguredMap.forEach((origName, lowerName) => {
      const targetName = collapseLookup.get(lowerName) || origName;
      const targetKey = targetName.toLowerCase();
      if (!targetGroupMap.has(targetKey)) {
        targetGroupMap.set(targetKey, {
          serviceGroupName: targetName,
          departments: new Set(),
          matchedRawNames: new Set([lowerName, targetKey]),
        });
      } else {
        targetGroupMap.get(targetKey)!.matchedRawNames.add(lowerName);
      }
    });

    const filterByConfig = activeConfiguredMap.size > 0;

    // Collect departments from datesData strictly for the allowed service groups
    Object.values(datesData).forEach((dayRecord) => {
      if (dayRecord.monthKey !== selectedMonthKey && dayRecord.year !== currentYear) return;
      dayRecord.serviceGroups?.forEach((sg) => {
        const rawLower = sg.serviceGroupName.trim().toLowerCase();
        
        if (filterByConfig) {
          let targetEntry: { serviceGroupName: string; departments: Set<string>; matchedRawNames: Set<string> } | undefined;
          
          for (const entry of targetGroupMap.values()) {
            if (entry.matchedRawNames.has(rawLower) || entry.serviceGroupName.toLowerCase() === rawLower) {
              targetEntry = entry;
              break;
            }
          }

          if (targetEntry) {
            sg.departments?.forEach((dept) => {
              if (dept.departmentName) targetEntry!.departments.add(dept.departmentName);
            });
          }
          // If not in targetGroupMap, IT IS NOT ADDED AND IGNORED!
        } else {
          // Fallback if no groups are configured yet
          if (!targetGroupMap.has(rawLower)) {
            targetGroupMap.set(rawLower, {
              serviceGroupName: sg.serviceGroupName,
              departments: new Set(),
              matchedRawNames: new Set([rawLower]),
            });
          }
          const entry = targetGroupMap.get(rawLower)!;
          sg.departments?.forEach((dept) => {
            if (dept.departmentName) entry.departments.add(dept.departmentName);
          });
        }
      });
    });

    // Sort service groups alphabetically
    const sortedGroups = Array.from(targetGroupMap.values()).sort((a, b) => a.serviceGroupName.localeCompare(b.serviceGroupName));

    // Daily totals array initialized to 0 for each visible day in daysHeader
    const dTotals = Array(daysHeader.length).fill(0);
    const dOpTotals = Array(daysHeader.length).fill(0);
    const dIpTotals = Array(daysHeader.length).fill(0);

    // Filter by search term
    const sTerm = searchTerm.trim().toLowerCase();

    // Filter helpers for selected service groups & departments
    const isSgAllowed = (groupName: string) => {
      if (selectedServiceGroups.includes("__NONE__")) return false;
      if (selectedServiceGroups.length === 0) return true;
      return selectedServiceGroups.includes(groupName);
    };

    const isDeptAllowed = (deptName: string) => {
      if (selectedDepartments.includes("__NONE__")) return false;
      if (selectedDepartments.length === 0) return true;
      return selectedDepartments.includes(deptName);
    };

    let rows: MatrixRow[] = [];

    if (groupBy === "serviceGroup") {
      // Default: Service Groups as headings, Departments as sub-rows
      rows = sortedGroups
        .filter((sg) => isSgAllowed(sg.serviceGroupName))
        .map((sg) => {
          const deptList = Array.from(sg.departments)
            .filter((d) => isDeptAllowed(d))
            .sort((a, b) => a.localeCompare(b));

          // Calculate values for each visible day in daysHeader
          const dayCounts: number[] = [];
          const opDayCounts: number[] = [];
          const ipDayCounts: number[] = [];
          const totalDayCounts: number[] = [];
          let rowSum = 0;
          let opRowSum = 0;
          let ipRowSum = 0;
          let totalRowSum = 0;
          let activeDaysCount = 0;
          let opActiveDays = 0;
          let ipActiveDays = 0;
          let totalActiveDays = 0;

          daysHeader.forEach((dayCol, colIdx) => {
            const iso = dayCol.dateIso;
            const dayRecord = datesData[iso];
            let opCount = 0;
            let ipCount = 0;
            let totalCount = 0;

            if (dayRecord && dayRecord.serviceGroups) {
              const matchingSgs = dayRecord.serviceGroups.filter((g) => {
                const gLower = g.serviceGroupName.trim().toLowerCase();
                return sg.matchedRawNames.has(gLower) || gLower === sg.serviceGroupName.toLowerCase();
              });

              matchingSgs.forEach((sgData) => {
                opCount += getMasterDayCount(sgData, "OP", uniqueBy, recordTypeFilter);
                ipCount += getMasterDayCount(sgData, "IP", uniqueBy, recordTypeFilter);
                totalCount += getMasterDayCount(sgData, "Both", uniqueBy, recordTypeFilter);
              });
            }

            const activeCount = patientType === "OP" ? opCount : patientType === "IP" ? ipCount : totalCount;

            dayCounts.push(activeCount);
            rowSum += activeCount;
            if (activeCount > 0) activeDaysCount++;

            opDayCounts.push(opCount);
            opRowSum += opCount;
            if (opCount > 0) opActiveDays++;

            ipDayCounts.push(ipCount);
            ipRowSum += ipCount;
            if (ipCount > 0) ipActiveDays++;

            totalDayCounts.push(totalCount);
            totalRowSum += totalCount;
            if (totalCount > 0) totalActiveDays++;

            // Add to daily totals
            dTotals[colIdx] += activeCount;
            dOpTotals[colIdx] += opCount;
            dIpTotals[colIdx] += ipCount;
          });

          // Departments breakdown (sub-rows)
          const deptRows: MatrixSubRow[] = deptList
            .map((deptName) => {
              const deptDayCounts: number[] = [];
              const opDeptDayCounts: number[] = [];
              const ipDeptDayCounts: number[] = [];
              const totalDeptDayCounts: number[] = [];
              let deptSum = 0;
              let deptOpSum = 0;
              let deptIpSum = 0;
              let deptTotalSum = 0;

              daysHeader.forEach((dayCol) => {
                const iso = dayCol.dateIso;
                const dayRecord = datesData[iso];
                let opCount = 0;
                let ipCount = 0;
                let totalCount = 0;

                if (dayRecord && dayRecord.serviceGroups) {
                  const matchingSgs = dayRecord.serviceGroups.filter((g) => {
                    const gLower = g.serviceGroupName.trim().toLowerCase();
                    return sg.matchedRawNames.has(gLower) || gLower === sg.serviceGroupName.toLowerCase();
                  });

                  matchingSgs.forEach((sgData) => {
                    const deptData = sgData?.departments?.find((dept) => dept.departmentName.toLowerCase() === deptName.toLowerCase());
                    if (deptData) {
                      opCount += getMasterDayCount(deptData, "OP", uniqueBy, recordTypeFilter);
                      ipCount += getMasterDayCount(deptData, "IP", uniqueBy, recordTypeFilter);
                      totalCount += getMasterDayCount(deptData, "Both", uniqueBy, recordTypeFilter);
                    }
                  });
                }

                const activeCount = patientType === "OP" ? opCount : patientType === "IP" ? ipCount : totalCount;

                deptDayCounts.push(activeCount);
                deptSum += activeCount;

                opDeptDayCounts.push(opCount);
                deptOpSum += opCount;

                ipDeptDayCounts.push(ipCount);
                deptIpSum += ipCount;

                totalDeptDayCounts.push(totalCount);
                deptTotalSum += totalCount;
              });

              return {
                name: deptName,
                departmentName: deptName,
                dayCounts: deptDayCounts,
                total: deptSum,
                clearBreakdown: {
                  op: { dayCounts: opDeptDayCounts, total: deptOpSum },
                  ip: { dayCounts: ipDeptDayCounts, total: deptIpSum },
                  total: { dayCounts: totalDeptDayCounts, total: deptTotalSum },
                },
              };
            })
            .filter((dept) => {
              if (!sTerm) return true;
              return dept.name.toLowerCase().includes(sTerm);
            });

          const matchesSearch = !sTerm || sg.serviceGroupName.toLowerCase().includes(sTerm) || deptRows.length > 0;

          return {
            id: sg.serviceGroupName,
            name: sg.serviceGroupName,
            serviceGroupName: sg.serviceGroupName,
            dayCounts,
            total: rowSum,
            avg: activeDaysCount > 0 ? (rowSum / activeDaysCount).toFixed(1) : "-",
            subRows: deptRows,
            departments: deptRows,
            matchesSearch,
            clearBreakdown: {
              op: {
                dayCounts: opDayCounts,
                total: opRowSum,
                avg: opActiveDays > 0 ? (opRowSum / opActiveDays).toFixed(1) : "-",
              },
              ip: {
                dayCounts: ipDayCounts,
                total: ipRowSum,
                avg: ipActiveDays > 0 ? (ipRowSum / ipActiveDays).toFixed(1) : "-",
              },
              total: {
                dayCounts: totalDayCounts,
                total: totalRowSum,
                avg: totalActiveDays > 0 ? (totalRowSum / totalActiveDays).toFixed(1) : "-",
              },
            },
          };
        })
        .filter((row) => row.matchesSearch);
    } else {
      // Requested Mode: Departments as headings, Service Groups as sub-rows
      const deptToServiceGroupsMap = new Map<string, Set<string>>();

      sortedGroups.forEach((sg) => {
        if (!isSgAllowed(sg.serviceGroupName)) return;
        sg.departments.forEach((deptName) => {
          if (!isDeptAllowed(deptName)) return;
          if (!deptToServiceGroupsMap.has(deptName)) {
            deptToServiceGroupsMap.set(deptName, new Set());
          }
          deptToServiceGroupsMap.get(deptName)!.add(sg.serviceGroupName);
        });
      });

      const sortedDepts = Array.from(deptToServiceGroupsMap.keys()).sort((a, b) => a.localeCompare(b));

      rows = sortedDepts
        .map((deptName) => {
          const contributingSgNames = Array.from(deptToServiceGroupsMap.get(deptName) || []).sort((a, b) => a.localeCompare(b));

          // Sub-rows: contributing service groups
          const sgSubRows: MatrixSubRow[] = contributingSgNames
            .map((sgName) => {
              const sgDayCounts: number[] = [];
              const opSgDayCounts: number[] = [];
              const ipSgDayCounts: number[] = [];
              const totalSgDayCounts: number[] = [];
              let sgSum = 0;
              let sgOpSum = 0;
              let sgIpSum = 0;
              let sgTotalSum = 0;
              const targetEntry = Array.from(targetGroupMap.values()).find((e) => e.serviceGroupName === sgName);

              daysHeader.forEach((dayCol) => {
                const iso = dayCol.dateIso;
                const dayRecord = datesData[iso];
                let opCount = 0;
                let ipCount = 0;
                let totalCount = 0;

                if (dayRecord && dayRecord.serviceGroups && targetEntry) {
                  const matchingSgs = dayRecord.serviceGroups.filter((g) => {
                    const gLower = g.serviceGroupName.trim().toLowerCase();
                    return targetEntry.matchedRawNames.has(gLower) || gLower === targetEntry.serviceGroupName.toLowerCase();
                  });

                  matchingSgs.forEach((sgData) => {
                    const dData = sgData.departments?.find((dept) => dept.departmentName.toLowerCase() === deptName.toLowerCase());
                    if (dData) {
                      opCount += getMasterDayCount(dData, "OP", uniqueBy, recordTypeFilter);
                      ipCount += getMasterDayCount(dData, "IP", uniqueBy, recordTypeFilter);
                      totalCount += getMasterDayCount(dData, "Both", uniqueBy, recordTypeFilter);
                    }
                  });
                }

                const activeCount = patientType === "OP" ? opCount : patientType === "IP" ? ipCount : totalCount;

                sgDayCounts.push(activeCount);
                sgSum += activeCount;

                opSgDayCounts.push(opCount);
                sgOpSum += opCount;

                ipSgDayCounts.push(ipCount);
                sgIpSum += ipCount;

                totalSgDayCounts.push(totalCount);
                sgTotalSum += totalCount;
              });

              return {
                name: sgName,
                departmentName: sgName,
                dayCounts: sgDayCounts,
                total: sgSum,
                clearBreakdown: {
                  op: { dayCounts: opSgDayCounts, total: sgOpSum },
                  ip: { dayCounts: ipSgDayCounts, total: sgIpSum },
                  total: { dayCounts: totalSgDayCounts, total: sgTotalSum },
                },
              };
            })
            .filter((sgSub) => {
              if (!sTerm) return true;
              return sgSub.name.toLowerCase().includes(sTerm);
            });

          // Department Parent Day Counts: sum across contributing service groups
          const dayCounts = Array(daysHeader.length).fill(0);
          const opDayCounts = Array(daysHeader.length).fill(0);
          const ipDayCounts = Array(daysHeader.length).fill(0);
          const totalDayCounts = Array(daysHeader.length).fill(0);

          daysHeader.forEach((dayCol, colIdx) => {
            let opSum = 0;
            let ipSum = 0;
            let totalSum = 0;
            const iso = dayCol.dateIso;
            const dayRecord = datesData[iso];

            contributingSgNames.forEach((sgName) => {
              const targetEntry = Array.from(targetGroupMap.values()).find((e) => e.serviceGroupName === sgName);
              if (dayRecord && dayRecord.serviceGroups && targetEntry) {
                const matchingSgs = dayRecord.serviceGroups.filter((g) => {
                  const gLower = g.serviceGroupName.trim().toLowerCase();
                  return targetEntry.matchedRawNames.has(gLower) || gLower === targetEntry.serviceGroupName.toLowerCase();
                });
                matchingSgs.forEach((sgData) => {
                  const dData = sgData.departments?.find((dept) => dept.departmentName.toLowerCase() === deptName.toLowerCase());
                  if (dData) {
                    opSum += getMasterDayCount(dData, "OP", uniqueBy, recordTypeFilter);
                    ipSum += getMasterDayCount(dData, "IP", uniqueBy, recordTypeFilter);
                    totalSum += getMasterDayCount(dData, "Both", uniqueBy, recordTypeFilter);
                  }
                });
              }
            });

            const activeDaySum = patientType === "OP" ? opSum : patientType === "IP" ? ipSum : totalSum;
            dayCounts[colIdx] = activeDaySum;
            opDayCounts[colIdx] = opSum;
            ipDayCounts[colIdx] = ipSum;
            totalDayCounts[colIdx] = totalSum;

            dTotals[colIdx] += activeDaySum;
            dOpTotals[colIdx] += opSum;
            dIpTotals[colIdx] += ipSum;
          });

          const rowSum = dayCounts.reduce((a, b) => a + b, 0);
          const opRowSum = opDayCounts.reduce((a, b) => a + b, 0);
          const ipRowSum = ipDayCounts.reduce((a, b) => a + b, 0);
          const totalRowSum = totalDayCounts.reduce((a, b) => a + b, 0);

          const activeDaysCount = dayCounts.filter((c) => c > 0).length;
          const opActiveDays = opDayCounts.filter((c) => c > 0).length;
          const ipActiveDays = ipDayCounts.filter((c) => c > 0).length;
          const totalActiveDays = totalDayCounts.filter((c) => c > 0).length;

          const matchesSearch = !sTerm || deptName.toLowerCase().includes(sTerm) || sgSubRows.length > 0;

          return {
            id: deptName,
            name: deptName,
            serviceGroupName: deptName,
            dayCounts,
            total: rowSum,
            avg: activeDaysCount > 0 ? (rowSum / activeDaysCount).toFixed(1) : "-",
            subRows: sgSubRows,
            departments: sgSubRows,
            matchesSearch,
            clearBreakdown: {
              op: {
                dayCounts: opDayCounts,
                total: opRowSum,
                avg: opActiveDays > 0 ? (opRowSum / opActiveDays).toFixed(1) : "-",
              },
              ip: {
                dayCounts: ipDayCounts,
                total: ipRowSum,
                avg: ipActiveDays > 0 ? (ipRowSum / ipActiveDays).toFixed(1) : "-",
              },
              total: {
                dayCounts: totalDayCounts,
                total: totalRowSum,
                avg: totalActiveDays > 0 ? (totalRowSum / totalActiveDays).toFixed(1) : "-",
              },
            },
          };
        })
        .filter((row) => row.matchesSearch);
    }

    // Compute month grand total
    const grandTotal = dTotals.reduce((sum, val) => sum + val, 0);
    const grandOp = dOpTotals.reduce((sum, val) => sum + val, 0);
    const grandIp = dIpTotals.reduce((sum, val) => sum + val, 0);

    return {
      matrixRows: rows,
      dailyTotals: dTotals,
      grandTotalMonth: grandTotal,
      dailyOpTotals: dOpTotals,
      dailyIpTotals: dIpTotals,
      grandOpMonth: grandOp,
      grandIpMonth: grandIp,
    };
  }, [datesData, selectedMonthKey, currentYear, daysHeader, uniqueBy, patientType, recordTypeFilter, groupBy, searchTerm, configuredGroups, collapseRules, selectedServiceGroups, selectedDepartments]);

  // Toggle expand for a row
  const toggleGroupExpand = (rowId: string) => {
    setExpandedGroups((prev) => ({
      ...prev,
      [rowId]: !prev[rowId],
    }));
  };

  // Check if all rows are currently expanded
  const allExpanded = useMemo(() => {
    if (matrixRows.length === 0) return false;
    return matrixRows.every((r) => expandedGroups[r.id]);
  }, [matrixRows, expandedGroups]);

  // Expand All / Collapse All
  const handleToggleExpandAll = () => {
    const nextState = !allExpanded;
    const newState: Record<string, boolean> = {};
    matrixRows.forEach((r) => {
      newState[r.id] = nextState;
    });
    setExpandedGroups(newState);
  };

  // Direct File Upload on Masters Page
  const handleDirectFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    const file = e.target.files[0];
    processUploadFile(file);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const processUploadFile = async (file: File) => {
    setIsUploading(true);
    try {
      const isHtml = file.name.endsWith(".html") || file.name.endsWith(".htm") || file.name.endsWith(".txt") || file.type.includes("html");
      const reader = new FileReader();

      reader.onload = async (evt) => {
        try {
          let rows: DiagnosticRow[] = [];
          if (isHtml) {
            const text = evt.target?.result as string;
            const parsed = parseDiagnosticHtml(text);
            rows = parsed.rows;
          } else {
            const buffer = evt.target?.result as ArrayBuffer;
            const textCheck = new TextDecoder("utf-8").decode(new Uint8Array(buffer.slice(0, 500)));
            if (textCheck.includes("<table") || textCheck.includes("<html") || textCheck.includes("<tr")) {
              const fullText = new TextDecoder("utf-8").decode(new Uint8Array(buffer));
              const parsed = parseDiagnosticHtml(fullText);
              rows = parsed.rows;
            } else {
              const parsed = parseDiagnosticWorkbook(buffer);
              rows = parsed.rows;
            }
          }

          if (rows.length === 0) {
            showNotification("error", "No diagnostic rows found in the uploaded file.");
            setIsUploading(false);
            return;
          }

          // Save to Master API
          const res = await fetch("/api/masters/patient-count", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ rows, fileName: file.name }),
          });

          if (res.ok) {
            const data = await res.json();
            showNotification("success", data.message || `Saved ${rows.length} records to Master.`);
            // Trigger cross-page sync notifications so Day Count and Raw Data tabs refresh immediately
            try {
              localStorage.setItem("metrics_patient_count_last_sync", Date.now().toString());
              window.dispatchEvent(new Event("patient-count-data-updated"));
            } catch {}
            // Refresh data
            fetchMasterData(selectedMonthKey);
          } else {
            const err = await res.json();
            showNotification("error", err.error || "Failed to save file records to Masters.");
          }
        } catch (err: unknown) {
          console.error(err);
          const msg = err instanceof Error ? err.message : "Failed to parse and save file.";
          showNotification("error", msg);
        } finally {
          setIsUploading(false);
        }
      };

      if (isHtml) {
        reader.readAsText(file);
      } else {
        reader.readAsArrayBuffer(file);
      }
    } catch (err: unknown) {
      console.error(err);
      showNotification("error", "Error reading file.");
      setIsUploading(false);
    }
  };

  // Export to Excel Matrix (Columns 1, 2, 3.. 31 + Totals)
  const handleExportExcel = () => {
    if (matrixRows.length === 0) {
      showNotification("error", "No data available to export.");
      return;
    }

    let header: string[] = [];
    if (patientType === "Clear") {
      header = [groupBy === "department" ? "Department / Service Group" : "Service Group / Department"];
      daysHeader.forEach((d) => {
        header.push(`Day ${d.day} OP`);
        header.push(`Day ${d.day} IP`);
        header.push(`Day ${d.day} Total`);
      });
      header.push("Total OP");
      header.push("Total IP");
      header.push("Total");
      header.push("Daily Avg");
    } else {
      header = [groupBy === "department" ? "Department / Service Group" : "Service Group / Department"];
      daysHeader.forEach((d) => {
        header.push(String(d.day));
      });
      header.push("Total");
      header.push("Daily Avg");
    }

    const sheetData: (string | number)[][] = [
      [`Hospital Diagnostic Patient Count Master - ${monthDisplayTitle}`],
      [`Metric: Unique by ${uniqueBy === "bill" ? "Bill No" : "UMR No"} | Type: ${patientType} | Bill Type: ${recordTypeFilter === "all" ? "Both (Rural & Urban)" : recordTypeFilter} | Grouped By: ${groupBy === "department" ? "Department" : "Service Group"}`],
      [],
      header,
    ];

    if (patientType === "Clear") {
      matrixRows.forEach((row) => {
        const b = row.clearBreakdown;
        const rowData: (string | number)[] = [row.name];
        daysHeader.forEach((_, colIdx) => {
          const op = b?.op.dayCounts[colIdx] || 0;
          const ip = b?.ip.dayCounts[colIdx] || 0;
          const tot = b?.total.dayCounts[colIdx] || 0;
          rowData.push(op > 0 ? op : "-");
          rowData.push(ip > 0 ? ip : "-");
          rowData.push(tot > 0 ? tot : "-");
        });
        rowData.push(b?.op.total || 0);
        rowData.push(b?.ip.total || 0);
        rowData.push(b?.total.total || 0);
        rowData.push(b?.total.avg || "-");
        sheetData.push(rowData);

        // Include sub-rows breakdown if present
        if (row.subRows.length > 0) {
          row.subRows.forEach((sub) => {
            const sb = sub.clearBreakdown;
            const subData: (string | number)[] = [`    ${sub.name}`];
            daysHeader.forEach((_, colIdx) => {
              const op = sb?.op.dayCounts[colIdx] || 0;
              const ip = sb?.ip.dayCounts[colIdx] || 0;
              const tot = sb?.total.dayCounts[colIdx] || 0;
              subData.push(op > 0 ? op : "-");
              subData.push(ip > 0 ? ip : "-");
              subData.push(tot > 0 ? tot : "-");
            });
            subData.push(sb?.op.total || 0);
            subData.push(sb?.ip.total || 0);
            subData.push(sb?.total.total || 0);
            subData.push("-");
            sheetData.push(subData);
          });
        }
      });

      sheetData.push([]);
      // Footer Totals: OP, IP & Total for each day
      const opIpTotRow: (string | number)[] = ["TOTAL PATIENTS"];
      daysHeader.forEach((_, colIdx) => {
        const op = dailyOpTotals[colIdx] || 0;
        const ip = dailyIpTotals[colIdx] || 0;
        const tot = dailyTotals[colIdx] || 0;
        opIpTotRow.push(op > 0 ? op : "-");
        opIpTotRow.push(ip > 0 ? ip : "-");
        opIpTotRow.push(tot > 0 ? tot : "-");
      });
      opIpTotRow.push(grandOpMonth);
      opIpTotRow.push(grandIpMonth);
      opIpTotRow.push(grandTotalMonth);
      opIpTotRow.push("-");
      sheetData.push(opIpTotRow);
    } else {
      matrixRows.forEach((row) => {
        const rowData: (string | number)[] = [row.name];
        row.dayCounts.forEach((c) => rowData.push(c > 0 ? c : "-"));
        rowData.push(row.total);
        rowData.push(row.avg);
        sheetData.push(rowData);

        // Include sub-rows breakdown if present
        if (row.subRows.length > 0) {
          row.subRows.forEach((sub) => {
            const subData: (string | number)[] = [`    ${sub.name}`];
            sub.dayCounts.forEach((c) => subData.push(c > 0 ? c : "-"));
            subData.push(sub.total);
            subData.push("-");
            sheetData.push(subData);
          });
        }
      });

      // Total row
      const totalRow: (string | number)[] = [`TOTAL PATIENTS (${patientType})`];
      dailyTotals.forEach((t) => totalRow.push(t > 0 ? t : "-"));
      totalRow.push(grandTotalMonth);
      totalRow.push("-");
      sheetData.push([]);
      sheetData.push(totalRow);
    }

    const activeDataDates = daysHeader.filter((d) => d.hasData).map((d) => d.dateIso);
    const reportFileBase = buildMasterReportFileBaseName({
      sheetName: patientType === "Both" ? "Patient Count Master Sheet" : `Patient Count Master Sheet (${patientType})`,
      dateFilterStart,
      dateFilterEnd,
      activeDataDates,
      monthDisplayTitle,
    });

    const ws = XLSX.utils.aoa_to_sheet(sheetData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Patient Count Master");
    XLSX.writeFile(wb, `${reportFileBase}.xlsx`);
  };

  // Toggle selection for a single date column
  const toggleDateSelection = (iso: string) => {
    setSelectedDates((prev) =>
      prev.includes(iso) ? prev.filter((d) => d !== iso) : [...prev, iso]
    );
  };

  // Dates in the current view that have saved data
  const datesWithDataInMonth = useMemo(() => {
    return daysHeader.filter((d) => d.hasData).map((d) => d.dateIso);
  }, [daysHeader]);

  const areAllDataDatesSelected = useMemo(() => {
    return (
      datesWithDataInMonth.length > 0 &&
      datesWithDataInMonth.every((iso) => selectedDates.includes(iso))
    );
  }, [datesWithDataInMonth, selectedDates]);

  const handleToggleSelectAll = () => {
    if (areAllDataDatesSelected) {
      setSelectedDates([]);
    } else {
      setSelectedDates(datesWithDataInMonth);
    }
  };

  // Delete selected date columns or entire month data
  const handleDeleteData = async () => {
    if (selectedDates.length > 0) {
      const dateListStr = selectedDates
        .map((iso) => {
          const parts = iso.split("-");
          const d = parseInt(parts[2], 10);
          const m = parseInt(parts[1], 10);
          return `${d}-${MONTH_NAMES[m - 1]}`;
        })
        .join(", ");

      const confirmMsg = `Are you sure you want to delete data for the ${selectedDates.length} selected date(s):\n${dateListStr}?\n\nThis will delete these records from Master, Day Count, and Raw Data pages. All other dates will remain safe.`;
      if (!window.confirm(confirmMsg)) return;

      setIsLoading(true);
      try {
        const res = await fetch("/api/masters/patient-count", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "delete_dates", dates: selectedDates }),
        });
        if (res.ok) {
          const data = await res.json();
          showNotification("success", data.message || `Deleted data for ${selectedDates.length} date(s).`);
          setSelectedDates([]);
          // Notify other tabs and pages (Day Count and Raw Data)
          try {
            localStorage.setItem("metrics_patient_count_last_sync", Date.now().toString());
            window.dispatchEvent(new Event("patient-count-data-updated"));
          } catch {}
          fetchMasterData(selectedMonthKey);
        } else {
          const err = await res.json();
          showNotification("error", err.error || "Failed to delete selected dates.");
        }
      } catch {
        showNotification("error", "Network error deleting selected dates.");
      } finally {
        setIsLoading(false);
      }
    } else {
      const choice = window.confirm(
        `No date columns are checked.\n\nTo delete specific days, check the box on top of the date columns.\n\nDo you want to delete ALL saved data for ${monthDisplayTitle}?`
      );
      if (!choice) return;

      setIsLoading(true);
      try {
        const res = await fetch("/api/masters/patient-count", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "delete_month", month: selectedMonthKey }),
        });
        if (res.ok) {
          showNotification("success", `Data for ${monthDisplayTitle} deleted successfully.`);
          setSelectedDates([]);
          try {
            localStorage.setItem("metrics_patient_count_last_sync", Date.now().toString());
            window.dispatchEvent(new Event("patient-count-data-updated"));
          } catch {}
          fetchMasterData(selectedMonthKey);
        } else {
          showNotification("error", "Failed to delete month data.");
        }
      } catch {
        showNotification("error", "Network error deleting month data.");
      } finally {
        setIsLoading(false);
      }
    }
  };

  return (
    <div className="flex flex-col h-full flex-1 min-h-0 max-h-full max-w-full mx-auto w-full p-2 sm:p-2.5 overflow-hidden master-page-root print:p-0 print:h-auto print:overflow-visible">

      {/* PRINT-SPECIFIC CSS RULES FOR PROFESSIONAL REPORT LAYOUT */}
      <style>{`
        @media print {
          @page {
            size: landscape;
            margin: 6mm 4mm;
          }
          body {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            background-color: white !important;
            color: #000000 !important;
          }
          ::-webkit-scrollbar {
            display: none !important;
          }
          .print\:hidden,
          button.print\:hidden,
          input {
            display: none !important;
          }
          /* Reset container sizing for full page flow without clipping */
          html, body, #__next, div, main {
            overflow: visible !important;
            height: auto !important;
            max-height: none !important;
          }
          .master-page-root {
            padding: 0 !important;
            height: auto !important;
            max-height: none !important;
            overflow: visible !important;
            display: block !important;
            max-width: 100% !important;
            width: 100% !important;
          }
          .master-grid-box {
            border: none !important;
            box-shadow: none !important;
            border-radius: 0 !important;
            overflow: visible !important;
            height: auto !important;
            max-height: none !important;
          }
          .master-table-scroll {
            overflow: visible !important;
            height: auto !important;
            max-height: none !important;
          }
          .master-main-table {
            width: 100% !important;
            border-collapse: collapse !important;
            font-size: 7px !important;
            table-layout: auto !important;
          }
          .master-main-table th,
          .master-main-table td {
            position: static !important;
            box-shadow: none !important;
            border: 0.5pt solid #475569 !important;
            padding: 1px 2px !important;
            white-space: nowrap !important;
            color: #000000 !important;
            background-color: #ffffff !important;
          }
          /* Ensure Side Headings (First Column) are always fully visible on print */
          .master-main-table th:first-child,
          .master-main-table td:first-child {
            position: static !important;
            width: 160px !important;
            min-width: 140px !important;
            max-width: 220px !important;
            white-space: normal !important;
            word-break: break-word !important;
            text-align: left !important;
            padding-left: 4px !important;
            padding-right: 4px !important;
            display: table-cell !important;
            visibility: visible !important;
            opacity: 1 !important;
            background-color: #ffffff !important;
          }
          .side-heading-text {
            display: inline-block !important;
            white-space: normal !important;
            word-break: break-word !important;
            visibility: visible !important;
            opacity: 1 !important;
          }
          .master-main-table thead {
            display: table-header-group !important;
          }
          .master-main-table thead th {
            background-color: #f1f5f9 !important;
            color: #000000 !important;
            font-weight: 800 !important;
            border: 0.5pt solid #334155 !important;
          }
          .master-main-table tfoot {
            display: table-footer-group !important;
          }
          .master-main-table tfoot td {
            background-color: #f8fafc !important;
            color: #000000 !important;
            font-weight: 800 !important;
            border: 0.5pt solid #334155 !important;
          }
          .master-main-table tr {
            page-break-inside: avoid !important;
          }
          /* Font colors applied ONLY to the font, NO background colors on cells */
          .dept-font-color {
            color: #3730a3 !important;
            font-weight: 800 !important;
          }
          .sg-font-color {
            color: #047857 !important;
            font-weight: 800 !important;
          }
        }
      `}</style>

      {/* Hidden File Input for Direct Upload */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleDirectFileUpload}
        accept=".html,.htm,.xls,.xlsx,.csv,.txt"
        className="hidden"
      />

      {/* FIXED PAGE HEADER 1: Title, Month Selector & Actions */}
      <div className="shrink-0 pb-1.5 z-20 print:hidden">
        <div className="bg-white rounded-lg border border-slate-200 shadow-xs px-2.5 py-1.5">
          <div className="flex items-center justify-between gap-1.5 flex-nowrap overflow-x-auto overflow-y-hidden">

            {/* Left: Title & Actions */}
            <div className="flex items-center gap-1.5 shrink-0">
              <div className="h-6 w-6 rounded-md bg-emerald-600/10 border border-emerald-600/20 flex items-center justify-center text-emerald-600 shrink-0" title="Patient Count Master">
                <SlidersHorizontal className="h-3 w-3" />
              </div>

              {/* Date Range Filter */}
              <DateRangeFilter
                onFilterChange={handleDateRangeFilterChange}
                initialRange={masterDateRangeValue}
                align="start"
                buttonClassName="flex items-center justify-between gap-1 px-2 py-0.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md text-[8.5px] font-bold text-slate-700 transition-colors shadow-2xs shrink-0"
              />

              {/* Patient Type Quick Toggle: Both / OP / IP / Clear */}
              <div className="flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200 shrink-0 text-[8.5px] font-bold">
                <button
                  type="button"
                  onClick={() => setPatientType("Both")}
                  className={`px-1.5 py-0.5 rounded transition-all ${
                    patientType === "Both" || (patientType as string) === "Total"
                      ? "bg-white text-emerald-800 shadow-2xs font-black"
                      : "text-slate-600 hover:text-slate-900 font-semibold"
                  }`}
                  title="Show combined counts (Both OP & IP)"
                >
                  Both
                </button>
                <button
                  type="button"
                  onClick={() => setPatientType("OP")}
                  className={`px-1.5 py-0.5 rounded transition-all ${
                    patientType === "OP"
                      ? "bg-white text-emerald-800 shadow-2xs font-black"
                      : "text-slate-600 hover:text-slate-900 font-semibold"
                  }`}
                  title="Show OP counts only"
                >
                  OP
                </button>
                <button
                  type="button"
                  onClick={() => setPatientType("IP")}
                  className={`px-1.5 py-0.5 rounded transition-all ${
                    patientType === "IP"
                      ? "bg-white text-emerald-800 shadow-2xs font-black"
                      : "text-slate-600 hover:text-slate-900 font-semibold"
                  }`}
                  title="Show IP counts only"
                >
                  IP
                </button>
                <button
                  type="button"
                  onClick={() => setPatientType("Clear")}
                  className={`px-1.5 py-0.5 rounded transition-all ${
                    patientType === "Clear"
                      ? "bg-white text-emerald-800 shadow-2xs font-black"
                      : "text-slate-600 hover:text-slate-900 font-semibold"
                  }`}
                  title="Show detailed OP, IP, and Total report"
                >
                  Clear
                </button>
              </div>

              {/* Group By Toggle: Service Group vs Department */}
              <div className="flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200 shrink-0 text-[8.5px] font-bold">
                <button
                  type="button"
                  onClick={() => setGroupBy("serviceGroup")}
                  className={`px-1.5 py-0.5 rounded transition-all ${
                    groupBy === "serviceGroup"
                      ? "bg-white text-emerald-800 shadow-2xs font-black"
                      : "text-slate-600 hover:text-slate-900 font-semibold"
                  }`}
                  title="Group by Service Group (Service Group as heading, Departments as list)"
                >
                  Service Groups
                </button>
                <button
                  type="button"
                  onClick={() => setGroupBy("department")}
                  className={`px-1.5 py-0.5 rounded transition-all ${
                    groupBy === "department"
                      ? "bg-white text-emerald-800 shadow-2xs font-black"
                      : "text-slate-600 hover:text-slate-900 font-semibold"
                  }`}
                  title="Group by Department (Department as heading, Service Groups as list)"
                >
                  Departments
                </button>
              </div>

              {/* Expand / Collapse All Sub-Rows */}
              <button
                type="button"
                onClick={handleToggleExpandAll}
                className="flex items-center gap-0.5 px-1.5 py-0.5 bg-white border border-slate-300 hover:border-slate-400 text-slate-700 rounded-md text-[8.5px] font-bold shadow-2xs transition-colors shrink-0"
                title={allExpanded ? "Collapse all sub-rows" : "Expand all sub-rows"}
              >
                <ChevronDown className={`h-2.5 w-2.5 text-slate-500 transition-transform ${allExpanded ? "rotate-180" : ""}`} />
                <span>{allExpanded ? "Collapse" : "Expand"}</span>
              </button>

              {/* Sheet Filters Modal Button */}
              <button
                type="button"
                onClick={openFilterModal}
                className="flex items-center gap-1 px-2 py-0.5 bg-white border border-slate-300 hover:border-slate-400 text-slate-700 rounded-md text-[8.5px] font-bold shadow-2xs transition-colors shrink-0"
                title="Open comprehensive filters (Service Groups, Departments, Date Range, Category)"
              >
                <Filter className="h-3 w-3 text-slate-500" />
                <span>Filters</span>
                {activeFiltersCount > 0 && (
                  <span className="ml-0.5 px-1 py-0 rounded-full bg-emerald-600 text-white text-[7.5px] font-black">
                    {activeFiltersCount}
                  </span>
                )}
              </button>
            </div>

            {/* Right: Search, Upload, Export, Print, Refresh */}
            <div className="flex items-center gap-1 shrink-0">

              {/* Search Box */}
              <div className="flex items-center gap-1 bg-slate-100 rounded-md px-1.5 py-0.5 border border-slate-200 w-28 sm:w-36 shrink-0">
                <Search className="h-3 w-3 text-slate-400 shrink-0" />
                <input
                  type="text"
                  placeholder="Search service..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="bg-transparent border-none outline-none text-[9.5px] w-full text-slate-700 placeholder-slate-400 font-medium"
                />
              </div>

              {/* Upload Report Button (Icon Only) */}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading}
                className="p-1 text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md transition-colors shrink-0 disabled:opacity-50"
                title={isUploading ? "Uploading report..." : "Upload diagnostic report (.xls, .xlsx, .html)"}
                aria-label="Upload Report"
              >
                <Upload className={`h-3.5 w-3.5 ${isUploading ? "animate-spin text-emerald-600" : ""}`} />
              </button>

              {/* Export to Excel Button */}
              <button
                type="button"
                onClick={handleExportExcel}
                className="p-1 text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md transition-colors shrink-0"
                title="Export Master Sheet (1-31 Days) to Excel"
              >
                <Download className="h-3.5 w-3.5" />
              </button>

              {/* Print Button */}
              <button
                type="button"
                onClick={() => {
                  const activeDataDates = daysHeader.filter((d) => d.hasData).map((d) => d.dateIso);
                  const reportTitle = buildMasterReportFileBaseName({
                    sheetName: patientType === "Both" ? "Patient Count Master Sheet" : `Patient Count Master Sheet (${patientType})`,
                    dateFilterStart,
                    dateFilterEnd,
                    activeDataDates,
                    monthDisplayTitle,
                  });
                  printWithReportTitle(reportTitle);
                }}
                className="p-1 text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md transition-colors shrink-0"
                title="Print Master Table"
              >
                <Printer className="h-3.5 w-3.5" />
              </button>

              {/* Refresh Button */}
              <button
                type="button"
                onClick={() => fetchMasterData(selectedMonthKey)}
                disabled={isLoading}
                className="p-1 text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md transition-colors shrink-0"
                title="Refresh master data"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin text-emerald-600" : ""}`} />
              </button>

              {/* Delete / Clear Action with Selected Dates */}
              {selectedDates.length > 0 ? (
                <div className="flex items-center gap-1 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded-md text-[9px] text-rose-800 font-bold shrink-0 animate-in fade-in duration-150">
                  <span>{selectedDates.length} {selectedDates.length === 1 ? "day" : "days"} selected</span>
                  <button
                    type="button"
                    onClick={handleDeleteData}
                    disabled={isLoading}
                    className="flex items-center gap-1 px-1.5 py-0.5 bg-rose-600 hover:bg-rose-700 text-white rounded text-[8.5px] font-bold transition-colors shadow-2xs"
                    title={`Delete only the ${selectedDates.length} selected date column(s)`}
                  >
                    <Trash2 className="h-2.5 w-2.5" />
                    <span>Delete</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedDates([])}
                    className="px-1 py-0.5 text-slate-500 hover:text-slate-800 text-[8.5px] font-semibold hover:bg-rose-100/50 rounded"
                    title="Cancel selection"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleDeleteData}
                  disabled={isLoading}
                  className="p-1 text-slate-400 hover:text-rose-600 rounded-md hover:bg-rose-50 transition-colors shrink-0"
                  title={`Check date checkboxes in table header to delete specific days, or click to clear ${monthDisplayTitle}`}
                  aria-label="Delete Data"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

          </div>
        </div>
      </div>

      {/* NOTIFICATION TOAST */}
      {notification && (
        <div className={`shrink-0 mb-1 px-3 py-1.5 rounded-md text-[10px] font-semibold flex items-center justify-between border shadow-xs animate-in fade-in duration-150 ${notification.type === "success"
          ? "bg-emerald-50 border-emerald-200 text-emerald-800"
          : "bg-rose-50 border-rose-200 text-rose-800"
          }`}>
          <div className="flex items-center gap-1.5">
            {notification.type === "success" ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <AlertCircle className="h-3.5 w-3.5 text-rose-600" />}
            <span>{notification.message}</span>
          </div>
          <button type="button" onClick={() => setNotification(null)} className="text-slate-400 hover:text-slate-600">×</button>
        </div>
      )}

      {/* ========================================================= */}
      {/* PRINT-ONLY OFFICIAL HOSPITAL REPORT HEADER */}
      {/* ========================================================= */}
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
                {orgSettings?.orgName || "General Hospital"}
              </h1>
            </div>
          </div>
        </div>

        {/* Clean Report Name & Information Row (No Boxes) */}
        <div className="mt-2 pt-1 border-t border-slate-300 flex items-baseline justify-between">
          <div>
            <h2 className="text-sm font-black uppercase tracking-wide text-black">
              {patientType === "OP"
                ? "PATIENT COUNT REPORT - OP"
                : patientType === "IP"
                ? "PATIENT COUNT REPORT - IP"
                : patientType === "Clear"
                ? "PATIENT COUNT REPORT - OP, IP & TOTAL"
                : "PATIENT COUNT REPORT - OP & IP"}
              <span className="text-slate-700 font-bold ml-2 text-[10px]">
                ({dateFilterStart && dateFilterEnd
                  ? `${dateFilterStart} to ${dateFilterEnd}`
                  : monthDisplayTitle})
              </span>
            </h2>
          </div>
          <div className="flex items-center gap-3 text-[9px] text-black font-semibold">
            <span>
              {groupBy === "department" ? "Departments" : "Service Groups"}: <strong className="text-black">{matrixRows.length}</strong>
            </span>
            <span>
              Generated: <strong className="text-black">{new Date().toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true })}</strong>
            </span>
            <span>
              Total Patients: <strong className="text-black">{grandTotalMonth.toLocaleString()}</strong>
            </span>
            {recordTypeFilter !== "all" && (
              <span className="uppercase text-[8px] bg-slate-100 px-1 py-0.5 rounded border border-slate-300">
                {recordTypeFilter}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* MASTER DATA GRID CONTAINER */}
      <div className="flex-1 overflow-hidden min-h-0 bg-white rounded-lg border border-slate-200 shadow-xs flex flex-col master-grid-box print:border-none print:shadow-none">

        {matrixRows.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
            <div className="h-12 w-12 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600 mb-3 shadow-xs">
              <Calendar className="h-6 w-6" />
            </div>
            <h3 className="text-sm font-bold text-slate-800 mb-1">
              No Patient Count Data Saved for {monthDisplayTitle}
            </h3>
            <p className="text-[11px] text-slate-500 max-w-md mb-4 leading-relaxed">
              Upload a diagnostic report here or go to the Patient Count page and click &quot;Save to Masters&quot; to divide and populate dates 1 to 31.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md text-[10px] font-bold shadow-xs transition-colors"
              >
                <Upload className="h-3 w-3" />
                <span>Upload Report to Master</span>
              </button>
              <Link
                href="/metrics/patient-count/day-count"
                className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-md text-[10px] font-bold shadow-xs transition-colors"
              >
                <ExternalLink className="h-3 w-3 text-slate-500" />
                <span>Open Day Count Module</span>
              </Link>
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-auto relative master-table-scroll">
            <table className="w-full text-left border-collapse text-[9.5px] master-main-table">

              {/* THEAD: Fixed Header with Day Columns 1..31 */}
              <thead className="sticky top-0 z-30 bg-slate-900 text-white shadow-xs select-none">
                {patientType === "Clear" ? (
                  <>
                    {/* Header Row 1: Top headings with days spanning OP and IP */}
                    <tr className="border-b border-slate-800">
                      {/* Service Group & Department (Sticky Left - Serial No column removed) */}
                      <th
                        rowSpan={2}
                        className="sticky left-0 z-40 bg-slate-900 px-2 py-1 text-[9px] font-bold uppercase tracking-wider border-r border-slate-800 shadow-[2px_0_4px_rgba(0,0,0,0.15)] w-[200px] sm:w-[240px] min-w-[200px] sm:min-w-[240px] max-w-[200px] sm:max-w-[240px]"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className={`truncate font-bold ${groupBy === "department" ? "text-indigo-300 dept-font-color" : "text-emerald-300 sg-font-color"}`}>
                            {groupBy === "department" ? "Department Name" : "Service Group Name"}
                          </span>
                          {datesWithDataInMonth.length > 0 && (
                            <button
                              type="button"
                              onClick={handleToggleSelectAll}
                              className={`text-[7.5px] font-bold px-1 py-0.5 rounded transition-colors shrink-0 print:hidden ${
                                areAllDataDatesSelected
                                  ? "bg-slate-700 text-white hover:bg-slate-600"
                                  : "bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white"
                              }`}
                              title={areAllDataDatesSelected ? "Deselect all date columns" : "Select all date columns with data to delete"}
                            >
                              {areAllDataDatesSelected ? "Deselect All" : "Select All"}
                            </button>
                          )}
                        </div>
                      </th>

                      {/* Day Columns 1..daysInMonth (Each spanning 3 columns: OP, IP, Total) */}
                      {daysHeader.map((d) => {
                        const isSelected = selectedDates.includes(d.dateIso);
                        return (
                          <th
                            key={d.day}
                            colSpan={3}
                            className={`px-0.5 py-0.5 text-center font-bold border-r border-slate-800 transition-colors select-none ${
                              d.isSunday
                                ? "bg-slate-950 text-rose-300 font-extrabold"
                                : d.isToday
                                ? "bg-emerald-950 text-emerald-300 ring-1 ring-emerald-500 inset-0"
                                : "text-slate-200"
                            }`}
                            title={`${d.day}-${MONTH_NAMES[currentMonth - 1]}-${currentYear} (${d.weekday}) ${
                              d.hasData ? "• Data Available" : ""
                            }`}
                          >
                            <div className="flex flex-col items-center leading-none gap-0.5">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => toggleDateSelection(d.dateIso)}
                                disabled={!d.hasData}
                                className="h-2.5 w-2.5 rounded border-slate-600 bg-slate-800 text-blue-600 focus:ring-0 cursor-pointer accent-blue-600 disabled:opacity-20 disabled:cursor-not-allowed print:hidden"
                                title={
                                  d.hasData
                                    ? isSelected
                                      ? `Day ${d.day} selected for deletion`
                                      : `Select Day ${d.day} to delete`
                                    : `No data on Day ${d.day}`
                                }
                              />
                              <span
                                className={`text-[7px] uppercase tracking-tighter ${
                                  d.isSunday ? "text-rose-400 font-bold" : "text-slate-400"
                                }`}
                              >
                                {d.weekday}
                              </span>
                              <div className="flex items-center justify-center">
                                <span className="text-[9px]">{d.day}</span>
                              </div>
                            </div>
                          </th>
                        );
                      })}

                      {/* Month Total (colSpan 3: OP, IP, Total) */}
                      <th
                        colSpan={3}
                        className="sticky right-[36px] z-40 bg-slate-900 px-2 py-1 text-[9px] font-extrabold text-white uppercase tracking-wider text-center border-l border-slate-800 shadow-[-2px_0_4px_rgba(0,0,0,0.15)]"
                      >
                        Total
                      </th>

                      {/* Daily Average (Sticky Right) */}
                      <th
                        rowSpan={2}
                        className="sticky right-0 z-40 bg-slate-900 px-1 py-1.5 text-[8px] font-bold text-slate-300 uppercase tracking-wider text-right min-w-[36px] max-w-[36px] border-l border-slate-800 shadow-[-2px_0_4px_rgba(0,0,0,0.15)]"
                      >
                        Avg
                      </th>
                    </tr>

                    {/* Header Row 2: OP / IP / Total sub-column headers */}
                    <tr className="border-b border-slate-800 text-[8px]">
                      {daysHeader.map((d) => (
                        <React.Fragment key={d.day}>
                          <th className="px-0.5 py-0.5 text-center font-bold text-slate-200 bg-slate-950 border-r border-slate-800 min-w-[26px] max-w-[32px]">
                            OP
                          </th>
                          <th className="px-0.5 py-0.5 text-center font-bold text-slate-200 bg-slate-950 border-r border-slate-800 min-w-[26px] max-w-[32px]">
                            IP
                          </th>
                          <th className="px-0.5 py-0.5 text-center font-black text-white bg-slate-950 border-r border-slate-700 min-w-[28px] max-w-[36px]">
                            Tot
                          </th>
                        </React.Fragment>
                      ))}

                      {/* Sub-headers for Month Total */}
                      <th className="sticky right-[120px] z-40 px-1 py-0.5 text-center font-bold text-slate-200 bg-slate-950 border-l border-r border-slate-800 min-w-[42px] max-w-[42px] shadow-[-2px_0_4px_rgba(0,0,0,0.1)]">
                        OP
                      </th>
                      <th className="sticky right-[78px] z-40 px-1 py-0.5 text-center font-bold text-slate-200 bg-slate-950 border-r border-slate-800 min-w-[42px] max-w-[42px]">
                        IP
                      </th>
                      <th className="sticky right-[36px] z-40 px-1 py-0.5 text-center font-black text-white bg-slate-950 border-r border-slate-800 min-w-[42px] max-w-[42px]">
                        Total
                      </th>
                    </tr>
                  </>
                ) : (
                  <tr className="border-b border-slate-800">
                    {/* Service Group & Department (Sticky Left - Serial No column removed) */}
                    <th
                      className="sticky left-0 z-40 bg-slate-900 px-2 py-1.5 text-[9px] font-bold uppercase tracking-wider border-r border-slate-800 shadow-[2px_0_4px_rgba(0,0,0,0.15)] w-[200px] sm:w-[240px] min-w-[200px] sm:min-w-[240px] max-w-[200px] sm:max-w-[240px]"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className={`truncate font-bold ${groupBy === "department" ? "text-indigo-300 dept-font-color" : "text-emerald-300 sg-font-color"}`}>
                          {groupBy === "department" ? "Department Name" : "Service Group Name"}
                        </span>
                        {datesWithDataInMonth.length > 0 && (
                          <button
                            type="button"
                            onClick={handleToggleSelectAll}
                            className={`text-[7.5px] font-bold px-1 py-0.5 rounded transition-colors shrink-0 print:hidden ${
                              areAllDataDatesSelected
                                ? "bg-slate-700 text-white hover:bg-slate-600"
                                : "bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white"
                            }`}
                            title={areAllDataDatesSelected ? "Deselect all date columns" : "Select all date columns with data to delete"}
                          >
                            {areAllDataDatesSelected ? "Deselect All" : "Select All"}
                          </button>
                        )}
                      </div>
                    </th>

                    {/* Day Columns 1, 2, 3, 4, ... up to daysInMonth */}
                    {daysHeader.map((d) => {
                      const isSelected = selectedDates.includes(d.dateIso);
                      return (
                        <th
                          key={d.day}
                          className={`px-0.5 py-1 text-center font-bold min-w-[30px] max-w-[36px] border-r border-slate-800 transition-colors select-none ${
                            d.isSunday
                              ? "bg-slate-950 text-rose-300 font-extrabold"
                              : d.isToday
                              ? "bg-emerald-950 text-emerald-300 ring-1 ring-emerald-500 inset-0"
                              : "text-slate-200"
                          }`}
                          title={`${d.day}-${MONTH_NAMES[currentMonth - 1]}-${currentYear} (${d.weekday}) ${
                            d.hasData ? "• Data Available" : ""
                          }`}
                        >
                          <div className="flex flex-col items-center leading-none gap-0.5">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleDateSelection(d.dateIso)}
                              disabled={!d.hasData}
                              className="h-2.5 w-2.5 rounded border-slate-600 bg-slate-800 text-blue-600 focus:ring-0 cursor-pointer accent-blue-600 disabled:opacity-20 disabled:cursor-not-allowed print:hidden"
                              title={
                                d.hasData
                                  ? isSelected
                                    ? `Day ${d.day} selected for deletion`
                                    : `Select Day ${d.day} to delete`
                                  : `No data on Day ${d.day}`
                              }
                            />
                            <span
                              className={`text-[7px] uppercase tracking-tighter ${
                                d.isSunday ? "text-rose-400 font-bold" : "text-slate-400"
                              }`}
                            >
                              {d.weekday}
                            </span>
                            <div className="flex items-center justify-center">
                              <span className="text-[9.5px]">{d.day}</span>
                            </div>
                          </div>
                        </th>
                      );
                    })}

                    {/* Month Total (Sticky Right) */}
                    <th className="sticky right-12 z-30 bg-slate-900 px-2 py-1.5 text-[9px] font-extrabold text-white uppercase tracking-wider text-right min-w-[48px] border-l border-slate-800 shadow-[-2px_0_4px_rgba(0,0,0,0.15)]">
                      Total
                    </th>

                    {/* Daily Average (Sticky Right) */}
                    <th className="sticky right-0 z-30 bg-slate-900 px-1.5 py-1.5 text-[8px] font-bold text-slate-300 uppercase tracking-wider text-right min-w-[38px] border-l border-slate-800 shadow-[-2px_0_4px_rgba(0,0,0,0.15)]">
                      Avg
                    </th>
                  </tr>
                )}
              </thead>

              {/* TBODY: Rows & Expandable Sub-Rows */}
              <tbody className="divide-y divide-slate-100 font-medium">
                {matrixRows.map((row, idx) => {
                  const isExpanded = Boolean(expandedGroups[row.id]);
                  const hasSubRows = row.subRows.length > 0;
                  const b = row.clearBreakdown;

                  // Clear Mode: Render single row with OP, IP, and Total columns side-by-side
                  if (patientType === "Clear") {
                    return (
                      <React.Fragment key={row.id}>
                        <tr className={`transition-colors group ${idx % 2 === 0 ? "bg-white" : "bg-slate-50"}`}>
                          {/* Heading Name & Expand Toggle (Font color only, no cell color fill) */}
                          <td className={`sticky left-0 z-20 px-2 py-1 text-[9.5px] border-r border-slate-200 shadow-[2px_0_4px_rgba(0,0,0,0.05)] w-[200px] sm:w-[240px] min-w-[200px] sm:min-w-[240px] max-w-[200px] sm:max-w-[240px] ${
                            idx % 2 === 0 ? "bg-white" : "bg-slate-50"
                          } group-hover:bg-slate-100`}>
                            <div className="flex items-center gap-1 min-w-0 w-full">
                              {hasSubRows && (
                                <button
                                  type="button"
                                  onClick={() => toggleGroupExpand(row.id)}
                                  className={`print:hidden p-0.5 rounded hover:bg-slate-200/60 transition-transform shrink-0 cursor-pointer ${
                                    groupBy === "department" ? "text-indigo-500" : "text-emerald-600"
                                  }`}
                                  title={isExpanded ? "Collapse" : "Expand"}
                                >
                                  {isExpanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                                </button>
                              )}
                              <span
                                onClick={() => hasSubRows && toggleGroupExpand(row.id)}
                                className={`truncate min-w-0 font-bold side-heading-text ${
                                  hasSubRows ? "cursor-pointer hover:underline" : ""
                                } ${
                                  groupBy === "department" ? "text-indigo-700 dept-font-color" : "text-emerald-700 sg-font-color"
                                }`}
                                title={row.name}
                              >
                                {row.name}
                              </span>
                            </div>
                          </td>

                          {/* Day Columns: Triplet of [OP, IP, Total] for each day */}
                          {daysHeader.map((d, dIdx) => {
                            const isSun = d?.isSunday;
                            const hasData = d?.hasData;
                            const opVal = b?.op.dayCounts[dIdx] || 0;
                            const ipVal = b?.ip.dayCounts[dIdx] || 0;
                            const totVal = b?.total.dayCounts[dIdx] || 0;

                            return (
                              <React.Fragment key={dIdx}>
                                {/* OP Column */}
                                <td
                                  className={`px-0.5 py-1 text-center border-r border-slate-100 text-[8.5px] tabular-nums transition-colors min-w-[26px] max-w-[32px] ${
                                    isSun ? "bg-rose-50/20" : ""
                                  } ${
                                    opVal > 0
                                      ? "font-bold text-black"
                                      : hasData
                                      ? "text-slate-300 font-normal"
                                      : "text-slate-200 font-normal"
                                  }`}
                                  title={`${row.name} - Day ${d.day}: OP ${opVal}`}
                                >
                                  {opVal > 0 ? opVal : "-"}
                                </td>

                                {/* IP Column */}
                                <td
                                  className={`px-0.5 py-1 text-center border-r border-slate-100 text-[8.5px] tabular-nums transition-colors min-w-[26px] max-w-[32px] ${
                                    isSun ? "bg-rose-50/20" : ""
                                  } ${
                                    ipVal > 0
                                      ? "font-bold text-black"
                                      : hasData
                                      ? "text-slate-300 font-normal"
                                      : "text-slate-200 font-normal"
                                  }`}
                                  title={`${row.name} - Day ${d.day}: IP ${ipVal}`}
                                >
                                  {ipVal > 0 ? ipVal : "-"}
                                </td>

                                {/* Total Column */}
                                <td
                                  className={`px-0.5 py-1 text-center border-r border-slate-300/80 text-[8.5px] tabular-nums transition-colors min-w-[28px] max-w-[36px] ${
                                    isSun ? "bg-rose-50/20" : "bg-slate-50/40"
                                  } ${
                                    totVal > 0
                                      ? "font-black text-black"
                                      : hasData
                                      ? "text-slate-300 font-normal"
                                      : "text-slate-200 font-normal"
                                  }`}
                                  title={`${row.name} - Day ${d.day}: Total ${totVal}`}
                                >
                                  {totVal > 0 ? totVal : "-"}
                                </td>
                              </React.Fragment>
                            );
                          })}

                          {/* Row Total OP */}
                          <td className={`sticky right-[120px] z-10 px-1 py-1 text-right text-[8.5px] font-bold text-black border-l border-slate-200 shadow-[-2px_0_4px_rgba(0,0,0,0.05)] tabular-nums min-w-[42px] max-w-[42px] ${
                            idx % 2 === 0 ? "bg-slate-50/80" : "bg-slate-100/60"
                          } group-hover:bg-slate-200/60`}>
                            {(b?.op.total || 0) > 0 ? (b?.op.total || 0).toLocaleString() : "-"}
                          </td>

                          {/* Row Total IP */}
                          <td className={`sticky right-[78px] z-10 px-1 py-1 text-right text-[8.5px] font-bold text-black border-l border-slate-200 tabular-nums min-w-[42px] max-w-[42px] ${
                            idx % 2 === 0 ? "bg-slate-50/80" : "bg-slate-100/60"
                          } group-hover:bg-slate-200/60`}>
                            {(b?.ip.total || 0) > 0 ? (b?.ip.total || 0).toLocaleString() : "-"}
                          </td>

                          {/* Row Grand Total */}
                          <td className={`sticky right-[36px] z-10 px-1 py-1 text-right text-[9px] font-black text-black border-l border-slate-200 tabular-nums min-w-[42px] max-w-[42px] ${
                            idx % 2 === 0 ? "bg-slate-100/80" : "bg-slate-200/60"
                          } group-hover:bg-slate-200`}>
                            {(b?.total.total || 0) > 0 ? (b?.total.total || 0).toLocaleString() : "-"}
                          </td>

                          {/* Row Avg */}
                          <td className={`sticky right-0 z-10 px-1 py-1 text-right text-[8px] font-semibold text-black border-l border-slate-200 shadow-[-2px_0_4px_rgba(0,0,0,0.05)] tabular-nums min-w-[36px] max-w-[36px] ${
                            idx % 2 === 0 ? "bg-white" : "bg-slate-50"
                          } group-hover:bg-slate-100`}>
                            {b?.total.avg || "-"}
                          </td>
                        </tr>

                        {/* Expandable Sub-Rows in Clear Mode */}
                        {isExpanded && row.subRows.map((sub) => {
                          const sb = sub.clearBreakdown;
                          return (
                            <tr
                              key={`${row.id}-${sub.name}`}
                              className="bg-slate-50/90 hover:bg-slate-100 transition-colors border-b border-slate-100 text-[8.5px] group/sub"
                            >
                              <td className="sticky left-0 z-20 pl-6 pr-2 py-0.5 text-[8.5px] font-medium text-slate-800 border-r border-slate-200 shadow-[2px_0_4px_rgba(0,0,0,0.05)] w-[200px] sm:w-[240px] min-w-[200px] sm:min-w-[240px] max-w-[200px] sm:max-w-[240px] overflow-hidden truncate bg-slate-50 group-hover/sub:bg-slate-100">
                                <span className="truncate block font-medium text-slate-800 side-heading-text">{sub.name}</span>
                              </td>

                              {daysHeader.map((d, dIdx) => {
                                const isSun = d?.isSunday;
                                const opVal = sb?.op.dayCounts[dIdx] || 0;
                                const ipVal = sb?.ip.dayCounts[dIdx] || 0;
                                const totVal = sb?.total.dayCounts[dIdx] || 0;
                                return (
                                  <React.Fragment key={dIdx}>
                                    <td className={`px-0.5 py-0.5 text-center border-r border-slate-100 text-[8px] tabular-nums min-w-[26px] max-w-[32px] ${isSun ? "bg-rose-50/20" : ""} ${opVal > 0 ? "text-black font-semibold" : "text-slate-300 font-normal"}`}>
                                      {opVal > 0 ? opVal : "-"}
                                    </td>
                                    <td className={`px-0.5 py-0.5 text-center border-r border-slate-100 text-[8px] tabular-nums min-w-[26px] max-w-[32px] ${isSun ? "bg-rose-50/20" : ""} ${ipVal > 0 ? "text-black font-semibold" : "text-slate-300 font-normal"}`}>
                                      {ipVal > 0 ? ipVal : "-"}
                                    </td>
                                    <td className={`px-0.5 py-0.5 text-center border-r border-slate-300/80 text-[8px] tabular-nums min-w-[28px] max-w-[36px] ${isSun ? "bg-rose-50/20" : "bg-slate-50/20"} ${totVal > 0 ? "text-black font-bold" : "text-slate-300 font-normal"}`}>
                                      {totVal > 0 ? totVal : "-"}
                                    </td>
                                  </React.Fragment>
                                );
                              })}

                              <td className="sticky right-[120px] z-10 px-1 py-0.5 text-right text-[8px] font-semibold text-black border-l border-slate-200 shadow-[-2px_0_4px_rgba(0,0,0,0.05)] tabular-nums min-w-[42px] max-w-[42px] bg-slate-50 group-hover/sub:bg-slate-100">
                                {(sb?.op.total || 0) > 0 ? (sb?.op.total || 0).toLocaleString() : "-"}
                              </td>
                              <td className="sticky right-[78px] z-10 px-1 py-0.5 text-right text-[8px] font-semibold text-black border-l border-slate-200 tabular-nums min-w-[42px] max-w-[42px] bg-slate-50 group-hover/sub:bg-slate-100">
                                {(sb?.ip.total || 0) > 0 ? (sb?.ip.total || 0).toLocaleString() : "-"}
                              </td>
                              <td className="sticky right-[36px] z-10 px-1 py-0.5 text-right text-[8px] font-bold text-black border-l border-slate-200 tabular-nums min-w-[42px] max-w-[42px] bg-slate-50 group-hover/sub:bg-slate-100">
                                {(sb?.total.total || 0) > 0 ? (sb?.total.total || 0).toLocaleString() : "-"}
                              </td>
                              <td className="sticky right-0 z-10 px-1 py-0.5 text-right text-[8px] text-slate-400 border-l border-slate-200 shadow-[-2px_0_4px_rgba(0,0,0,0.05)] min-w-[36px] max-w-[36px] bg-slate-50 group-hover/sub:bg-slate-100">
                                -
                              </td>
                            </tr>
                          );
                        })}
                      </React.Fragment>
                    );
                  }

                  // Standard View (Both / OP / IP)
                  return (
                    <React.Fragment key={row.id}>
                      <tr className={`transition-colors group ${idx % 2 === 0 ? "bg-white" : "bg-slate-50"}`}>
                        {/* Heading Name & Expand Toggle (Font color only, no cell color fill) */}
                        <td className={`sticky left-0 z-20 px-2 py-1 text-[9.5px] border-r border-slate-200 shadow-[2px_0_4px_rgba(0,0,0,0.05)] w-[200px] sm:w-[240px] min-w-[200px] sm:min-w-[240px] max-w-[200px] sm:max-w-[240px] ${
                          idx % 2 === 0 ? "bg-white" : "bg-slate-50"
                        } group-hover:bg-slate-100`}>
                          <div className="flex items-center gap-1 min-w-0 w-full">
                            {hasSubRows && (
                              <button
                                type="button"
                                onClick={() => toggleGroupExpand(row.id)}
                                className={`print:hidden p-0.5 rounded hover:bg-slate-200/60 transition-transform shrink-0 cursor-pointer ${
                                  groupBy === "department" ? "text-indigo-500" : "text-emerald-600"
                                }`}
                                title={isExpanded ? "Collapse" : "Expand"}
                              >
                                {isExpanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                              </button>
                            )}
                            <span
                              onClick={() => hasSubRows && toggleGroupExpand(row.id)}
                              className={`truncate min-w-0 font-bold side-heading-text ${
                                hasSubRows ? "cursor-pointer hover:underline" : ""
                              } ${
                                groupBy === "department" ? "text-indigo-700 dept-font-color" : "text-emerald-700 sg-font-color"
                              }`}
                              title={row.name}
                            >
                              {row.name}
                            </span>
                          </div>
                        </td>

                        {row.dayCounts.map((val, dIdx) => {
                          const d = daysHeader[dIdx];
                          const isSun = d?.isSunday;
                          const hasData = d?.hasData;

                          return (
                            <td
                              key={dIdx}
                              className={`px-1 py-1 text-center border-r border-slate-100 text-[9px] tabular-nums transition-colors ${
                                isSun ? "bg-rose-50/20" : ""
                              } ${
                                val > 0
                                  ? "font-bold text-black"
                                  : hasData
                                  ? "text-slate-300 font-normal"
                                  : "text-slate-200 font-normal"
                              }`}
                            >
                              {val > 0 ? val : "-"}
                            </td>
                          );
                        })}

                        <td className={`sticky right-12 z-10 px-2 py-1 text-right text-[9.5px] font-black text-black border-l border-slate-200 shadow-[-2px_0_4px_rgba(0,0,0,0.05)] tabular-nums ${
                          idx % 2 === 0 ? "bg-slate-100/70" : "bg-slate-200/60"
                        } group-hover:bg-slate-200`}>
                          {row.total > 0 ? row.total.toLocaleString() : "-"}
                        </td>

                        <td className={`sticky right-0 z-10 px-1.5 py-1 text-right text-[8.5px] font-semibold text-black border-l border-slate-200 shadow-[-2px_0_4px_rgba(0,0,0,0.05)] tabular-nums ${
                          idx % 2 === 0 ? "bg-white" : "bg-slate-50"
                        } group-hover:bg-slate-100`}>
                          {row.avg}
                        </td>
                      </tr>

                      {isExpanded && row.subRows.map((sub) => (
                        <tr
                          key={`${row.id}-${sub.name}`}
                          className="bg-slate-50/90 hover:bg-slate-100 transition-colors border-b border-slate-100 text-[9px] group/sub"
                        >
                          <td className="sticky left-0 z-20 pl-6 pr-2 py-0.5 text-[8.5px] font-medium text-slate-800 border-r border-slate-200 shadow-[2px_0_4px_rgba(0,0,0,0.05)] w-[200px] sm:w-[240px] min-w-[200px] sm:min-w-[240px] max-w-[200px] sm:max-w-[240px] overflow-hidden truncate bg-slate-50 group-hover/sub:bg-slate-100">
                            <span className="truncate block font-medium text-slate-800 side-heading-text">{sub.name}</span>
                          </td>

                          {sub.dayCounts.map((val, dIdx) => (
                            <td
                              key={dIdx}
                              className="px-1 py-0.5 text-center border-r border-slate-100 text-[8.5px] tabular-nums transition-colors text-black font-medium"
                            >
                              {val > 0 ? val : "-"}
                            </td>
                          ))}

                          <td className="sticky right-12 z-10 px-2 py-0.5 text-right text-[8.5px] font-bold text-black border-l border-slate-200 shadow-[-2px_0_4px_rgba(0,0,0,0.05)] tabular-nums bg-slate-50 group-hover/sub:bg-slate-100">
                            {sub.total > 0 ? sub.total.toLocaleString() : "-"}
                          </td>

                          <td className="sticky right-0 z-10 px-1.5 py-0.5 text-right text-[8px] text-slate-400 border-l border-slate-200 shadow-[-2px_0_4px_rgba(0,0,0,0.05)] bg-slate-50 group-hover/sub:bg-slate-100">
                            -
                          </td>
                        </tr>
                      ))}
                    </React.Fragment>
                  );
                })}
              </tbody>

              {/* TFOOT: Fixed Daily Totals at Bottom */}
              <tfoot className="sticky bottom-0 z-30 bg-slate-900 text-white font-bold shadow-[0_-2px_4px_rgba(0,0,0,0.15)] select-none">
                {patientType === "Clear" ? (
                  <tr className="border-t border-slate-800">
                    <td className="sticky left-0 z-40 bg-slate-900 px-2 py-1 text-[8.5px] sm:text-[9px] font-black text-white uppercase tracking-wider border-r border-slate-800 w-[200px] sm:w-[240px] min-w-[200px] sm:min-w-[240px] max-w-[200px] sm:max-w-[240px] shadow-[2px_0_4px_rgba(0,0,0,0.15)] truncate">
                      TOTAL PATIENTS (OP / IP / TOTAL)
                    </td>
                    {daysHeader.map((d, idx) => {
                      const opTot = dailyOpTotals[idx];
                      const ipTot = dailyIpTotals[idx];
                      const dayTot = dailyTotals[idx];

                      return (
                        <React.Fragment key={idx}>
                          <td
                            className={`px-0.5 py-1 text-center text-[8px] font-bold border-r border-slate-800 tabular-nums min-w-[26px] max-w-[32px] ${
                              opTot > 0 ? "text-white" : "text-slate-500 font-normal"
                            }`}
                          >
                            {opTot > 0 ? opTot : "-"}
                          </td>
                          <td
                            className={`px-0.5 py-1 text-center text-[8px] font-bold border-r border-slate-800 tabular-nums min-w-[26px] max-w-[32px] ${
                              ipTot > 0 ? "text-white" : "text-slate-500 font-normal"
                            }`}
                          >
                            {ipTot > 0 ? ipTot : "-"}
                          </td>
                          <td
                            className={`px-0.5 py-1 text-center text-[8.5px] font-black border-r border-slate-700 tabular-nums min-w-[28px] max-w-[36px] ${
                              dayTot > 0 ? "text-white bg-slate-800/80" : "text-slate-500 font-normal"
                            }`}
                          >
                            {dayTot > 0 ? dayTot : "-"}
                          </td>
                        </React.Fragment>
                      );
                    })}
                    <td className="sticky right-[120px] z-40 bg-slate-900 px-1 py-1 text-right text-[9px] font-black text-white border-l border-slate-800 shadow-[-2px_0_4px_rgba(0,0,0,0.15)] tabular-nums min-w-[42px] max-w-[42px]">
                      {grandOpMonth.toLocaleString()}
                    </td>
                    <td className="sticky right-[78px] z-40 bg-slate-900 px-1 py-1 text-right text-[9px] font-black text-white border-l border-slate-800 tabular-nums min-w-[42px] max-w-[42px]">
                      {grandIpMonth.toLocaleString()}
                    </td>
                    <td className="sticky right-[36px] z-40 bg-slate-900 px-1 py-1 text-right text-[9.5px] font-black text-white border-l border-slate-800 tabular-nums min-w-[42px] max-w-[42px]">
                      {grandTotalMonth.toLocaleString()}
                    </td>
                    <td className="sticky right-0 z-40 bg-slate-900 px-1 py-1 text-right text-[8px] font-semibold text-slate-300 border-l border-slate-800 shadow-[-2px_0_4px_rgba(0,0,0,0.15)] min-w-[36px] max-w-[36px]">
                      Avg
                    </td>
                  </tr>
                ) : (
                  <tr className="border-t border-slate-800">
                    <td className="sticky left-0 z-40 bg-slate-900 px-2 py-1.5 text-[9px] font-black text-white uppercase tracking-wider border-r border-slate-800 w-[200px] sm:w-[240px] min-w-[200px] sm:min-w-[240px] max-w-[200px] sm:max-w-[240px] shadow-[2px_0_4px_rgba(0,0,0,0.15)] truncate">
                      TOTAL PATIENTS ({patientType}{recordTypeFilter !== "all" ? ` • ${recordTypeFilter}` : ""})
                    </td>

                    {/* Daily Total Sums 1..31 */}
                    {dailyTotals.map((t, idx) => (
                      <td
                        key={idx}
                        className={`px-1 py-1.5 text-center text-[9px] font-black border-r border-slate-800 tabular-nums transition-colors ${
                          daysHeader[idx]?.isSunday
                            ? "bg-slate-950 text-rose-300"
                            : t > 0
                            ? "text-white"
                            : "text-slate-500 font-normal"
                        }`}
                      >
                        {t > 0 ? t : "-"}
                      </td>
                    ))}

                    {/* Month Grand Total */}
                    <td className="sticky right-12 z-30 bg-slate-900 px-2 py-1.5 text-right text-[10px] font-black text-white border-l border-slate-800 shadow-[-2px_0_4px_rgba(0,0,0,0.15)] tabular-nums">
                      {grandTotalMonth.toLocaleString()}
                    </td>

                    {/* Footer Avg */}
                    <td className="sticky right-0 z-30 bg-slate-900 px-1.5 py-1.5 text-right text-[8px] font-semibold text-slate-300 border-l border-slate-800 shadow-[-2px_0_4px_rgba(0,0,0,0.15)]">
                      Avg
                    </td>
                  </tr>
                )}
              </tfoot>

            </table>
          </div>
        )}

      </div>


      {/* ========================================================= */}
      {/* SINGLE COMPREHENSIVE FILTER MODAL FOR MASTER SHEET        */}
      {/* ========================================================= */}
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
                  <h3 className="text-xs font-bold text-slate-900">Sheet Filters</h3>
                  <p className="text-[9px] text-slate-500">Configure parameters, service groups, and departments for the master register</p>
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

            {/* Modal Body: 2 Columns */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 overflow-y-auto max-h-[68vh] text-slate-700">
              
              {/* Left Column: Service Groups & Departments */}
              <div className="space-y-3 flex flex-col min-h-0 border-b sm:border-b-0 sm:border-r border-slate-200 pb-3 sm:pb-0 sm:pr-3">
                
                {/* 1. Service Groups Filter */}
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

                  {/* Search within Service Groups */}
                  <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5">
                    <Search className="h-2.5 w-2.5 text-slate-400 shrink-0" />
                    <input
                      type="text"
                      placeholder="Filter groups..."
                      value={draftSgSearch}
                      onChange={(e) => setDraftSgSearch(e.target.value)}
                      className="bg-transparent border-none outline-none text-[8.5px] w-full text-slate-700 placeholder-slate-400"
                    />
                  </div>

                  {/* Checkbox List */}
                  <div className="max-h-28 overflow-y-auto space-y-0.5 border border-slate-200 rounded p-1 bg-slate-50/50">
                    {filteredModalGroups.length === 0 ? (
                      <div className="p-2 text-center text-[8.5px] text-slate-400">No service groups match</div>
                    ) : (
                      filteredModalGroups.map((group) => {
                        const checked = isSgDraftChecked(group);
                        return (
                          <label
                            key={group}
                            className="flex items-center gap-1.5 px-1 py-0.5 rounded hover:bg-white text-[8.5px] cursor-pointer select-none transition-colors"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleDraftSg(group)}
                              className="h-2.5 w-2.5 rounded text-emerald-600 border-slate-300 accent-emerald-600 cursor-pointer"
                            />
                            <span className={`truncate ${checked ? "font-bold text-slate-900" : "text-slate-500"}`}>
                              {group}
                            </span>
                          </label>
                        );
                      })
                    )}
                  </div>
                  <div className="text-[7.5px] text-slate-400 text-right">
                    {allAllowedServiceGroups.filter(g => isSgDraftChecked(g)).length} of {allAllowedServiceGroups.length} selected
                  </div>
                </div>

                {/* 2. Departments Filter */}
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

                  {/* Search within Departments */}
                  <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5">
                    <Search className="h-2.5 w-2.5 text-slate-400 shrink-0" />
                    <input
                      type="text"
                      placeholder="Filter departments..."
                      value={draftDeptSearch}
                      onChange={(e) => setDraftDeptSearch(e.target.value)}
                      className="bg-transparent border-none outline-none text-[8.5px] w-full text-slate-700 placeholder-slate-400"
                    />
                  </div>

                  {/* Checkbox List */}
                  <div className="max-h-32 overflow-y-auto space-y-0.5 border border-slate-200 rounded p-1 bg-slate-50/50">
                    {filteredModalDepts.length === 0 ? (
                      <div className="p-2 text-center text-[8.5px] text-slate-400">No departments match</div>
                    ) : (
                      filteredModalDepts.map((dept) => {
                        const checked = isDeptDraftChecked(dept);
                        return (
                          <label
                            key={dept}
                            className="flex items-center gap-1.5 px-1 py-0.5 rounded hover:bg-white text-[8.5px] cursor-pointer select-none transition-colors"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleDraftDept(dept)}
                              className="h-2.5 w-2.5 rounded text-emerald-600 border-slate-300 accent-emerald-600 cursor-pointer"
                            />
                            <span className={`truncate ${checked ? "font-bold text-slate-900" : "text-slate-500"}`}>
                              {dept}
                            </span>
                          </label>
                        );
                      })
                    )}
                  </div>
                  <div className="text-[7.5px] text-slate-400 text-right">
                    {allAvailableDepartments.filter(d => isDeptDraftChecked(d)).length} of {allAvailableDepartments.length} selected
                  </div>
                </div>

              </div>

              {/* Right Column: Parameters & View Settings */}
              <div className="space-y-3 flex flex-col justify-between">
                
                <div className="space-y-3">
                  {/* 1. Month & Year Selector */}
                  <div className="space-y-1">
                    <span className="text-[9.5px] font-bold text-slate-800 block">Month & Year:</span>
                    <select
                      value={draftMonthKey || selectedMonthKey}
                      onChange={(e) => setDraftMonthKey(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-300 rounded px-2 py-1 text-[9px] font-bold text-slate-800 outline-none cursor-pointer"
                    >
                      {availableMonths.map((m) => {
                        const [y, mon] = m.split("-");
                        const name = `${MONTH_NAMES[parseInt(mon, 10) - 1]} ${y}`;
                        return <option key={m} value={m}>{name}</option>;
                      })}
                      {!availableMonths.includes(draftMonthKey || selectedMonthKey) && (
                        <option value={draftMonthKey || selectedMonthKey}>{monthDisplayTitle}</option>
                      )}
                    </select>
                  </div>

                  {/* 2. Counting Metric (Unique By) */}
                  <div className="space-y-1 pt-2 border-t border-slate-100">
                    <span className="text-[9.5px] font-bold text-slate-800 block">Deduplicate / Count Metric:</span>
                    <div className="grid grid-cols-2 gap-1 bg-slate-100 p-0.5 rounded border border-slate-200">
                      <button
                        type="button"
                        onClick={() => setDraftUniqueBy("bill")}
                        className={`py-1 px-1.5 text-center rounded text-[9px] font-bold transition-all ${
                          draftUniqueBy === "bill"
                            ? "bg-white text-emerald-800 shadow-2xs border border-slate-200"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        Bill No (Bills)
                      </button>
                      <button
                        type="button"
                        onClick={() => setDraftUniqueBy("umr")}
                        className={`py-1 px-1.5 text-center rounded text-[9px] font-bold transition-all ${
                          draftUniqueBy === "umr"
                            ? "bg-white text-emerald-800 shadow-2xs border border-slate-200"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        UMR No (Patients)
                      </button>
                    </div>
                  </div>

                  {/* 3. Patient Type (Category) */}
                  <div className="space-y-1 pt-2 border-t border-slate-100">
                    <span className="text-[9.5px] font-bold text-slate-800 block">Patient Category:</span>
                    <div className="grid grid-cols-4 gap-1 bg-slate-100 p-0.5 rounded border border-slate-200">
                      {(["Both", "OP", "IP", "Clear"] as const).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setDraftPatientType(t)}
                          className={`py-1 px-1 text-center rounded text-[9px] font-bold transition-all ${
                            draftPatientType === t || (t === "Both" && (draftPatientType as string) === "Total")
                              ? "bg-white text-emerald-800 shadow-2xs border border-slate-200"
                              : "text-slate-600 hover:text-slate-900"
                          }`}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 4. Bill Type (Rural / Urban) */}
                  <div className="space-y-1 pt-2 border-t border-slate-100">
                    <div className="flex items-center justify-between">
                      <span className="text-[9.5px] font-bold text-slate-800">Bill Type (Rural / Urban):</span>
                      <span className="text-[8px] font-medium text-slate-400">
                        {draftRecordType === "all" ? "Both (Rural & Urban)" : draftRecordType === "Rural" ? "Rural Only" : "Urban Only"}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1 bg-slate-100 p-0.5 rounded border border-slate-200">
                      {[
                        { id: "all", label: "Both" },
                        { id: "Rural", label: "Rural" },
                        { id: "Urban", label: "Urban" },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setDraftRecordType(opt.id)}
                          className={`py-1 px-1 text-center rounded text-[9px] font-bold transition-all ${
                            draftRecordType === opt.id
                              ? "bg-white text-emerald-800 shadow-2xs border border-slate-200"
                              : "text-slate-600 hover:text-slate-900"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 5. Group Rows By */}
                  <div className="space-y-1 pt-2 border-t border-slate-100">
                    <span className="text-[9.5px] font-bold text-slate-800 block">Group Rows By:</span>
                    <div className="grid grid-cols-2 gap-1 bg-slate-100 p-0.5 rounded border border-slate-200">
                      <button
                        type="button"
                        onClick={() => setDraftGroupBy("serviceGroup")}
                        className={`py-1 px-1.5 text-center rounded text-[9px] font-bold transition-all ${
                          draftGroupBy === "serviceGroup"
                            ? "bg-white text-emerald-800 shadow-2xs border border-slate-200"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        Service Groups
                      </button>
                      <button
                        type="button"
                        onClick={() => setDraftGroupBy("department")}
                        className={`py-1 px-1.5 text-center rounded text-[9px] font-bold transition-all ${
                          draftGroupBy === "department"
                            ? "bg-white text-emerald-800 shadow-2xs border border-slate-200"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        Departments
                      </button>
                    </div>
                  </div>

                  {/* 5. Date Range Filter in Modal */}
                  <div className="space-y-1 pt-2 border-t border-slate-100">
                    <div className="flex items-center justify-between">
                      <span className="text-[9.5px] font-bold text-slate-800">Date Range Filter:</span>
                      <span className="text-[8px] font-medium text-slate-400">
                        {draftDateStart || draftDateEnd
                          ? `${draftDateStart ? formatIsoToDisplay(draftDateStart) : "Start"} to ${draftDateEnd ? formatIsoToDisplay(draftDateEnd) : "End"}`
                          : "All Dates"}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <div>
                        <span className="text-[7.5px] text-slate-500 font-semibold block mb-0.5">From Date:</span>
                        <input
                          type="date"
                          value={draftDateStart}
                          onChange={(e) => setDraftDateStart(e.target.value)}
                          className="w-full bg-[#fcfdfd] border border-[#a6c9e2] rounded px-1.5 py-0.5 text-[8.5px] text-slate-800 outline-none"
                        />
                      </div>
                      <div>
                        <span className="text-[7.5px] text-slate-500 font-semibold block mb-0.5">To Date:</span>
                        <input
                          type="date"
                          value={draftDateEnd}
                          onChange={(e) => setDraftDateEnd(e.target.value)}
                          className="w-full bg-[#fcfdfd] border border-[#a6c9e2] rounded px-1.5 py-0.5 text-[8.5px] text-slate-800 outline-none"
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setDraftDateStart("");
                          setDraftDateEnd("");
                        }}
                        className={`px-1.5 py-0.5 rounded text-[8px] border font-semibold transition-all ${
                          !draftDateStart && !draftDateEnd
                            ? "bg-emerald-600 border-emerald-600 text-white font-bold shadow-2xs"
                            : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                        }`}
                      >
                        All Dates
                      </button>
                    </div>
                  </div>

                  {/* 6. Service Groups Configuration Shortcut */}
                  <div className="pt-2 border-t border-slate-100">
                    <Link
                      href="/metrics/service-groups"
                      className="flex items-center justify-between p-2 rounded-md bg-slate-50 hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 text-slate-700 hover:text-emerald-800 transition-colors text-[8.5px] font-semibold"
                    >
                      <div className="flex items-center gap-1.5">
                        <Settings className="h-3 w-3 text-slate-500" />
                        <span>Manage Service Group List</span>
                      </div>
                      <span className="text-emerald-700 text-[8px] font-bold">Edit →</span>
                    </Link>
                  </div>
                </div>

              </div>

            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-between px-3 py-2 border-t border-slate-200 bg-slate-50 shrink-0">
              <button
                type="button"
                onClick={resetAllFilters}
                className="inline-flex items-center gap-1 text-[8.5px] font-bold text-slate-600 hover:text-rose-600 px-2 py-1 rounded hover:bg-rose-50 transition-colors"
              >
                <RotateCcw className="h-2.5 w-2.5" />
                <span>Reset to Defaults</span>
              </button>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setIsFilterModalOpen(false)}
                  className="px-2.5 py-1 text-[8.5px] font-semibold text-slate-600 hover:text-slate-900 bg-white border border-slate-300 hover:bg-slate-100 rounded transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={applyModalFilters}
                  className="inline-flex items-center gap-1 px-3 py-1 text-[8.5px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded transition-colors shadow-2xs"
                >
                  <Check className="h-2.5 w-2.5" />
                  <span>Apply Filters</span>
                </button>
              </div>
            </div>

          </div>
        </div>
      )}

    </div>
  );
}
