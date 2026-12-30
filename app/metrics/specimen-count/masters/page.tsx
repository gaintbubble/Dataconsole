"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import {
  Search,
  Download,
  Printer,
  ChevronRight,
  ChevronDown,
  Check,
  AlertCircle,
  Trash2,
  Filter,
  RotateCcw,
  X,
  RefreshCw,
  TestTube2
} from "lucide-react";
import * as XLSX from "xlsx";
import DateRangeFilter from "@/app/components/DateRangeFilter";
import {
  DayMasterSpecimenRecord,
  MasterServiceGroupDayCount,
  MasterDepartmentDayCount,
  MasterSpecimenItemDayCount
} from "@/app/metrics/specimen-count/types";
import { SpecimenItem } from "@/app/api/specimens/route";
import { buildMasterReportFileBaseName, printWithReportTitle } from "@/app/metrics/reportFileName";

interface MatrixSubRow {
  id?: string;
  name: string;
  departmentName?: string;
  isServiceGroupHeader?: boolean;
  isSpecimenItem?: boolean;
  dayCounts: number[];
  total: number;
  clearBreakdown?: {
    op: { dayCounts: number[]; total: number };
    ip: { dayCounts: number[]; total: number };
    total: { dayCounts: number[]; total: number };
  };
  nestedItems?: MatrixSubRow[];
}

interface MatrixRow {
  id: string;
  name: string;
  serviceGroupName: string;
  dayCounts: number[];
  total: number;
  avg: string;
  subRows: MatrixSubRow[];
  matchesSearch: boolean;
  clearBreakdown?: {
    op: { dayCounts: number[]; total: number; avg: string };
    ip: { dayCounts: number[]; total: number; avg: string };
    total: { dayCounts: number[]; total: number; avg: string };
  };
}

function getMasterSpecimenDayCount(
  data: MasterDepartmentDayCount | MasterServiceGroupDayCount | MasterSpecimenItemDayCount | undefined,
  patientType: "Both" | "OP" | "IP" | "Clear" | "Total",
  recordType: string
): number {
  if (!data) return 0;
  const rt = recordType.toLowerCase();
  const isOp = patientType === "OP";
  const isIp = patientType === "IP";

  if (rt === "all" || !rt) {
    if (isOp) return data.opSpecimensCount || 0;
    if (isIp) return data.ipSpecimensCount || 0;
    return data.totalSpecimensCount || 0;
  } else if (rt === "rural") {
    if (isOp) return data.opRuralSpecimensCount ?? 0;
    if (isIp) return data.ipRuralSpecimensCount ?? 0;
    return data.ruralSpecimensCount ?? ((data.opRuralSpecimensCount || 0) + (data.ipRuralSpecimensCount || 0));
  } else if (rt === "urban") {
    if (isOp) return data.opUrbanSpecimensCount ?? 0;
    if (isIp) return data.ipUrbanSpecimensCount ?? 0;
    return data.urbanSpecimensCount ?? ((data.opUrbanSpecimensCount || 0) + (data.ipUrbanSpecimensCount || 0));
  }
  return 0;
}

function accumulateEntryDayCounts(
  target: {
    dayCounts: number[];
    total: number;
    clearBreakdown?: {
      op: { dayCounts: number[]; total: number };
      ip: { dayCounts: number[]; total: number };
      total: { dayCounts: number[]; total: number };
    };
  },
  source: MasterDepartmentDayCount | MasterServiceGroupDayCount | MasterSpecimenItemDayCount,
  dayIdx: number,
  patientType: "Both" | "OP" | "IP" | "Clear",
  recordType: string
): void {
  const count = getMasterSpecimenDayCount(source, patientType, recordType);
  target.dayCounts[dayIdx] += count;
  target.total += count;

  if (target.clearBreakdown) {
    const opCount = getMasterSpecimenDayCount(source, "OP", recordType);
    const ipCount = getMasterSpecimenDayCount(source, "IP", recordType);
    const totCount = getMasterSpecimenDayCount(source, "Both", recordType);
    target.clearBreakdown.op.dayCounts[dayIdx] += opCount;
    target.clearBreakdown.op.total += opCount;
    target.clearBreakdown.ip.dayCounts[dayIdx] += ipCount;
    target.clearBreakdown.ip.total += ipCount;
    target.clearBreakdown.total.dayCounts[dayIdx] += totCount;
    target.clearBreakdown.total.total += totCount;
  }
}

function createClearBreakdown(numDays: number) {
  return {
    op: { dayCounts: new Array(numDays).fill(0), total: 0, avg: "0.0" },
    ip: { dayCounts: new Array(numDays).fill(0), total: 0, avg: "0.0" },
    total: { dayCounts: new Array(numDays).fill(0), total: 0, avg: "0.0" },
  };
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];
const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

