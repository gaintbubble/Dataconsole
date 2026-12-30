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
  Settings,
  ChevronRight,
  ChevronDown,
  Database,
  Filter,
  X,
  RotateCcw,
  Check,
  Save,
  RefreshCw
} from "lucide-react";
import * as XLSX from "xlsx";
import DateRangeFilter from "../../components/DateRangeFilter";
import { DiagnosticRow, ServiceGroupSummary, OverallSummary, ServiceGroupCollapseRule } from "./types";
import { parseDiagnosticHtml, parseDiagnosticWorkbook, calculateServiceGroupSummaries, applyServiceGroupCollapses, normalizeDate, formatIsoToDisplay } from "./parser";
import { emitMetricsSync } from "../syncEvents";

export default function PatientCountContent({
  defaultView = "summary",
}: {
  defaultView?: "summary" | "raw";
  pageMode?: "day-count" | "raw-data" | "all";
}) {
  // Empty state by default until user uploads a file
  const [dataState, setDataState] = useState<{
    rows: DiagnosticRow[];
    serviceGroups: ServiceGroupSummary[];
    overall: OverallSummary | null;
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

  // View Mode: Controlled by defaultView
  const viewMode = defaultView;

  const [searchTerm, setSearchTerm] = useState("");
  const [configuredGroups, setConfiguredGroups] = useState<Array<{ id: string; name: string; enabled: boolean }>>(() => {
    if (typeof window !== "undefined") {
      try {
        const local = localStorage.getItem("metrics_allowed_service_groups");
        if (local) return JSON.parse(local);
      } catch {
        // ignore
      }
    }
    return [];
  });
  const [collapseRules, setCollapseRules] = useState<ServiceGroupCollapseRule[]>(() => {
    if (typeof window !== "undefined") {
      try {
        const local = localStorage.getItem("metrics_service_group_collapse_rules");
        if (local) return JSON.parse(local);
      } catch {
        // ignore
      }
    }
    return [];
  });
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Shared filters across Summary (Patient Count) and Raw Data views (Both, OP, IP, Clear)
  const [billTypeFilter, setBillTypeFilter] = useState<string>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem("metrics_patient_count_saved_filters");
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed.billType) {
            return parsed.billType === "all" ? "Both" : parsed.billType;
          }
        }
      } catch {}
    }
    return "Both";
  });
  const [recordTypeFilter, setRecordTypeFilter] = useState<string>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem("metrics_patient_count_saved_filters");
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed.recordType) return parsed.recordType;
        }
      } catch {}
    }
    return "all";
  });
  const [uniqueByFilter, setUniqueByFilter] = useState<"bill" | "umr">(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem("metrics_patient_count_saved_filters");
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed.uniqueBy === "bill" || parsed.uniqueBy === "umr") return parsed.uniqueBy;
        }
      } catch {}
    }
    return "bill";
  });
  const [selectedServiceGroups, setSelectedServiceGroups] = useState<string[]>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem("metrics_patient_count_saved_filters");
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed.serviceGroups)) return parsed.serviceGroups;
        }
      } catch {}
    }
    return [];
  });
  const [selectedDepartments, setSelectedDepartments] = useState<string[]>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem("metrics_patient_count_saved_filters");
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed.departments)) return parsed.departments;
        }
      } catch {}
    }
    return [];
  });
  const [rawRowsPerPage, setRawRowsPerPage] = useState<number>(100);
  const [rawCurrentPage, setRawCurrentPage] = useState<number>(1);
  const [collapsedGroupCards, setCollapsedGroupCards] = useState<Record<string, boolean>>({});

  // Filter Modal & Draft Filter States
  const [isFilterModalOpen, setIsFilterModalOpen] = useState(false);
  const [draftBillType, setDraftBillType] = useState<string>("Both");
  const [draftRecordType, setDraftRecordType] = useState<string>("all");
  const [draftUniqueBy, setDraftUniqueBy] = useState<"bill" | "umr">("bill");
  const [draftServiceGroups, setDraftServiceGroups] = useState<string[]>([]);
  const [draftDepartments, setDraftDepartments] = useState<string[]>([]);
  const [deptModalSearch, setDeptModalSearch] = useState("");
  const [sgModalSearch, setSgModalSearch] = useState("");

  // Date Range Filter States (Redmond LIS Style)
  const [dateFilterStart, setDateFilterStart] = useState<string>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem("metrics_patient_count_saved_filters");
        if (saved) {
          const parsed = JSON.parse(saved);
          if (typeof parsed.dateFilterStart === "string") return parsed.dateFilterStart;
        }
      } catch {}
    }
    return "";
  });
  const [dateFilterEnd, setDateFilterEnd] = useState<string>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem("metrics_patient_count_saved_filters");
        if (saved) {
          const parsed = JSON.parse(saved);
          if (typeof parsed.dateFilterEnd === "string") return parsed.dateFilterEnd;
        }
      } catch {}
    }
    return "";
  });
  const [dateFilterLabel, setDateFilterLabel] = useState<string>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem("metrics_patient_count_saved_filters");
        if (saved) {
          const parsed = JSON.parse(saved);
          if (typeof parsed.dateFilterLabel === "string") return parsed.dateFilterLabel;
        }
      } catch {}
    }
    return "All Time";
  });
  const [draftDateStart, setDraftDateStart] = useState<string>(dateFilterStart);
  const [draftDateEnd, setDraftDateEnd] = useState<string>(dateFilterEnd);

  // Hospital / Organization settings for professional print reports
  const [orgSettings, setOrgSettings] = useState<{
    orgName?: string;
    address?: string;
    phone?: string;
    email?: string;
    logoUrl?: string;
  } | null>(null);

  const [isPrinting, setIsPrinting] = useState(false);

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

    const onBeforePrint = () => setIsPrinting(true);
    const onAfterPrint = () => setIsPrinting(false);
    window.addEventListener("beforeprint", onBeforePrint);
    window.addEventListener("afterprint", onAfterPrint);
    return () => {
      ignore = true;
      window.removeEventListener("beforeprint", onBeforePrint);
      window.removeEventListener("afterprint", onAfterPrint);
    };
  }, []);

  const handlePrint = () => {
    setIsPrinting(true);
    setTimeout(() => {
      window.print();
    }, 150);
  };

  const toggleGroupCard = (groupName: string) => {
    setCollapsedGroupCards(prev => ({
      ...prev,
      [groupName]: !prev[groupName],
    }));
  };

  // Load configured service groups and collapse rules from API and keep in sync
  useEffect(() => {
    let ignore = false;

    const loadConfiguredServiceGroups = async () => {
      try {
        const res = await fetch("/api/metrics/service-groups");
        if (!ignore && res.ok) {
          const data = await res.json();
          if (Array.isArray(data.serviceGroups)) {
            setConfiguredGroups(data.serviceGroups);
            localStorage.setItem("metrics_allowed_service_groups", JSON.stringify(data.serviceGroups));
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
            localStorage.setItem("metrics_service_group_collapse_rules", JSON.stringify(rules));
          }
        }
      } catch (err) {
        console.error("Failed to load collapse rules:", err);
      }
    };

    loadConfiguredServiceGroups();
    loadCollapseRules();

    // Re-check when window is focused (e.g. user modified service groups in another tab or page)
    const handleFocus = () => {
      loadConfiguredServiceGroups();
      loadCollapseRules();
    };

    const handleStorage = (e: StorageEvent) => {
      if (e.key === "metrics_allowed_service_groups" && e.newValue) {
        try {
          setConfiguredGroups(JSON.parse(e.newValue));
        } catch {
          // ignore
        }
      }
      if (e.key === "metrics_service_group_collapse_rules" && e.newValue) {
        try {
          setCollapseRules(JSON.parse(e.newValue));
        } catch {
          // ignore
        }
      }
    };

    window.addEventListener("focus", handleFocus);
    window.addEventListener("storage", handleStorage);
    return () => {
      ignore = true;
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveBannerMsg, setSaveBannerMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const { rows, overall, dateRange } = dataState;

  // Save patient count rows to persistent API & Master store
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
      const res = await fetch("/api/metrics/patient-count", {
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
            name || dataState.fileName,
            false
          );
        }
        setLastSavedAt(new Date());
        emitMetricsSync();
        setSaveBannerMsg({
          type: "success",
          text: data.message || `Saved ${rowsToSave.length} records to database.`,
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

  const processLoadedRows = (
    loadedRows: DiagnosticRow[],
    title: string,
    dates: string,
    name: string,
    autoSave: boolean = true
  ) => {
    try {
      const { serviceGroups: sgList, overall: ov } = calculateServiceGroupSummaries(loadedRows);
      if (title) ov.reportTitle = title;
      if (dates) ov.dateRange = dates;

      setDataState({
        rows: loadedRows,
        serviceGroups: sgList,
        overall: ov,
        reportTitle: title || "OPD Reports / Diagnostic Services",
        dateRange: dates || "",
        fileName: name || "Uploaded Diagnostic Report",
      });
      setError(null);

      if (autoSave) {
        void saveToServer(loadedRows, title, dates, name, "merge");
      }
    } catch (err: unknown) {
      console.error(err);
      setError("Failed to calculate patient counts and groupings.");
    } finally {
      setIsLoading(false);
    }
  };

  const loadSavedData = useCallback(async () => {
    try {
      setIsLoading(true);
      const res = await fetch("/api/metrics/patient-count", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (data && Array.isArray(data.rows) && data.rows.length > 0) {
          const { serviceGroups: sgList, overall: ov } = calculateServiceGroupSummaries(data.rows);
          if (data.reportTitle) ov.reportTitle = data.reportTitle;
          if (data.dateRange) ov.dateRange = data.dateRange;

          setDataState({
            rows: data.rows,
            serviceGroups: sgList,
            overall: ov,
            reportTitle: data.reportTitle || "OPD Reports / Diagnostic Services",
            dateRange: data.dateRange || "",
            fileName: data.fileName || "Stored Diagnostic Report",
          });
          setError(null);
          if (data.updatedAt) {
            setLastSavedAt(new Date(data.updatedAt));
          }
        } else if (data && Array.isArray(data.rows) && data.rows.length === 0) {
          setDataState({
            rows: [],
            serviceGroups: [],
            overall: null,
            reportTitle: "",
            dateRange: "",
            fileName: "",
          });
          setLastSavedAt(null);
        }
      }
    } catch (err: unknown) {
      console.error("Failed to load saved patient data:", err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Load saved patient count data on initial mount and re-fetch when updated from another page/tab
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadSavedData();

    const handleFocus = () => {
      void loadSavedData();
    };
    const handleStorage = (e: StorageEvent) => {
      if (e.key === "metrics_patient_count_last_sync") {
        void loadSavedData();
      }
    };
    const handleCustomSync = () => {
      void loadSavedData();
    };

    window.addEventListener("focus", handleFocus);
    window.addEventListener("storage", handleStorage);
    window.addEventListener("patient-count-data-updated", handleCustomSync);

    return () => {
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("patient-count-data-updated", handleCustomSync);
    };
  }, [loadSavedData]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    readFile(e.target.files[0]);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      readFile(e.dataTransfer.files[0]);
    }
  };

  const readFile = (file: File) => {
    setIsLoading(true);
    setError(null);
    const isHtml = file.name.endsWith(".html") || file.name.endsWith(".htm") || file.type.includes("html");
    const reader = new FileReader();

    if (isHtml || file.name.endsWith(".txt")) {
      reader.onload = (evt) => {
        setTimeout(() => {
          try {
            const text = evt.target?.result as string;
            const { rows: rList, reportTitle: t, dateRange: d } = parseDiagnosticHtml(text);
            processLoadedRows(rList, t, d, file.name);
          } catch (err: unknown) {
            setError(err instanceof Error ? err.message : "Failed to parse HTML file.");
            setIsLoading(false);
          }
        }, 10);
      };
      reader.readAsText(file);
    } else {
      reader.onload = (evt) => {
        setTimeout(() => {
          try {
            const buffer = evt.target?.result as ArrayBuffer;
            const textCheck = new TextDecoder("utf-8").decode(new Uint8Array(buffer.slice(0, 500)));
            if (textCheck.includes("<table") || textCheck.includes("<html") || textCheck.includes("<tr")) {
              const fullText = new TextDecoder("utf-8").decode(new Uint8Array(buffer));
              const { rows: rList, reportTitle: t, dateRange: d } = parseDiagnosticHtml(fullText);
              processLoadedRows(rList, t, d, file.name);
            } else {
              const { rows: rList, reportTitle: t, dateRange: d } = parseDiagnosticWorkbook(buffer);
              processLoadedRows(rList, t, d, file.name);
            }
          } catch (err: unknown) {
            setError(err instanceof Error ? err.message : "Failed to parse file.");
            setIsLoading(false);
          }
        }, 10);
      };
      reader.readAsArrayBuffer(file);
    }
  };

  // Set of enabled Service Groups from configuration
  const activeServiceGroupNames = useMemo(() => {
    return new Set(
      configuredGroups
        .filter(g => g.enabled)
        .map(g => g.name.trim().toLowerCase())
    );
  }, [configuredGroups]);

  // Set of source groups included in active collapse rules
  const activeCollapseSourceNames = useMemo(() => {
    const set = new Set<string>();
    collapseRules
      .filter(r => r.enabled && Array.isArray(r.sourceGroups))
      .forEach(r => {
        r.sourceGroups.forEach(s => set.add(s.trim().toLowerCase()));
      });
    return set;
  }, [collapseRules]);

  // Distinct Record Type Names present in the uploaded report
  const distinctRecordTypes = useMemo(() => {
    const set = new Set<string>();
    rows.forEach(r => {
      if (r.recordTypeName && r.recordTypeName.trim()) {
        set.add(r.recordTypeName.trim());
      }
    });
    return Array.from(set).sort((a, b) => (a > b ? 1 : -1));
  }, [rows]);

  // Lookup map for active collapse rules: lowercase source service group name -> collapse displayName
  const collapseLookup = useMemo(() => {
    const map = new Map<string, string>();
    collapseRules
      .filter(r => r.enabled && Array.isArray(r.sourceGroups))
      .forEach(r => {
        const targetName = (r.displayName || "").trim();
        if (targetName) {
          r.sourceGroups.forEach(s => {
            if (s && s.trim()) {
              map.set(s.trim().toLowerCase(), targetName);
            }
          });
        }
      });
    return map;
  }, [collapseRules]);

  // 1. Raw rows restricted strictly to mapped / allowed Service Groups, with collapse rules applied (Cached)
  const baseMappedRawRows = useMemo(() => {
    if (!rows || rows.length === 0) return [];
    
    // Date Range filtering
    const dateFiltered = (!dateFilterStart && !dateFilterEnd)
      ? rows
      : rows.filter(r => {
          const norm = normalizeDate(r.billDt);
          if (norm) {
            if (dateFilterStart && norm.iso < dateFilterStart) return false;
            if (dateFilterEnd && norm.iso > dateFilterEnd) return false;
            return true;
          }
          return false;
        });

    const allowed = configuredGroups.length === 0 
      ? dateFiltered 
      : dateFiltered.filter(r => {
          const name = (r.serviceGroupName || "").trim().toLowerCase();
          return activeServiceGroupNames.has(name) || activeCollapseSourceNames.has(name);
        });

    return collapseLookup.size === 0 
      ? allowed 
      : allowed.map(r => {
          const rawName = (r.serviceGroupName || "").trim().toLowerCase();
          const collapsedName = collapseLookup.get(rawName);
          if (collapsedName) {
            return {
              ...r,
              serviceGroupName: collapsedName,
              originalServiceGroupName: r.serviceGroupName,
            };
          }
          return r;
        });
  }, [rows, configuredGroups, activeServiceGroupNames, activeCollapseSourceNames, collapseLookup, dateFilterStart, dateFilterEnd]);

  // 2. Fast deduplicate & merge duplicate rows:
  // If uniqueByFilter === "umr": remove duplicates according to UMR No against service group & bill type
  // If uniqueByFilter === "bill": remove duplicates according to Bill No against service group & patient
  const mappedRawRows = useMemo(() => {
    if (!baseMappedRawRows || baseMappedRawRows.length === 0) return [];

    const seen = new Set<string>();
    const deduplicated: DiagnosticRow[] = [];

    for (let i = 0; i < baseMappedRawRows.length; i++) {
      const r = baseMappedRawRows[i];
      const sg = (r.serviceGroupName || "").trim().toLowerCase();
      const isIp = r.billType?.toLowerCase().includes("ip");
      const bType = isIp ? "ip" : "op";

      if (uniqueByFilter === "umr") {
        const umr = (r.umrNo || r.patientName || r.id).toString().trim().toLowerCase();
        if (umr) {
          const key = `${sg}__${bType}__${umr}`;
          if (seen.has(key)) continue;
          seen.add(key);
        }
      } else {
        const bill = (r.billNo || r.id).trim().toLowerCase();
        if (bill) {
          const patient = (r.umrNo || r.patientName || "").toString().trim().toLowerCase();
          const key = `${sg}__${patient}__${bill}`;
          if (seen.has(key)) continue;
          seen.add(key);
        }
      }
      deduplicated.push(r);
    }

    return deduplicated;
  }, [baseMappedRawRows, uniqueByFilter]);

  // Distinct Service Groups present in mapped raw data (reflects collapsed group names)
  const distinctRawServiceGroups = useMemo(() => {
    const set = new Set<string>();
    baseMappedRawRows.forEach(r => {
      if (r.serviceGroupName && r.serviceGroupName.trim()) {
        set.add(r.serviceGroupName.trim());
      }
    });
    return Array.from(set).sort((a, b) => (a > b ? 1 : -1));
  }, [baseMappedRawRows]);

  // Distinct Departments present in mapped raw data
  const distinctDepartments = useMemo(() => {
    const set = new Set<string>();
    baseMappedRawRows.forEach(r => {
      if (r.departmentName && r.departmentName.trim()) {
        set.add(r.departmentName.trim());
      }
    });
    return Array.from(set).sort((a, b) => (a > b ? 1 : -1));
  }, [baseMappedRawRows]);

  // Rows dynamically filtered by active Bill Type (OP/IP/Both), Record Type, Department, and Date filters
  const filteredDiagnosticRows = useMemo(() => {
    if (!rows || rows.length === 0) return [];

    return rows.filter(r => {
      // Date filter
      if (dateFilterStart || dateFilterEnd) {
        const norm = normalizeDate(r.billDt);
        if (norm) {
          if (dateFilterStart && norm.iso < dateFilterStart) return false;
          if (dateFilterEnd && norm.iso > dateFilterEnd) return false;
        } else {
          return false;
        }
      }

      // Bill type filter
      if (billTypeFilter === "OP" && r.billType?.toLowerCase().includes("ip")) return false;
      if (billTypeFilter === "IP" && !r.billType?.toLowerCase().includes("ip")) return false;

      // Record type filter
      if (recordTypeFilter !== "all" && r.recordTypeName?.toLowerCase() !== recordTypeFilter.toLowerCase()) {
        return false;
      }

      // Department filter (multi-select)
      if (selectedDepartments.length > 0) {
        if (selectedDepartments.includes("__NONE__")) return false;
        const dName = (r.departmentName || "").trim().toLowerCase();
        const match = selectedDepartments.some(d => d.trim().toLowerCase() === dName);
        if (!match) return false;
      }

      return true;
    });
  }, [rows, billTypeFilter, recordTypeFilter, selectedDepartments, dateFilterStart, dateFilterEnd]);

  // Service groups dynamically calculated from filtered rows
  const calculatedServiceGroups = useMemo(() => {
    if (!filteredDiagnosticRows || filteredDiagnosticRows.length === 0) return [];
    const { serviceGroups: sgList } = calculateServiceGroupSummaries(filteredDiagnosticRows);
    return sgList;
  }, [filteredDiagnosticRows]);

  // Filter service groups & apply collapse rules for summary view
  const filteredGroups = useMemo(() => {
    // 1. Identify which raw service groups are allowed from configured groups:
    const allowedRawGroups = calculatedServiceGroups.filter(sg => {
      if (configuredGroups.length > 0) {
        const rawName = sg.serviceGroupName.trim().toLowerCase();
        return activeServiceGroupNames.has(rawName) || activeCollapseSourceNames.has(rawName);
      }
      return true;
    });

    // 2. Apply collapse merging (sums department counts across collapsed groups & sets displayName)
    let collapsedOrOriginal = applyServiceGroupCollapses(allowedRawGroups, collapseRules);

    // 3. Filter by selected Service Groups if active
    if (selectedServiceGroups.length > 0) {
      if (selectedServiceGroups.includes("__NONE__")) return [];
      collapsedOrOriginal = collapsedOrOriginal.filter(sg => {
        const gName = sg.serviceGroupName.trim().toLowerCase();
        return selectedServiceGroups.some(s => s.trim().toLowerCase() === gName);
      });
    }

    // 4. Search filter by group or department name & filter out empty departments under current filters
    return collapsedOrOriginal
      .map(sg => {
        const depts = sg.departments.filter(d => {
          const matchSearch =
            sg.serviceGroupName.toLowerCase().includes(searchTerm.toLowerCase()) ||
            d.departmentName.toLowerCase().includes(searchTerm.toLowerCase());
          
          // Exclude departments with 0 counts under active filters
          const op = uniqueByFilter === "bill" ? d.opBillsCount : d.opUmrCount;
          const ip = uniqueByFilter === "bill" ? d.ipBillsCount : d.ipUmrCount;
          const hasCount = (op + ip) > 0;
          return matchSearch && hasCount;
        });

        // Sort departments descending by active count (Bill count or UMR count)
        depts.sort((a, b) => {
          const aCount = (uniqueByFilter === "bill" ? a.opBillsCount : a.opUmrCount) + (uniqueByFilter === "bill" ? a.ipBillsCount : a.ipUmrCount);
          const bCount = (uniqueByFilter === "bill" ? b.opBillsCount : b.opUmrCount) + (uniqueByFilter === "bill" ? b.ipBillsCount : b.ipUmrCount);
          if (bCount !== aCount) return bCount - aCount;
          return a.departmentName > b.departmentName ? 1 : a.departmentName < b.departmentName ? -1 : 0;
        });

        const totalOp = depts.reduce((sum, d) => sum + (uniqueByFilter === "bill" ? d.opBillsCount : d.opUmrCount), 0);
        const totalIp = depts.reduce((sum, d) => sum + (uniqueByFilter === "bill" ? d.ipBillsCount : d.ipUmrCount), 0);

        return {
          ...sg,
          totalOp,
          totalIp,
          totalCount: totalOp + totalIp,
          departments: depts,
        };
      })
      .filter(sg => sg.departments.length > 0);
  }, [calculatedServiceGroups, configuredGroups, activeServiceGroupNames, activeCollapseSourceNames, collapseRules, selectedServiceGroups, searchTerm, uniqueByFilter]);

  // Overall totals calculated for the fixed summary footer
  const summaryTotals = useMemo(() => {
    let op = 0;
    let ip = 0;
    filteredGroups.forEach(sg => {
      op += sg.totalOp;
      ip += sg.totalIp;
    });
    const totalDepts = filteredGroups.reduce((acc, sg) => acc + sg.departments.length, 0);
    return {
      op,
      ip,
      total: op + ip,
      groupsCount: filteredGroups.length,
      deptsCount: totalDepts,
    };
  }, [filteredGroups]);

  // Filtered raw records (filtered from mapped rows)
  const filteredRawRows = useMemo(() => {
    if (!mappedRawRows || mappedRawRows.length === 0) return [];

    const filtered = mappedRawRows.filter(r => {
      // Bill type filter (Both, OP, IP)
      if (billTypeFilter === "OP" && r.billType?.toLowerCase().includes("ip")) return false;
      if (billTypeFilter === "IP" && !r.billType?.toLowerCase().includes("ip")) return false;

      // Record Type Name filter
      if (recordTypeFilter !== "all" && r.recordTypeName?.toLowerCase() !== recordTypeFilter.toLowerCase()) {
        return false;
      }

      // Service group filter (multi-select)
      if (selectedServiceGroups.length > 0) {
        if (selectedServiceGroups.includes("__NONE__")) return false;
        const sgName = (r.serviceGroupName || "").trim().toLowerCase();
        const match = selectedServiceGroups.some(s => s.trim().toLowerCase() === sgName);
        if (!match) return false;
      }

      // Department filter (multi-select)
      if (selectedDepartments.length > 0) {
        if (selectedDepartments.includes("__NONE__")) return false;
        const deptName = (r.departmentName || "").trim().toLowerCase();
        const match = selectedDepartments.some(d => d.trim().toLowerCase() === deptName);
        if (!match) return false;
      }

      // Search filter
      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase();
        const match =
          r.patientName?.toLowerCase().includes(term) ||
          r.umrNo?.toString().toLowerCase().includes(term) ||
          r.billNo?.toLowerCase().includes(term) ||
          r.admnNo?.toLowerCase().includes(term) ||
          r.departmentName?.toLowerCase().includes(term) ||
          r.serviceGroupName?.toLowerCase().includes(term) ||
          r.originalServiceGroupName?.toLowerCase().includes(term) ||
          r.serviceName?.toLowerCase().includes(term) ||
          r.doctorName?.toLowerCase().includes(term) ||
          r.recordTypeName?.toLowerCase().includes(term) ||
          r.billType?.toLowerCase().includes(term);
        if (!match) return false;
      }

      return true;
    });

    // Ultra-fast natural sorting: eliminates 2-3s freeze on large datasets
    return filtered.sort((a, b) => {
      const sgA = a.serviceGroupName || "";
      const sgB = b.serviceGroupName || "";
      if (sgA !== sgB) return sgA > sgB ? 1 : -1;

      if (uniqueByFilter === "umr") {
        const uA = (a.umrNo || "").toString().trim();
        const uB = (b.umrNo || "").toString().trim();
        if (uA !== uB) {
          if (uA.length !== uB.length) return uA.length - uB.length;
          return uA > uB ? 1 : -1;
        }
      } else {
        const bA = (a.billNo || "").trim();
        const bB = (b.billNo || "").trim();
        if (bA !== bB) {
          if (bA.length !== bB.length) return bA.length - bB.length;
          return bA > bB ? 1 : -1;
        }
      }

      const dA = a.departmentName || "";
      const dB = b.departmentName || "";
      if (dA !== dB) return dA > dB ? 1 : -1;

      const pA = a.patientName || "";
      const pB = b.patientName || "";
      return pA > pB ? 1 : pA < pB ? -1 : 0;
    });
  }, [mappedRawRows, billTypeFilter, recordTypeFilter, selectedServiceGroups, selectedDepartments, searchTerm, uniqueByFilter]);

  const totalRawPages = useMemo(() => {
    if (rawRowsPerPage === -1 || filteredRawRows.length === 0) return 1;
    return Math.max(1, Math.ceil(filteredRawRows.length / rawRowsPerPage));
  }, [filteredRawRows.length, rawRowsPerPage]);

  const safeCurrentPage = Math.min(rawCurrentPage, totalRawPages);

  const paginatedRawRows = useMemo(() => {
    if (isPrinting || rawRowsPerPage === -1) return filteredRawRows;
    const start = (safeCurrentPage - 1) * rawRowsPerPage;
    return filteredRawRows.slice(start, start + rawRowsPerPage);
  }, [filteredRawRows, safeCurrentPage, rawRowsPerPage, isPrinting]);

  // Group paginated raw rows by Service Group for the separated view
  const { groupedRawRows, totalCountByServiceGroup } = useMemo(() => {
    const totalCountMap: Record<string, number> = {};
    filteredRawRows.forEach(r => {
      const sg = r.serviceGroupName || "Uncategorized";
      totalCountMap[sg] = (totalCountMap[sg] || 0) + 1;
    });

    const groups: { serviceGroupName: string; rows: Array<DiagnosticRow & { _globalIdx: number }> }[] = [];
    const map = new Map<string, Array<DiagnosticRow & { _globalIdx: number }>>();

    paginatedRawRows.forEach((row, idx) => {
      const sg = row.serviceGroupName || "Uncategorized";
      const globalIdx = rawRowsPerPage === -1
        ? idx + 1
        : (safeCurrentPage - 1) * rawRowsPerPage + idx + 1;

      if (!map.has(sg)) {
        const arr: Array<DiagnosticRow & { _globalIdx: number }> = [];
        map.set(sg, arr);
        groups.push({ serviceGroupName: sg, rows: arr });
      }
      map.get(sg)!.push({ ...row, _globalIdx: globalIdx });
    });

    return { groupedRawRows: groups, totalCountByServiceGroup: totalCountMap };
  }, [paginatedRawRows, filteredRawRows, rawRowsPerPage, safeCurrentPage]);

  // Distinct Dates present in the uploaded report, with record counts
  const distinctDates = useMemo(() => {
    const counts: Record<string, { display: string; count: number }> = {};
    rows.forEach(r => {
      const norm = normalizeDate(r.billDt);
      if (norm) {
        if (!counts[norm.iso]) {
          counts[norm.iso] = { display: norm.display, count: 0 };
        }
        counts[norm.iso].count++;
      }
    });
    return Object.entries(counts)
      .map(([iso, data]) => ({ iso, display: data.display, count: data.count }))
      .sort((a, b) => (a.iso > b.iso ? 1 : -1));
  }, [rows]);

  // Display text for the Redmond LIS Date Range Filter input
  const displayDateValue = useMemo(() => {
    if (dateFilterStart && dateFilterEnd) {
      if (dateFilterStart === dateFilterEnd) {
        return formatIsoToDisplay(dateFilterStart);
      }
      return `${formatIsoToDisplay(dateFilterStart)} - ${formatIsoToDisplay(dateFilterEnd)}`;
    }
    if (dateFilterStart) {
      return `From ${formatIsoToDisplay(dateFilterStart)}`;
    }
    if (dateFilterEnd) {
      return `To ${formatIsoToDisplay(dateFilterEnd)}`;
    }
    // If no filter:
    if (distinctDates.length === 1) {
      return distinctDates[0].display;
    }
    if (distinctDates.length > 1) {
      return `${distinctDates[0].display} - ${distinctDates[distinctDates.length - 1].display}`;
    }
    if (dateRange) {
      return dateRange;
    }
    return "08-Nov-2026";
  }, [dateFilterStart, dateFilterEnd, distinctDates, dateRange]);

  // Active filters count for badge
  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (billTypeFilter !== "Both" && billTypeFilter !== "all") count++;
    if (recordTypeFilter !== "all") count++;
    if (selectedServiceGroups.length > 0) count++;
    if (selectedDepartments.length > 0) count++;
    if (uniqueByFilter !== "bill") count++;
    if (dateFilterStart || dateFilterEnd) count++;
    return count;
  }, [billTypeFilter, recordTypeFilter, selectedServiceGroups, selectedDepartments, uniqueByFilter, dateFilterStart, dateFilterEnd]);

  // Reset all filters to default
  const resetAllFilters = () => {
    setBillTypeFilter("Both");
    setRecordTypeFilter("all");
    setUniqueByFilter("bill");
    setSelectedServiceGroups([]);
    setSelectedDepartments([]);
    setDateFilterStart("");
    setDateFilterEnd("");
    setDateFilterLabel("All Time");
    setDraftDateStart("");
    setDraftDateEnd("");
    setRawCurrentPage(1);
    try {
      localStorage.removeItem("metrics_patient_count_saved_filters");
    } catch {
      // ignore
    }
  };

  // Open modal and copy active filters into draft
  const openFilterModal = () => {
    setDraftBillType(billTypeFilter);
    setDraftRecordType(recordTypeFilter);
    setDraftUniqueBy(uniqueByFilter);
    setDraftServiceGroups(selectedServiceGroups);
    setDraftDepartments(selectedDepartments);
    setDraftDateStart(dateFilterStart);
    setDraftDateEnd(dateFilterEnd);
    setDeptModalSearch("");
    setSgModalSearch("");
    setIsFilterModalOpen(true);
  };

  // Save & Apply draft filters
  const applyModalFilters = () => {
    setBillTypeFilter(draftBillType);
    setRecordTypeFilter(draftRecordType);
    setUniqueByFilter(draftUniqueBy);
    setSelectedServiceGroups(draftServiceGroups);
    setSelectedDepartments(draftDepartments);
    setDateFilterStart(draftDateStart);
    setDateFilterEnd(draftDateEnd);
    let newDateLabel = "All Time";
    if (draftDateStart || draftDateEnd) {
      if (draftDateStart && draftDateEnd) {
        newDateLabel = draftDateStart === draftDateEnd ? formatIsoToDisplay(draftDateStart) : `${formatIsoToDisplay(draftDateStart)} - ${formatIsoToDisplay(draftDateEnd)}`;
      } else if (draftDateStart) {
        newDateLabel = `From ${formatIsoToDisplay(draftDateStart)}`;
      } else {
        newDateLabel = `To ${formatIsoToDisplay(draftDateEnd)}`;
      }
    }
    setDateFilterLabel(newDateLabel);
    setRawCurrentPage(1);

    try {
      localStorage.setItem("metrics_patient_count_saved_filters", JSON.stringify({
        billType: draftBillType,
        recordType: draftRecordType,
        uniqueBy: draftUniqueBy,
        serviceGroups: draftServiceGroups,
        departments: draftDepartments,
        dateFilterStart: draftDateStart,
        dateFilterEnd: draftDateEnd,
        dateFilterLabel: newDateLabel,
      }));
    } catch {
      // ignore
    }

    setIsFilterModalOpen(false);
  };

  // Reset all draft filters in modal
  const handleResetAllInModal = () => {
    setDraftBillType("Both");
    setDraftRecordType("all");
    setDraftUniqueBy("bill");
    setDraftServiceGroups([]);
    setDraftDepartments([]);
    setDraftDateStart("");
    setDraftDateEnd("");
    setDeptModalSearch("");
    setSgModalSearch("");
  };

  // Quick switch from header action bar
  const handleHeaderUniqueByChange = (val: "bill" | "umr") => {
    setUniqueByFilter(val);
    setRawCurrentPage(1);
    try {
      const saved = localStorage.getItem("metrics_patient_count_saved_filters");
      const parsed = saved ? JSON.parse(saved) : {};
      localStorage.setItem("metrics_patient_count_saved_filters", JSON.stringify({
        ...parsed,
        uniqueBy: val,
      }));
    } catch {
      // ignore
    }
  };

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
    setRawCurrentPage(1);

    try {
      const saved = localStorage.getItem("metrics_patient_count_saved_filters");
      const current = saved ? JSON.parse(saved) : {};
      localStorage.setItem(
        "metrics_patient_count_saved_filters",
        JSON.stringify({
          ...current,
          dateFilterStart: startIso,
          dateFilterEnd: endIso,
          dateFilterLabel: range.label,
        })
      );
    } catch {}
  };

  const dateRangeFilterValue = useMemo(() => {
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

  // Checkbox helpers for Service Groups
  const isGroupDraftChecked = (groupName: string) => {
    if (draftServiceGroups.includes("__NONE__")) return false;
    if (draftServiceGroups.length === 0) return true;
    return draftServiceGroups.includes(groupName);
  };

  const toggleDraftServiceGroup = (groupName: string) => {
    if (draftServiceGroups.includes("__NONE__")) {
      setDraftServiceGroups([groupName]);
    } else if (draftServiceGroups.length === 0) {
      setDraftServiceGroups(distinctRawServiceGroups.filter(g => g !== groupName));
    } else if (draftServiceGroups.includes(groupName)) {
      const next = draftServiceGroups.filter(g => g !== groupName);
      setDraftServiceGroups(next.length === 0 ? ["__NONE__"] : next);
    } else {
      const next = [...draftServiceGroups, groupName];
      setDraftServiceGroups(next.length === distinctRawServiceGroups.length ? [] : next);
    }
  };

  // Checkbox helpers for Departments
  const isDeptDraftChecked = (deptName: string) => {
    if (draftDepartments.includes("__NONE__")) return false;
    if (draftDepartments.length === 0) return true;
    return draftDepartments.includes(deptName);
  };

  const toggleDraftDepartment = (deptName: string) => {
    if (draftDepartments.includes("__NONE__")) {
      setDraftDepartments([deptName]);
    } else if (draftDepartments.length === 0) {
      setDraftDepartments(distinctDepartments.filter(d => d !== deptName));
    } else if (draftDepartments.includes(deptName)) {
      const next = draftDepartments.filter(d => d !== deptName);
      setDraftDepartments(next.length === 0 ? ["__NONE__"] : next);
    } else {
      const next = [...draftDepartments, deptName];
      setDraftDepartments(next.length === distinctDepartments.length ? [] : next);
    }
  };

  // Filtered lists in modal for search
  const filteredModalGroups = useMemo(() => {
    if (!sgModalSearch.trim()) return distinctRawServiceGroups;
    const term = sgModalSearch.toLowerCase();
    return distinctRawServiceGroups.filter(g => g.toLowerCase().includes(term));
  }, [distinctRawServiceGroups, sgModalSearch]);

  const filteredModalDepts = useMemo(() => {
    if (!deptModalSearch.trim()) return distinctDepartments;
    const term = deptModalSearch.toLowerCase();
    return distinctDepartments.filter(d => d.toLowerCase().includes(term));
  }, [distinctDepartments, deptModalSearch]);

  const draftActiveCount = useMemo(() => {
    let count = 0;
    if (draftBillType !== "Both" && draftBillType !== "all") count++;
    if (draftRecordType !== "all") count++;
    if (draftServiceGroups.length > 0) count++;
    if (draftDepartments.length > 0) count++;
    if (draftUniqueBy !== "bill") count++;
    if (draftDateStart || draftDateEnd) count++;
    return count;
  }, [draftBillType, draftRecordType, draftServiceGroups, draftDepartments, draftUniqueBy, draftDateStart, draftDateEnd]);

  // Export to Excel (exports either raw data or summary depending on viewMode)
  const handleExportExcel = () => {
    if (viewMode === "raw") {
      if (!filteredRawRows || filteredRawRows.length === 0) return;

      const exportRows = filteredRawRows.map((r, i) => {
        const isIp = r.billType?.toLowerCase().includes("ip");
        return {
          "S.No": i + 1,
          "Service Group": r.serviceGroupName || "",
          "Department": r.departmentName || "",
          "Bill Type": isIp ? "IP" : "OP",
          "Record Type Name": r.recordTypeName || "",
          "UMR No": r.umrNo || "",
          "Bill No": r.billNo || "",
          "Patient Name": r.patientName || "",
          "Gender": r.gender || "",
          "Age": r.age || "",
        };
      });

      const ws = XLSX.utils.json_to_sheet(exportRows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Raw Diagnostic Data");
      XLSX.writeFile(wb, `Patient_Count_Raw_Data_${uniqueByFilter === "bill" ? "BillWise" : "UMRWise"}_${new Date().toISOString().split("T")[0]}.xlsx`);
      return;
    }

    if (!filteredGroups || filteredGroups.length === 0) return;

    const exportRows: Array<Record<string, string | number>> = [];
    filteredGroups.forEach(sg => {
      sg.departments.forEach(d => {
        const opCount = uniqueByFilter === "bill" ? d.opBillsCount : d.opUmrCount;
        const ipCount = uniqueByFilter === "bill" ? d.ipBillsCount : d.ipUmrCount;
        exportRows.push({
          "Service Group": sg.serviceGroupName,
          "Department": d.departmentName,
          "OP": billTypeFilter === "IP" ? 0 : opCount,
          "IP": billTypeFilter === "OP" ? 0 : ipCount,
          "Total": opCount + ipCount,
        });
      });
    });

    const ws = XLSX.utils.json_to_sheet(exportRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Patient Count Summary");
    XLSX.writeFile(wb, `Patient_Count_${uniqueByFilter === "bill" ? "BillWise" : "UMRWise"}_${new Date().toISOString().split("T")[0]}.xlsx`);
  };

  const handleSaveData = async () => {
    if (!rows || rows.length === 0) return;
    await saveToServer(rows, dataState.reportTitle, dataState.dateRange, dataState.fileName, "merge");
  };

  return (
    <div className="flex flex-col h-full flex-1 min-h-0 max-h-full max-w-7xl mx-auto w-full p-2 sm:p-2.5 overflow-hidden patient-count-print-root print:p-0 print:h-auto print:overflow-visible">

      {/* PRINT-SPECIFIC CSS RULES FOR PROFESSIONAL REPORT LAYOUT */}
      <style>{`
        @media print {
          @page {
            size: ${viewMode === "raw" ? "landscape" : "portrait"};
            margin: 8mm 6mm;
          }
          body {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            background-color: white !important;
            color: #0f172a !important;
          }
          ::-webkit-scrollbar {
            display: none !important;
          }
          .print\\:hidden, button, input {
            display: none !important;
          }
          html, body, #__next, div, main {
            overflow: visible !important;
            height: auto !important;
            max-height: none !important;
          }
          .patient-count-print-root {
            padding: 0 !important;
            height: auto !important;
            max-height: none !important;
            overflow: visible !important;
            display: block !important;
            max-width: 100% !important;
            width: 100% !important;
          }
          .print-card-box {
            box-shadow: none !important;
            border-radius: 4px !important;
            border: 0.5pt solid #475569 !important;
            page-break-inside: avoid !important;
            margin-bottom: 8px !important;
          }
          .print-table {
            width: 100% !important;
            border-collapse: collapse !important;
          }
          .print-table th, .print-table td {
            border: 0.5pt solid #475569 !important;
            padding: 2px 4px !important;
          }
          .print-table thead {
            display: table-header-group !important;
          }
          .print-table thead th {
            background-color: #f1f5f9 !important;
            color: #0f172a !important;
            font-weight: 800 !important;
            border: 0.5pt solid #334155 !important;
          }
          .print-table tfoot {
            display: table-footer-group !important;
          }
          .print-table tfoot td {
            background-color: #f8fafc !important;
            color: #0f172a !important;
            font-weight: 800 !important;
            border: 0.5pt solid #334155 !important;
          }
          .print-table tr {
            page-break-inside: avoid !important;
          }
        }
      `}</style>
      
      {/* Hidden File Input */}
      <input 
        type="file" 
        ref={fileInputRef} 
        onChange={handleFileUpload} 
        accept=".html,.htm,.xls,.xlsx,.csv,.txt" 
        className="hidden" 
      />

      {/* FIXED PAGE HEADER 1: Upload & Action Bar (Pinned to top, never moves) */}
      <div className="shrink-0 pb-1.5 z-20 print:hidden">
        <div className="bg-white rounded-lg border border-slate-200 shadow-xs px-2.5 py-1.5">
        <div className="flex items-center justify-between gap-1.5 flex-nowrap overflow-x-auto overflow-y-hidden">
          
          {/* Left: Upload Button & View Mode Switcher */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1 px-2 py-0.5 text-[9.5px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-md transition-colors shadow-xs shrink-0"
            >
              <Upload className="h-3 w-3" />
              <span>{overall ? "Upload" : "Upload Diagnostic Report"}</span>
            </button>

            {/* Quick Toggle: Bill No vs UMR No */}
            {overall && (
              <div className="flex items-center bg-slate-100 rounded-md p-0.5 border border-slate-200 text-[8.5px] shrink-0 font-bold">
                <button
                  type="button"
                  onClick={() => handleHeaderUniqueByChange("bill")}
                  className={`px-1.5 py-0.5 rounded text-[8.5px] transition-all border ${
                    uniqueByFilter === "bill"
                      ? "bg-white text-emerald-800 shadow-2xs border-slate-200 font-black"
                      : "border-transparent text-slate-600 hover:text-slate-900 font-semibold"
                  }`}
                  title="Deduplicate, sort, and count records by Bill No"
                >
                  Bill No
                </button>
                <button
                  type="button"
                  onClick={() => handleHeaderUniqueByChange("umr")}
                  className={`px-1.5 py-0.5 rounded text-[8.5px] transition-all border ${
                    uniqueByFilter === "umr"
                      ? "bg-white text-emerald-800 shadow-2xs border-slate-200 font-black"
                      : "border-transparent text-slate-600 hover:text-slate-900 font-semibold"
                  }`}
                  title="Deduplicate, sort, and count records by UMR No"
                >
                  UMR No
                </button>
              </div>
            )}

            {/* Quick Toggle: Both / OP / IP / Clear */}
            {overall && (
              <div className="flex items-center bg-slate-100 rounded-md p-0.5 border border-slate-200 text-[8.5px] shrink-0 font-bold">
                <button
                  type="button"
                  onClick={() => setBillTypeFilter("Both")}
                  className={`px-1.5 py-0.5 rounded text-[8.5px] transition-all border ${
                    billTypeFilter === "Both" || billTypeFilter === "all"
                      ? "bg-white text-emerald-800 shadow-2xs border-slate-200 font-black"
                      : "border-transparent text-slate-600 hover:text-slate-900 font-semibold"
                  }`}
                  title="Show combined total for OP and IP"
                >
                  Both
                </button>
                <button
                  type="button"
                  onClick={() => setBillTypeFilter("OP")}
                  className={`px-1.5 py-0.5 rounded text-[8.5px] transition-all border ${
                    billTypeFilter === "OP"
                      ? "bg-white text-emerald-800 shadow-2xs border-slate-200 font-black"
                      : "border-transparent text-slate-600 hover:text-slate-900 font-semibold"
                  }`}
                  title="Show OP only"
                >
                  OP
                </button>
                <button
                  type="button"
                  onClick={() => setBillTypeFilter("IP")}
                  className={`px-1.5 py-0.5 rounded text-[8.5px] transition-all border ${
                    billTypeFilter === "IP"
                      ? "bg-white text-emerald-800 shadow-2xs border-slate-200 font-black"
                      : "border-transparent text-slate-600 hover:text-slate-900 font-semibold"
                  }`}
                  title="Show IP only"
                >
                  IP
                </button>
                <button
                  type="button"
                  onClick={() => setBillTypeFilter("Clear")}
                  className={`px-1.5 py-0.5 rounded text-[8.5px] transition-all border ${
                    billTypeFilter === "Clear"
                      ? "bg-white text-emerald-800 shadow-2xs border-slate-200 font-black"
                      : "border-transparent text-slate-600 hover:text-slate-900 font-semibold"
                  }`}
                  title="Clear report with OP, IP, and Total breakdown"
                >
                  Clear
                </button>
              </div>
            )}

            {/* Date Range Filter */}
            {overall && (
              <DateRangeFilter
                onFilterChange={handleDateRangeFilterChange}
                initialRange={dateRangeFilterValue}
                align="start"
                buttonClassName="flex items-center justify-between gap-1 px-2 py-0.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md text-[8.5px] font-bold text-slate-700 transition-colors shadow-2xs shrink-0"
              />
            )}

            {/* Comprehensive Filter Modal Button */}
            {overall && (
              <button
                type="button"
                onClick={openFilterModal}
                className="flex items-center gap-1 px-2 py-0.5 bg-white border border-slate-300 hover:border-slate-400 text-slate-700 rounded-md text-[8.5px] font-bold shadow-2xs transition-colors shrink-0"
                title="Open comprehensive filters (Service Groups, Departments, Date Range, Record Type)"
              >
                <Filter className="h-3 w-3 text-slate-500" />
                <span>Filters</span>
                {activeFiltersCount > 0 && (
                  <span className="ml-0.5 px-1 py-0 rounded-full bg-emerald-600 text-white text-[7.5px] font-black">
                    {activeFiltersCount}
                  </span>
                )}
              </button>
            )}
          </div>

          {/* Right: Action Elements: Rows per page (when in raw mode), Search, Export, Print, Clear */}
          {overall && (
            <div className="flex items-center gap-1 shrink-0">
              {/* Show Rows selector (only when in raw mode) */}
              {viewMode === "raw" && (
                <div className="flex items-center gap-1 text-[9px] mr-0.5 shrink-0">
                  <span className="text-slate-500 font-medium text-[8.5px]">Show:</span>
                  <select
                    value={rawRowsPerPage}
                    onChange={(e) => {
                      setRawRowsPerPage(Number(e.target.value));
                      setRawCurrentPage(1);
                    }}
                    className="bg-slate-50 border border-slate-200 rounded px-1 py-0.5 text-[8.5px] font-semibold text-slate-700 outline-none"
                  >
                    <option value={50}>50</option>
                    <option value={100}>100</option>
                    <option value={200}>200</option>
                    <option value={500}>500</option>
                    <option value={-1}>All ({filteredRawRows.length})</option>
                  </select>
                </div>
              )}

              <div className="flex items-center gap-1 bg-slate-100 rounded-md px-1.5 py-0.5 border border-slate-200 w-28 sm:w-36 shrink-0">
                <Search className="h-3 w-3 text-slate-400 shrink-0" />
                <input
                  type="text"
                  placeholder={viewMode === "raw" ? "Search raw..." : "Search..."}
                  value={searchTerm}
                  onChange={(e) => {
                    setSearchTerm(e.target.value);
                    setRawCurrentPage(1);
                  }}
                  className="bg-transparent border-none outline-none text-[9.5px] w-full text-slate-700 placeholder-slate-400 font-medium"
                />
              </div>

              {/* Refresh Button */}
              <button
                type="button"
                onClick={() => void loadSavedData()}
                disabled={isLoading}
                className="p-1 text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md transition-colors shrink-0"
                title="Refresh patient count data from database"
                aria-label="Refresh Data"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin text-emerald-600" : ""}`} />
              </button>

              {/* Save Button (Persists to Database & Masters) */}
              <button
                type="button"
                onClick={handleSaveData}
                disabled={isSaving}
                className="flex items-center gap-1 px-2 py-0.5 text-[9px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-md transition-colors shadow-2xs shrink-0"
                title="Save this report's records permanently to Database and sync to Masters Sheet"
              >
                {isSaving ? (
                  <Save className="h-2.5 w-2.5 animate-spin" />
                ) : lastSavedAt ? (
                  <Check className="h-2.5 w-2.5 text-emerald-200" />
                ) : (
                  <Save className="h-2.5 w-2.5" />
                )}
                <span>{isSaving ? "Saving..." : lastSavedAt ? "Saved" : "Save"}</span>
              </button>

              {/* Compact Icon-Only Buttons for Export and Print to prevent wrapping */}
              <button
                onClick={handleExportExcel}
                className="p-1 text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md transition-colors shrink-0"
                title={viewMode === "raw" ? "Export Raw Data to Excel" : "Export Summary to Excel"}
                aria-label="Export to Excel"
              >
                <Download className="h-3.5 w-3.5" />
              </button>

              <button
                onClick={handlePrint}
                className="p-1 text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md transition-colors shrink-0"
                title="Print Report"
                aria-label="Print Report"
              >
                <Printer className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

        </div>

        {/* Save Notification Toast */}
        {saveBannerMsg && (
          <div
            className={`mt-1 px-2.5 py-1 border rounded-md text-[9px] font-bold flex items-center justify-between shadow-2xs animate-in fade-in duration-150 ${
              saveBannerMsg.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-rose-50 border-rose-200 text-rose-800"
            }`}
          >
            <div className="flex items-center gap-1.5">
              {saveBannerMsg.type === "success" ? (
                <Check className="h-3 w-3 text-emerald-600" />
              ) : (
                <AlertCircle className="h-3 w-3 text-rose-600" />
              )}
              <span>{saveBannerMsg.text}</span>
            </div>
            <Link href="/metrics/patient-count/masters" className="underline hover:text-emerald-950 font-black ml-2">
              View in Masters Sheet →
            </Link>
          </div>
        )}

        {error && (
          <div className="mt-1.5 p-1.5 bg-red-50 border border-red-200 text-red-700 text-[10px] rounded flex items-center gap-1.5">
            <AlertCircle className="h-3 w-3 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        </div>
      </div>

      {/* ========================================================= */}
      {/* PRINT-ONLY OFFICIAL HOSPITAL REPORT HEADER */}
      {/* ========================================================= */}
      <div className="hidden print:block mb-3 border-b-2 border-slate-900 pb-2">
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
              <h1 className="text-xl sm:text-2xl font-black uppercase tracking-wider text-slate-900">
                {orgSettings?.orgName || "General Hospital"}
              </h1>
            </div>
          </div>
        </div>

        <div className="bg-slate-50 border border-slate-300 rounded p-1.5 mt-2">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-black uppercase tracking-wide text-slate-900">
              {viewMode === "raw"
                ? "PATIENT COUNT DETAILED RAW DATA AUDIT REPORT"
                : "DAILY PATIENT COUNT SUMMARY REPORT (SERVICE GROUP & DEPARTMENT WISE)"}
            </h2>
            <div className="flex items-center gap-2">
              <span className="text-[9px] font-bold text-slate-700 bg-white px-2 py-0.5 rounded border border-slate-200">
                Counting By: {uniqueByFilter === "bill" ? "Bill Number" : "UMR (Patient)"}
              </span>
              <span className="text-[9px] font-bold text-slate-700 bg-white px-2 py-0.5 rounded border border-slate-200">
                Generated: {new Date().toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true })}
              </span>
              {overall && (
                <span className="text-[9px] font-black text-emerald-900 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-300">
                  Total Patients: {(uniqueByFilter === "bill" ? overall.overallUniqueBills : overall.overallUniqueUmrs).toLocaleString()} (OP: {(uniqueByFilter === "bill" ? overall.totalOpBills : overall.totalOpUmrs).toLocaleString()}, IP: {(uniqueByFilter === "bill" ? overall.totalIpBills : overall.totalIpUmrs).toLocaleString()})
                </span>
              )}
            </div>
          </div>
          
          <div className="grid grid-cols-4 gap-2 mt-1 pt-1 border-t border-slate-200 text-[8px]">
            <div>
              <span className="text-slate-500 font-semibold block">Date / Period:</span>
              <span className="font-bold text-slate-900">
                {dateFilterStart && dateFilterEnd
                  ? `${dateFilterStart} to ${dateFilterEnd}`
                  : dataState.dateRange || "All Recorded Dates"}
              </span>
            </div>
            <div>
              <span className="text-slate-500 font-semibold block">Patient Type:</span>
              <span className="font-bold text-slate-900">
                {billTypeFilter === "all" ? "Both (OP & IP)" : billTypeFilter === "Clear" ? "Clear (OP, IP & Total)" : billTypeFilter}
              </span>
            </div>
            <div>
              <span className="text-slate-500 font-semibold block">Category Filter:</span>
              <span className="font-bold text-slate-900">
                {recordTypeFilter === "all" ? "Rural & Urban (Both)" : recordTypeFilter}
              </span>
            </div>
            <div>
              <span className="text-slate-500 font-semibold block">Scope / File:</span>
              <span className="font-bold text-slate-900 truncate block">
                {dataState.fileName || "Uploaded Diagnostic Register"}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* SCROLLABLE MAIN CONTENT AREA (Everything inside scrolls smoothly, Header & Footer stay fixed) */}
      <div className="flex-1 min-h-0 overflow-y-auto space-y-2.5 pr-1 print:overflow-visible print:h-auto">

      {/* Empty Drop Zone when no file is loaded (Compact 50%) */}
      {!overall && !isLoading && (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className="border-2 border-dashed border-slate-300 hover:border-emerald-500 bg-white hover:bg-emerald-50/20 rounded-lg p-6 text-center cursor-pointer transition-colors shadow-xs"
        >
          <div className="h-8 w-8 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-2 border border-emerald-100">
            <Upload className="h-4 w-4" />
          </div>
          <p className="text-xs font-bold text-slate-700">Click to upload or drag and drop your Diagnostic Report</p>
          <p className="text-[10px] text-slate-500 mt-0.5">Supports HTML tables, .xls, .xlsx, and .csv report files</p>
        </div>
      )}

      {/* Loading Spinner */}
      {isLoading && (
        <div className="p-6 text-center text-slate-500 bg-white rounded-lg border border-slate-200">
          <div className="animate-spin h-5 w-5 border-2 border-emerald-500 border-t-transparent rounded-full mx-auto mb-2"></div>
          <p className="text-xs font-bold text-slate-700">Reading File & Structuring Patient Counts...</p>
        </div>
      )}

      {/* ========================================================================= */}
      {/* VIEW 1: STRUCTURED SUMMARY VIEW */}
      {/* ========================================================================= */}
      {viewMode === "summary" && (
        <>
          {/* SERVICE GROUP WISE STRUCTURING (PRIMARY CORE VIEW) */}
          {!isLoading && filteredGroups.length > 0 && (
            <div className="space-y-3">
              {filteredGroups.map((sg) => (
                <div 
                  key={sg.serviceGroupName} 
                  className="bg-white rounded-xl border border-slate-300 shadow-sm overflow-hidden break-inside-avoid print:border-black print-card-box"
                >
                  
                  {/* DEPARTMENT WISE COUNT TABLE: SERVICE GROUP HEADING WITH OP, IP, TOTAL */}
                  <div className="overflow-x-auto print:overflow-visible">
                    <table className="w-full text-[9px] border-collapse min-w-full print-table">
                      <thead className="bg-slate-900 text-white print:bg-slate-800 print:text-white print-color-adjust-exact">
                        <tr>
                          <th className="border border-slate-700 print:border-black py-[1.5px] print:py-0.5 px-2.5 text-left font-bold text-white print:text-[13px] leading-tight">
                            <div className="flex items-center gap-1.5">
                              <Layers className="h-3 w-3 text-emerald-400 shrink-0 print:hidden" />
                              <span className="text-xs font-bold tracking-wide">{sg.serviceGroupName}</span>
                              <span className="px-1.5 py-0.2 rounded text-[7.5px] font-bold bg-slate-800 text-emerald-300 border border-slate-700">
                                {uniqueByFilter === "bill" ? "Bill Count" : "UMR Count"}
                              </span>
                            </div>
                          </th>
                          {(billTypeFilter === "Clear" || billTypeFilter === "OP") && (
                            <th className="border border-slate-700 print:border-black py-[1.5px] print:py-0.5 px-2.5 text-center font-bold text-white print:text-[13px] w-24 sm:w-32 leading-tight">
                              OP
                            </th>
                          )}
                          {(billTypeFilter === "Clear" || billTypeFilter === "IP") && (
                            <th className="border border-slate-700 print:border-black py-[1.5px] print:py-0.5 px-2.5 text-center font-bold text-white print:text-[13px] w-24 sm:w-32 leading-tight">
                              IP
                            </th>
                          )}
                          {(billTypeFilter === "Clear" || billTypeFilter === "Both" || billTypeFilter === "all") && (
                            <th className="border border-slate-700 print:border-black py-[1.5px] print:py-0.5 px-2.5 text-center font-bold text-white print:text-[13px] w-24 sm:w-32 leading-tight">
                              Total
                            </th>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 print:divide-black">
                        {sg.departments.map((dept) => {
                          const op = uniqueByFilter === "bill" ? dept.opBillsCount : dept.opUmrCount;
                          const ip = uniqueByFilter === "bill" ? dept.ipBillsCount : dept.ipUmrCount;
                          const total = op + ip;

                          return (
                            <tr key={dept.departmentName} className="hover:bg-slate-50 transition-none group">
                              {/* Department Name */}
                              <td className="border border-slate-200 print:border-black py-[1.5px] print:py-0.5 px-2.5 text-left font-bold text-slate-800 bg-white group-hover:bg-slate-50 print:text-[13px] leading-tight">
                                {dept.departmentName}
                              </td>

                              {/* OP */}
                              {(billTypeFilter === "Clear" || billTypeFilter === "OP") && (
                                <td className="border border-slate-200 print:border-black py-[1.5px] print:py-0.5 px-2.5 text-center font-bold text-slate-800 bg-white group-hover:bg-slate-50 print:text-[13px] leading-tight">
                                  {op}
                                </td>
                              )}

                              {/* IP */}
                              {(billTypeFilter === "Clear" || billTypeFilter === "IP") && (
                                <td className="border border-slate-200 print:border-black py-[1.5px] print:py-0.5 px-2.5 text-center font-bold text-slate-800 bg-white group-hover:bg-slate-50 print:text-[13px] leading-tight">
                                  {ip}
                                </td>
                              )}

                              {/* Total */}
                              {(billTypeFilter === "Clear" || billTypeFilter === "Both" || billTypeFilter === "all") && (
                                <td className="border border-slate-200 print:border-black py-[1.5px] print:py-0.5 px-2.5 text-center font-bold text-slate-900 bg-white group-hover:bg-slate-50 print:text-[13px] leading-tight">
                                  {total}
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>

                      {/* Subtotal Footer per Service Group */}
                      <tfoot className="bg-slate-100 text-slate-800 font-bold print:border-black">
                        <tr>
                          <td className="border border-slate-200 print:border-black py-[1.5px] print:py-0.5 px-2.5 text-left font-bold text-slate-800 print:text-[13px] leading-tight">
                            Total for {sg.serviceGroupName}:
                          </td>
                          {(billTypeFilter === "Clear" || billTypeFilter === "OP") && (
                            <td className="border border-slate-200 print:border-black py-[1.5px] print:py-0.5 px-2.5 text-center font-bold text-slate-800 print:text-[13px] leading-tight">
                              {sg.totalOp}
                            </td>
                          )}
                          {(billTypeFilter === "Clear" || billTypeFilter === "IP") && (
                            <td className="border border-slate-200 print:border-black py-[1.5px] print:py-0.5 px-2.5 text-center font-bold text-slate-800 print:text-[13px] leading-tight">
                              {sg.totalIp}
                            </td>
                          )}
                          {(billTypeFilter === "Clear" || billTypeFilter === "Both" || billTypeFilter === "all") && (
                            <td className="border border-slate-200 print:border-black py-[1.5px] print:py-0.5 px-2.5 text-center font-bold text-slate-900 print:text-[13px] leading-tight">
                              {sg.totalCount}
                            </td>
                          )}
                        </tr>
                      </tfoot>
                    </table>
                  </div>

                </div>
              ))}
            </div>
          )}

          {/* No Results from Filter / Search */}
          {!isLoading && filteredGroups.length === 0 && overall && (
            <div className="bg-white rounded-lg border border-slate-200 p-8 text-center text-slate-500">
              <Layers className="h-8 w-8 text-slate-300 mx-auto mb-2" />
              {searchTerm || activeFiltersCount > 0 ? (
                <div>
                  <p className="text-xs font-semibold text-slate-700">
                    No active service groups match your current filters.
                  </p>
                  <p className="text-[10px] text-slate-400 mt-1">
                    {billTypeFilter !== "all" && `Bill Type: ${billTypeFilter} `}
                    {recordTypeFilter !== "all" && `Record Type: ${recordTypeFilter} `}
                    {selectedServiceGroups.length > 0 && `Service Groups (${selectedServiceGroups.length}) `}
                    {selectedDepartments.length > 0 && `Departments (${selectedDepartments.length}) `}
                    {searchTerm && `Search: "${searchTerm}"`}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      resetAllFilters();
                      setSearchTerm("");
                    }}
                    className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md transition-colors"
                  >
                    Reset Filters
                  </button>
                </div>
              ) : (
                <div>
                  <p className="text-xs font-bold text-slate-800">No Matching Service Groups Displayed</p>
                  <p className="text-[10px] text-slate-500 mt-1 max-w-md mx-auto">
                    This report contains {rows.length} records, but none of them are currently active in your Service Groups settings.
                  </p>
                  <Link
                    href="/metrics/service-groups"
                    className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-md transition-colors shadow-xs"
                  >
                    <Settings className="h-3.5 w-3.5" />
                    <span>Configure Service Groups</span>
                  </Link>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* ========================================================================= */}
      {/* VIEW 2: RAW DATA VIEW */}
      {/* ========================================================================= */}
      {viewMode === "raw" && overall && !isLoading && (
        <div className="space-y-2">
          {/* Raw Data Separated Service Group Wise */}
          {groupedRawRows.length === 0 ? (
            <div className="bg-white rounded-lg border border-slate-200 p-8 text-center text-slate-500 shadow-xs">
              <Database className="h-6 w-6 text-slate-300 mx-auto mb-1.5" />
              <p className="text-xs font-bold text-slate-700">
                {mappedRawRows.length === 0 ? "No Mapped Service Group Records" : "No Raw Records Match"}
              </p>
              <p className="text-[10px] text-slate-400 mt-0.5 max-w-md mx-auto">
                {mappedRawRows.length === 0
                  ? `This report contains ${rows.length} records, but none belong to your active mapped Service Groups.`
                  : "Try adjusting your filters (Bill Type, Record Type, Service Group, or Department)."}
              </p>
              {mappedRawRows.length === 0 ? (
                <Link
                  href="/metrics/service-groups"
                  className="mt-2.5 inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-md transition-colors shadow-xs"
                >
                  <Settings className="h-3 w-3" />
                  <span>Configure Service Groups</span>
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    resetAllFilters();
                    setSearchTerm("");
                  }}
                  className="mt-2.5 inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md transition-colors"
                >
                  Reset All Filters
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {groupedRawRows.map((group) => {
                const isCollapsed = collapsedGroupCards[group.serviceGroupName];
                const groupOp = group.rows.filter(r => !r.billType?.toLowerCase().includes("ip")).length;
                const groupIp = group.rows.filter(r => r.billType?.toLowerCase().includes("ip")).length;
                const totalInFilteredSet = totalCountByServiceGroup[group.serviceGroupName] || group.rows.length;

                return (
                  <div
                    key={group.serviceGroupName}
                    className="bg-white rounded-xl border border-slate-300 shadow-sm overflow-hidden break-inside-avoid print:border-black print-card-box"
                  >
                    {/* Service Group Header */}
                    <div
                      onClick={() => toggleGroupCard(group.serviceGroupName)}
                      className="bg-slate-900 text-white py-1 px-2.5 flex items-center justify-between cursor-pointer select-none hover:bg-slate-800 transition-colors"
                      title="Click to collapse / expand this service group"
                    >
                      <div className="flex items-center gap-2">
                        <Layers className="h-3 w-3 text-emerald-400 shrink-0" />
                        <span className="text-xs font-bold tracking-wide">{group.serviceGroupName}</span>
                        <span className="px-1.5 py-0 rounded text-[8.5px] font-bold bg-slate-800 text-emerald-300 border border-slate-700">
                          {group.rows.length} {uniqueByFilter === "bill" ? (group.rows.length === 1 ? "Bill" : "Bills") : (group.rows.length === 1 ? "Patient (UMR)" : "Patients (UMR)")}
                        </span>
                        {totalInFilteredSet !== group.rows.length && (
                          <span className="text-[8.5px] text-slate-400">
                            (of {totalInFilteredSet} total)
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2.5 text-[9px] text-slate-300">
                        {billTypeFilter !== "IP" && (
                          <span className="font-semibold text-blue-300">OP: {groupOp}</span>
                        )}
                        {(billTypeFilter === "Both" || billTypeFilter === "Clear" || billTypeFilter === "all") && <span className="text-slate-600">|</span>}
                        {billTypeFilter !== "OP" && (
                          <span className="font-semibold text-purple-300">IP: {groupIp}</span>
                        )}
                        <span className="text-slate-400 hover:text-white ml-1">
                          {isCollapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                        </span>
                      </div>
                    </div>

                    {/* Table of Records for this Service Group */}
                    <div className={isCollapsed && !isPrinting ? "hidden" : "block"}>
                      <div className="overflow-x-auto print:overflow-visible">
                        <table className="w-full text-[9px] border-collapse min-w-full print-table">
                          <thead className="bg-slate-100 text-slate-800 border-b border-slate-200">
                            <tr>
                              <th className="border border-slate-200 py-[2px] px-1.5 text-center font-bold text-[9px] text-slate-700 w-10 leading-tight">
                                #
                              </th>
                              <th className="border border-slate-200 py-[2px] px-2 text-center font-bold text-[9px] text-slate-700 w-16 leading-tight">
                                Bill Type
                              </th>
                              <th className="border border-slate-200 py-[2px] px-2 text-center font-bold text-[9px] text-slate-700 w-24 leading-tight">
                                Record Type Name
                              </th>
                              <th className={`border border-slate-200 py-[2px] px-2 text-left font-bold text-[9px] w-24 leading-tight ${
                                uniqueByFilter === "umr" ? "bg-emerald-100/80 text-emerald-950 font-black" : "text-slate-700"
                              }`}>
                                UMR No {uniqueByFilter === "umr" && "▲"}
                              </th>
                              <th className={`border border-slate-200 py-[2px] px-2 text-left font-bold text-[9px] w-24 leading-tight ${
                                uniqueByFilter === "bill" ? "bg-emerald-100/80 text-emerald-950 font-black" : "text-slate-700"
                              }`}>
                                Bill No {uniqueByFilter === "bill" && "▲"}
                              </th>
                              <th className="border border-slate-200 py-[2px] px-2.5 text-left font-bold text-[9px] text-slate-700 leading-tight">
                                Patient Name
                              </th>
                              <th className="border border-slate-200 py-[2px] px-2 text-center font-bold text-[9px] text-slate-700 w-16 leading-tight">
                                Age/Sex
                              </th>
                              <th className="border border-slate-200 py-[2px] px-2 text-left font-bold text-[9px] text-slate-700 leading-tight">
                                Department
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {group.rows.map((r) => {
                              const isIp = r.billType?.toLowerCase().includes("ip");

                              return (
                                <tr key={r.id || `raw-${r._globalIdx}`} className="hover:bg-slate-50 transition-colors">
                                  {/* S.No */}
                                  <td className="border border-slate-200 py-[1.5px] px-1.5 text-center text-[9px] font-mono text-slate-400 leading-tight">
                                    {r._globalIdx}
                                  </td>

                                  {/* Bill Type Badge (OP or IP only) */}
                                  <td className="border border-slate-200 py-[1.5px] px-1 text-center leading-tight">
                                    <span
                                      className={`px-1.5 py-0 rounded text-[8.5px] font-bold inline-block leading-tight ${
                                        isIp
                                          ? "bg-purple-100 text-purple-800 border border-purple-200"
                                          : "bg-blue-100 text-blue-800 border border-blue-200"
                                      }`}
                                    >
                                      {isIp ? "IP" : "OP"}
                                    </span>
                                  </td>

                                  {/* Record Type Name */}
                                  <td className="border border-slate-200 py-[1.5px] px-2 text-center text-[9px] text-slate-700 leading-tight">
                                    {r.recordTypeName ? (
                                      <span className="px-1.5 py-0 rounded text-[8px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                                        {r.recordTypeName}
                                      </span>
                                    ) : (
                                      "-"
                                    )}
                                  </td>

                                  {/* UMR No */}
                                  <td className="border border-slate-200 py-[1.5px] px-2 text-left text-[9px] font-mono text-slate-700 leading-tight">
                                    {r.umrNo || "-"}
                                  </td>

                                  {/* Bill No */}
                                  <td className="border border-slate-200 py-[1.5px] px-2 text-left text-[9px] font-mono text-slate-700 leading-tight">
                                    {r.billNo || "-"}
                                  </td>

                                  {/* Patient Name */}
                                  <td className="border border-slate-200 py-[1.5px] px-2.5 text-left font-bold text-slate-900 leading-tight">
                                    {r.patientName || "-"}
                                  </td>

                                  {/* Age / Sex */}
                                  <td className="border border-slate-200 py-[1.5px] px-2 text-center text-[9px] text-slate-600 leading-tight">
                                    {r.age ? `${r.age}` : ""}{r.gender ? ` / ${r.gender.charAt(0)}` : ""}
                                  </td>

                                  {/* Department */}
                                  <td className="border border-slate-200 py-[1.5px] px-2 text-left font-semibold text-slate-800 leading-tight">
                                    {r.departmentName || "-"}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

        </div>
      )}


      </div>

      {/* ========================================================================= */}
      {/* FIXED PAGE FOOTER (Pinned to bottom, never moves during scrolling) */}
      {/* ========================================================================= */}
      {overall && !isLoading && (
        <div className="shrink-0 pt-1.5 z-20 print:hidden">
          {viewMode === "raw" ? (
            /* RAW DATA PAGINATION FOOTER */
            <div className="bg-white rounded-lg border border-slate-200 shadow-xs px-3 py-1.5 flex items-center justify-between gap-2 text-[10px] select-none">
              {/* Left: Data numbers (Record range & total count) */}
              <div className="flex items-center gap-1.5 text-slate-600 font-medium text-[9px]">
                <span className="font-semibold text-slate-800">
                  Records: {filteredRawRows.length === 0 ? "0" : (rawRowsPerPage === -1
                    ? `1 - ${filteredRawRows.length}`
                    : `${Math.min((safeCurrentPage - 1) * rawRowsPerPage + 1, filteredRawRows.length)} - ${Math.min(safeCurrentPage * rawRowsPerPage, filteredRawRows.length)}`
                  )}
                </span>
                <span className="text-slate-400">of</span>
                <span className="font-bold text-slate-900">{filteredRawRows.length} total</span>
                <span className="text-slate-300">|</span>
                <span className="text-slate-500">
                  ({uniqueByFilter === "bill" ? "Unique Bills" : "Unique Patients"})
                </span>
              </div>

              {/* Center / Right: Navigation buttons, current page and total page */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={safeCurrentPage === 1 || filteredRawRows.length === 0}
                  onClick={() => setRawCurrentPage(1)}
                  className="px-2 py-0.5 rounded border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed text-[9px] font-semibold text-slate-700 transition-colors shadow-2xs"
                  title="First Page"
                >
                  First
                </button>
                <button
                  type="button"
                  disabled={safeCurrentPage === 1 || filteredRawRows.length === 0}
                  onClick={() => setRawCurrentPage(p => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed text-[9px] font-semibold text-slate-700 transition-colors shadow-2xs"
                  title="Previous Page"
                >
                  Previous
                </button>

                <div className="px-2 py-0.5 rounded bg-slate-50 border border-slate-200 text-[9px] font-bold text-slate-800">
                  Page <span className="text-emerald-700 font-black">{filteredRawRows.length === 0 ? 0 : safeCurrentPage}</span> of <span className="font-black">{filteredRawRows.length === 0 ? 0 : totalRawPages}</span>
                </div>

                <button
                  type="button"
                  disabled={safeCurrentPage === totalRawPages || totalRawPages <= 1 || filteredRawRows.length === 0}
                  onClick={() => setRawCurrentPage(p => Math.min(totalRawPages, p + 1))}
                  className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed text-[9px] font-semibold text-slate-700 transition-colors shadow-2xs"
                  title="Next Page"
                >
                  Next
                </button>
                <button
                  type="button"
                  disabled={safeCurrentPage === totalRawPages || totalRawPages <= 1 || filteredRawRows.length === 0}
                  onClick={() => setRawCurrentPage(totalRawPages)}
                  className="px-2 py-0.5 rounded border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed text-[9px] font-semibold text-slate-700 transition-colors shadow-2xs"
                  title="Last Page"
                >
                  Last
                </button>
              </div>
            </div>
          ) : (
            /* SUMMARY TOTALS FOOTER */
            <div className="bg-white rounded-lg border border-slate-200 shadow-xs px-3 py-1.5 flex items-center justify-between gap-2 text-[10px] select-none">
              {/* Left: Summary Numbers */}
              <div className="flex items-center gap-1.5 sm:gap-2 text-slate-600 font-medium text-[9px] flex-wrap sm:flex-nowrap">
                <span className="font-bold text-slate-800">
                  Summary Totals:
                </span>
                <span className="px-1.5 py-0.2 rounded bg-slate-100 border border-slate-200 text-slate-700 font-semibold text-[8.5px]">
                  {summaryTotals.groupsCount} {summaryTotals.groupsCount === 1 ? "Service Group" : "Service Groups"}
                </span>
                <span className="px-1.5 py-0.2 rounded bg-slate-100 border border-slate-200 text-slate-700 font-semibold text-[8.5px]">
                  {summaryTotals.deptsCount} {summaryTotals.deptsCount === 1 ? "Department" : "Departments"}
                </span>
                <span className="text-slate-300">|</span>
                {(billTypeFilter === "Clear" || billTypeFilter === "OP") && (
                  <span className="text-blue-700 font-bold">
                    OP: {summaryTotals.op}
                  </span>
                )}
                {billTypeFilter === "Clear" && <span className="text-slate-300">|</span>}
                {(billTypeFilter === "Clear" || billTypeFilter === "IP") && (
                  <span className="text-purple-700 font-bold">
                    IP: {summaryTotals.ip}
                  </span>
                )}
                {(billTypeFilter === "Clear" || billTypeFilter === "Both" || billTypeFilter === "all") && (
                  <>
                    <span className="text-slate-300">|</span>
                    <span className="font-black text-slate-900 bg-emerald-50 text-emerald-800 border border-emerald-200 px-1.5 py-0.2 rounded">
                      Total: {summaryTotals.total}
                    </span>
                  </>
                )}
                <span className="text-slate-400 text-[8.5px]">
                  ({uniqueByFilter === "bill" ? "Unique Bills" : "Unique Patients"})
                </span>
              </div>

              {/* Right: Date Range or Sort info */}
              <div className="flex items-center gap-2 text-[8.5px] text-slate-500 font-medium shrink-0">
                {displayDateValue && (
                  <span className="text-slate-500 font-semibold hidden md:inline">
                    {displayDateValue}
                  </span>
                )}
                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-semibold border border-slate-200">
                  {uniqueByFilter === "bill" ? "Bill Wise" : "UMR Wise"}
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* FILTER POPUP MODAL (40% REDUCED SIZE & COMPACT) */}
      {/* ========================================================================= */}
      {isFilterModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-3 animate-in fade-in duration-150 print:hidden">
          <div 
            className="bg-white rounded-lg shadow-xl border border-slate-200 w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-150"
            role="dialog"
            aria-modal="true"
            aria-labelledby="filter-modal-title"
          >
            {/* Modal Header (Ultra-Compact) */}
            <div className="bg-slate-900 text-white px-3 py-1.5 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-1.5">
                <div className="p-1 rounded bg-emerald-500/20 text-emerald-400">
                  <Filter className="h-3 w-3" />
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <h3 id="filter-modal-title" className="text-[11px] font-bold text-white leading-tight">
                      Filter Records
                    </h3>
                    {draftActiveCount > 0 && (
                      <span className="bg-emerald-500 text-white text-[7.5px] font-bold px-1.5 py-0.2 rounded-full leading-none">
                        {draftActiveCount} active
                      </span>
                    )}
                  </div>
                  <p className="text-[8px] text-slate-300 leading-tight">
                    Filter by Departments, Service Groups, Bill Type, Record Type, and Sort/Count by Bill or UMR
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsFilterModalOpen(false)}
                className="text-slate-400 hover:text-white p-0.5 rounded hover:bg-slate-800 transition-colors"
                title="Close"
              >
                <X className="h-3 w-3" />
              </button>
            </div>

            {/* Modal Body: Left Panel (Departments) & Right Panel (Bill Type, Sort By, Record Type, Service Groups) */}
            <div className="p-2.5 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-3 text-[9px] flex-1">
              
              {/* ========================================================= */}
              {/* LEFT PANEL: DEPARTMENTS (Full left panel dedicated to Depts) */}
              {/* ========================================================= */}
              <div className="space-y-1.5 flex flex-col min-h-0 md:border-r md:border-slate-100 md:pr-3">
                
                {/* Search Bar & Select All / Unselect All in the SAME ROW with reduced width */}
                <div className="flex items-center gap-1.5 shrink-0">
                  {/* Search Bar */}
                  <div className="relative flex-1 min-w-0">
                    <Search className="h-2.5 w-2.5 text-slate-400 absolute left-1.5 top-1.5" />
                    <input
                      type="text"
                      placeholder="Search departments..."
                      value={deptModalSearch}
                      onChange={e => setDeptModalSearch(e.target.value)}
                      className="w-full pl-5 pr-1 py-0.5 text-[8.5px] bg-slate-50 border border-slate-200 rounded focus:bg-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
                    />
                  </div>

                  {/* Select All & Unselect All buttons (Same row, compact reduced width) */}
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setDraftDepartments([])}
                      className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded text-[8px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition-colors shadow-2xs whitespace-nowrap"
                      title="Select all departments"
                    >
                      <Check className="h-2 w-2" />
                      <span>Select All</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDraftDepartments(["__NONE__"])}
                      className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded text-[8px] font-bold bg-slate-50 text-slate-600 border border-slate-200 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 transition-colors whitespace-nowrap"
                      title="Unselect all departments"
                    >
                      <X className="h-2 w-2" />
                      <span>Unselect All</span>
                    </button>
                  </div>
                </div>

                {/* Departments Checkbox List */}
                <div className="flex-1 min-h-0 border border-slate-200 rounded p-1 bg-slate-50/50 overflow-y-auto space-y-0.5 h-64 md:h-72">
                  {filteredModalDepts.length === 0 ? (
                    <p className="text-[8.5px] text-slate-400 text-center py-8">No departments found</p>
                  ) : (
                    filteredModalDepts.map(dept => {
                      const checked = isDeptDraftChecked(dept);
                      return (
                        <label
                          key={dept}
                          className="flex items-center justify-between py-0.5 px-1 rounded hover:bg-white border border-transparent hover:border-slate-200 cursor-pointer text-[8.5px] transition-colors select-none"
                        >
                          <span className="flex items-center gap-1.5 truncate">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleDraftDepartment(dept)}
                              className="h-2.5 w-2.5 rounded text-emerald-600 border-slate-300 focus:ring-0 accent-emerald-600 cursor-pointer"
                            />
                            <span className={`truncate ${checked ? "font-semibold text-slate-900" : "text-slate-500"}`}>
                              {dept}
                            </span>
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>

                {/* Subtitle count indicator */}
                <div className="flex items-center justify-between text-[7.5px] text-slate-400 px-0.5 shrink-0">
                  <span className="font-semibold text-slate-500">Departments list</span>
                  <span>
                    {distinctDepartments.filter(d => isDeptDraftChecked(d)).length} of {distinctDepartments.length} selected
                  </span>
                </div>
              </div>

              {/* ========================================================= */}
              {/* RIGHT PANEL: BILL TYPE, RECORD TYPE & SERVICE GROUPS */}
              {/* ========================================================= */}
              <div className="space-y-2 flex flex-col min-h-0">
                
                {/* 1. Bill Type Selector (Both, OP, IP, Clear) */}
                <div className="space-y-1 shrink-0">
                  <div className="flex items-center justify-between">
                    <span className="text-[9px] font-bold text-slate-700">Bill Type:</span>
                    <span className="text-[8px] font-medium text-slate-400">
                      {draftBillType === "Both" || draftBillType === "all" ? "Both (Combined)" : draftBillType === "OP" ? "OP Only" : draftBillType === "IP" ? "IP Only" : "Clear (OP, IP, Total)"}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-0.5 bg-slate-100 p-0.5 rounded border border-slate-200">
                    {[
                      { id: "Both", label: "Both" },
                      { id: "OP", label: "OP" },
                      { id: "IP", label: "IP" },
                      { id: "Clear", label: "Clear" },
                    ].map(opt => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setDraftBillType(opt.id)}
                        className={`py-0.5 px-1 text-center rounded text-[8.5px] font-semibold transition-all ${
                          draftBillType === opt.id || (opt.id === "Both" && draftBillType === "all")
                            ? "bg-white text-slate-900 shadow-2xs border border-slate-200 font-bold"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 2. Sort & Deduplicate By (Bill No vs UMR No) */}
                <div className="space-y-1 shrink-0 pt-1.5 border-t border-slate-100">
                  <div className="flex items-center justify-between">
                    <span className="text-[9px] font-bold text-slate-700">Sort & Deduplicate By:</span>
                    <span className="text-[8px] font-medium text-slate-400">
                      {draftUniqueBy === "bill" ? "Bill No (Bills)" : "UMR No (Patients)"}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-0.5 bg-slate-100 p-0.5 rounded border border-slate-200">
                    {[
                      { id: "bill", label: "Bill No" },
                      { id: "umr", label: "UMR No" },
                    ].map(opt => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setDraftUniqueBy(opt.id as "bill" | "umr")}
                        className={`py-0.5 px-1 text-center rounded text-[8.5px] font-semibold transition-all ${
                          draftUniqueBy === opt.id
                            ? "bg-white text-emerald-800 shadow-2xs border border-slate-200 font-bold"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 3. Date Range Filter in Modal */}
                <div className="space-y-1 shrink-0 pt-1.5 border-t border-slate-100">
                  <div className="flex items-center justify-between">
                    <span className="text-[9px] font-bold text-slate-700">Date Range Filter:</span>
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
                  {distinctDates.length > 0 && (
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
                      {distinctDates.map(d => (
                        <button
                          key={d.iso}
                          type="button"
                          onClick={() => {
                            setDraftDateStart(d.iso);
                            setDraftDateEnd(d.iso);
                          }}
                          className={`px-1.5 py-0.5 rounded text-[8px] border font-semibold transition-all ${
                            draftDateStart === d.iso && draftDateEnd === d.iso
                              ? "bg-emerald-600 border-emerald-600 text-white font-bold shadow-2xs"
                              : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                          }`}
                        >
                          {d.display}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* 4. Bill Type (Rural / Urban) Selector */}
                <div className="space-y-1 shrink-0 pt-1.5 border-t border-slate-100">
                  <div className="flex items-center justify-between">
                    <span className="text-[9px] font-bold text-slate-700">Bill Type (Rural / Urban):</span>
                    <span className="text-[8px] font-medium text-slate-400">
                      {draftRecordType === "all" ? "Both (Rural & Urban)" : draftRecordType === "Rural" ? "Rural Only" : draftRecordType === "Urban" ? "Urban Only" : draftRecordType}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-0.5 bg-slate-100 p-0.5 rounded border border-slate-200">
                    {[
                      { id: "all", label: "Both" },
                      { id: "Rural", label: "Rural" },
                      { id: "Urban", label: "Urban" },
                    ].map(opt => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setDraftRecordType(opt.id)}
                        className={`py-0.5 px-1 text-center rounded text-[8.5px] font-semibold transition-all ${
                          draftRecordType === opt.id
                            ? "bg-white text-slate-900 shadow-2xs border border-slate-200 font-bold"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  {/* Additional distinct record types if any others exist */}
                  {distinctRecordTypes.filter(rt => rt.toLowerCase() !== "rural" && rt.toLowerCase() !== "urban").length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-1">
                      {distinctRecordTypes.filter(rt => rt.toLowerCase() !== "rural" && rt.toLowerCase() !== "urban").map(rt => (
                        <button
                          key={rt}
                          type="button"
                          onClick={() => setDraftRecordType(rt)}
                          className={`py-0.5 px-1.5 rounded text-[8.5px] border font-semibold transition-all ${
                            draftRecordType === rt
                              ? "bg-emerald-600 border-emerald-600 text-white font-bold shadow-2xs"
                              : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                          }`}
                        >
                          {rt}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* 4. Service Groups Selector */}
                <div className="space-y-1.5 pt-1.5 border-t border-slate-100 flex-1 flex flex-col min-h-0">
                  <div className="flex items-center justify-between">
                    <span className="text-[9px] font-bold text-slate-700">Service Groups:</span>
                    <span className="text-[8px] font-medium text-slate-400">
                      ({distinctRawServiceGroups.filter(g => isGroupDraftChecked(g)).length}/{distinctRawServiceGroups.length} selected)
                    </span>
                  </div>

                  {/* Search Bar & Select All / Unselect All in the SAME ROW with reduced width */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <div className="relative flex-1 min-w-0">
                      <Search className="h-2.5 w-2.5 text-slate-400 absolute left-1.5 top-1.5" />
                      <input
                        type="text"
                        placeholder="Search service groups..."
                        value={sgModalSearch}
                        onChange={e => setSgModalSearch(e.target.value)}
                        className="w-full pl-5 pr-1 py-0.5 text-[8.5px] bg-slate-50 border border-slate-200 rounded focus:bg-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
                      />
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setDraftServiceGroups([])}
                        className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded text-[8px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition-colors shadow-2xs whitespace-nowrap"
                        title="Select all service groups"
                      >
                        <Check className="h-2 w-2" />
                        <span>Select All</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDraftServiceGroups(["__NONE__"])}
                        className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded text-[8px] font-bold bg-slate-50 text-slate-600 border border-slate-200 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 transition-colors whitespace-nowrap"
                        title="Unselect all service groups"
                      >
                        <X className="h-2 w-2" />
                        <span>Unselect All</span>
                      </button>
                    </div>
                  </div>

                  {/* Service Groups Checkbox List */}
                  <div className="flex-1 min-h-0 border border-slate-200 rounded p-1 bg-slate-50/50 overflow-y-auto space-y-0.5 h-28 md:h-32">
                    {filteredModalGroups.length === 0 ? (
                      <p className="text-[8.5px] text-slate-400 text-center py-4">No service groups found</p>
                    ) : (
                      filteredModalGroups.map(sg => {
                        const checked = isGroupDraftChecked(sg);
                        return (
                          <label
                            key={sg}
                            className="flex items-center justify-between py-0.5 px-1 rounded hover:bg-white border border-transparent hover:border-slate-200 cursor-pointer text-[8.5px] transition-colors select-none"
                          >
                            <span className="flex items-center gap-1.5 truncate">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleDraftServiceGroup(sg)}
                                className="h-2.5 w-2.5 rounded text-emerald-600 border-slate-300 focus:ring-0 accent-emerald-600 cursor-pointer"
                              />
                              <span className={`truncate ${checked ? "font-semibold text-slate-900" : "text-slate-500"}`}>
                                {sg}
                              </span>
                            </span>
                          </label>
                        );
                      })
                    )}
                  </div>
                </div>

              </div>

            </div>

            {/* Modal Footer (40% smaller + Save Button) */}
            <div className="bg-slate-50 border-t border-slate-200 px-3 py-1.5 flex items-center justify-between shrink-0">
              <button
                type="button"
                onClick={handleResetAllInModal}
                className="inline-flex items-center gap-1 px-2 py-1 text-[8.5px] font-semibold text-slate-600 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors"
                title="Reset all filters to default"
              >
                <RotateCcw className="h-2.5 w-2.5" />
                <span>Reset All Filters</span>
              </button>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setIsFilterModalOpen(false)}
                  className="px-2.5 py-1 text-[8.5px] font-medium text-slate-600 hover:text-slate-800 hover:bg-slate-200/60 rounded transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={applyModalFilters}
                  className="inline-flex items-center gap-1 px-3 py-1 text-[8.5px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded transition-colors shadow-2xs"
                  title="Save and apply filter selection"
                >
                  <Save className="h-2.5 w-2.5" />
                  <span>Save</span>
                </button>
              </div>
            </div>

          </div>
        </div>
      )}



    </div>
  );
}
