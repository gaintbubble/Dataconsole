"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  Plus,
  Pencil,
  Trash2,
  X,
  RefreshCw,
  Sparkles,
  Download,
  Search,
  Eye,
  EyeOff,
  Check,
  Save,
} from "lucide-react";
import type {
  QcInstrument,
  QcParameterMaster,
  QcServiceGroup,
  SavedQcFileRecord,
} from "../../qcTypes";
import {
  SYSMEX_PARAM_MAP,
  getDefaultSysmexParameterMasters,
  getParamMeta,
  getQcParameterMethod,
  parseQcfFileText,
} from "../../qcEditorUtils";

export default function QcParametersMasterPage() {
  const [parameterMasters, setParameterMasters] = useState<QcParameterMaster[]>([]);
  const [instruments, setInstruments] = useState<QcInstrument[]>([]);
  const [serviceGroups, setServiceGroups] = useState<QcServiceGroup[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isBusy, setIsBusy] = useState(false);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [search, setSearch] = useState("");
  const [instrumentFilter, setInstrumentFilter] = useState("all");
  const [serviceGroupFilter, setServiceGroupFilter] = useState("all");
  const [summaryFilter, setSummaryFilter] = useState<"all" | "shown" | "hidden">("all");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkServiceGroup, setBulkServiceGroup] = useState("");
  const [bulkCvMin, setBulkCvMin] = useState("");
  const [bulkCvMax, setBulkCvMax] = useState("");
  const [bulkSdLimit, setBulkSdLimit] = useState("");

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [paramName, setParamName] = useState("");
  const [paramServiceGroup, setParamServiceGroup] = useState("");
  const [instrumentCode, setInstrumentCode] = useState("*");
  const [method, setMethod] = useState("FLOW CYTOMETRY SEMICONDUCTOR LASER");
  const [unit, setUnit] = useState("");
  const [decimals, setDecimals] = useState("2");
  const [displayOrder, setDisplayOrder] = useState("1");
  const [cvMin, setCvMin] = useState("1.0");
  const [cvMax, setCvMax] = useState("1.5");
  const [sdLimit, setSdLimit] = useState("2.0");
  const [targetMean, setTargetMean] = useState("");
  const [targetSd, setTargetSd] = useState("");
  const [showInSummary, setShowInSummary] = useState(true);

  const showBanner = (type: "success" | "error", text: string) => {
    setBanner({ type, text });
    setTimeout(() => setBanner(null), 4500);
  };

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/quality-control", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setParameterMasters(Array.isArray(data.parameterMasters) ? data.parameterMasters : []);
        setInstruments(Array.isArray(data.instruments) ? data.instruments : []);
        setServiceGroups(Array.isArray(data.serviceGroups) ? data.serviceGroups : []);
      }
    } catch {
      showBanner("error", "Failed to load QC parameters.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let ignore = false;
    const init = async () => {
      await Promise.resolve();
      if (!ignore) await loadData();
    };
    void init();
    const refresh = () => void loadData();
    window.addEventListener("qc-data-updated", refresh);
    return () => {
      ignore = true;
      window.removeEventListener("qc-data-updated", refresh);
    };
  }, [loadData]);

  const serviceGroupOptions = useMemo(() => {
    const names = new Set<string>();
    serviceGroups
      .filter((g) => g.enabled)
      .forEach((g) => {
        if (g.name.trim()) names.add(g.name.trim().toUpperCase());
      });
    parameterMasters.forEach((p) => {
      if (p.serviceGroup?.trim()) names.add(p.serviceGroup.trim().toUpperCase());
    });
    return Array.from(names).sort();
  }, [serviceGroups, parameterMasters]);

  const sortedParams = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...parameterMasters]
      .filter((p) => {
        if (instrumentFilter !== "all") {
          const scope = (p.instrumentCode || "*").toLowerCase();
          if (scope !== "*" && scope !== instrumentFilter.toLowerCase()) return false;
        }
        if (serviceGroupFilter !== "all") {
          const sg = (p.serviceGroup || "").trim().toUpperCase();
          if (serviceGroupFilter === "__unassigned__" ? Boolean(sg) : sg !== serviceGroupFilter) {
            return false;
          }
        }
        if (summaryFilter === "shown" && !p.showInSummary) return false;
        if (summaryFilter === "hidden" && p.showInSummary) return false;
        if (!q) return true;
        return (
          p.parameterName.toLowerCase().includes(q) ||
          (p.serviceGroup || "").toLowerCase().includes(q) ||
          p.method.toLowerCase().includes(q) ||
          (p.unit || "").toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.displayOrder - b.displayOrder || a.parameterName.localeCompare(b.parameterName));
  }, [parameterMasters, search, instrumentFilter, serviceGroupFilter, summaryFilter]);

  const summaryMappedCount = useMemo(
    () => parameterMasters.filter((p) => p.showInSummary).length,
    [parameterMasters]
  );

  const openAddModal = () => {
    setEditingId(null);
    setParamName("");
    setParamServiceGroup(serviceGroupOptions[0] || "");
    setInstrumentCode("*");
    setMethod("FLOW CYTOMETRY SEMICONDUCTOR LASER");
    setUnit("");
    setDecimals("2");
    setDisplayOrder(String(parameterMasters.length + 1));
    setCvMin("1.0");
    setCvMax("1.5");
    setSdLimit("2.0");
    setTargetMean("");
    setTargetSd("");
    setShowInSummary(true);
    setModalOpen(true);
  };

  const openEditModal = (item: QcParameterMaster) => {
    setEditingId(item.id);
    setParamName(item.parameterName);
    setParamServiceGroup(item.serviceGroup || "");
    setInstrumentCode(item.instrumentCode || "*");
    setMethod(item.method);
    setUnit(item.unit || "");
    setDecimals(String(item.decimals));
    setDisplayOrder(String(item.displayOrder));
    setCvMin(String(item.cvMin));
    setCvMax(String(item.cvMax));
    setSdLimit(String(item.sdLimit));
    setTargetMean(item.targetMean !== undefined ? String(item.targetMean) : "");
    setTargetSd(item.targetSd !== undefined ? String(item.targetSd) : "");
    setShowInSummary(item.showInSummary);
    setModalOpen(true);
  };

  const handleSaveParameter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paramName.trim()) {
      showBanner("error", "Parameter name is required.");
      return;
    }
    setIsBusy(true);
    try {
      const res = await fetch("/api/quality-control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_parameter_master",
          id: editingId,
          parameterName: paramName.trim(),
          serviceGroup: paramServiceGroup.trim().toUpperCase(),
          instrumentCode: instrumentCode || "*",
          method: method.trim(),
          unit: unit.trim(),
          decimals: Number(decimals) || 2,
          displayOrder: Number(displayOrder) || parameterMasters.length + 1,
          cvMin: Number(cvMin) || 1.0,
          cvMax: Number(cvMax) || 1.5,
          sdLimit: Number(sdLimit) || 2.0,
          targetMean: targetMean.trim() !== "" ? Number(targetMean) : undefined,
          targetSd: targetSd.trim() !== "" ? Number(targetSd) : undefined,
          showInSummary,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save parameter master.");
      setParameterMasters(data.parameterMasters || []);
      setModalOpen(false);
      window.dispatchEvent(new Event("qc-data-updated"));
      showBanner("success", data.message || "Saved parameter master.");
    } catch (err: unknown) {
      showBanner("error", err instanceof Error ? err.message : "Error saving parameter.");
    } finally {
      setIsBusy(false);
    }
  };

  const handleQuickPatch = async (item: QcParameterMaster, patch: Partial<QcParameterMaster>) => {
    try {
      const res = await fetch("/api/quality-control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_parameter_master",
          ...item,
          ...patch,
          id: item.id,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update parameter.");
      setParameterMasters(data.parameterMasters || []);
      window.dispatchEvent(new Event("qc-data-updated"));
    } catch (err: unknown) {
      showBanner("error", err instanceof Error ? err.message : "Failed to update parameter.");
    }
  };

  const handleDelete = async (item: QcParameterMaster) => {
    if (!window.confirm(`Remove "${item.parameterName}" from Parameter Master?`)) return;
    try {
      const res = await fetch("/api/quality-control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete_parameter_master", id: item.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete parameter.");
      setParameterMasters(data.parameterMasters || []);
      window.dispatchEvent(new Event("qc-data-updated"));
      showBanner("success", `Removed "${item.parameterName}".`);
    } catch (err: unknown) {
      showBanner("error", err instanceof Error ? err.message : "Delete failed.");
    }
  };

  const handleLoadSysmexDefaults = async () => {
    setIsBusy(true);
    try {
      const items = getDefaultSysmexParameterMasters();
      const res = await fetch("/api/quality-control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save_parameter_masters_bulk", items }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load defaults.");
      setParameterMasters(data.parameterMasters || []);
      window.dispatchEvent(new Event("qc-data-updated"));
      showBanner("success", data.message || "Loaded Sysmex XN parameter defaults.");
    } catch (err: unknown) {
      showBanner("error", err instanceof Error ? err.message : "Failed loading defaults.");
    } finally {
      setIsBusy(false);
    }
  };

  const handleImportFromSavedQcf = async () => {
    setIsBusy(true);
    try {
      const filesRes = await fetch("/api/quality-control/files?includeRaw=1", { cache: "no-store" });
      const filesJson = await filesRes.json();
      const records: SavedQcFileRecord[] = Array.isArray(filesJson.files) ? filesJson.files : [];
      if (records.length === 0) {
        showBanner("error", "No saved QCF files found in Uploader.");
        return;
      }

      const defaultsByName = new Map(
        getDefaultSysmexParameterMasters().map((d) => [d.parameterName.toUpperCase(), d])
      );
      const discovered = new Map<string, Omit<QcParameterMaster, "id" | "updatedAt">>();

      for (const rec of records) {
        if (!rec.rawText) continue;
        const parsed = parseQcfFileText(rec.rawText);
        parsed.activeParamIds.forEach((pid) => {
          const meta = getParamMeta(pid);
          const key = meta.name.toUpperCase();
          if (discovered.has(key)) return;
          const preset = defaultsByName.get(key);
          discovered.set(key, {
            parameterName: meta.name,
            method: preset?.method || getQcParameterMethod(meta.name, rec.analyzerId),
            unit: preset?.unit || "",
            decimals: preset?.decimals ?? meta.decimals,
            displayOrder: preset?.displayOrder ?? discovered.size + 1,
            cvMin: preset?.cvMin ?? 1.0,
            cvMax: preset?.cvMax ?? 1.5,
            sdLimit: preset?.sdLimit ?? 2.0,
            targetCv: preset?.targetCv ?? 1.25,
            showInSummary: true,
            instrumentCode: "*",
          });
        });
      }

      if (discovered.size === 0) {
        showBanner("error", "No parameters found inside saved QCF files.");
        return;
      }

      const res = await fetch("/api/quality-control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_parameter_masters_bulk",
          items: Array.from(discovered.values()),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Import failed.");
      setParameterMasters(data.parameterMasters || []);
      window.dispatchEvent(new Event("qc-data-updated"));
      showBanner("success", data.message || `Synced ${discovered.size} parameters from saved QCF files.`);
    } catch (err: unknown) {
      showBanner("error", err instanceof Error ? err.message : "Failed importing QCF parameters.");
    } finally {
      setIsBusy(false);
    }
  };

  const paramSuggestions = useMemo(() => Object.values(SYSMEX_PARAM_MAP), []);

  const visibleSelectedIds = useMemo(
    () => sortedParams.filter((p) => selectedIds.has(p.id)).map((p) => p.id),
    [sortedParams, selectedIds]
  );

  const selectedItems = useMemo(
    () => parameterMasters.filter((p) => selectedIds.has(p.id)),
    [parameterMasters, selectedIds]
  );

  const allVisibleSelected =
    sortedParams.length > 0 && sortedParams.every((p) => selectedIds.has(p.id));

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllVisible = (checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      sortedParams.forEach((p) => {
        if (checked) next.add(p.id);
        else next.delete(p.id);
      });
      return next;
    });
  };

  const handleBulkSummaryVisibility = async (show: boolean) => {
    if (selectedItems.length === 0) return;
    setIsBusy(true);
    try {
      const res = await fetch("/api/quality-control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_parameter_masters_bulk",
          items: selectedItems.map((item) => ({ ...item, showInSummary: show })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Bulk update failed.");
      setParameterMasters(data.parameterMasters || []);
      window.dispatchEvent(new Event("qc-data-updated"));
      showBanner(
        "success",
        `${show ? "Shown" : "Hidden"} ${selectedItems.length} parameter(s) in Summary.`
      );
    } catch (err: unknown) {
      showBanner("error", err instanceof Error ? err.message : "Bulk update failed.");
    } finally {
      setIsBusy(false);
    }
  };

  const handleBulkAssignServiceGroup = async () => {
    if (selectedItems.length === 0) return;
    setIsBusy(true);
    try {
      const cleanSg = bulkServiceGroup.trim().toUpperCase();
      const res = await fetch("/api/quality-control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_parameter_masters_bulk",
          items: selectedItems.map((item) => ({ ...item, serviceGroup: cleanSg })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed assigning service group.");
      setParameterMasters(data.parameterMasters || []);
      window.dispatchEvent(new Event("qc-data-updated"));
      showBanner(
        "success",
        cleanSg
          ? `Assigned "${cleanSg}" to ${selectedItems.length} parameter(s).`
          : `Cleared service group on ${selectedItems.length} parameter(s).`
      );
    } catch (err: unknown) {
      showBanner("error", err instanceof Error ? err.message : "Service group update failed.");
    } finally {
      setIsBusy(false);
    }
  };

  const handleBulkApplyLimits = async () => {
    if (selectedItems.length === 0) return;
    const minVal = bulkCvMin.trim() !== "" ? Number(bulkCvMin) : undefined;
    const maxVal = bulkCvMax.trim() !== "" ? Number(bulkCvMax) : undefined;
    const sdVal = bulkSdLimit.trim() !== "" ? Number(bulkSdLimit) : undefined;

    if (minVal === undefined && maxVal === undefined && sdVal === undefined) {
      showBanner("error", "Enter CV Min%, CV Max%, or ± SD Limit to apply.");
      return;
    }

    setIsBusy(true);
    try {
      const updatedItems = selectedItems.map((item) => ({
        ...item,
        cvMin: minVal !== undefined && Number.isFinite(minVal) ? minVal : item.cvMin,
        cvMax: maxVal !== undefined && Number.isFinite(maxVal) ? maxVal : item.cvMax,
        sdLimit:
          sdVal !== undefined && Number.isFinite(sdVal) && sdVal > 0 ? sdVal : item.sdLimit,
      }));
      const res = await fetch("/api/quality-control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_parameter_masters_bulk",
          items: updatedItems,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed applying limits.");
      setParameterMasters(data.parameterMasters || []);
      window.dispatchEvent(new Event("qc-data-updated"));
      showBanner("success", `Updated CV/SD limits for ${selectedItems.length} parameter(s).`);
    } catch (err: unknown) {
      showBanner("error", err instanceof Error ? err.message : "Failed applying limits.");
    } finally {
      setIsBusy(false);
    }
  };

  const handleBulkDelete = async () => {
    if (selectedItems.length === 0) return;
    if (!window.confirm(`Delete ${selectedItems.length} selected parameter master(s)?`)) return;
    setIsBusy(true);
    try {
      const res = await fetch("/api/quality-control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "delete_parameter_masters_bulk",
          ids: selectedItems.map((p) => p.id),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed deleting selected parameters.");
      setParameterMasters(data.parameterMasters || []);
      setSelectedIds(new Set());
      window.dispatchEvent(new Event("qc-data-updated"));
      showBanner("success", data.message || `Deleted ${selectedItems.length} parameter(s).`);
    } catch (err: unknown) {
      showBanner("error", err instanceof Error ? err.message : "Bulk delete failed.");
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className="p-2.5 sm:p-4 flex flex-col gap-2.5 h-full overflow-hidden bg-slate-50/70">
      {banner && (
        <div
          className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center justify-between shrink-0 ${
            banner.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="text-[10px] underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Action & Filter Toolbar (Single Row) */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs px-2 py-1.5 flex flex-nowrap items-center justify-between gap-1.5 shrink-0">
        <div className="flex flex-nowrap items-center gap-1.5 flex-1 min-w-0">
          <div className="h-7 flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg px-2 flex-1 min-w-[100px] max-w-[200px]">
            <Search className="w-3 h-3 text-slate-400 shrink-0" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search..."
              className="bg-transparent border-none outline-none text-[10.5px] w-full min-w-0 text-slate-800 placeholder:text-slate-400"
            />
          </div>

          <select
            value={serviceGroupFilter}
            onChange={(e) => setServiceGroupFilter(e.target.value)}
            className="h-7 px-1.5 text-[10.5px] font-semibold bg-slate-50 border border-slate-200 rounded-lg text-slate-700 min-w-0 max-w-[150px] shrink"
            title="Filter by Service Group"
          >
            <option value="all">Service Groups ({serviceGroupOptions.length})</option>
            {serviceGroupOptions.map((sg) => (
              <option key={sg} value={sg}>
                {sg}
              </option>
            ))}
            <option value="__unassigned__">Unassigned</option>
          </select>

          <select
            value={instrumentFilter}
            onChange={(e) => setInstrumentFilter(e.target.value)}
            className="h-7 px-1.5 text-[10.5px] font-semibold bg-slate-50 border border-slate-200 rounded-lg text-slate-700 min-w-0 max-w-[150px] shrink"
            title="Filter by Instrument Scope"
          >
            <option value="all">Instruments</option>
            {instruments.map((inst) => (
              <option key={inst.id} value={inst.code}>
                {inst.name} ({inst.code})
              </option>
            ))}
          </select>

          <select
            value={summaryFilter}
            onChange={(e) => setSummaryFilter(e.target.value as "all" | "shown" | "hidden")}
            className="h-7 px-1.5 text-[10.5px] font-semibold bg-slate-50 border border-slate-200 rounded-lg text-slate-700 min-w-0 max-w-[125px] shrink"
            title="Summary Visibility Filter"
          >
            <option value="all">All ({parameterMasters.length})</option>
            <option value="shown">Shown ({summaryMappedCount})</option>
            <option value="hidden">Hidden ({parameterMasters.length - summaryMappedCount})</option>
          </select>
        </div>

        <div className="flex flex-nowrap items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => void handleImportFromSavedQcf()}
            disabled={isBusy}
            title="Sync from QCF files"
            aria-label="Sync from QCF"
            className="inline-flex items-center justify-center gap-1 h-7 w-7 xl:w-auto xl:px-2 rounded-lg border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-700 text-[10.5px] font-bold transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          >
            <Download className="h-3 w-3 shrink-0" />
            <span className="hidden xl:inline whitespace-nowrap">Sync QCF</span>
          </button>

          <button
            type="button"
            onClick={() => void handleLoadSysmexDefaults()}
            disabled={isBusy}
            title="Load standard 20 Sysmex hematology parameters & CV/SD presets"
            aria-label="Sysmex Defaults"
            className="inline-flex items-center justify-center gap-1 h-7 w-7 xl:w-auto xl:px-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[10.5px] font-bold transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          >
            <Sparkles className="h-3 w-3 text-amber-500 shrink-0" />
            <span className="hidden xl:inline whitespace-nowrap">Defaults</span>
          </button>

          <button
            type="button"
            onClick={loadData}
            disabled={isLoading}
            title="Refresh"
            aria-label="Refresh"
            className="h-7 w-7 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 cursor-pointer shrink-0"
          >
            <RefreshCw className={`h-3 w-3 ${isLoading ? "animate-spin" : ""}`} />
          </button>

          <button
            type="button"
            onClick={openAddModal}
            title="Add Parameter"
            aria-label="Add Parameter"
            className="inline-flex items-center justify-center gap-1 h-7 w-7 sm:w-auto sm:px-2.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-[10.5px] font-bold shadow-2xs transition-colors cursor-pointer shrink-0"
          >
            <Plus className="h-3 w-3 shrink-0" />
            <span className="hidden sm:inline whitespace-nowrap">Add</span>
          </button>
        </div>
      </div>

      {/* Bulk Selection Action Bar */}
      {selectedItems.length > 0 && (
        <div className="bg-violet-50 border border-violet-200 rounded-xl px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 shrink-0 shadow-2xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-violet-600 text-white text-[10.5px] font-bold">
              {selectedItems.length} Selected
              {visibleSelectedIds.length !== selectedItems.length &&
                ` (${visibleSelectedIds.length} visible)`}
            </span>

            <button
              type="button"
              onClick={() => void handleBulkSummaryVisibility(true)}
              disabled={isBusy}
              className="inline-flex items-center gap-1 h-6.5 px-2 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[10.5px] font-bold cursor-pointer disabled:opacity-50"
            >
              <Eye className="h-3 w-3" />
              <span>Show in Summary</span>
            </button>

            <button
              type="button"
              onClick={() => void handleBulkSummaryVisibility(false)}
              disabled={isBusy}
              className="inline-flex items-center gap-1 h-6.5 px-2 rounded-md bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-[10.5px] font-bold cursor-pointer disabled:opacity-50"
            >
              <EyeOff className="h-3 w-3" />
              <span>Hide from Summary</span>
            </button>

            <div className="h-4 w-px bg-violet-200 hidden sm:block" />

            <div className="flex items-center gap-1">
              <select
                value={bulkServiceGroup}
                onChange={(e) => setBulkServiceGroup(e.target.value)}
                title="Select Service Group to assign"
                className="h-6.5 px-1.5 rounded-md border border-violet-200 bg-white text-[10.5px] font-semibold text-slate-800 outline-none focus:border-violet-500"
              >
                <option value="">No Group</option>
                {serviceGroupOptions.map((sg) => (
                  <option key={sg} value={sg}>
                    {sg}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => void handleBulkAssignServiceGroup()}
                disabled={isBusy}
                className="inline-flex items-center gap-1 h-6.5 px-2 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-[10.5px] font-bold cursor-pointer disabled:opacity-50"
              >
                <span>Set Group</span>
              </button>
            </div>

            <div className="h-4 w-px bg-violet-200 hidden sm:block" />

            <div className="flex items-center gap-1">
              <input
                type="number"
                step="0.1"
                value={bulkCvMin}
                onChange={(e) => setBulkCvMin(e.target.value)}
                placeholder="CV Min"
                className="h-6.5 w-16 px-1.5 rounded-md border border-violet-200 bg-white text-[10.5px] font-mono text-slate-800 outline-none focus:border-violet-500"
              />
              <input
                type="number"
                step="0.1"
                value={bulkCvMax}
                onChange={(e) => setBulkCvMax(e.target.value)}
                placeholder="CV Max"
                className="h-6.5 w-16 px-1.5 rounded-md border border-violet-200 bg-white text-[10.5px] font-mono text-slate-800 outline-none focus:border-violet-500"
              />
              <input
                type="number"
                step="0.1"
                value={bulkSdLimit}
                onChange={(e) => setBulkSdLimit(e.target.value)}
                placeholder="± SD"
                className="h-6.5 w-14 px-1.5 rounded-md border border-violet-200 bg-white text-[10.5px] font-mono text-slate-800 outline-none focus:border-violet-500"
              />
              <button
                type="button"
                onClick={() => void handleBulkApplyLimits()}
                disabled={isBusy}
                className="inline-flex items-center gap-1 h-6.5 px-2.5 rounded-md bg-violet-600 hover:bg-violet-700 text-white text-[10.5px] font-bold cursor-pointer disabled:opacity-50"
              >
                <Check className="h-3 w-3" />
                <span>Apply Limits</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleBulkDelete()}
              disabled={isBusy}
              className="inline-flex items-center gap-1 h-6.5 px-2.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[10.5px] font-bold cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="h-3 w-3" />
              <span>Delete ({selectedItems.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="inline-flex items-center gap-1 h-6.5 px-2 rounded-md bg-white hover:bg-slate-100 border border-slate-300 text-slate-600 text-[10.5px] font-bold cursor-pointer"
            >
              <X className="h-3 w-3" />
              <span>Clear</span>
            </button>
          </div>
        </div>
      )}

      {/* Parameter Masters Table */}
      <div className="flex-1 min-h-0 bg-white rounded-xl border border-slate-200 shadow-2xs overflow-auto thin-scrollbar">
        {isLoading ? (
          <div className="py-16 text-center text-xs text-slate-500">Loading parameter masters...</div>
        ) : sortedParams.length === 0 ? (
          <div className="py-16 px-4 text-center">
            <p className="text-sm font-bold text-slate-700">No Parameter Masters Configured Yet</p>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              Click <strong>Sync from QCF</strong> or <strong>Sysmex Defaults</strong> to map your
              parameters for the Summary report and pre-fill Target CV% &amp; SD limits in QC Editor.
            </p>
          </div>
        ) : (
          <table className="w-full text-left border-separate border-spacing-0 text-[11px] whitespace-nowrap">
            <thead className="sticky top-0 z-10 bg-slate-100 text-slate-700">
              <tr>
                <th className="px-2.5 py-2 border-b border-r border-slate-200 font-bold text-center w-12">
                  Order
                </th>
                <th className="px-2.5 py-2 border-b border-r border-slate-200 text-center w-9">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={(e) => toggleSelectAllVisible(e.target.checked)}
                    aria-label="Select all visible parameters"
                    title="Select / deselect all visible parameters"
                    className="accent-violet-600 h-3.5 w-3.5 rounded cursor-pointer align-middle"
                  />
                </th>
                <th className="px-2.5 py-2 border-b border-r border-slate-200 font-bold text-center">
                  Actions
                </th>
                <th className="px-2.5 py-2 border-b border-r border-slate-200 font-bold">
                  Parameter
                </th>
                <th className="px-2.5 py-2 border-b border-r border-slate-200 font-bold">
                  Service Group
                </th>
                <th className="px-2.5 py-2 border-b border-r border-slate-200 font-bold">
                  Instrument Scope
                </th>
                <th className="px-2.5 py-2 border-b border-r border-slate-200 font-bold">
                  Analytical Method (Summary)
                </th>
                <th className="px-2.5 py-2 border-b border-r border-slate-200 font-bold text-center">
                  Dec
                </th>
                <th className="px-2.5 py-2 border-b border-r border-slate-200 font-bold text-center">
                  CV Min%
                </th>
                <th className="px-2.5 py-2 border-b border-r border-slate-200 font-bold text-center">
                  CV Max%
                </th>
                <th className="px-2.5 py-2 border-b border-r border-slate-200 font-bold text-center">
                  ± SD Limit
                </th>
                <th className="px-2.5 py-2 border-b border-r border-slate-200 font-bold text-center">
                  Target Mean / SD
                </th>
                <th className="px-2.5 py-2 border-b border-slate-200 font-bold text-center">
                  Show in Summary
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sortedParams.map((item) => {
                const isSelected = selectedIds.has(item.id);
                return (
                <tr
                  key={item.id}
                  className={`transition-colors ${
                    isSelected ? "bg-violet-50/70 hover:bg-violet-100/60" : "hover:bg-violet-50/30"
                  }`}
                >
                  <td className="px-2.5 py-1.5 border-b border-r border-slate-100 text-center font-mono font-bold text-slate-600">
                    {item.displayOrder}
                  </td>
                  <td className="px-2.5 py-1.5 border-b border-r border-slate-100 text-center">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelectOne(item.id)}
                      aria-label={`Select ${item.parameterName}`}
                      className="accent-violet-600 h-3.5 w-3.5 rounded cursor-pointer align-middle"
                    />
                  </td>
                  <td className="px-2.5 py-1.5 border-b border-r border-slate-100 text-center">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(item)}
                        title="Edit Parameter Master"
                        className="p-1 rounded hover:bg-violet-50 text-slate-500 hover:text-violet-700 cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(item)}
                        title="Delete Parameter"
                        className="p-1 rounded hover:bg-rose-50 text-slate-500 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                  <td className="px-2.5 py-1.5 border-b border-r border-slate-100 font-bold text-slate-900">
                    <div className="flex items-center gap-1.5">
                      <span>{item.parameterName}</span>
                      {item.unit && (
                        <span className="text-[9.5px] font-normal text-slate-400">
                          ({item.unit})
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-2 py-1 border-b border-r border-slate-100">
                    <select
                      value={item.serviceGroup || ""}
                      onChange={(e) =>
                        void handleQuickPatch(item, { serviceGroup: e.target.value })
                      }
                      aria-label={`Service group for ${item.parameterName}`}
                      className={`h-6 px-1.5 rounded-md border text-[10px] font-bold cursor-pointer outline-none focus:ring-2 focus:ring-violet-500/30 ${
                        item.serviceGroup
                          ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                          : "bg-slate-50 text-slate-400 border-slate-200"
                      }`}
                    >
                      <option value="">— Select —</option>
                      {serviceGroupOptions.map((sg) => (
                        <option key={sg} value={sg}>
                          {sg}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-2.5 py-1.5 border-b border-r border-slate-100 text-slate-600">
                    {!item.instrumentCode || item.instrumentCode === "*" ? (
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                        All Instruments
                      </span>
                    ) : (
                      <span className="px-1.5 py-0.5 rounded bg-violet-50 text-violet-700 border border-violet-200 text-[10px] font-semibold">
                        {item.instrumentCode}
                      </span>
                    )}
                  </td>
                  <td
                    className="px-2.5 py-1.5 border-b border-r border-slate-100 text-slate-700 max-w-[260px] truncate uppercase text-[10px] font-semibold"
                    title={item.method}
                  >
                    {item.method || "—"}
                  </td>
                  <td className="px-2.5 py-1.5 border-b border-r border-slate-100 text-center font-mono">
                    {item.decimals}
                  </td>
                  <td className="px-2.5 py-1.5 border-b border-r border-slate-100 text-center font-mono font-bold text-sky-700">
                    {item.cvMin.toFixed(1)}%
                  </td>
                  <td className="px-2.5 py-1.5 border-b border-r border-slate-100 text-center font-mono font-bold text-sky-700">
                    {item.cvMax.toFixed(1)}%
                  </td>
                  <td className="px-2.5 py-1.5 border-b border-r border-slate-100 text-center font-mono font-bold text-emerald-700">
                    ±{item.sdLimit.toFixed(1)} SD
                  </td>
                  <td className="px-2.5 py-1.5 border-b border-r border-slate-100 text-center font-mono text-slate-600">
                    {item.targetMean !== undefined || item.targetSd !== undefined
                      ? `${item.targetMean ?? "—"} / ${item.targetSd ?? "—"}`
                      : "Auto"}
                  </td>
                  <td className="px-2.5 py-1.5 border-b border-slate-100 text-center">
                    <button
                      type="button"
                      onClick={() =>
                        void handleQuickPatch(item, { showInSummary: !item.showInSummary })
                      }
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border cursor-pointer transition-colors ${
                        item.showInSummary
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                          : "bg-slate-100 text-slate-500 border-slate-200 hover:bg-slate-200"
                      }`}
                    >
                      {item.showInSummary ? (
                        <>
                          <Eye className="h-3 w-3" /> Shown
                        </>
                      ) : (
                        <>
                          <EyeOff className="h-3 w-3" /> Hidden
                        </>
                      )}
                    </button>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Add / Edit Parameter Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-3">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h2 className="text-sm font-extrabold text-slate-900">
                {editingId ? "Edit Parameter Master" : "Add Parameter Master"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveParameter} className="p-4 space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Parameter Name *</label>
                <input
                  type="text"
                  required
                  list="qc-param-presets"
                  value={paramName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setParamName(val);
                    if (!editingId && val.trim()) {
                      setMethod(getQcParameterMethod(val));
                    }
                  }}
                  placeholder="e.g., RBC, WBC, HGB"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-slate-900 font-bold focus:outline-none focus:ring-2 focus:ring-violet-500/30"
                />
                <datalist id="qc-param-presets">
                  {paramSuggestions.map((s) => (
                    <option key={s.name} value={s.name} />
                  ))}
                </datalist>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Service Group</label>
                  <select
                    value={paramServiceGroup}
                    onChange={(e) => setParamServiceGroup(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-slate-900 font-semibold focus:outline-none focus:ring-2 focus:ring-violet-500/30"
                  >
                    <option value="">— Select Service Group —</option>
                    {serviceGroupOptions.map((sg) => (
                      <option key={sg} value={sg}>
                        {sg}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Instrument Scope</label>
                  <select
                    value={instrumentCode}
                    onChange={(e) => setInstrumentCode(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-slate-900 font-semibold focus:outline-none focus:ring-2 focus:ring-violet-500/30"
                  >
                    <option value="*">All Instruments (Global)</option>
                    {instruments.map((inst) => (
                      <option key={inst.id} value={inst.code}>
                        {inst.name} ({inst.code})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Analytical Method (Summary Report)
                </label>
                <input
                  type="text"
                  value={method}
                  onChange={(e) => setMethod(e.target.value)}
                  placeholder="FLOW CYTOMETRY SEMICONDUCTOR LASER"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-slate-900 font-semibold uppercase focus:outline-none focus:ring-2 focus:ring-violet-500/30"
                />
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Display Order</label>
                  <input
                    type="number"
                    min="1"
                    value={displayOrder}
                    onChange={(e) => setDisplayOrder(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Decimals</label>
                  <input
                    type="number"
                    min="0"
                    max="4"
                    value={decimals}
                    onChange={(e) => setDecimals(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Unit</label>
                  <input
                    type="text"
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    placeholder="10^6/uL, g/dL"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-slate-900"
                  />
                </div>
              </div>

              <div className="rounded-xl bg-violet-50/70 border border-violet-200 p-3 space-y-2">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-violet-700">
                  QC Editor Auto-Simulation Limits (Target CV &amp; SD)
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">CV Min (%)</label>
                    <input
                      type="number"
                      step="0.1"
                      min="0.1"
                      value={cvMin}
                      onChange={(e) => setCvMin(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-violet-200 bg-white font-mono font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">CV Max (%)</label>
                    <input
                      type="number"
                      step="0.1"
                      min="0.1"
                      value={cvMax}
                      onChange={(e) => setCvMax(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-violet-200 bg-white font-mono font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">± SD Limit</label>
                    <input
                      type="number"
                      step="0.1"
                      min="0.1"
                      value={sdLimit}
                      onChange={(e) => setSdLimit(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-violet-200 bg-white font-mono font-bold text-slate-900"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">
                      Target Mean (optional)
                    </label>
                    <input
                      type="number"
                      step="any"
                      value={targetMean}
                      onChange={(e) => setTargetMean(e.target.value)}
                      placeholder="Auto from QCF"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-mono text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">
                      Target SD (optional)
                    </label>
                    <input
                      type="number"
                      step="any"
                      value={targetSd}
                      onChange={(e) => setTargetSd(e.target.value)}
                      placeholder="Auto from QCF"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-mono text-slate-900"
                    />
                  </div>
                </div>
              </div>

              <label className="inline-flex items-center gap-2 cursor-pointer select-none pt-1">
                <input
                  type="checkbox"
                  checked={showInSummary}
                  onChange={(e) => setShowInSummary(e.target.checked)}
                  className="rounded border-slate-300 text-violet-600 focus:ring-violet-500"
                />
                <span className="font-bold text-slate-700">Show this parameter in IQC Summary report</span>
                {showInSummary && <Check className="h-3.5 w-3.5 text-emerald-600" />}
              </label>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-300 text-slate-600 font-bold hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isBusy}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white font-bold shadow-2xs cursor-pointer disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{isBusy ? "Saving..." : "Save Parameter"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
