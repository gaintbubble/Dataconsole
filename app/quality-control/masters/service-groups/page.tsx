"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  Layers,
  Plus,
  Pencil,
  Trash2,
  X,
  RefreshCw,
  Search,
  Save,
  Sparkles,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import type { QcInstrument, QcLotConfig, QcServiceGroup } from "../../qcTypes";

const DEFAULT_QC_SERVICE_GROUPS = [
  { name: "HAEMATOLOGY", code: "HAEM", description: "CBC, Differential, ESR & Coagulation QC" },
  { name: "BIOCHEMISTRY", code: "BIO", description: "Routine & Special Clinical Chemistry QC" },
  { name: "CLINICAL PATHOLOGY", code: "CPATH", description: "Urine & Body Fluids QC" },
  { name: "MICROBIOLOGY", code: "MICRO", description: "Culture, Stain & AST QC" },
  { name: "SEROLOGY", code: "SERO", description: "Infectious Disease & Rapid Tests QC" },
  { name: "COAGULATION", code: "COAG", description: "PT, APTT, INR & D-Dimer QC" },
  { name: "IMMUNOASSAY", code: "IMM", description: "CLIA / ELISA Immunoassay QC" },
  { name: "HORMONES", code: "HORM", description: "Thyroid & Endocrine Assays QC" },
];

