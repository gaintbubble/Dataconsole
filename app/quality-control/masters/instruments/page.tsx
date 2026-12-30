"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  Cpu,
  Plus,
  Pencil,
  Trash2,
  X,
  RefreshCw,
  Search,
  Save,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import type { QcInstrument, QcLotConfig, QcRunEntry, QcServiceGroup } from "../../qcTypes";
import { extractAnalyzerSerialNo } from "../../qcEditorUtils";

export default function QcInstrumentsMasterPage() {
  const [instruments, setInstruments] = useState<QcInstrument[]>([]);
  const [lots, setLots] = useState<QcLotConfig[]>([]);
  const [runs, setRuns] = useState<QcRunEntry[]>([]);
  const [masterServiceGroups, setMasterServiceGroups] = useState<QcServiceGroup[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isBusy, setIsBusy] = useState(false);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [search, setSearch] = useState("");
  const [serviceGroupFilter, setServiceGroupFilter] = useState("all");

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [manufacturer, setManufacturer] = useState("SYSMEX");
  const [department, setDepartment] = useState("Haematology");
  const [serviceGroup, setServiceGroup] = useState("HAEMATOLOGY");
  const [serialNo, setSerialNo] = useState("");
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
        setInstruments(Array.isArray(data.instruments) ? data.instruments : []);
        setLots(Array.isArray(data.lots) ? data.lots : []);
        setRuns(Array.isArray(data.runs) ? data.runs : []);
        setMasterServiceGroups(Array.isArray(data.serviceGroups) ? data.serviceGroups : []);
      }
    } catch {
      showBanner("error", "Failed to load instruments.");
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

  const masterGroupNames = useMemo(() => {
    const s = new Set<string>();
    masterServiceGroups
      .filter((g) => g.enabled)
      .forEach((g) => {
        if (g.name.trim()) s.add(g.name.trim().toUpperCase());
      });
    return Array.from(s).sort();
  }, [masterServiceGroups]);

  const serviceGroups = useMemo(() => {
    const s = new Set<string>(masterGroupNames);
    instruments.forEach((i) => {
      if (i.serviceGroup.trim()) s.add(i.serviceGroup.trim().toUpperCase());
    });
    return Array.from(s).sort();
  }, [instruments, masterGroupNames]);

  const filteredInstruments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return instruments.filter((i) => {
      if (serviceGroupFilter !== "all" && i.serviceGroup !== serviceGroupFilter) return false;
      if (!q) return true;
      return (
        i.name.toLowerCase().includes(q) ||
        i.code.toLowerCase().includes(q) ||
        (i.manufacturer || "").toLowerCase().includes(q) ||
        i.department.toLowerCase().includes(q) ||
        (i.serialNo || "").toLowerCase().includes(q)
      );
    });
  }, [instruments, search, serviceGroupFilter]);

  const openAddModal = () => {
    const defaultGroup = masterGroupNames[0] || "HAEMATOLOGY";
    const defaultDept =
      defaultGroup.charAt(0).toUpperCase() + defaultGroup.slice(1).toLowerCase();
    setEditingId(null);
    setName("");
    setCode("");
    setManufacturer("SYSMEX");
    setDepartment(defaultDept);
    setServiceGroup(defaultGroup);
    setSerialNo("");
    setEnabled(true);
    setModalOpen(true);
  };

  const openEditModal = (inst: QcInstrument) => {
    setEditingId(inst.id);
    setName(inst.name);
    setCode(inst.code);
    setManufacturer(inst.manufacturer || "SYSMEX");
    setDepartment(inst.department);
    setServiceGroup(inst.serviceGroup);
    setSerialNo(inst.serialNo || "");
    setEnabled(inst.enabled);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !code.trim()) {
      showBanner("error", "Instrument Name and Analyzer Code are required.");
      return;
    }
    setIsBusy(true);
    try {
      const res = await fetch("/api/quality-control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_instrument",
          id: editingId,
          name: name.trim(),
          code: code.trim(),
          manufacturer: manufacturer.trim() || "SYSMEX",
          department: department.trim(),
          serviceGroup: serviceGroup.trim(),
          serialNo: serialNo.trim(),
          enabled,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save instrument.");
      setInstruments(data.instruments || []);
      setModalOpen(false);
      window.dispatchEvent(new Event("qc-data-updated"));
      showBanner("success", data.message || "Saved instrument.");
    } catch (err: unknown) {
      showBanner("error", err instanceof Error ? err.message : "Failed to save instrument.");
    } finally {
      setIsBusy(false);
    }
  };

  const handleToggleEnabled = async (inst: QcInstrument) => {
    try {
      const res = await fetch("/api/quality-control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_instrument",
          ...inst,
          enabled: !inst.enabled,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed updating instrument status.");
      setInstruments(data.instruments || []);
      window.dispatchEvent(new Event("qc-data-updated"));
    } catch (err: unknown) {
      showBanner("error", err instanceof Error ? err.message : "Status update failed.");
    }
  };

  const handleDelete = async (inst: QcInstrument) => {
    if (!window.confirm(`Delete instrument "${inst.name}" and any linked lots/runs?`)) return;
    try {
      const res = await fetch("/api/quality-control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete_instrument", id: inst.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed deleting instrument.");
      window.dispatchEvent(new Event("qc-data-updated"));
      await loadData();
      showBanner("success", data.message || "Deleted instrument.");
    } catch (err: unknown) {
      showBanner("error", err instanceof Error ? err.message : "Delete failed.");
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

      {/* Toolbar (Single Row) */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs px-2 py-1.5 flex flex-nowrap items-center justify-between gap-1.5 shrink-0">
        <div className="flex flex-nowrap items-center gap-1.5 flex-1 min-w-0">
          <div className="h-7 flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg px-2 flex-1 min-w-[110px] max-w-[220px]">
            <Search className="w-3 h-3 text-slate-400 shrink-0" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, code, serial..."
              className="bg-transparent border-none outline-none text-[10.5px] w-full min-w-0 text-slate-800 placeholder:text-slate-400"
            />
          </div>

          <select
            value={serviceGroupFilter}
            onChange={(e) => setServiceGroupFilter(e.target.value)}
            className="h-7 px-1.5 text-[10.5px] font-semibold bg-slate-50 border border-slate-200 rounded-lg text-slate-700 min-w-0 max-w-[170px] shrink"
          >
            <option value="all">Service Groups ({serviceGroups.length})</option>
            {serviceGroups.map((sg) => (
              <option key={sg} value={sg}>
                {sg}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-nowrap items-center gap-1 shrink-0">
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
            title="Add Instrument"
            aria-label="Add Instrument"
            className="inline-flex items-center justify-center gap-1 h-7 w-7 sm:w-auto sm:px-2.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-[10.5px] font-bold shadow-2xs transition-colors cursor-pointer shrink-0"
          >
            <Plus className="h-3 w-3 shrink-0" />
            <span className="hidden sm:inline whitespace-nowrap">Add</span>
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="flex-1 min-h-0 bg-white rounded-xl border border-slate-200 shadow-2xs overflow-auto thin-scrollbar">
        {isLoading ? (
          <div className="py-16 text-center text-xs text-slate-500">Loading instruments...</div>
        ) : filteredInstruments.length === 0 ? (
          <div className="py-16 px-4 text-center">
            <Cpu className="w-10 h-10 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-bold text-slate-700">No Instruments Added Yet</p>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              Add your laboratory analyzers here (for example Code <code>XN-10^50371</code>, Name{" "}
              <code>SYSMEX XN 1000</code>). Every added instrument appears automatically in Summary,
              Uploader, Dashboard, Daily Entry, and Levey-Jennings filters.
            </p>
          </div>
        ) : (
          <table className="w-full text-left border-separate border-spacing-0 text-[11px] whitespace-nowrap">
            <thead className="sticky top-0 z-10 bg-slate-100 text-slate-700">
              <tr>
                <th className="px-3 py-2 border-b border-r border-slate-200 font-bold text-center w-12">
                  #
                </th>
                <th className="px-3 py-2 border-b border-r border-slate-200 font-bold">
                  Instrument Name
                </th>
                <th className="px-3 py-2 border-b border-r border-slate-200 font-bold">
                  Analyzer Code / QCF ID
                </th>
                <th className="px-3 py-2 border-b border-r border-slate-200 font-bold">
                  IQC Manufacturer
                </th>
                <th className="px-3 py-2 border-b border-r border-slate-200 font-bold">
                  Department / Group
                </th>
                <th className="px-3 py-2 border-b border-r border-slate-200 font-bold">
                  Serial No
                </th>
                <th className="px-3 py-2 border-b border-r border-slate-200 font-bold text-center">
                  Lots / Runs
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
              {filteredInstruments.map((inst, idx) => {
                const instLots = lots.filter((l) => l.instrumentId === inst.id).length;
                const instRuns = runs.filter((r) => r.instrumentId === inst.id).length;
                return (
                  <tr key={inst.id} className="hover:bg-violet-50/30 transition-colors">
                    <td className="px-3 py-2 border-b border-r border-slate-100 text-center font-mono text-slate-500">
                      {idx + 1}
                    </td>
                    <td className="px-3 py-2 border-b border-r border-slate-100 font-bold text-slate-900">
                      {inst.name}
                    </td>
                    <td className="px-3 py-2 border-b border-r border-slate-100 font-mono font-semibold text-violet-700">
                      {inst.code}
                    </td>
                    <td className="px-3 py-2 border-b border-r border-slate-100 font-semibold text-slate-700">
                      {inst.manufacturer || "SYSMEX"}
                    </td>
                    <td className="px-3 py-2 border-b border-r border-slate-100 text-slate-600">
                      {inst.department} ·{" "}
                      <span className="font-bold text-slate-700">{inst.serviceGroup}</span>
                    </td>
                    <td className="px-3 py-2 border-b border-r border-slate-100 font-mono text-slate-600">
                      {inst.serialNo ? (
                        <span className="px-1.5 py-0.5 rounded bg-violet-50 text-violet-700 border border-violet-200 font-bold text-[10px]">
                          {inst.serialNo}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-3 py-2 border-b border-r border-slate-100 text-center font-mono">
                      <span className="font-bold text-slate-800">{instLots}</span> /{" "}
                      <span className="text-slate-500">{instRuns}</span>
                    </td>
                    <td className="px-3 py-2 border-b border-r border-slate-100 text-center">
                      <button
                        type="button"
                        onClick={() => void handleToggleEnabled(inst)}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border cursor-pointer ${
                          inst.enabled
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-slate-100 text-slate-500 border-slate-200"
                        }`}
                      >
                        {inst.enabled ? (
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
                          onClick={() => openEditModal(inst)}
                          title="Edit Instrument"
                          className="p-1 rounded hover:bg-violet-50 text-slate-500 hover:text-violet-700 cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(inst)}
                          title="Delete Instrument"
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

      {/* Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-3">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h2 className="text-sm font-extrabold text-slate-900">
                {editingId ? "Edit Instrument" : "Add Instrument"}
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
                <label className="block font-bold text-slate-700 mb-1">Instrument Name *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., SYSMEX XN 1000"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-500/30"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Serial No <span className="text-violet-600">(Auto-Match Key)</span>
                  </label>
                  <input
                    type="text"
                    value={serialNo}
                    onChange={(e) => setSerialNo(e.target.value)}
                    placeholder="e.g., 50371"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-violet-300 bg-violet-50/40 font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:bg-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Analyzer Code / QCF ID *
                  </label>
                  <input
                    type="text"
                    required
                    value={code}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCode(val);
                      const parsedSn = extractAnalyzerSerialNo(val);
                      if (parsedSn && !serialNo.trim()) {
                        setSerialNo(parsedSn);
                      }
                    }}
                    placeholder="e.g., XN-10^50371"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-500/30"
                  />
                </div>
              </div>
              <p className="text-[10px] text-slate-500 -mt-1.5">
                Incoming QCF files containing this serial number (e.g.{" "}
                <code className="font-mono text-violet-700">XN-10^50371</code> → Serial{" "}
                <code className="font-mono text-violet-700">50371</code>) automatically map to this
                instrument across Uploader, Editor, and Summary.
              </p>

              <div>
                <label className="block font-bold text-slate-700 mb-1">IQC Manufacturer</label>
                <input
                  type="text"
                  value={manufacturer}
                  onChange={(e) => setManufacturer(e.target.value)}
                  placeholder="SYSMEX"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-semibold uppercase text-slate-900"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Department</label>
                  <input
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="Haematology"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Service Group</label>
                  <select
                    value={serviceGroup.trim().toUpperCase()}
                    onChange={(e) => {
                      const nextGroup = e.target.value;
                      const prevGroup = serviceGroup.trim().toLowerCase();
                      setServiceGroup(nextGroup);
                      if (
                        !department.trim() ||
                        department.trim().toLowerCase() === prevGroup
                      ) {
                        setDepartment(
                          nextGroup
                            ? nextGroup.charAt(0).toUpperCase() + nextGroup.slice(1).toLowerCase()
                            : ""
                        );
                      }
                    }}
                    className="w-full h-[34px] px-2.5 rounded-lg border border-slate-300 bg-white uppercase font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-500/30 cursor-pointer"
                  >
                    {serviceGroup.trim() &&
                      !masterGroupNames.includes(serviceGroup.trim().toUpperCase()) && (
                        <option value={serviceGroup.trim().toUpperCase()}>
                          {serviceGroup.trim().toUpperCase()} (Current)
                        </option>
                      )}
                    {masterGroupNames.length === 0 ? (
                      <option value="HAEMATOLOGY">HAEMATOLOGY</option>
                    ) : (
                      masterGroupNames.map((sg) => (
                        <option key={sg} value={sg}>
                          {sg}
                        </option>
                      ))
                    )}
                  </select>
                  {masterGroupNames.length === 0 && (
                    <p className="text-[9.5px] text-amber-600 mt-0.5">
                      Add service groups in Masters → Service Groups to customize this list.
                    </p>
                  )}
                </div>
              </div>

              <label className="inline-flex items-center gap-2 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                  className="rounded border-slate-300 text-violet-600 focus:ring-violet-500"
                />
                <span className="font-bold text-slate-700">Instrument active across QC portal</span>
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
                  <span>{isBusy ? "Saving..." : "Save Instrument"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