export default function SpecimenMastersPage() {
  const [datesData, setDatesData] = useState<Record<string, DayMasterSpecimenRecord>>({});
  const [availableMonths, setAvailableMonths] = useState<string[]>([]);
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>("");
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [notification, setNotification] = useState<{ type: "success" | "error"; message: string } | null>(null);

  // Configured Service Groups, Collapse Rules & Specimen Catalog (for tube color indicators)
  const [configuredGroups, setConfiguredGroups] = useState<Array<{ id: string; name: string; enabled: boolean }>>([]);
  const [collapseRules, setCollapseRules] = useState<Array<{ id: string; displayName: string; sourceGroups: string[]; enabled: boolean }>>([]);
  const [specimenCatalog, setSpecimenCatalog] = useState<SpecimenItem[]>([]);

  // View Controls
  const [patientType, setPatientType] = useState<"Both" | "OP" | "IP" | "Clear">("Both");
  const [recordTypeFilter, setRecordTypeFilter] = useState<string>("all");
  const [groupBy, setGroupBy] = useState<"serviceGroup" | "department">("serviceGroup");
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [showSpecimenList, setShowSpecimenList] = useState<boolean>(false);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [collapsedSubGroups, setCollapsedSubGroups] = useState<Record<string, boolean>>({});

  // Filter Modal & Filter Selection States
  const [selectedServiceGroups, setSelectedServiceGroups] = useState<string[]>([]);
  const [selectedDepartments, setSelectedDepartments] = useState<string[]>([]);
  const [isFilterModalOpen, setIsFilterModalOpen] = useState(false);
  const [draftMonthKey, setDraftMonthKey] = useState<string>("");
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
    const loadCachedOrgSettings = async () => {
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
    };
    void loadCachedOrgSettings();
    return () => {
      ignore = true;
    };
  }, []);

  const showNotification = useCallback((type: "success" | "error", message: string) => {
    setNotification({ type, message });
    setTimeout(() => {
      setNotification(null);
    }, 4500);
  }, []);

  const fetchMasterData = useCallback(
    async (targetMonth?: string, forceRecalculate = false) => {
      setIsLoading(true);
      try {
        const params = new URLSearchParams();
        if (targetMonth && targetMonth !== "all") params.set("month", targetMonth);
        if (forceRecalculate) params.set("recalculate", "true");
        const query = params.toString();
        const url = query ? `/api/masters/specimen-count?${query}` : `/api/masters/specimen-count`;

        const res = await fetch(url, { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          setDatesData(data.dates || {});
          setAvailableMonths(data.availableMonths || []);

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
        } else {
          showNotification("error", "Failed to load specimen count master data");
        }
      } catch (e) {
        console.error(e);
        showNotification("error", "Network error loading specimen count master data");
      } finally {
        setIsLoading(false);
      }
    },
    [selectedMonthKey, showNotification]
  );

  // Initial load for settings, service groups, collapse rules, specimen catalog, and master data
  useEffect(() => {
    let ignore = false;

    const loadInitial = async () => {
      try {
        const [masterRes, sgRes, collapseRes, specRes, settingsRes] = await Promise.all([
          fetch("/api/masters/specimen-count", { cache: "no-store" }),
          fetch("/api/metrics/service-groups", { cache: "no-store" }),
          fetch("/api/metrics/service-groups/collapse", { cache: "no-store" }),
          fetch("/api/specimens", { cache: "no-store" }),
          fetch("/api/settings", { cache: "no-store" }),
        ]);

        if (ignore) return;

        if (masterRes.ok) {
          const data = await masterRes.json();
          setDatesData(data.dates || {});
          setAvailableMonths(data.availableMonths || []);
          if (data.availableMonths && data.availableMonths.length > 0) {
            setSelectedMonthKey((prev) => prev || data.availableMonths[0]);
          } else {
            const now = new Date();
            const fallbackMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
            setSelectedMonthKey((prev) => prev || fallbackMonth);
          }
        }

        if (sgRes.ok) {
          const sgData = await sgRes.json();
          if (Array.isArray(sgData.serviceGroups)) {
            setConfiguredGroups(sgData.serviceGroups);
          }
        }

        if (collapseRes.ok) {
          const cData = await collapseRes.json();
          const rules = cData.rules || cData.collapseRules;
          if (Array.isArray(rules)) {
            setCollapseRules(rules);
          }
        }

        if (specRes.ok) {
          const spData = await specRes.json();
          if (Array.isArray(spData.specimens)) {
            setSpecimenCatalog(spData.specimens);
          }
        }

        if (settingsRes.ok) {
          const s = await settingsRes.json();
          if (s && !s.error) {
            setOrgSettings(s);
            try {
              localStorage.setItem("hospital_org_settings", JSON.stringify(s));
            } catch {
              // ignore
            }
          }
        }
      } catch (e) {
        console.error("Failed to initialize specimen master page:", e);
      } finally {
        if (!ignore) setIsLoading(false);
      }
    };

    loadInitial();
    return () => {
      ignore = true;
    };
  }, []);

  // Specimen color lookup (specimenName lowercase -> hex color)
  const specimenColorMap = useMemo(() => {
    const map = new Map<string, string>();
    specimenCatalog.forEach((s) => {
      if (s.name) {
        map.set(s.name.trim().toLowerCase(), s.color || "#10b981");
      }
    });
    return map;
  }, [specimenCatalog]);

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

  // Allowed groups and collapse lookups
  const activeSgSet = useMemo(() => {
    const s = new Set<string>();
    configuredGroups.forEach((g) => {
      if (g.enabled !== false && g.name) {
        s.add(g.name.trim().toLowerCase());
      }
    });
    return s;
  }, [configuredGroups]);

  const collapseLookup = useMemo(() => {
    const map = new Map<string, string>();
    collapseRules.forEach((rule) => {
      if (rule.enabled !== false && Array.isArray(rule.sourceGroups)) {
        const target = rule.displayName.trim();
        rule.sourceGroups.forEach((src) => {
          if (src && src.trim()) {
            map.set(src.trim().toLowerCase(), target);
          }
        });
      }
    });
    return map;
  }, [collapseRules]);

  // Current month's Year and Month numbers
  const { currentYear, currentMonthNum, daysInMonth, monthDisplayTitle } = useMemo(() => {
    if (selectedMonthKey && selectedMonthKey !== "all") {
      const parts = selectedMonthKey.split("-");
      const y = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10);
      const dInM = new Date(y, m, 0).getDate();
      const mName = MONTH_NAMES[m - 1] || "";
      return {
        currentYear: y,
        currentMonthNum: m,
        daysInMonth: dInM,
        monthDisplayTitle: `${mName} ${y}`,
      };
    }
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth() + 1;
    return {
      currentYear: y,
      currentMonthNum: m,
      daysInMonth: new Date(y, m, 0).getDate(),
      monthDisplayTitle: `${MONTH_NAMES[m - 1]} ${y}`,
    };
  }, [selectedMonthKey]);

  // Compute daysHeader (1..31) for current month
  const daysHeader = useMemo(() => {
    const list: Array<{
      dayNum: number;
      dateIso: string;
      weekday: string;
      isSunday: boolean;
      hasData: boolean;
      record?: DayMasterSpecimenRecord;
    }> = [];

    const pad = (n: number) => String(n).padStart(2, "0");

    for (let d = 1; d <= daysInMonth; d++) {
      const dateIso = `${currentYear}-${pad(currentMonthNum)}-${pad(d)}`;
      const dt = new Date(currentYear, currentMonthNum - 1, d);
      const dayOfWeek = dt.getDay();
      const weekday = WEEKDAYS[dayOfWeek];
      const isSunday = dayOfWeek === 0;

      const rec = datesData[dateIso];
      list.push({
        dayNum: d,
        dateIso,
        weekday,
        isSunday,
        hasData: Boolean(rec),
        record: rec,
      });
    }
    return list;
  }, [currentYear, currentMonthNum, daysInMonth, datesData]);

  // Filtered daysHeader according to DateRangeFilter
  const filteredDaysHeader = useMemo(() => {
    if (!dateFilterStart || !dateFilterEnd) return daysHeader;
    return daysHeader.filter((d) => d.dateIso >= dateFilterStart && d.dateIso <= dateFilterEnd);
  }, [daysHeader, dateFilterStart, dateFilterEnd]);

  // Distinct service groups and departments for filters
  const { allAvailableServiceGroups, allAvailableDepartments } = useMemo(() => {
    const sgSet = new Set<string>();
    const deptSet = new Set<string>();

    Object.values(datesData).forEach((dayRec) => {
      dayRec.serviceGroups.forEach((sg) => {
        let name = sg.serviceGroupName.trim();
        const collapsed = collapseLookup.get(name.toLowerCase());
        if (collapsed) name = collapsed;
        if (activeSgSet.size === 0 || activeSgSet.has(name.toLowerCase())) {
          sgSet.add(name);
        }
        sg.departments.forEach((dept) => {
          if (dept.departmentName) deptSet.add(dept.departmentName.trim());
        });
      });
    });

    return {
      allAvailableServiceGroups: Array.from(sgSet).sort((a, b) => a.localeCompare(b)),
      allAvailableDepartments: Array.from(deptSet).sort((a, b) => a.localeCompare(b)),
    };
  }, [datesData, collapseLookup, activeSgSet]);

  // MATRIX ROWS CALCULATION (Service Group vs Department Grouping)
  const matrixRows: MatrixRow[] = useMemo(() => {
    if (filteredDaysHeader.length === 0) return [];

    const search = searchTerm.trim().toLowerCase();
    const numDays = filteredDaysHeader.length || 1;
    const isDeptFiltered = selectedDepartments.length > 0;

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

    type ItemAccum = {
      name: string;
      dayCounts: number[];
      total: number;
      clearBreakdown?: ReturnType<typeof createClearBreakdown>;
    };

    if (groupBy === "serviceGroup") {
      // Group by Service Group -> Specimen Types (when showSpecimenList) or Departments
      const groupMap = new Map<
        string,
        {
          serviceGroupName: string;
          deptMap: Map<string, ItemAccum>;
          specimenMap: Map<string, ItemAccum>;
          dayCounts: number[];
          total: number;
          clearBreakdown?: ReturnType<typeof createClearBreakdown>;
        }
      >();

      filteredDaysHeader.forEach((dayInfo, dayIdx) => {
        const rec = dayInfo.record;
        if (!rec) return;

        rec.serviceGroups.forEach((sg) => {
          let sgName = sg.serviceGroupName.trim();
          const collapsed = collapseLookup.get(sgName.toLowerCase());
          if (collapsed) sgName = collapsed;

          if (activeSgSet.size > 0 && !activeSgSet.has(sgName.toLowerCase())) return;
          if (!isSgAllowed(sgName)) return;

          if (!groupMap.has(sgName)) {
            groupMap.set(sgName, {
              serviceGroupName: sgName,
              deptMap: new Map(),
              specimenMap: new Map(),
              dayCounts: new Array(filteredDaysHeader.length).fill(0),
              total: 0,
              clearBreakdown: createClearBreakdown(filteredDaysHeader.length),
            });
          }

          const sgEntry = groupMap.get(sgName)!;

          // Accumulate departments (and if departments are filtered, derive SG & specimen totals from allowed departments)
          sg.departments.forEach((dept) => {
            const dName = dept.departmentName.trim();
            if (!isDeptAllowed(dName)) return;

            if (!sgEntry.deptMap.has(dName)) {
              sgEntry.deptMap.set(dName, {
                name: dName,
                dayCounts: new Array(filteredDaysHeader.length).fill(0),
                total: 0,
                clearBreakdown: createClearBreakdown(filteredDaysHeader.length),
              });
            }
            accumulateEntryDayCounts(sgEntry.deptMap.get(dName)!, dept, dayIdx, patientType, recordTypeFilter);

            if (isDeptFiltered) {
              accumulateEntryDayCounts(sgEntry, dept, dayIdx, patientType, recordTypeFilter);
              if (Array.isArray(dept.specimens)) {
                dept.specimens.forEach((s) => {
                  const sName = s.specimenName.trim();
                  if (!sgEntry.specimenMap.has(sName)) {
                    sgEntry.specimenMap.set(sName, {
                      name: sName,
                      dayCounts: new Array(filteredDaysHeader.length).fill(0),
                      total: 0,
                      clearBreakdown: createClearBreakdown(filteredDaysHeader.length),
                    });
                  }
                  accumulateEntryDayCounts(sgEntry.specimenMap.get(sName)!, s, dayIdx, patientType, recordTypeFilter);
                });
              }
            }
          });

          if (!isDeptFiltered) {
            accumulateEntryDayCounts(sgEntry, sg, dayIdx, patientType, recordTypeFilter);
            if (Array.isArray(sg.specimens)) {
              sg.specimens.forEach((s) => {
                const sName = s.specimenName.trim();
                if (!sgEntry.specimenMap.has(sName)) {
                  sgEntry.specimenMap.set(sName, {
                    name: sName,
                    dayCounts: new Array(filteredDaysHeader.length).fill(0),
                    total: 0,
                    clearBreakdown: createClearBreakdown(filteredDaysHeader.length),
                  });
                }
                accumulateEntryDayCounts(sgEntry.specimenMap.get(sName)!, s, dayIdx, patientType, recordTypeFilter);
              });
            }
          }
        });
      });

      const rows: MatrixRow[] = [];
      groupMap.forEach((entry, sgName) => {
        const sgMatchesSearch = !search || sgName.toLowerCase().includes(search);
        const sourceMap = showSpecimenList ? entry.specimenMap : entry.deptMap;
        const allSubRows: MatrixSubRow[] = Array.from(sourceMap.values())
          .filter((item) => item.total > 0)
          .map((item) => ({
            name: item.name,
            isSpecimenItem: showSpecimenList,
            dayCounts: item.dayCounts,
            total: item.total,
            clearBreakdown: item.clearBreakdown,
          }))
          .sort((a, b) => b.total - a.total);

        const subRows = sgMatchesSearch
          ? allSubRows
          : allSubRows.filter((sr) => sr.name.toLowerCase().includes(search));

        const avg = (entry.total / numDays).toFixed(1);
        if (entry.clearBreakdown) {
          entry.clearBreakdown.op.avg = (entry.clearBreakdown.op.total / numDays).toFixed(1);
          entry.clearBreakdown.ip.avg = (entry.clearBreakdown.ip.total / numDays).toFixed(1);
          entry.clearBreakdown.total.avg = (entry.clearBreakdown.total.total / numDays).toFixed(1);
        }

        if (entry.total > 0 && (sgMatchesSearch || subRows.length > 0)) {
          rows.push({
            id: `sg-${sgName}`,
            name: sgName,
            serviceGroupName: sgName,
            dayCounts: entry.dayCounts,
            total: entry.total,
            avg,
            subRows,
            matchesSearch: true,
            clearBreakdown: entry.clearBreakdown,
          });
        }
      });

      rows.sort((a, b) => b.total - a.total);
      return rows;
    } else {
      // Group by Department -> Service Group (side heading) -> Specimen Types (when showSpecimenList)
      const deptGroupMap = new Map<
        string,
        {
          departmentName: string;
          sgMap: Map<
            string,
            {
              serviceGroupName: string;
              dayCounts: number[];
              total: number;
              specimenMap: Map<string, ItemAccum>;
              clearBreakdown?: ReturnType<typeof createClearBreakdown>;
            }
          >;
          dayCounts: number[];
          total: number;
          clearBreakdown?: ReturnType<typeof createClearBreakdown>;
        }
      >();

      filteredDaysHeader.forEach((dayInfo, dayIdx) => {
        const rec = dayInfo.record;
        if (!rec) return;

        rec.serviceGroups.forEach((sg) => {
          let sgName = sg.serviceGroupName.trim();
          const collapsed = collapseLookup.get(sgName.toLowerCase());
          if (collapsed) sgName = collapsed;

          if (activeSgSet.size > 0 && !activeSgSet.has(sgName.toLowerCase())) return;
          if (!isSgAllowed(sgName)) return;

          sg.departments.forEach((dept) => {
            const dName = dept.departmentName.trim();
            if (!isDeptAllowed(dName)) return;

            if (!deptGroupMap.has(dName)) {
              deptGroupMap.set(dName, {
                departmentName: dName,
                sgMap: new Map(),
                dayCounts: new Array(filteredDaysHeader.length).fill(0),
                total: 0,
                clearBreakdown: createClearBreakdown(filteredDaysHeader.length),
              });
            }

            const deptEntry = deptGroupMap.get(dName)!;

            if (!deptEntry.sgMap.has(sgName)) {
              deptEntry.sgMap.set(sgName, {
                serviceGroupName: sgName,
                dayCounts: new Array(filteredDaysHeader.length).fill(0),
                total: 0,
                specimenMap: new Map(),
                clearBreakdown: createClearBreakdown(filteredDaysHeader.length),
              });
            }

            const sgSubEntry = deptEntry.sgMap.get(sgName)!;
            accumulateEntryDayCounts(deptEntry, dept, dayIdx, patientType, recordTypeFilter);
            accumulateEntryDayCounts(sgSubEntry, dept, dayIdx, patientType, recordTypeFilter);

            if (Array.isArray(dept.specimens)) {
              dept.specimens.forEach((s) => {
                const sName = s.specimenName.trim();
                if (!sgSubEntry.specimenMap.has(sName)) {
                  sgSubEntry.specimenMap.set(sName, {
                    name: sName,
                    dayCounts: new Array(filteredDaysHeader.length).fill(0),
                    total: 0,
                    clearBreakdown: createClearBreakdown(filteredDaysHeader.length),
                  });
                }
                accumulateEntryDayCounts(sgSubEntry.specimenMap.get(sName)!, s, dayIdx, patientType, recordTypeFilter);
              });
            }
          });
        });
      });

      const rows: MatrixRow[] = [];
      deptGroupMap.forEach((entry, dName) => {
        const deptMatchesSearch = !search || dName.toLowerCase().includes(search);
        const subRows: MatrixSubRow[] = [];

        Array.from(entry.sgMap.values()).forEach((sg) => {
          if (sg.total <= 0) return;

          const sgMatchesSearch = deptMatchesSearch || sg.serviceGroupName.toLowerCase().includes(search);
          let nestedItems: MatrixSubRow[] | undefined;

          if (showSpecimenList) {
            const allSpecItems: MatrixSubRow[] = Array.from(sg.specimenMap.values())
              .filter((s) => s.total > 0)
              .map((s) => ({
                name: s.name,
                isSpecimenItem: true,
                dayCounts: s.dayCounts,
                total: s.total,
                clearBreakdown: s.clearBreakdown,
              }))
              .sort((a, b) => b.total - a.total);

            nestedItems = sgMatchesSearch
              ? allSpecItems
              : allSpecItems.filter((s) => s.name.toLowerCase().includes(search));
          }

          if (sgMatchesSearch || (nestedItems && nestedItems.length > 0)) {
            subRows.push({
              id: `dept-${dName}-sg-${sg.serviceGroupName}`,
              name: sg.serviceGroupName,
              isServiceGroupHeader: showSpecimenList,
              dayCounts: sg.dayCounts,
              total: sg.total,
              clearBreakdown: sg.clearBreakdown,
              nestedItems,
            });
          }
        });

        subRows.sort((a, b) => b.total - a.total);

        const avg = (entry.total / numDays).toFixed(1);
        if (entry.clearBreakdown) {
          entry.clearBreakdown.op.avg = (entry.clearBreakdown.op.total / numDays).toFixed(1);
          entry.clearBreakdown.ip.avg = (entry.clearBreakdown.ip.total / numDays).toFixed(1);
          entry.clearBreakdown.total.avg = (entry.clearBreakdown.total.total / numDays).toFixed(1);
        }

        if (entry.total > 0 && (deptMatchesSearch || subRows.length > 0)) {
          rows.push({
            id: `dept-${dName}`,
            name: dName,
            serviceGroupName: dName,
            dayCounts: entry.dayCounts,
            total: entry.total,
            avg,
            subRows,
            matchesSearch: true,
            clearBreakdown: entry.clearBreakdown,
          });
        }
      });

      rows.sort((a, b) => b.total - a.total);
      return rows;
    }
  }, [
    filteredDaysHeader,
    groupBy,
    searchTerm,
    patientType,
    recordTypeFilter,
    collapseLookup,
    activeSgSet,
    selectedServiceGroups,
    selectedDepartments,
    showSpecimenList,
  ]);

  // Compute dailyTotals for footer sum
  const { dailyTotals, grandTotalMonth, dailyOpTotals, dailyIpTotals, grandOpMonth, grandIpMonth } = useMemo(() => {
    const numDays = filteredDaysHeader.length;
    const totals = new Array(numDays).fill(0);
    const opTotals = new Array(numDays).fill(0);
    const ipTotals = new Array(numDays).fill(0);

    let grand = 0;
    let grandOp = 0;
    let grandIp = 0;

    matrixRows.forEach((row) => {
      grand += row.total;
      row.dayCounts.forEach((c, idx) => {
        totals[idx] += c;
      });

      if (row.clearBreakdown) {
        grandOp += row.clearBreakdown.op.total;
        grandIp += row.clearBreakdown.ip.total;
        row.clearBreakdown.op.dayCounts.forEach((c, idx) => {
          opTotals[idx] += c;
        });
        row.clearBreakdown.ip.dayCounts.forEach((c, idx) => {
          ipTotals[idx] += c;
        });
      }
    });

    return {
      dailyTotals: totals,
      grandTotalMonth: grand,
      dailyOpTotals: opTotals,
      dailyIpTotals: ipTotals,
      grandOpMonth: grandOp,
      grandIpMonth: grandIp,
    };
  }, [matrixRows, filteredDaysHeader.length]);

  // Expand / collapse helpers
  const toggleGroupExpand = (groupId: string) => {
    setExpandedGroups((prev) => ({
      ...prev,
      [groupId]: !prev[groupId],
    }));
  };

  const toggleSubGroupExpand = (subGroupId: string) => {
    setCollapsedSubGroups((prev) => ({
      ...prev,
      [subGroupId]: !prev[subGroupId],
    }));
  };

  const allExpanded = useMemo(() => {
    if (matrixRows.length === 0) return false;
    return matrixRows.every((r) => expandedGroups[r.id]);
  }, [matrixRows, expandedGroups]);

  const handleToggleExpandAll = () => {
    if (allExpanded) {
      setExpandedGroups({});
    } else {
      const next: Record<string, boolean> = {};
      matrixRows.forEach((r) => {
        next[r.id] = true;
      });
      setExpandedGroups(next);
      setCollapsedSubGroups({});
    }
  };

  const handleToggleSpecimenList = (checked: boolean) => {
    setShowSpecimenList(checked);
    if (checked) {
      const next: Record<string, boolean> = {};
      matrixRows.forEach((r) => {
        next[r.id] = true;
      });
      setExpandedGroups(next);
      setCollapsedSubGroups({});
    }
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

  const openFilterModal = () => {
    setDraftMonthKey(selectedMonthKey);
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

  // Date Selection for Deletion
  const toggleDateSelection = (dateIso: string) => {
    setSelectedDates((prev) =>
      prev.includes(dateIso) ? prev.filter((d) => d !== dateIso) : [...prev, dateIso]
    );
  };

  const availableDataDates = useMemo(() => {
    return filteredDaysHeader.filter((d) => d.hasData).map((d) => d.dateIso);
  }, [filteredDaysHeader]);

  const areAllDataDatesSelected = useMemo(() => {
    if (availableDataDates.length === 0) return false;
    return availableDataDates.every((d) => selectedDates.includes(d));
  }, [availableDataDates, selectedDates]);

  const handleToggleSelectAll = () => {
    if (areAllDataDatesSelected) {
      setSelectedDates([]);
    } else {
      setSelectedDates(availableDataDates);
    }
  };

  const handleDeleteSelectedDates = async () => {
    if (selectedDates.length === 0) return;
    const confirmMsg = `Are you sure you want to delete specimen data for ${selectedDates.length} selected date(s)?`;
    if (!window.confirm(confirmMsg)) return;

    setIsLoading(true);
    try {
      const res = await fetch("/api/masters/specimen-count", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dates: selectedDates }),
      });
      if (res.ok) {
        showNotification("success", `Successfully deleted ${selectedDates.length} date(s).`);
        setSelectedDates([]);
        await fetchMasterData(selectedMonthKey);
      } else {
        const err = await res.json();
        showNotification("error", err.error || "Failed to delete dates.");
      }
    } catch (e) {
      console.error(e);
      showNotification("error", "Error connecting to server to delete dates.");
    } finally {
      setIsLoading(false);
    }
  };

  // Export to Excel
  const handleExportExcel = () => {
    if (matrixRows.length === 0) {
      showNotification("error", "No data to export");
      return;
    }

    const headers: string[] = [
      showSpecimenList
        ? (groupBy === "department" ? "Department / Group / Specimen" : "Service Group / Specimen")
        : (groupBy === "department" ? "Department / Service Group" : "Service Group / Department"),
    ];

    if (patientType === "Clear") {
      filteredDaysHeader.forEach((d) => {
        headers.push(`${d.dayNum} (${d.weekday}) OP`);
        headers.push(`${d.dayNum} (${d.weekday}) IP`);
        headers.push(`${d.dayNum} (${d.weekday}) Total`);
      });
      headers.push("Total OP", "Total IP", "Grand Total", "Daily Avg");
    } else {
      filteredDaysHeader.forEach((d) => {
        headers.push(`${d.dayNum} (${d.weekday})`);
      });
      headers.push("Month Total", "Daily Avg");
    }

    const dataRows: Array<Array<string | number>> = [];

    const pushRowToExcel = (label: string, item: MatrixSubRow) => {
      const excelRow: Array<string | number> = [label];
      if (patientType === "Clear" && item.clearBreakdown) {
        filteredDaysHeader.forEach((_, idx) => {
          excelRow.push(
            item.clearBreakdown!.op.dayCounts[idx] || 0,
            item.clearBreakdown!.ip.dayCounts[idx] || 0,
            item.clearBreakdown!.total.dayCounts[idx] || 0
          );
        });
        excelRow.push(
          item.clearBreakdown.op.total,
          item.clearBreakdown.ip.total,
          item.clearBreakdown.total.total,
          (item.total / (filteredDaysHeader.length || 1)).toFixed(1)
        );
      } else {
        item.dayCounts.forEach((c) => excelRow.push(c));
        excelRow.push(item.total, (item.total / (filteredDaysHeader.length || 1)).toFixed(1));
      }
      dataRows.push(excelRow);
    };

    matrixRows.forEach((row) => {
      const parentRow: Array<string | number> = [row.name];
      if (patientType === "Clear" && row.clearBreakdown) {
        filteredDaysHeader.forEach((_, idx) => {
          parentRow.push(
            row.clearBreakdown!.op.dayCounts[idx] || 0,
            row.clearBreakdown!.ip.dayCounts[idx] || 0,
            row.clearBreakdown!.total.dayCounts[idx] || 0
          );
        });
        parentRow.push(
          row.clearBreakdown.op.total,
          row.clearBreakdown.ip.total,
          row.clearBreakdown.total.total,
          row.avg
        );
      } else {
        row.dayCounts.forEach((c) => parentRow.push(c));
        parentRow.push(row.total, row.avg);
      }
      dataRows.push(parentRow);

      row.subRows.forEach((sr) => {
        pushRowToExcel(`  ↳ ${sr.name}`, sr);
        if (sr.nestedItems && sr.nestedItems.length > 0) {
          sr.nestedItems.forEach((specRow) => {
            pushRowToExcel(`      • ${specRow.name}`, specRow);
          });
        }
      });
    });

    const summaryRow: Array<string | number> = ["TOTAL SPECIMENS"];
    if (patientType === "Clear") {
      filteredDaysHeader.forEach((_, idx) => {
        summaryRow.push(
          dailyOpTotals[idx] || 0,
          dailyIpTotals[idx] || 0,
          dailyTotals[idx] || 0
        );
      });
      summaryRow.push(
        grandOpMonth,
        grandIpMonth,
        grandTotalMonth,
        (grandTotalMonth / (filteredDaysHeader.length || 1)).toFixed(1)
      );
    } else {
      dailyTotals.forEach((t) => summaryRow.push(t));
      summaryRow.push(grandTotalMonth, (grandTotalMonth / (filteredDaysHeader.length || 1)).toFixed(1));
    }
    dataRows.push(summaryRow);

    const reportFileBase = buildMasterReportFileBaseName({
      sheetName: patientType === "Both" ? "Specimen Count Master Sheet" : `Specimen Count Master Sheet (${patientType})`,
      dateFilterStart,
      dateFilterEnd,
      activeDataDates: availableDataDates,
      monthDisplayTitle,
    });

    const ws = XLSX.utils.aoa_to_sheet([headers, ...dataRows]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Specimen_Count_Master");

    const fileName = `${reportFileBase}.xlsx`;
    XLSX.writeFile(wb, fileName);
    showNotification("success", `Exported to ${fileName}`);
  };

  const handlePrint = () => {
    const reportTitle = buildMasterReportFileBaseName({
      sheetName: patientType === "Both" ? "Specimen Count Master Sheet" : `Specimen Count Master Sheet (${patientType})`,
      dateFilterStart,
      dateFilterEnd,
      activeDataDates: availableDataDates,
      monthDisplayTitle,
    });
    printWithReportTitle(reportTitle);
  };

  return (
    <div className="flex flex-col h-full flex-1 min-h-0 max-h-full max-w-full mx-auto w-full p-2 sm:p-2.5 overflow-hidden master-page-root print:p-0 print:h-auto print:overflow-visible">
      {/* PRINT-SPECIFIC CSS RULES */}
      <style jsx global>{`
        @media print {
          @page {
            size: A4 landscape;
            margin: 6mm 5mm;
          }
          body {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            background-color: #ffffff !important;
            color: #000000 !important;
            margin: 0 !important;
            padding: 0 !important;
          }
          ::-webkit-scrollbar {
            display: none !important;
          }
          aside, nav, header, [data-sidebar="true"], .print\\:hidden, input {
            display: none !important;
          }
          html, body, #__next, div, main {
            overflow: visible !important;
            height: auto !important;
            max-height: none !important;
          }
          .master-page-root {
            display: block !important;
            width: 100% !important;
            max-width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            overflow: visible !important;
            height: auto !important;
            max-height: none !important;
          }
          .master-grid-box {
            border: none !important;
            box-shadow: none !important;
            border-radius: 0 !important;
            overflow: visible !important;
            height: auto !important;
            max-height: none !important;
          }
          .master-table-wrapper {
            overflow: visible !important;
            height: auto !important;
            max-height: none !important;
            border: none !important;
          }
          .master-main-table {
            border-collapse: collapse !important;
            width: 100% !important;
            table-layout: auto !important;
            font-size: 7pt !important;
            page-break-inside: auto !important;
          }
          .master-main-table.clear-mode-print {
            font-size: 5.5pt !important;
          }
          .master-main-table tr {
            page-break-inside: avoid !important;
            page-break-after: auto !important;
          }
          .master-main-table th,
          .master-main-table td {
            position: static !important;
            box-shadow: none !important;
            min-width: 0 !important;
            max-width: none !important;
            width: auto !important;
            white-space: nowrap !important;
            padding: 1.5px 2px !important;
            border: 0.5pt solid #475569 !important;
            color: #000000 !important;
            background: #ffffff !important;
            background-color: #ffffff !important;
            font-size: 6.8pt !important;
            line-height: 1.15 !important;
          }
          .master-main-table.clear-mode-print th,
          .master-main-table.clear-mode-print td {
            padding: 1px 1px !important;
            font-size: 5.3pt !important;
          }
          .master-main-table th:first-child,
          .master-main-table td:first-child {
            position: static !important;
            width: 165px !important;
            min-width: 150px !important;
            max-width: 210px !important;
            white-space: normal !important;
            word-break: break-word !important;
            overflow: visible !important;
            text-align: left !important;
            padding: 1.5px 4px !important;
            font-size: 7pt !important;
          }
          .master-main-table.clear-mode-print th:first-child,
          .master-main-table.clear-mode-print td:first-child {
            width: 115px !important;
            min-width: 105px !important;
            max-width: 135px !important;
            font-size: 5.8pt !important;
            padding: 1px 2px !important;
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
          .master-main-table thead th span {
            color: #000000 !important;
            font-size: inherit !important;
          }
          .master-main-table tfoot {
            display: table-footer-group !important;
          }
          .master-main-table tfoot td {
            background-color: #f8fafc !important;
            color: #000000 !important;
            font-weight: 800 !important;
            border: 0.5pt solid #334155 !important;
            font-size: 7pt !important;
          }
          .master-main-table.clear-mode-print tfoot td {
            font-size: 5.5pt !important;
          }
          .print-label-wrap {
            white-space: normal !important;
            overflow: visible !important;
            text-overflow: clip !important;
            word-break: break-word !important;
          }
          .dept-font-color {
            color: #3730a3 !important;
            font-weight: 800 !important;
          }
          .sg-font-color {
            color: #047857 !important;
            font-weight: 800 !important;
          }
          .font-tabular {
            font-variant-numeric: tabular-nums !important;
          }
        }
      `}</style>

      {/* TOP NOTIFICATION TOAST */}
      {notification && (
        <div
          className={`fixed top-4 right-4 z-50 px-3.5 py-2 rounded-lg shadow-xl text-xs font-semibold flex items-center gap-2 animate-in fade-in slide-in-from-top-2 duration-200 ${
            notification.type === "success"
              ? "bg-emerald-600 text-white"
              : "bg-rose-600 text-white"
          }`}
        >
          {notification.type === "success" ? <Check className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
          <span>{notification.message}</span>
        </div>
      )}

      {/* PAGE HEADER: Controls & Actions */}
      <div className="shrink-0 pb-1.5 z-20 print:hidden">
        <div className="bg-white rounded-lg border border-slate-200 shadow-xs px-2.5 py-1.5">
          <div className="flex items-center justify-between gap-1.5 flex-nowrap overflow-x-auto overflow-y-hidden">

            {/* Left: Icon & Filter Controls */}
            <div className="flex items-center gap-1.5 shrink-0">
              <div className="h-6 w-6 rounded-md bg-emerald-600/10 border border-emerald-600/20 flex items-center justify-center text-emerald-600 shrink-0" title="Specimen Count Master">
                <TestTube2 className="h-3.5 w-3.5" />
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
                {(["Both", "OP", "IP", "Clear"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPatientType(m)}
                    className={`px-1.5 py-0.5 rounded transition-all ${
                      patientType === m
                        ? "bg-white text-emerald-800 shadow-2xs font-black"
                        : "text-slate-600 hover:text-slate-900 font-semibold"
                    }`}
                    title={
                      m === "Both"
                        ? "Show combined specimen counts (Both OP & IP)"
                        : m === "Clear"
                        ? "Show detailed OP, IP, and Total specimen report"
                        : `Show ${m} specimen counts only`
                    }
                  >
                    {m}
                  </button>
                ))}
              </div>

              {/* Group By Toggle: Service Groups vs Departments */}
              <div className="flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200 shrink-0 text-[8.5px] font-bold">
                <button
                  type="button"
                  onClick={() => setGroupBy("serviceGroup")}
                  className={`px-1.5 py-0.5 rounded transition-all ${
                    groupBy === "serviceGroup"
                      ? "bg-white text-emerald-800 shadow-2xs font-black"
                      : "text-slate-600 hover:text-slate-900 font-semibold"
                  }`}
                  title="Group by Service Group with Department / Specimen drilldown"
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
                  title="Group by Department with Service Group / Specimen drilldown"
                >
                  Departments
                </button>
              </div>

              {/* Specimen List Checkbox Toggle */}
              <label
                className={`flex items-center gap-1 px-1.5 py-0.5 rounded-md border transition-all text-[8.5px] font-bold cursor-pointer select-none shrink-0 ${
                  showSpecimenList
                    ? "bg-white border-emerald-600/30 text-emerald-800 shadow-2xs font-black"
                    : "bg-slate-100 border-slate-200 text-slate-600 hover:text-slate-900 font-semibold"
                }`}
                title="Show individual specimen types (Serum, EDTA, Urine, etc.) under each group"
              >
                <input
                  type="checkbox"
                  checked={showSpecimenList}
                  onChange={(e) => handleToggleSpecimenList(e.target.checked)}
                  className="h-2.5 w-2.5 rounded border-slate-300 text-emerald-600 focus:ring-0 cursor-pointer accent-emerald-600"
                />
                <span>Specimen list</span>
              </label>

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
            </div>

            {/* Right: Search, Export, Print, Refresh */}
            <div className="flex items-center gap-1 shrink-0">
              {/* Search Box */}
              <div className="flex items-center gap-1 bg-slate-100 rounded-md px-1.5 py-0.5 border border-slate-200 w-28 sm:w-36 shrink-0">
                <Search className="h-3 w-3 text-slate-400 shrink-0" />
                <input
                  type="text"
                  placeholder={showSpecimenList ? "Search specimen or group..." : "Search group..."}
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="bg-transparent border-none outline-none text-[9.5px] w-full text-slate-700 placeholder-slate-400 font-medium"
                />
              </div>

              {/* Export to Excel (Icon Only) */}
              <button
                type="button"
                onClick={handleExportExcel}
                className="p-1 text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md transition-colors shrink-0"
                title="Export Specimen Master Sheet (1-31 Days) to Excel"
              >
                <Download className="h-3.5 w-3.5" />
              </button>

              {/* Print Button (Icon Only) */}
              <button
                type="button"
                onClick={handlePrint}
                className="p-1 text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md transition-colors shrink-0"
                title="Print Master Table"
              >
                <Printer className="h-3.5 w-3.5" />
              </button>

              {/* Refresh / Sync with Test List Button */}
              <button
                type="button"
                onClick={() => fetchMasterData(selectedMonthKey, true)}
                disabled={isLoading}
                className="p-1 text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md transition-colors shrink-0"
                title="Refresh and recalculate specimen counts from Test List mappings"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin text-emerald-600" : ""}`} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* DELETE SELECTED DATES BAR */}
      {selectedDates.length > 0 && (
        <div className="shrink-0 mb-1.5 px-3 py-1.5 bg-rose-50 border border-rose-200 rounded-lg flex items-center justify-between text-xs print:hidden animate-in fade-in duration-150">
          <div className="flex items-center gap-2 text-rose-800 font-bold">
            <Trash2 className="h-3.5 w-3.5" />
            <span>{selectedDates.length} date column(s) selected for deletion</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedDates([])}
              className="px-2 py-0.5 rounded text-[10px] font-bold text-slate-600 hover:bg-rose-100"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleDeleteSelectedDates}
              className="px-2.5 py-0.5 rounded text-[10px] font-bold bg-rose-600 text-white hover:bg-rose-700 shadow-2xs"
            >
              Delete Selected
            </button>
          </div>
        </div>
      )}

      {/* PRINT-ONLY OFFICIAL HOSPITAL REPORT HEADER */}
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

        {/* Clean Report Name & Information Row */}
        <div className="mt-2 pt-1 border-t border-slate-300 flex items-baseline justify-between">
          <div>
            <h2 className="text-sm font-black uppercase tracking-wide text-black">
              {patientType === "OP"
                ? "SPECIMEN COUNT REPORT - OP"
                : patientType === "IP"
                ? "SPECIMEN COUNT REPORT - IP"
                : patientType === "Clear"
                ? "SPECIMEN COUNT REPORT - OP, IP & TOTAL"
                : "SPECIMEN COUNT REPORT - OP & IP"}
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
              Total Specimens: <strong className="text-black">{grandTotalMonth.toLocaleString()}</strong>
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
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <TestTube2 className="h-10 w-10 text-slate-300 mb-2" />
            <h3 className="text-sm font-bold text-slate-700">
              {isLoading ? "Calculating Specimen Counts..." : "No Specimen Count Records Found"}
            </h3>
            <p className="text-xs text-slate-400 max-w-sm mt-1">
              {isLoading
                ? "Grouping bills by Service Group and Specimen Type from Test List..."
                : "No specimen data matches the current period or active filters. Adjust your filter selection or date range."}
            </p>
          </div>
        ) : (
          <div className="flex-1 overflow-auto master-table-wrapper select-text">
            <table className={`w-full border-collapse text-left text-slate-800 text-[9.5px] master-main-table ${patientType === "Clear" ? "clear-mode-print" : ""}`}>

              {/* THEAD */}
              <thead className="sticky top-0 z-30 bg-slate-900 text-slate-100 shadow-xs uppercase tracking-wider text-[8.5px] select-none">
                {patientType === "Clear" ? (
                  <>
                    <tr className="border-b border-slate-800">
                      <th
                        rowSpan={2}
                        className="sticky left-0 z-40 bg-slate-900 px-2 py-1.5 text-left font-black tracking-wider border-r border-slate-800 w-[200px] sm:w-[240px] min-w-[200px] sm:min-w-[240px] max-w-[200px] sm:max-w-[240px] shadow-[2px_0_4px_rgba(0,0,0,0.15)]"
                      >
                        <div className="flex items-center justify-between">
                          <span className={groupBy === "department" ? "text-indigo-300" : "text-emerald-300"}>
                            {showSpecimenList
                              ? (groupBy === "department" ? "Department / Group / Specimen" : "Service Group / Specimen")
                              : (groupBy === "department" ? "Department / Service Group" : "Service Group / Department")}
                          </span>
                          <button
                            type="button"
                            onClick={handleToggleSelectAll}
                            className={`text-[7.5px] font-bold px-1 py-0.5 rounded transition-colors shrink-0 print:hidden ${
                              areAllDataDatesSelected
                                ? "bg-slate-700 text-white hover:bg-slate-600"
                                : "text-slate-400 hover:text-white hover:bg-slate-800"
                            }`}
                            title={areAllDataDatesSelected ? "Deselect all dates" : "Select all active dates"}
                          >
                            {areAllDataDatesSelected ? "Deselect All" : "Select All"}
                          </button>
                        </div>
                      </th>

                      {filteredDaysHeader.map((d) => (
                        <th
                          key={d.dayNum}
                          colSpan={3}
                          className={`px-1 py-0.5 text-center font-bold border-r border-slate-800 ${
                            d.isSunday
                              ? "bg-slate-950 text-rose-300"
                              : d.hasData
                              ? "text-slate-200"
                              : "text-slate-500 opacity-60"
                          }`}
                        >
                          <div className="flex items-center justify-center gap-1">
                            <input
                              type="checkbox"
                              checked={selectedDates.includes(d.dateIso)}
                              onChange={() => toggleDateSelection(d.dateIso)}
                              disabled={!d.hasData}
                              className="h-2.5 w-2.5 rounded border-slate-600 bg-slate-800 text-blue-600 focus:ring-0 cursor-pointer accent-blue-600 disabled:opacity-20 disabled:cursor-not-allowed print:hidden"
                              title={d.hasData ? `Select ${d.dayNum} for deletion` : "No data"}
                            />
                            <span className="font-black text-[9px]">{d.dayNum}</span>
                            <span className="text-[7.5px] opacity-75">({d.weekday})</span>
                          </div>
                        </th>
                      ))}

                      <th
                        colSpan={3}
                        className="sticky right-[36px] z-40 bg-slate-900 px-1.5 py-1 text-center font-black text-white border-l border-slate-800"
                      >
                        Month Totals
                      </th>
                      <th
                        rowSpan={2}
                        className="sticky right-0 z-40 bg-slate-900 px-1 py-1 text-right font-black text-slate-300 border-l border-slate-800 shadow-[-2px_0_4px_rgba(0,0,0,0.15)] min-w-[36px] max-w-[36px]"
                      >
                        Daily Avg
                      </th>
                    </tr>

                    <tr className="border-b border-slate-800 bg-slate-950/80 text-[7px] text-slate-400 font-extrabold text-center">
                      {filteredDaysHeader.map((d) => (
                        <React.Fragment key={`sub-${d.dayNum}`}>
                          <th className="px-0.5 py-0.5 border-r border-slate-800 text-blue-400 min-w-[26px] max-w-[32px]">
                            OP
                          </th>
                          <th className="px-0.5 py-0.5 border-r border-slate-800 text-teal-400 min-w-[26px] max-w-[32px]">
                            IP
                          </th>
                          <th className="px-0.5 py-0.5 border-r border-slate-700 text-white font-black min-w-[28px] max-w-[36px] bg-slate-900/60">
                            Tot
                          </th>
                        </React.Fragment>
                      ))}
                      <th className="sticky right-[120px] z-40 bg-slate-950 px-1 py-0.5 text-right font-black text-blue-300 border-l border-slate-800 min-w-[42px] max-w-[42px]">
                        OP
                      </th>
                      <th className="sticky right-[78px] z-40 bg-slate-950 px-1 py-0.5 text-right font-black text-teal-300 border-l border-slate-800 min-w-[42px] max-w-[42px]">
                        IP
                      </th>
                      <th className="sticky right-[36px] z-40 bg-slate-950 px-1 py-0.5 text-right font-black text-white border-l border-slate-800 min-w-[42px] max-w-[42px]">
                        Tot
                      </th>
                    </tr>
                  </>
                ) : (
                  <tr className="border-b border-slate-800">
                    <th className="sticky left-0 z-40 bg-slate-900 px-2 py-1.5 text-left font-black tracking-wider border-r border-slate-800 w-[200px] sm:w-[240px] min-w-[200px] sm:min-w-[240px] max-w-[200px] sm:max-w-[240px] shadow-[2px_0_4px_rgba(0,0,0,0.15)]">
                      <div className="flex items-center justify-between">
                        <span className={groupBy === "department" ? "text-indigo-300" : "text-emerald-300"}>
                          {showSpecimenList
                            ? (groupBy === "department" ? "Department / Group / Specimen" : "Service Group / Specimen")
                            : (groupBy === "department" ? "Department / Service Group" : "Service Group / Department")}
                        </span>
                        <button
                          type="button"
                          onClick={handleToggleSelectAll}
                          className={`text-[7.5px] font-bold px-1 py-0.5 rounded transition-colors shrink-0 print:hidden ${
                            areAllDataDatesSelected
                              ? "bg-slate-700 text-white hover:bg-slate-600"
                              : "text-slate-400 hover:text-white hover:bg-slate-800"
                          }`}
                          title={areAllDataDatesSelected ? "Deselect all dates" : "Select all active dates"}
                        >
                          {areAllDataDatesSelected ? "Deselect All" : "Select All"}
                        </button>
                      </div>
                    </th>

                    {filteredDaysHeader.map((d) => (
                      <th
                        key={d.dayNum}
                        className={`px-1 py-1 text-center font-bold border-r border-slate-800 min-w-[30px] max-w-[36px] transition-colors ${
                          d.isSunday
                            ? "bg-slate-950 text-rose-300"
                            : d.hasData
                            ? "text-slate-200"
                            : "text-slate-500 opacity-60"
                        }`}
                      >
                        <div className="flex flex-col items-center">
                          <input
                            type="checkbox"
                            checked={selectedDates.includes(d.dateIso)}
                            onChange={() => toggleDateSelection(d.dateIso)}
                            disabled={!d.hasData}
                            className="h-2.5 w-2.5 rounded border-slate-600 bg-slate-800 text-blue-600 focus:ring-0 cursor-pointer accent-blue-600 disabled:opacity-20 disabled:cursor-not-allowed print:hidden mb-0.5"
                            title={d.hasData ? `Select ${d.dayNum} for deletion` : "No data"}
                          />
                          <span className="font-black text-[9px]">{d.dayNum}</span>
                          <span className="text-[7.5px] opacity-75">{d.weekday}</span>
                        </div>
                      </th>
                    ))}

                    <th className="sticky right-12 z-30 bg-slate-900 px-2 py-1.5 text-right font-black text-white border-l border-slate-800 shadow-[-2px_0_4px_rgba(0,0,0,0.15)] min-w-[48px] max-w-[60px]">
                      Total
                    </th>
                    <th className="sticky right-0 z-30 bg-slate-900 px-1.5 py-1.5 text-right font-bold text-slate-300 border-l border-slate-800 shadow-[-2px_0_4px_rgba(0,0,0,0.15)] min-w-[36px] max-w-[42px]">
                      Avg
                    </th>
                  </tr>
                )}
              </thead>

              {/* TBODY */}
              <tbody className="divide-y divide-slate-200/70">
                {matrixRows.map((row) => {
                  const isExpanded = Boolean(expandedGroups[row.id]);
                  const hasSubRows = row.subRows.length > 0;

                  const renderDataCells = (
                    item: MatrixSubRow,
                    keyPrefix: string,
                    stickyBg: string,
                    isHeading: boolean
                  ) =>
                    patientType === "Clear" && item.clearBreakdown ? (
                      <>
                        {filteredDaysHeader.map((_, dayIdx) => {
                          const op = item.clearBreakdown!.op.dayCounts[dayIdx] || 0;
                          const ip = item.clearBreakdown!.ip.dayCounts[dayIdx] || 0;
                          const tot = item.clearBreakdown!.total.dayCounts[dayIdx] || 0;

                          return (
                            <React.Fragment key={`${keyPrefix}-clear-${dayIdx}`}>
                              <td className="px-0.5 py-0.5 text-center font-tabular text-[7.5px] text-black border-r border-slate-200 min-w-[26px] max-w-[32px]">
                                {op > 0 ? op : "-"}
                              </td>
                              <td className="px-0.5 py-0.5 text-center font-tabular text-[7.5px] text-black border-r border-slate-200 min-w-[26px] max-w-[32px]">
                                {ip > 0 ? ip : "-"}
                              </td>
                              <td className={`px-0.5 py-0.5 text-center font-tabular text-[8px] ${isHeading ? "font-bold" : "font-semibold"} text-black border-r border-slate-300 min-w-[28px] max-w-[36px]`}>
                                {tot > 0 ? tot : "-"}
                              </td>
                            </React.Fragment>
                          );
                        })}
                        <td className={`sticky right-[120px] z-10 ${stickyBg} px-1 py-0.5 text-right font-tabular text-[8.5px] ${isHeading ? "font-bold" : ""} text-black border-l border-slate-200 min-w-[42px] max-w-[42px] print:bg-transparent`}>
                          {item.clearBreakdown.op.total.toLocaleString()}
                        </td>
                        <td className={`sticky right-[78px] z-10 ${stickyBg} px-1 py-0.5 text-right font-tabular text-[8.5px] ${isHeading ? "font-bold" : ""} text-black border-l border-slate-200 min-w-[42px] max-w-[42px] print:bg-transparent`}>
                          {item.clearBreakdown.ip.total.toLocaleString()}
                        </td>
                        <td className={`sticky right-[36px] z-10 ${stickyBg} px-1 py-0.5 text-right font-tabular text-[8.5px] ${isHeading ? "font-black" : "font-bold"} text-black border-l border-slate-300 min-w-[42px] max-w-[42px] print:bg-transparent`}>
                          {item.clearBreakdown.total.total.toLocaleString()}
                        </td>
                        <td className={`sticky right-0 z-10 ${stickyBg} px-1 py-0.5 text-right font-tabular text-[8px] ${isHeading ? "font-bold" : ""} text-black border-l border-slate-200 shadow-[-2px_0_4px_rgba(0,0,0,0.04)] min-w-[36px] max-w-[36px] print:bg-transparent print:shadow-none`}>
                          {(item.total / (filteredDaysHeader.length || 1)).toFixed(1)}
                        </td>
                      </>
                    ) : (
                      <>
                        {item.dayCounts.map((val, idx) => (
                          <td
                            key={idx}
                            className={`px-1 py-0.5 text-center font-tabular text-[8px] border-r border-slate-200 min-w-[30px] max-w-[36px] text-black ${isHeading ? "font-bold" : ""}`}
                          >
                            {val > 0 ? val : "-"}
                          </td>
                        ))}
                        <td className={`sticky right-12 z-10 ${stickyBg} px-2 py-0.5 text-right font-tabular text-[8.5px] ${isHeading ? "font-black" : "font-bold"} text-black border-l border-slate-300 shadow-[-2px_0_4px_rgba(0,0,0,0.04)] min-w-[48px] max-w-[60px] print:bg-transparent print:shadow-none`}>
                          {item.total.toLocaleString()}
                        </td>
                        <td className={`sticky right-0 z-10 ${stickyBg} px-1.5 py-0.5 text-right font-tabular text-[8px] ${isHeading ? "font-bold" : ""} text-black border-l border-slate-200 shadow-[-2px_0_4px_rgba(0,0,0,0.04)] min-w-[36px] max-w-[42px] print:bg-transparent print:shadow-none`}>
                          {(item.total / (filteredDaysHeader.length || 1)).toFixed(1)}
                        </td>
                      </>
                    );

                  return (
                    <React.Fragment key={row.id}>
                      {/* PARENT ROW */}
                      <tr className="hover:bg-slate-50 transition-colors group">
                        <td className="sticky left-0 z-20 bg-white group-hover:bg-slate-50 px-2 py-1 border-r border-slate-200 w-[200px] sm:w-[240px] min-w-[200px] sm:min-w-[240px] max-w-[200px] sm:max-w-[240px] shadow-[2px_0_4px_rgba(0,0,0,0.06)] print:shadow-none print:bg-transparent">
                          <div className="flex items-center gap-1.5 min-w-0 print:block">
                            {hasSubRows ? (
                              <button
                                type="button"
                                onClick={() => toggleGroupExpand(row.id)}
                                className={`print:hidden p-0.5 rounded hover:bg-slate-200/60 transition-transform shrink-0 cursor-pointer ${
                                  groupBy === "department" ? "text-indigo-500" : "text-emerald-600"
                                }`}
                              >
                                {isExpanded ? (
                                  <ChevronDown className="h-3.5 w-3.5" />
                                ) : (
                                  <ChevronRight className="h-3.5 w-3.5" />
                                )}
                              </button>
                            ) : (
                              <div className="w-3.5 shrink-0 print:hidden" />
                            )}
                            <span
                              className={`truncate print-label-wrap ${
                                groupBy === "department"
                                  ? "text-indigo-700 font-bold dept-font-color"
                                  : "text-emerald-700 font-bold sg-font-color"
                              }`}
                              title={row.name}
                            >
                              {row.name}
                            </span>
                          </div>
                        </td>

                        {patientType === "Clear" && row.clearBreakdown ? (
                          <>
                            {filteredDaysHeader.map((_, dayIdx) => {
                              const op = row.clearBreakdown!.op.dayCounts[dayIdx] || 0;
                              const ip = row.clearBreakdown!.ip.dayCounts[dayIdx] || 0;
                              const tot = row.clearBreakdown!.total.dayCounts[dayIdx] || 0;

                              return (
                                <React.Fragment key={`clear-${row.id}-${dayIdx}`}>
                                  <td className="px-0.5 py-1 text-center font-tabular text-[8px] text-black border-r border-slate-200 min-w-[26px] max-w-[32px]">
                                    {op > 0 ? op : "-"}
                                  </td>
                                  <td className="px-0.5 py-1 text-center font-tabular text-[8px] text-black border-r border-slate-200 min-w-[26px] max-w-[32px]">
                                    {ip > 0 ? ip : "-"}
                                  </td>
                                  <td className="px-0.5 py-1 text-center font-tabular text-[8.5px] font-bold text-black border-r border-slate-300 min-w-[28px] max-w-[36px] bg-slate-50/50 print:bg-transparent">
                                    {tot > 0 ? tot : "-"}
                                  </td>
                                </React.Fragment>
                              );
                            })}
                            <td className="sticky right-[120px] z-20 bg-white group-hover:bg-slate-50 px-1 py-1 text-right font-tabular text-[9px] font-bold text-black border-l border-slate-200 min-w-[42px] max-w-[42px] print:bg-transparent">
                              {row.clearBreakdown.op.total.toLocaleString()}
                            </td>
                            <td className="sticky right-[78px] z-20 bg-white group-hover:bg-slate-50 px-1 py-1 text-right font-tabular text-[9px] font-bold text-black border-l border-slate-200 min-w-[42px] max-w-[42px] print:bg-transparent">
                              {row.clearBreakdown.ip.total.toLocaleString()}
                            </td>
                            <td className="sticky right-[36px] z-20 bg-white group-hover:bg-slate-50 px-1 py-1 text-right font-tabular text-[9.5px] font-black text-black border-l border-slate-300 min-w-[42px] max-w-[42px] print:bg-transparent">
                              {row.clearBreakdown.total.total.toLocaleString()}
                            </td>
                            <td className="sticky right-0 z-20 bg-white group-hover:bg-slate-50 px-1 py-1 text-right font-tabular text-[8.5px] font-bold text-black border-l border-slate-200 shadow-[-2px_0_4px_rgba(0,0,0,0.06)] min-w-[36px] max-w-[36px] print:shadow-none print:bg-transparent">
                              {row.avg}
                            </td>
                          </>
                        ) : (
                          <>
                            {row.dayCounts.map((val, idx) => (
                              <td
                                key={idx}
                                className={`px-1 py-1 text-center font-tabular text-[9px] border-r border-slate-200 min-w-[30px] max-w-[36px] ${
                                  filteredDaysHeader[idx]?.isSunday ? "bg-rose-50/30 print:bg-transparent" : ""
                                } text-black font-semibold`}
                              >
                                {val > 0 ? val : "-"}
                              </td>
                            ))}
                            <td className="sticky right-12 z-20 bg-white group-hover:bg-slate-50 px-2 py-1 text-right font-tabular text-[9.5px] font-black text-black border-l border-slate-300 shadow-[-2px_0_4px_rgba(0,0,0,0.06)] min-w-[48px] max-w-[60px] print:shadow-none print:bg-transparent">
                              {row.total.toLocaleString()}
                            </td>
                            <td className="sticky right-0 z-20 bg-white group-hover:bg-slate-50 px-1.5 py-1 text-right font-tabular text-[8.5px] font-bold text-black border-l border-slate-200 shadow-[-2px_0_4px_rgba(0,0,0,0.06)] min-w-[36px] max-w-[42px] print:shadow-none print:bg-transparent">
                              {row.avg}
                            </td>
                          </>
                        )}
                      </tr>

                      {/* SUB ROWS (Expandable Departments / Specimens / Service Group Side Headings + Nested Specimens) */}
                      {isExpanded &&
                        row.subRows.map((sr, subIdx) => {
                          const isSgSideHeading = Boolean(sr.isServiceGroupHeader);
                          const hasNestedItems = Boolean(sr.nestedItems && sr.nestedItems.length > 0);
                          const sgKey = sr.id || `${row.id}-sub-${subIdx}`;
                          const isNestedExpanded = !collapsedSubGroups[sgKey];
                          const specColor = sr.isSpecimenItem
                            ? specimenColorMap.get(sr.name.trim().toLowerCase()) || "#10b981"
                            : undefined;

                          return (
                            <React.Fragment key={sgKey}>
                              <tr
                                className={
                                  isSgSideHeading
                                    ? "bg-emerald-50/70 hover:bg-emerald-100/60 transition-colors"
                                    : "bg-slate-50/60 hover:bg-slate-100/60 transition-colors"
                                }
                              >
                                <td
                                  className={`sticky left-0 z-10 px-2 py-0.5 border-r border-slate-200 w-[200px] sm:w-[240px] min-w-[200px] sm:min-w-[240px] max-w-[200px] sm:max-w-[240px] shadow-[2px_0_4px_rgba(0,0,0,0.04)] print:bg-transparent print:shadow-none ${
                                    isSgSideHeading ? "bg-emerald-50/95" : "bg-slate-50/90"
                                  }`}
                                >
                                  <div className="flex items-center gap-1.5 pl-4 truncate print:block print:pl-2.5 print:whitespace-normal print:overflow-visible">
                                    {isSgSideHeading && hasNestedItems ? (
                                      <button
                                        type="button"
                                        onClick={() => toggleSubGroupExpand(sgKey)}
                                        className="print:hidden p-0.5 rounded hover:bg-emerald-200/60 text-emerald-700 shrink-0 cursor-pointer"
                                        title={isNestedExpanded ? "Collapse service group specimens" : "Expand service group specimens"}
                                      >
                                        {isNestedExpanded ? (
                                          <ChevronDown className="h-3 w-3" />
                                        ) : (
                                          <ChevronRight className="h-3 w-3" />
                                        )}
                                      </button>
                                    ) : (
                                      <span className="text-[7.5px] text-slate-400 print:hidden">↳</span>
                                    )}

                                    {isSgSideHeading ? (
                                      <>
                                        <span
                                          className="truncate print-label-wrap text-[8.5px] text-emerald-800 sg-font-color font-black uppercase tracking-tight"
                                          title={sr.name}
                                        >
                                          {sr.name}
                                        </span>
                                        <span className="text-[7px] font-bold text-emerald-700 bg-white/80 px-1 py-0 rounded border border-emerald-200 shrink-0 print:hidden">
                                          {sr.nestedItems?.length || 0}
                                        </span>
                                      </>
                                    ) : (
                                      <>
                                        {sr.isSpecimenItem && (
                                          <span
                                            className="w-2 h-2 rounded-full shrink-0 border border-white shadow-2xs print:hidden"
                                            style={{ backgroundColor: specColor }}
                                          />
                                        )}
                                        <span className="truncate print-label-wrap text-[8.5px] text-slate-700 font-medium print:text-black" title={sr.name}>
                                          {sr.name}
                                        </span>
                                      </>
                                    )}
                                  </div>
                                </td>

                                {renderDataCells(
                                  sr,
                                  `sub-${subIdx}`,
                                  isSgSideHeading ? "bg-emerald-50/95" : "bg-slate-50/90",
                                  isSgSideHeading
                                )}
                              </tr>

                              {/* LEVEL 3: Specimen types under this Service Group side heading */}
                              {isSgSideHeading &&
                                hasNestedItems &&
                                isNestedExpanded &&
                                sr.nestedItems!.map((specRow, sIdx) => {
                                  const nestedColor = specimenColorMap.get(specRow.name.trim().toLowerCase()) || "#10b981";
                                  return (
                                    <tr key={`${sgKey}-spec-${sIdx}`} className="bg-white hover:bg-slate-50/80 transition-colors">
                                      <td className="sticky left-0 z-10 bg-white px-2 py-0.5 border-r border-slate-200 w-[200px] sm:w-[240px] min-w-[200px] sm:min-w-[240px] max-w-[200px] sm:max-w-[240px] shadow-[2px_0_4px_rgba(0,0,0,0.03)] print:bg-transparent print:shadow-none">
                                        <div className="flex items-center gap-1.5 pl-8 truncate print:block print:pl-5 print:whitespace-normal print:overflow-visible">
                                          <span className="text-[7.5px] text-slate-400 print:hidden">↳</span>
                                          <span
                                            className="w-2 h-2 rounded-full shrink-0 border border-white shadow-2xs print:hidden"
                                            style={{ backgroundColor: nestedColor }}
                                          />
                                          <span className="truncate print-label-wrap text-[8.5px] text-slate-700 font-medium print:text-black" title={specRow.name}>
                                            {specRow.name}
                                          </span>
                                        </div>
                                      </td>

                                      {renderDataCells(specRow, `${sgKey}-s-${sIdx}`, "bg-white", false)}
                                    </tr>
                                  );
                                })}
                            </React.Fragment>
                          );
                        })}
                    </React.Fragment>
                  );
                })}
              </tbody>

              {/* TFOOT */}
              <tfoot className="sticky bottom-0 z-30 bg-slate-900 text-white font-bold select-none border-t-2 border-slate-700">
                {patientType === "Clear" ? (
                  <tr className="border-t border-slate-800">
                    <td className="sticky left-0 z-40 bg-slate-900 px-2 py-1 text-[9px] font-black text-white uppercase tracking-wider border-r border-slate-800 w-[200px] sm:w-[240px] min-w-[200px] sm:min-w-[240px] max-w-[200px] sm:max-w-[240px] shadow-[2px_0_4px_rgba(0,0,0,0.15)] truncate">
                      TOTAL SPECIMENS ({patientType})
                    </td>

                    {filteredDaysHeader.map((_, dayIdx) => {
                      const opTot = dailyOpTotals[dayIdx] || 0;
                      const ipTot = dailyIpTotals[dayIdx] || 0;
                      const dayTot = dailyTotals[dayIdx] || 0;

                      return (
                        <React.Fragment key={`tot-clear-${dayIdx}`}>
                          <td className="px-0.5 py-1 text-center font-tabular text-[8px] font-bold border-r border-slate-800 min-w-[26px] max-w-[32px] text-white">
                            {opTot > 0 ? opTot : "-"}
                          </td>
                          <td className="px-0.5 py-1 text-center font-tabular text-[8px] font-bold border-r border-slate-800 min-w-[26px] max-w-[32px] text-white">
                            {ipTot > 0 ? ipTot : "-"}
                          </td>
                          <td className="px-0.5 py-1 text-center font-tabular text-[8.5px] font-black border-r border-slate-700 min-w-[28px] max-w-[36px] text-white bg-slate-800/80">
                            {dayTot > 0 ? dayTot : "-"}
                          </td>
                        </React.Fragment>
                      );
                    })}

                    <td className="sticky right-[120px] z-40 bg-slate-900 px-1 py-1 text-right font-tabular text-[9px] font-black text-white border-l border-slate-800 min-w-[42px] max-w-[42px]">
                      {grandOpMonth.toLocaleString()}
                    </td>
                    <td className="sticky right-[78px] z-40 bg-slate-900 px-1 py-1 text-right font-tabular text-[9px] font-black text-white border-l border-slate-800 min-w-[42px] max-w-[42px]">
                      {grandIpMonth.toLocaleString()}
                    </td>
                    <td className="sticky right-[36px] z-40 bg-slate-900 px-1 py-1 text-right font-tabular text-[9.5px] font-black text-white border-l border-slate-800 min-w-[42px] max-w-[42px]">
                      {grandTotalMonth.toLocaleString()}
                    </td>
                    <td className="sticky right-0 z-40 bg-slate-900 px-1 py-1 text-right font-tabular text-[8px] font-semibold text-slate-300 border-l border-slate-800 shadow-[-2px_0_4px_rgba(0,0,0,0.15)] min-w-[36px] max-w-[36px]">
                      Avg
                    </td>
                  </tr>
                ) : (
                  <tr className="border-t border-slate-800">
                    <td className="sticky left-0 z-40 bg-slate-900 px-2 py-1.5 text-[9px] font-black text-white uppercase tracking-wider border-r border-slate-800 w-[200px] sm:w-[240px] min-w-[200px] sm:min-w-[240px] max-w-[200px] sm:max-w-[240px] shadow-[2px_0_4px_rgba(0,0,0,0.15)] truncate">
                      TOTAL SPECIMENS ({patientType}{recordTypeFilter !== "all" ? ` • ${recordTypeFilter}` : ""})
                    </td>

                    {dailyTotals.map((t, idx) => (
                      <td
                        key={idx}
                        className={`px-1 py-1.5 text-center font-tabular text-[9px] font-black border-r border-slate-800 min-w-[30px] max-w-[36px] ${
                          filteredDaysHeader[idx]?.isSunday ? "bg-slate-950 text-rose-300" : "text-white"
                        }`}
                      >
                        {t > 0 ? t : "-"}
                      </td>
                    ))}

                    <td className="sticky right-12 z-30 bg-slate-900 px-2 py-1.5 text-right font-tabular text-[10px] font-black text-white border-l border-slate-800 shadow-[-2px_0_4px_rgba(0,0,0,0.15)] min-w-[48px] max-w-[60px]">
                      {grandTotalMonth.toLocaleString()}
                    </td>
                    <td className="sticky right-0 z-30 bg-slate-900 px-1.5 py-1.5 text-right font-tabular text-[8px] font-semibold text-slate-300 border-l border-slate-800 shadow-[-2px_0_4px_rgba(0,0,0,0.15)] min-w-[36px] max-w-[42px]">
                      Avg
                    </td>
                  </tr>
                )}
              </tfoot>

            </table>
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
                  <h3 className="text-xs font-bold text-slate-900">Sheet Filters</h3>
                  <p className="text-[9px] text-slate-500">Configure parameters, service groups, and departments for the specimen register</p>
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

              {/* Left Column: Service Groups & Departments */}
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
                      value={draftSgSearch}
                      onChange={(e) => setDraftSgSearch(e.target.value)}
                      className="bg-transparent border-none outline-none text-[8.5px] w-full text-slate-700 placeholder-slate-400"
                    />
                  </div>
                  <div className="max-h-28 overflow-y-auto space-y-0.5 border border-slate-200 rounded p-1 bg-slate-50/50">
                    {allAvailableServiceGroups
                      .filter((sg) => !draftSgSearch || sg.toLowerCase().includes(draftSgSearch.toLowerCase()))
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
                    {allAvailableServiceGroups.filter((g) => isSgDraftChecked(g)).length} of {allAvailableServiceGroups.length} selected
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
                      value={draftDeptSearch}
                      onChange={(e) => setDraftDeptSearch(e.target.value)}
                      className="bg-transparent border-none outline-none text-[8.5px] w-full text-slate-700 placeholder-slate-400"
                    />
                  </div>
                  <div className="max-h-28 overflow-y-auto space-y-0.5 border border-slate-200 rounded p-1 bg-slate-50/50">
                    {allAvailableDepartments
                      .filter((d) => !draftDeptSearch || d.toLowerCase().includes(draftDeptSearch.toLowerCase()))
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
                    {allAvailableDepartments.filter((d) => isDeptDraftChecked(d)).length} of {allAvailableDepartments.length} selected
                  </div>
                </div>

              </div>

              {/* Right Column: Parameters & Date Range */}
              <div className="space-y-3 flex flex-col min-h-0 pl-0 sm:pl-1">

                {/* Month Selector */}
                <div className="space-y-1">
                  <label className="text-[9.5px] font-bold text-slate-800">Target Month:</label>
                  <select
                    value={draftMonthKey}
                    onChange={(e) => setDraftMonthKey(e.target.value)}
                    className="w-full px-2 py-1 text-[9.5px] font-semibold rounded border border-slate-200 bg-white"
                  >
                    {availableMonths.map((m) => {
                      const [y, mNum] = m.split("-");
                      const name = MONTH_NAMES[parseInt(mNum, 10) - 1] || m;
                      return (
                        <option key={m} value={m}>
                          {name} {y}
                        </option>
                      );
                    })}
                  </select>
                </div>

                {/* Date Range Filter */}
                <div className="space-y-1">
                  <label className="text-[9.5px] font-bold text-slate-800">Date Range Sub-Filter:</label>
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

                {/* Group By Mode */}
                <div className="space-y-1">
                  <label className="text-[9.5px] font-bold text-slate-800">Primary Grouping:</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setDraftGroupBy("serviceGroup")}
                      className={`px-2 py-1 rounded text-[9px] font-bold border transition-colors ${
                        draftGroupBy === "serviceGroup"
                          ? "bg-emerald-50 text-emerald-800 border-emerald-500 shadow-2xs"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      Service Groups
                    </button>
                    <button
                      type="button"
                      onClick={() => setDraftGroupBy("department")}
                      className={`px-2 py-1 rounded text-[9px] font-bold border transition-colors ${
                        draftGroupBy === "department"
                          ? "bg-indigo-50 text-indigo-800 border-indigo-500 shadow-2xs"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      Departments
                    </button>
                  </div>
                </div>

                {/* Patient Type Mode */}
                <div className="space-y-1">
                  <label className="text-[9.5px] font-bold text-slate-800">Report Patient Type:</label>
                  <div className="grid grid-cols-4 gap-1">
                    {(["Both", "OP", "IP", "Clear"] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setDraftPatientType(m)}
                        className={`px-1.5 py-1 rounded text-[9px] font-bold border transition-colors text-center ${
                          draftPatientType === m
                            ? "bg-emerald-600 text-white border-emerald-600 shadow-2xs"
                            : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Record Type (Rural / Urban) */}
                <div className="space-y-1">
                  <label className="text-[9.5px] font-bold text-slate-800">Record Type (Location):</label>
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
                  setDraftPatientType("Both");
                  setDraftGroupBy("serviceGroup");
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
                    const monthChanged = draftMonthKey !== selectedMonthKey;
                    setSelectedMonthKey(draftMonthKey);
                    setPatientType(draftPatientType);
                    setRecordTypeFilter(draftRecordType);
                    setGroupBy(draftGroupBy);
                    setSelectedServiceGroups(draftServiceGroups);
                    setSelectedDepartments(draftDepartments);
                    setDateFilterStart(draftDateStart);
                    setDateFilterEnd(draftDateEnd);
                    setIsFilterModalOpen(false);
                    if (monthChanged) {
                      fetchMasterData(draftMonthKey);
                    }
                    showNotification("success", "Filters applied successfully");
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