export default function QcServiceGroupsMasterPage() {
  const [serviceGroups, setServiceGroups] = useState<QcServiceGroup[]>([]);
  const [instruments, setInstruments] = useState<QcInstrument[]>([]);
  const [lots, setLots] = useState<QcLotConfig[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isBusy, setIsBusy] = useState(false);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [description, setDescription] = useState("");
  const [enabled, setEnabled] = useState(true);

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
        setServiceGroups(Array.isArray(data.serviceGroups) ? data.serviceGroups : []);
        setInstruments(Array.isArray(data.instruments) ? data.instruments : []);
        setLots(Array.isArray(data.lots) ? data.lots : []);
      }
    } catch {
      showBanner("error", "Failed to load service groups.");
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

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...serviceGroups]
      .filter((g) => {
        if (statusFilter === "active" && !g.enabled) return false;
        if (statusFilter === "inactive" && g.enabled) return false;
        if (!q) return true;
        return (
          g.name.toLowerCase().includes(q) ||
          (g.code || "").toLowerCase().includes(q) ||
          (g.description || "").toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [serviceGroups, search, statusFilter]);

  const selectedItems = useMemo(
    () => serviceGroups.filter((g) => selectedIds.has(g.id)),
    [serviceGroups, selectedIds]
  );

  const allVisibleSelected =
    filteredGroups.length > 0 && filteredGroups.every((g) => selectedIds.has(g.id));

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
      filteredGroups.forEach((g) => {
        if (checked) next.add(g.id);
        else next.delete(g.id);
      });
      return next;
    });
  };

  const openAddModal = () => {
    setEditingId(null);
    setName("");
    setCode("");
    setDescription("");
    setEnabled(true);
    setModalOpen(true);
  };

  const openEditModal = (group: QcServiceGroup) => {
    setEditingId(group.id);
    setName(group.name);
    setCode(group.code || "");
    setDescription(group.description || "");
    setEnabled(group.enabled);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      showBanner("error", "Service group name is required.");
      return;
    }
    setIsBusy(true);
    try {
      const res = await fetch("/api/quality-control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_service_group",
          id: editingId,
          name: name.trim(),
          code: code.trim(),
          description: description.trim(),
          enabled,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save service group.");
      setServiceGroups(data.serviceGroups || []);
      setModalOpen(false);
      window.dispatchEvent(new Event("qc-data-updated"));
      showBanner("success", data.message || "Saved service group.");
    } catch (err: unknown) {
      showBanner("error", err instanceof Error ? err.message : "Failed to save service group.");
    } finally {
      setIsBusy(false);
    }
  };

  const handleToggleEnabled = async (group: QcServiceGroup) => {
    try {
      const res = await fetch("/api/quality-control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_service_group",
          ...group,
          enabled: !group.enabled,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed updating status.");
      setServiceGroups(data.serviceGroups || []);
      window.dispatchEvent(new Event("qc-data-updated"));
    } catch (err: unknown) {
      showBanner("error", err instanceof Error ? err.message : "Status update failed.");
    }
  };

  const handleDelete = async (group: QcServiceGroup) => {
    if (!window.confirm(`Delete service group "${group.name}"?`)) return;
    try {
      const res = await fetch("/api/quality-control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete_service_group", id: group.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed deleting service group.");
      setServiceGroups(data.serviceGroups || []);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(group.id);
        return next;
      });
      window.dispatchEvent(new Event("qc-data-updated"));
      showBanner("success", `Deleted "${group.name}".`);
    } catch (err: unknown) {
      showBanner("error", err instanceof Error ? err.message : "Delete failed.");
    }
  };

  const handleLoadDefaults = async () => {
    setIsBusy(true);
    try {
      const res = await fetch("/api/quality-control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_service_groups_bulk",
          items: DEFAULT_QC_SERVICE_GROUPS,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed loading defaults.");
      setServiceGroups(data.serviceGroups || []);
      window.dispatchEvent(new Event("qc-data-updated"));
      showBanner("success", data.message || "Loaded default QC service groups.");
    } catch (err: unknown) {
      showBanner("error", err instanceof Error ? err.message : "Failed loading defaults.");
    } finally {
      setIsBusy(false);
    }
  };

  const handleBulkStatus = async (nextEnabled: boolean) => {
    if (selectedItems.length === 0) return;
    setIsBusy(true);
    try {
      const res = await fetch("/api/quality-control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_service_groups_bulk",
          items: selectedItems.map((g) => ({ ...g, enabled: nextEnabled })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Bulk update failed.");
      setServiceGroups(data.serviceGroups || []);
      window.dispatchEvent(new Event("qc-data-updated"));
      showBanner(
        "success",
        `${nextEnabled ? "Activated" : "Deactivated"} ${selectedItems.length} service group(s).`
      );
    } catch (err: unknown) {
      showBanner("error", err instanceof Error ? err.message : "Bulk update failed.");
    } finally {
      setIsBusy(false);
    }
  };

  const handleBulkDelete = async () => {
    if (selectedItems.length === 0) return;
    if (!window.confirm(`Delete ${selectedItems.length} selected service group(s)?`)) return;
    setIsBusy(true);
    try {
      const res = await fetch("/api/quality-control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "delete_service_groups_bulk",
          ids: selectedItems.map((g) => g.id),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Bulk delete failed.");
      setServiceGroups(data.serviceGroups || []);
      setSelectedIds(new Set());
      window.dispatchEvent(new Event("qc-data-updated"));
      showBanner("success", data.message || "Deleted selected service groups.");
    } catch (err: unknown) {
      showBanner("error", err instanceof Error ? err.message : "Bulk delete failed.");
    } finally {
      setIsBusy(false);
    }
  };

  const activeCount = useMemo(
    () => serviceGroups.filter((g) => g.enabled).length,
    [serviceGroups]
  );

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

      {/* Toolbar (Single Row) */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs px-2 py-1.5 flex flex-nowrap items-center justify-between gap-1.5 shrink-0">
        <div className="flex flex-nowrap items-center gap-1.5 flex-1 min-w-0">
          <div className="h-7 flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg px-2 flex-1 min-w-[110px] max-w-[220px]">
            <Search className="w-3 h-3 text-slate-400 shrink-0" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, code..."
              className="bg-transparent border-none outline-none text-[10.5px] w-full min-w-0 text-slate-800 placeholder:text-slate-400"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as "all" | "active" | "inactive")}
            className="h-7 px-1.5 text-[10.5px] font-semibold bg-slate-50 border border-slate-200 rounded-lg text-slate-700 min-w-0 max-w-[130px] shrink"
            title="Status Filter"
          >
            <option value="all">All ({serviceGroups.length})</option>
            <option value="active">Active ({activeCount})</option>
            <option value="inactive">Inactive ({serviceGroups.length - activeCount})</option>
          </select>
        </div>

        <div className="flex flex-nowrap items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => void handleLoadDefaults()}
            disabled={isBusy}
            title="Load common QC service groups"
            aria-label="Load Defaults"
            className="inline-flex items-center justify-center gap-1 h-7 w-7 lg:w-auto lg:px-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[10.5px] font-bold transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          >
            <Sparkles className="h-3 w-3 text-amber-500 shrink-0" />
            <span className="hidden lg:inline whitespace-nowrap">Defaults</span>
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
            title="Add Service Group"
            aria-label="Add Service Group"
            className="inline-flex items-center justify-center gap-1 h-7 w-7 sm:w-auto sm:px-2.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-[10.5px] font-bold shadow-2xs transition-colors cursor-pointer shrink-0"
          >
            <Plus className="h-3 w-3 shrink-0" />
            <span className="hidden sm:inline whitespace-nowrap">Add</span>
          </button>
        </div>
      </div>

      {/* Bulk Action Bar */}
      {selectedItems.length > 0 && (
        <div className="bg-violet-50 border border-violet-200 rounded-xl px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 shrink-0 shadow-2xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-violet-600 text-white text-[10.5px] font-bold">
              {selectedItems.length} Selected
            </span>
            <button
              type="button"
              onClick={() => void handleBulkStatus(true)}
              disabled={isBusy}
              className="inline-flex items-center gap-1 h-6.5 px-2 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[10.5px] font-bold cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="h-3 w-3" />
              <span>Set Active</span>
            </button>
            <button
              type="button"
              onClick={() => void handleBulkStatus(false)}
              disabled={isBusy}
              className="inline-flex items-center gap-1 h-6.5 px-2 rounded-md bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-[10.5px] font-bold cursor-pointer disabled:opacity-50"
            >
              <XCircle className="h-3 w-3" />
              <span>Set Inactive</span>
            </button>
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

      {/* Table */}
      <div className="flex-1 min-h-0 bg-white rounded-xl border border-slate-200 shadow-2xs overflow-auto thin-scrollbar">
        {isLoading ? (
          <div className="py-16 text-center text-xs text-slate-500">Loading service groups...</div>
        ) : filteredGroups.length === 0 ? (
          <div className="py-16 px-4 text-center">
            <Layers className="w-10 h-10 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-bold text-slate-700">No Service Groups Added Yet</p>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              Add service groups like <strong>HAEMATOLOGY</strong>, <strong>BIOCHEMISTRY</strong>,
              or <strong>SEROLOGY</strong>, or click <strong>Load Defaults</strong> to get started.
            </p>
          </div>
        ) : (
          <table className="w-full text-left border-separate border-spacing-0 text-[11px] whitespace-nowrap">
            <thead className="sticky top-0 z-10 bg-slate-100 text-slate-700">
              <tr>
                <th className="px-2.5 py-2 border-b border-r border-slate-200 text-center w-9">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={(e) => toggleSelectAllVisible(e.target.checked)}
                    aria-label="Select all visible service groups"
                    className="accent-violet-600 h-3.5 w-3.5 rounded cursor-pointer align-middle"
                  />
                </th>
                <th className="px-3 py-2 border-b border-r border-slate-200 font-bold text-center w-12">
                  #
                </th>
                <th className="px-3 py-2 border-b border-r border-slate-200 font-bold">
                  Service Group Name
                </th>
                <th className="px-3 py-2 border-b border-r border-slate-200 font-bold">
                  Code
                </th>
                <th className="px-3 py-2 border-b border-r border-slate-200 font-bold">
                  Description
                </th>
                <th className="px-3 py-2 border-b border-r border-slate-200 font-bold text-center">
                  Instruments / Lots
                </th>
                <th className="px-3 py-2 border-b border-r border-slate-200 font-bold text-center">
                  Status
                </th>
                <th className="px-3 py-2 border-b border-slate-200 font-bold text-center">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredGroups.map((group, idx) => {
                const isSelected = selectedIds.has(group.id);
                const norm = group.name.trim().toUpperCase();
                const instCount = instruments.filter(
                  (i) => i.serviceGroup.trim().toUpperCase() === norm
                ).length;
                const lotCount = lots.filter(
                  (l) => l.serviceGroup.trim().toUpperCase() === norm
                ).length;

                return (
                  <tr
                    key={group.id}
                    className={`transition-colors ${
                      isSelected
                        ? "bg-violet-50/70 hover:bg-violet-100/60"
                        : "hover:bg-violet-50/30"
                    }`}
                  >
                    <td className="px-2.5 py-2 border-b border-r border-slate-100 text-center">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectOne(group.id)}
                        aria-label={`Select ${group.name}`}
                        className="accent-violet-600 h-3.5 w-3.5 rounded cursor-pointer align-middle"
                      />
                    </td>
                    <td className="px-3 py-2 border-b border-r border-slate-100 text-center font-mono text-slate-500">
                      {idx + 1}
                    </td>
                    <td className="px-3 py-2 border-b border-r border-slate-100 font-bold text-slate-900">
                      {group.name}
                    </td>
                    <td className="px-3 py-2 border-b border-r border-slate-100 font-mono font-semibold text-violet-700">
                      {group.code || "—"}
                    </td>
                    <td
                      className="px-3 py-2 border-b border-r border-slate-100 text-slate-600 max-w-[280px] truncate"
                      title={group.description || ""}
                    >
                      {group.description || "—"}
                    </td>
                    <td className="px-3 py-2 border-b border-r border-slate-100 text-center font-mono">
                      <span className="font-bold text-slate-800">{instCount}</span> /{" "}
                      <span className="text-slate-500">{lotCount}</span>
                    </td>
                    <td className="px-3 py-2 border-b border-r border-slate-100 text-center">
                      <button
                        type="button"
                        onClick={() => void handleToggleEnabled(group)}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border cursor-pointer ${
                          group.enabled
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-slate-100 text-slate-500 border-slate-200"
                        }`}
                      >
                        {group.enabled ? (
                          <>
                            <CheckCircle2 className="h-3 w-3" /> Active
                          </>
                        ) : (
                          <>
                            <XCircle className="h-3 w-3" /> Inactive
                          </>
                        )}
                      </button>
                    </td>
                    <td className="px-3 py-2 border-b border-slate-100 text-center">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(group)}
                          title="Edit Service Group"
                          className="p-1 rounded hover:bg-violet-50 text-slate-500 hover:text-violet-700 cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(group)}
                          title="Delete Service Group"
                          className="p-1 rounded hover:bg-rose-50 text-slate-500 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-3">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h2 className="text-sm font-extrabold text-slate-900">
                {editingId ? "Edit Service Group" : "Add Service Group"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-4 space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Service Group Name *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., HAEMATOLOGY, BIOCHEMISTRY"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-bold uppercase text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-500/30"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Short Code (optional)</label>
                <input
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="e.g., HAEM, BIO"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono uppercase text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-500/30"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Description (optional)
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Brief description of QC tests or analyzers in this group..."
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-500/30 resize-none"
                />
              </div>

              <label className="inline-flex items-center gap-2 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                  className="rounded border-slate-300 text-violet-600 focus:ring-violet-500"
                />
                <span className="font-bold text-slate-700">Service group active</span>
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
                  <span>{isBusy ? "Saving..." : "Save Service Group"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
