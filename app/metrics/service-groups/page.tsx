"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { 
  Layers, 
  Plus, 
  Trash2, 
  Edit2,
  Check, 
  X, 
  Search, 
  RotateCcw, 
  AlertCircle, 
  CheckCircle2, 
  ArrowRight,
  ShieldCheck,
  Sparkles,
  Combine,
  Info
} from "lucide-react";
import { ServiceGroupCollapseRule } from "../patient-count/types";

export interface ServiceGroupConfig {
  id: string;
  name: string;
  enabled: boolean;
  createdAt: string;
}

// Common Hospital Diagnostic Service Groups for 1-click addition
const SUGGESTED_GROUPS = [
  "BIOCHEMISTRY",
  "HAEMATOLOGY",
  "PATHOLOGY",
  "MICROBIOLOGY",
  "CARDIOLOGY",
  "ULTRASOUND",
  "X-RAY",
  "CT",
  "MRI",
  "BLOOD CENTER",
  "SEROLOGY",
  "Clinical Pathology",
  "CYTOPATHOLOGY",
  "MAMMOGRAPHY",
  "HISTOPATHOLOGY",
  "RADIOGRAPH",
  "OUTSOURCE"
];

const LOCAL_STORAGE_KEY = "metrics_allowed_service_groups";
const LOCAL_STORAGE_COLLAPSE_KEY = "metrics_service_group_collapse_rules";

export default function ServiceGroupsPage() {
  // Navigation tabs: "groups" (Active Service Groups) or "collapse" (Service Group Collapse)
  const [activeTab, setActiveTab] = useState<"groups" | "collapse">("groups");

  // Service Groups state
  const [serviceGroups, setServiceGroups] = useState<ServiceGroupConfig[]>(() => {
    if (typeof window !== "undefined") {
      try {
        const local = localStorage.getItem(LOCAL_STORAGE_KEY);
        if (local) return JSON.parse(local);
      } catch {
        // ignore
      }
    }
    return [];
  });
  const [newGroupName, setNewGroupName] = useState("");
  const [searchTerm, setSearchTerm] = useState("");

  // Collapse Rules state
  const [collapseRules, setCollapseRules] = useState<ServiceGroupCollapseRule[]>(() => {
    if (typeof window !== "undefined") {
      try {
        const local = localStorage.getItem(LOCAL_STORAGE_COLLAPSE_KEY);
        if (local) return JSON.parse(local);
      } catch {
        // ignore
      }
    }
    return [];
  });
  const [collapseDisplayName, setCollapseDisplayName] = useState("");
  const [selectedCollapseSourceGroups, setSelectedCollapseSourceGroups] = useState<string[]>([]);
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [collapseGroupSearchTerm, setCollapseGroupSearchTerm] = useState("");
  const [collapseTableSearchTerm, setCollapseTableSearchTerm] = useState("");

  const [isLoading, setIsLoading] = useState(true);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Fetch groups and collapse rules on mount from API and sync localStorage
  useEffect(() => {
    let ignore = false;

    async function loadData() {
      try {
        // Load Service Groups
        const resGroups = await fetch("/api/metrics/service-groups");
        if (!ignore && resGroups.ok) {
          const data = await resGroups.json();
          if (Array.isArray(data.serviceGroups)) {
            setServiceGroups(data.serviceGroups);
            localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(data.serviceGroups));
          }
        }

        // Load Collapse Rules
        const resCollapse = await fetch("/api/metrics/service-groups/collapse");
        if (!ignore && resCollapse.ok) {
          const data = await resCollapse.json();
          const rules = data.rules || data.collapseRules;
          if (Array.isArray(rules)) {
            setCollapseRules(rules);
            localStorage.setItem(LOCAL_STORAGE_COLLAPSE_KEY, JSON.stringify(rules));
          }
        }
      } catch (err) {
        console.error("Failed to fetch service groups / collapse rules:", err);
      } finally {
        if (!ignore) {
          setIsLoading(false);
        }
      }
    }

    loadData();

    return () => {
      ignore = true;
    };
  }, []);

  const showNotification = (type: "success" | "error", text: string) => {
    setMessage({ type, text });
    setTimeout(() => setMessage(null), 3500);
  };

  // ==========================================
  // SERVICE GROUPS ACTIONS
  // ==========================================

  const handleAddGroup = async (nameToAdd?: string) => {
    const rawName = nameToAdd || newGroupName;
    const name = rawName.trim();
    if (!name) {
      showNotification("error", "Service Group name cannot be empty.");
      return;
    }

    if (serviceGroups.some((g) => g.name.toLowerCase() === name.toLowerCase())) {
      showNotification("error", `Service Group "${name}" is already in your list.`);
      return;
    }

    try {
      const res = await fetch("/api/metrics/service-groups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, enabled: true }),
      });

      if (res.ok) {
        const data = await res.json();
        setServiceGroups(data.serviceGroups);
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(data.serviceGroups));
        setNewGroupName("");
        showNotification("success", `Added Service Group "${name}".`);
      } else {
        const err = await res.json();
        showNotification("error", err.error || "Failed to add service group.");
      }
    } catch (error) {
      console.error(error);
      showNotification("error", "Network error while adding service group.");
    }
  };

  const handleToggle = async (id: string) => {
    const updated = serviceGroups.map((g) =>
      g.id === id ? { ...g, enabled: !g.enabled } : g
    );
    setServiceGroups(updated);
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(updated));

    try {
      await fetch("/api/metrics/service-groups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action: "toggle" }),
      });
    } catch (err) {
      console.error("Failed to persist toggle to backend:", err);
    }
  };

  const handleDelete = async (id: string, name: string) => {
    const updated = serviceGroups.filter((g) => g.id !== id);
    setServiceGroups(updated);
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(updated));

    try {
      const res = await fetch(`/api/metrics/service-groups?id=${id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        showNotification("success", `Removed "${name}" from Service Groups.`);
      }
    } catch (err) {
      console.error("Failed to delete from backend:", err);
    }
  };

  const handleBulkToggle = async (enable: boolean) => {
    const updated = serviceGroups.map((g) => ({ ...g, enabled: enable }));
    setServiceGroups(updated);
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(updated));

    try {
      await fetch("/api/metrics/service-groups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ serviceGroups: updated }),
      });
      showNotification("success", enable ? "Enabled all Service Groups." : "Disabled all Service Groups.");
    } catch (err) {
      console.error("Failed to save bulk update:", err);
    }
  };

  const handleReset = async () => {
    try {
      const res = await fetch("/api/metrics/service-groups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset" }),
      });
      if (res.ok) {
        const data = await res.json();
        setServiceGroups(data.serviceGroups);
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(data.serviceGroups));
        showNotification("success", "Reset to standard diagnostic service groups.");
      }
    } catch (err) {
      console.error(err);
      showNotification("error", "Failed to reset to defaults.");
    }
  };

  // ==========================================
  // SERVICE GROUP COLLAPSE ACTIONS
  // ==========================================

  // Toggle selection of a source group for collapse
  const handleToggleSourceGroupSelection = (groupName: string) => {
    setSelectedCollapseSourceGroups((prev) => {
      if (prev.includes(groupName)) {
        return prev.filter((g) => g !== groupName);
      } else {
        return [...prev, groupName];
      }
    });
  };

  // Save or update a collapse rule
  const handleSaveCollapseRule = async () => {
    const displayName = collapseDisplayName.trim();
    if (!displayName) {
      showNotification("error", "Display Name is required.");
      return;
    }

    if (selectedCollapseSourceGroups.length < 2) {
      showNotification("error", "Please select at least 2 Service Groups to collapse.");
      return;
    }

    try {
      const res = await fetch("/api/metrics/service-groups/collapse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingRuleId || undefined,
          displayName,
          sourceGroups: selectedCollapseSourceGroups,
          enabled: true,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        const updatedRules = data.rules || data.collapseRules || [];
        setCollapseRules(updatedRules);
        localStorage.setItem(LOCAL_STORAGE_COLLAPSE_KEY, JSON.stringify(updatedRules));

        // Reset form
        setCollapseDisplayName("");
        setSelectedCollapseSourceGroups([]);
        setEditingRuleId(null);
        showNotification(
          "success",
          editingRuleId ? `Updated collapse rule "${displayName}".` : `Saved collapse rule "${displayName}".`
        );
      } else {
        const err = await res.json();
        showNotification("error", err.error || "Failed to save collapse rule.");
      }
    } catch (err) {
      console.error(err);
      showNotification("error", "Network error while saving collapse rule.");
    }
  };

  // Toggle collapse rule active status
  const handleToggleCollapseRule = async (id: string) => {
    const updated = collapseRules.map((r) =>
      r.id === id ? { ...r, enabled: !r.enabled } : r
    );
    setCollapseRules(updated);
    localStorage.setItem(LOCAL_STORAGE_COLLAPSE_KEY, JSON.stringify(updated));

    try {
      await fetch("/api/metrics/service-groups/collapse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action: "toggle" }),
      });
    } catch (err) {
      console.error("Failed to toggle collapse rule:", err);
    }
  };

  // Delete collapse rule
  const handleDeleteCollapseRule = async (id: string, displayName: string) => {
    const updated = collapseRules.filter((r) => r.id !== id);
    setCollapseRules(updated);
    localStorage.setItem(LOCAL_STORAGE_COLLAPSE_KEY, JSON.stringify(updated));

    if (editingRuleId === id) {
      setEditingRuleId(null);
      setCollapseDisplayName("");
      setSelectedCollapseSourceGroups([]);
    }

    try {
      const res = await fetch(`/api/metrics/service-groups/collapse?id=${id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        showNotification("success", `Deleted collapse rule "${displayName}".`);
      }
    } catch (err) {
      console.error("Failed to delete collapse rule:", err);
    }
  };

  // Start editing a rule
  const handleStartEditCollapseRule = (rule: ServiceGroupCollapseRule) => {
    setEditingRuleId(rule.id);
    setCollapseDisplayName(rule.displayName);
    setSelectedCollapseSourceGroups([...rule.sourceGroups]);
    setActiveTab("collapse");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Cancel editing
  const handleCancelEditCollapseRule = () => {
    setEditingRuleId(null);
    setCollapseDisplayName("");
    setSelectedCollapseSourceGroups([]);
  };

  // Unique list of all available service group names for selection
  const availableGroupNames = useMemo(() => {
    const set = new Set<string>();
    serviceGroups.forEach((g) => {
      if (g.name.trim()) set.add(g.name.trim());
    });
    // Add suggested groups if list is small so user has convenient options
    if (set.size < 5) {
      SUGGESTED_GROUPS.forEach((s) => set.add(s));
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [serviceGroups]);

  // Filter available groups by search term in collapse selector
  const filteredAvailableGroups = useMemo(() => {
    if (!collapseGroupSearchTerm.trim()) return availableGroupNames;
    return availableGroupNames.filter((name) =>
      name.toLowerCase().includes(collapseGroupSearchTerm.trim().toLowerCase())
    );
  }, [availableGroupNames, collapseGroupSearchTerm]);

  // Filter collapse rules in table
  const filteredCollapseRules = useMemo(() => {
    if (!collapseTableSearchTerm.trim()) return collapseRules;
    const term = collapseTableSearchTerm.trim().toLowerCase();
    return collapseRules.filter(
      (r) =>
        r.displayName.toLowerCase().includes(term) ||
        r.sourceGroups.some((g) => g.toLowerCase().includes(term))
    );
  }, [collapseRules, collapseTableSearchTerm]);

  // Filter service groups list by search term
  const filteredGroups = serviceGroups.filter((g) =>
    g.name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const activeCount = serviceGroups.filter((g) => g.enabled).length;
  const activeCollapseCount = collapseRules.filter((r) => r.enabled).length;

  return (
    <div className="p-3 space-y-3 max-w-7xl mx-auto w-full">
      
      {/* Header Banner (Ultra-Compact Matching Patient Count Page) */}
      <div className="bg-white rounded-lg border border-slate-200 shadow-xs px-3 py-1.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="h-6 w-6 rounded bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-100 shrink-0">
            <Layers className="h-3.5 w-3.5" />
          </div>
          <div>
            <h1 className="text-xs font-bold text-slate-900 leading-tight">
              Service Groups & Collapse Settings
            </h1>
            <p className="text-[10px] text-slate-500 leading-tight">
              Manage allowed Service Groups and collapse multiple groups into combined display groups with summed counts.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <Link
            href="/metrics/patient-count"
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md transition-colors border border-slate-300 shadow-xs shrink-0"
          >
            <span>Patient Count</span>
          </Link>
          <Link
            href="/metrics/specimen-count"
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-md transition-colors shadow-xs shrink-0"
          >
            <span>Specimen Count</span>
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
      </div>

      {/* Toast Notification */}
      {message && (
        <div
          className={`p-1.5 rounded-md text-[10px] flex items-center gap-1.5 border transition-all ${
            message.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          {message.type === "success" ? (
            <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle className="h-3 w-3 shrink-0 text-red-600" />
          )}
          <span>{message.text}</span>
        </div>
      )}

      {/* NAVIGATION TABS: Active Groups vs Service Group Collapse */}
      <div className="flex items-center gap-1.5 border-b border-slate-200 pb-1">
        <button
          type="button"
          onClick={() => setActiveTab("groups")}
          className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-[10px] font-bold transition-all ${
            activeTab === "groups"
              ? "bg-emerald-600 text-white shadow-xs"
              : "bg-white hover:bg-slate-100 text-slate-600 border border-slate-200"
          }`}
        >
          <Layers className="h-3 w-3" />
          <span>Active Service Groups</span>
          <span
            className={`px-1.5 py-0 rounded text-[9px] font-bold ${
              activeTab === "groups" ? "bg-emerald-700 text-white" : "bg-slate-100 text-slate-600"
            }`}
          >
            {activeCount}/{serviceGroups.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("collapse")}
          className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-[10px] font-bold transition-all ${
            activeTab === "collapse"
              ? "bg-emerald-600 text-white shadow-xs"
              : "bg-white hover:bg-slate-100 text-slate-600 border border-slate-200"
          }`}
        >
          <Combine className="h-3 w-3" />
          <span>Service Group Collapse</span>
          <span
            className={`px-1.5 py-0 rounded text-[9px] font-bold ${
              activeTab === "collapse" ? "bg-emerald-700 text-white" : "bg-amber-100 text-amber-800"
            }`}
          >
            {activeCollapseCount}/{collapseRules.length}
          </span>
        </button>
      </div>

      {/* ========================================================================= */}
      {/* TAB 1: ACTIVE SERVICE GROUPS */}
      {/* ========================================================================= */}
      {activeTab === "groups" && (
        <div className="space-y-3">
          
          {/* Add New Service Group Box */}
          <div className="bg-white rounded-lg border border-slate-200 shadow-xs px-3 py-2 space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-[11px] font-bold text-slate-800 flex items-center gap-1 uppercase tracking-wide">
                <Plus className="h-3 w-3 text-emerald-600" />
                <span>Add Service Group</span>
              </h2>
              <span className="text-[9px] text-slate-400">
                Type a name or click a quick suggestion below
              </span>
            </div>

            {/* Input & Button */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleAddGroup();
              }}
              className="flex items-center gap-1.5"
            >
              <div className="relative flex-1">
                <input
                  type="text"
                  placeholder="e.g. RADIOLOGY, CARDIOLOGY, HISTOPATHOLOGY..."
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 focus:border-emerald-500 focus:bg-white rounded-md px-2.5 py-1 text-[10px] text-slate-800 placeholder-slate-400 outline-none font-medium"
                />
              </div>
              <button
                type="submit"
                className="flex items-center gap-1 px-2.5 py-1 text-[10px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-md transition-colors shadow-xs shrink-0"
              >
                <Plus className="h-3 w-3" />
                <span>Add Group</span>
              </button>
            </form>

            {/* Quick Suggestion Chips */}
            <div>
              <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block mb-1 flex items-center gap-1">
                <Sparkles className="h-2.5 w-2.5 text-amber-500" />
                <span>Quick Suggestions (From Diagnostics Report):</span>
              </span>
              <div className="flex flex-wrap gap-1">
                {SUGGESTED_GROUPS.map((sug) => {
                  const alreadyExists = serviceGroups.some(
                    (g) => g.name.toLowerCase() === sug.toLowerCase()
                  );

                  return (
                    <button
                      key={sug}
                      type="button"
                      disabled={alreadyExists}
                      onClick={() => handleAddGroup(sug)}
                      className={`text-[9px] font-semibold px-1.5 py-0.5 rounded border transition-colors leading-tight ${
                        alreadyExists
                          ? "bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed"
                          : "bg-white hover:bg-emerald-50 text-slate-700 hover:text-emerald-700 border-slate-300 hover:border-emerald-400"
                      }`}
                      title={alreadyExists ? "Already added" : `Click to add ${sug}`}
                    >
                      {alreadyExists ? `✓ ${sug}` : `+ ${sug}`}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Main Service Groups List & Management */}
          <div className="bg-white rounded-lg border border-slate-200 shadow-xs overflow-hidden">
            
            {/* Table Controls Bar */}
            <div className="px-2.5 py-1 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-1.5 flex-wrap sm:flex-nowrap">
              
              {/* Active summary badges */}
              <div className="flex items-center gap-1.5 text-[10px]">
                <span className="font-bold text-slate-800">
                  Groups ({serviceGroups.length})
                </span>
                <span className="px-1.5 py-0 rounded text-[9px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                  Active: {activeCount}
                </span>
                <span className="px-1.5 py-0 rounded text-[9px] font-bold bg-slate-200 text-slate-700 border border-slate-300">
                  Inactive: {serviceGroups.length - activeCount}
                </span>
              </div>

              {/* Search & Bulk Actions */}
              <div className="flex items-center gap-1">
                <div className="flex items-center gap-1 bg-white rounded border border-slate-300 px-1.5 py-0.5 w-32 sm:w-40 text-[10px]">
                  <Search className="h-2.5 w-2.5 text-slate-400 shrink-0" />
                  <input
                    type="text"
                    placeholder="Filter groups..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="bg-transparent border-none outline-none text-[10px] w-full text-slate-700 placeholder-slate-400"
                  />
                </div>

                <button
                  onClick={() => handleBulkToggle(true)}
                  className="px-1.5 py-0.5 text-[9px] font-semibold bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded transition-colors shrink-0"
                  title="Enable all service groups"
                >
                  Enable All
                </button>

                <button
                  onClick={() => handleBulkToggle(false)}
                  className="px-1.5 py-0.5 text-[9px] font-semibold bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded transition-colors shrink-0"
                  title="Disable all service groups"
                >
                  Disable All
                </button>

                <button
                  onClick={handleReset}
                  className="p-1 text-slate-500 hover:text-slate-800 border border-slate-300 bg-white hover:bg-slate-100 rounded transition-colors shrink-0"
                  title="Reset to default diagnostic groups"
                >
                  <RotateCcw className="h-2.5 w-2.5" />
                </button>
              </div>

            </div>

            {/* Loading Spinner */}
            {isLoading && (
              <div className="p-5 text-center text-slate-500">
                <div className="animate-spin h-5 w-5 border-2 border-emerald-500 border-t-transparent rounded-full mx-auto mb-1.5"></div>
                <p className="text-[10px] font-medium">Loading Service Groups...</p>
              </div>
            )}

            {/* Empty State */}
            {!isLoading && filteredGroups.length === 0 && (
              <div className="p-6 text-center text-slate-500">
                <Layers className="h-6 w-6 text-slate-300 mx-auto mb-1.5" />
                <p className="text-xs font-bold text-slate-700">No Service Groups Found</p>
                <p className="text-[10px] text-slate-400 mt-0.5">
                  {searchTerm
                    ? `No service groups match "${searchTerm}".`
                    : "No service groups configured yet. Add some above."}
                </p>
              </div>
            )}

            {/* Service Groups Table (Exact Row Height & Font Sizes Matching Patient Count) */}
            {!isLoading && filteredGroups.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-[9px] border-collapse min-w-full">
                  <thead className="bg-slate-100 text-slate-700 border-b border-slate-200">
                    <tr>
                      <th className="border border-slate-200 py-[1.5px] px-2 text-center font-bold text-[9px] text-slate-800 w-10 leading-tight">
                        #
                      </th>
                      <th className="border border-slate-200 py-[1.5px] px-2.5 text-left font-bold text-[9px] text-slate-800 leading-tight">
                        Service Group Name
                      </th>
                      <th className="border border-slate-200 py-[1.5px] px-2.5 text-center font-bold text-[9px] text-slate-800 w-28 leading-tight">
                        Status
                      </th>
                      <th className="border border-slate-200 py-[1.5px] px-2.5 text-right font-bold text-[9px] text-slate-800 w-16 leading-tight">
                        Action
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredGroups.map((group, idx) => (
                      <tr
                        key={group.id}
                        className={`hover:bg-slate-50 transition-colors ${
                          group.enabled ? "bg-white" : "bg-slate-50/60 opacity-75"
                        }`}
                      >
                        {/* Index */}
                        <td className="border border-slate-200 py-[1.5px] px-2 text-center text-[9px] font-mono text-slate-400 leading-tight">
                          {idx + 1}
                        </td>

                        {/* Group Name */}
                        <td className="border border-slate-200 py-[1.5px] px-2.5 text-left font-bold text-slate-800 bg-white group-hover:bg-slate-50 leading-tight">
                          <div className="flex items-center gap-1.5">
                            <Layers
                              className={`h-3 w-3 shrink-0 ${
                                group.enabled ? "text-emerald-600" : "text-slate-400"
                              }`}
                            />
                            <span className={group.enabled ? "text-slate-900" : "text-slate-400 line-through"}>
                              {group.name}
                            </span>
                          </div>
                        </td>

                        {/* Status Toggle Button */}
                        <td className="border border-slate-200 py-[1.5px] px-2.5 text-center leading-tight">
                          <button
                            type="button"
                            onClick={() => handleToggle(group.id)}
                            className={`inline-flex items-center gap-1 px-1.5 py-0 rounded text-[9px] font-bold border transition-all leading-tight ${
                              group.enabled
                                ? "bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100"
                                : "bg-slate-100 text-slate-500 border-slate-300 hover:bg-slate-200"
                            }`}
                          >
                            {group.enabled ? (
                              <>
                                <Check className="h-2.5 w-2.5 text-emerald-600" />
                                <span>Active</span>
                              </>
                            ) : (
                              <>
                                <X className="h-2.5 w-2.5 text-slate-400" />
                                <span>Disabled</span>
                              </>
                            )}
                          </button>
                        </td>

                        {/* Delete Action */}
                        <td className="border border-slate-200 py-[1.5px] px-2.5 text-right leading-tight">
                          <button
                            type="button"
                            onClick={() => handleDelete(group.id, group.name)}
                            className="p-0.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors inline-flex items-center justify-center"
                            title={`Delete ${group.name}`}
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

          </div>

          {/* Info Banner */}
          <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-2 text-[10px] text-emerald-900 flex items-start gap-2">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold block text-emerald-950 text-[10px]">
                How Service Group Filtering Works:
              </span>
              <p className="text-[9.5px] text-emerald-800 mt-0.5 leading-snug">
                When you upload any Diagnostic Services report on the{" "}
                <Link href="/metrics/patient-count" className="font-bold underline hover:text-emerald-950">
                  Patient Count
                </Link>{" "}
                page, only Service Groups marked as <span className="font-bold">Active</span> above will be displayed. Any unselected or disabled Service Groups are automatically filtered out.
              </p>
            </div>
          </div>

        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: SERVICE GROUP COLLAPSE */}
      {/* ========================================================================= */}
      {activeTab === "collapse" && (
        <div className="space-y-3">
          
          {/* Create / Edit Collapse Rule Box */}
          <div className="bg-white rounded-lg border border-slate-200 shadow-xs px-3 py-2 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Combine className="h-3.5 w-3.5 text-emerald-600" />
                <h2 className="text-[11px] font-bold text-slate-800 uppercase tracking-wide">
                  {editingRuleId ? "Edit Collapse Group" : "Create Service Group Collapse"}
                </h2>
              </div>
              {editingRuleId && (
                <button
                  type="button"
                  onClick={handleCancelEditCollapseRule}
                  className="text-[9px] font-bold text-slate-500 hover:text-slate-800 underline flex items-center gap-0.5"
                >
                  <X className="h-2.5 w-2.5" />
                  <span>Cancel Edit</span>
                </button>
              )}
            </div>

            <p className="text-[9.5px] text-slate-500 leading-tight">
              Select 2, 3 or more Service Groups to collapse into one group. All department figures (OP & IP) will be summed together under your custom Display Name.
            </p>

            {/* Display Name Input */}
            <div className="space-y-1">
              <label className="text-[9px] font-bold text-slate-700 uppercase tracking-wider block">
                Display Name (Name to show as Service Group heading) *
              </label>
              <input
                type="text"
                placeholder="e.g. LAB SERVICES, RADIOLOGY & IMAGING, BIOCHEM & HAEMATOLOGY..."
                value={collapseDisplayName}
                onChange={(e) => setCollapseDisplayName(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 focus:border-emerald-500 focus:bg-white rounded-md px-2.5 py-1 text-[10px] text-slate-800 placeholder-slate-400 outline-none font-medium"
              />
            </div>

            {/* Service Groups Selector */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between flex-wrap gap-1">
                <div className="flex items-center gap-1.5">
                  <label className="text-[9px] font-bold text-slate-700 uppercase tracking-wider">
                    Select Service Groups to Collapse (Min 2 required) *
                  </label>
                  <span
                    className={`px-1.5 py-0 rounded text-[9px] font-bold ${
                      selectedCollapseSourceGroups.length >= 2
                        ? "bg-emerald-100 text-emerald-800 border border-emerald-300"
                        : "bg-amber-100 text-amber-800 border border-amber-300"
                    }`}
                  >
                    Selected: {selectedCollapseSourceGroups.length}
                  </span>
                </div>

                <div className="flex items-center gap-1">
                  {/* Selector Search Box */}
                  <div className="flex items-center gap-1 bg-slate-50 rounded border border-slate-200 px-1.5 py-0.5 text-[9px]">
                    <Search className="h-2.5 w-2.5 text-slate-400 shrink-0" />
                    <input
                      type="text"
                      placeholder="Search groups..."
                      value={collapseGroupSearchTerm}
                      onChange={(e) => setCollapseGroupSearchTerm(e.target.value)}
                      className="bg-transparent border-none outline-none text-[9px] w-24 sm:w-32 text-slate-700 placeholder-slate-400"
                    />
                  </div>

                  {/* Clear Selection */}
                  {selectedCollapseSourceGroups.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedCollapseSourceGroups([])}
                      className="text-[9px] text-red-600 hover:text-red-700 font-bold px-1 py-0.5"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              {/* Selected Groups Badges Summary */}
              {selectedCollapseSourceGroups.length > 0 && (
                <div className="p-1.5 bg-emerald-50/60 border border-emerald-200 rounded-md flex flex-wrap gap-1 items-center">
                  <span className="text-[9px] font-bold text-emerald-900 mr-1">
                    Groups to Collapse:
                  </span>
                  {selectedCollapseSourceGroups.map((gName) => (
                    <span
                      key={gName}
                      className="inline-flex items-center gap-1 px-1.5 py-0 rounded bg-emerald-700 text-white text-[9px] font-bold shadow-xs"
                    >
                      <span>{gName}</span>
                      <button
                        type="button"
                        onClick={() => handleToggleSourceGroupSelection(gName)}
                        className="hover:text-red-200 text-white font-black"
                        title={`Remove ${gName}`}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}

              {/* Group Chips Selection Area */}
              <div className="max-h-36 overflow-y-auto p-1.5 bg-slate-50 border border-slate-200 rounded-md flex flex-wrap gap-1">
                {filteredAvailableGroups.length === 0 ? (
                  <span className="text-[9px] text-slate-400 p-1">
                    No service groups match &quot;{collapseGroupSearchTerm}&quot;.
                  </span>
                ) : (
                  filteredAvailableGroups.map((gName) => {
                    const isSelected = selectedCollapseSourceGroups.includes(gName);

                    return (
                      <button
                        key={gName}
                        type="button"
                        onClick={() => handleToggleSourceGroupSelection(gName)}
                        className={`text-[9px] font-semibold px-2 py-0.5 rounded border transition-colors leading-tight flex items-center gap-1 ${
                          isSelected
                            ? "bg-emerald-600 text-white border-emerald-700 shadow-xs font-bold"
                            : "bg-white hover:bg-slate-100 text-slate-700 border-slate-300"
                        }`}
                      >
                        {isSelected ? (
                          <>
                            <Check className="h-2.5 w-2.5 text-white" />
                            <span>{gName}</span>
                          </>
                        ) : (
                          <>
                            <Plus className="h-2.5 w-2.5 text-slate-400" />
                            <span>{gName}</span>
                          </>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Save Button */}
            <div className="pt-1 flex items-center justify-end gap-2">
              {editingRuleId && (
                <button
                  type="button"
                  onClick={handleCancelEditCollapseRule}
                  className="px-2.5 py-1 text-[10px] font-medium text-slate-600 hover:text-slate-800 border border-slate-300 bg-white rounded-md"
                >
                  Cancel
                </button>
              )}
              <button
                type="button"
                onClick={handleSaveCollapseRule}
                disabled={!collapseDisplayName.trim() || selectedCollapseSourceGroups.length < 2}
                className={`flex items-center gap-1 px-3 py-1 text-[10px] font-bold rounded-md transition-colors shadow-xs ${
                  collapseDisplayName.trim() && selectedCollapseSourceGroups.length >= 2
                    ? "bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                    : "bg-slate-200 text-slate-400 border border-slate-300 cursor-not-allowed"
                }`}
              >
                <Check className="h-3 w-3" />
                <span>{editingRuleId ? "Update Collapse Group" : "Save Collapse Group"}</span>
              </button>
            </div>
          </div>

          {/* Existing Collapse Rules Table */}
          <div className="bg-white rounded-lg border border-slate-200 shadow-xs overflow-hidden">
            
            {/* Table Controls Bar */}
            <div className="px-2.5 py-1 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-1.5 flex-wrap sm:flex-nowrap">
              <div className="flex items-center gap-1.5 text-[10px]">
                <span className="font-bold text-slate-800">
                  Collapse Rules ({collapseRules.length})
                </span>
                <span className="px-1.5 py-0 rounded text-[9px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                  Active: {activeCollapseCount}
                </span>
              </div>

              {/* Search Bar for Collapse Rules */}
              <div className="flex items-center gap-1 bg-white rounded border border-slate-300 px-1.5 py-0.5 w-36 sm:w-48 text-[10px]">
                <Search className="h-2.5 w-2.5 text-slate-400 shrink-0" />
                <input
                  type="text"
                  placeholder="Filter collapse rules..."
                  value={collapseTableSearchTerm}
                  onChange={(e) => setCollapseTableSearchTerm(e.target.value)}
                  className="bg-transparent border-none outline-none text-[10px] w-full text-slate-700 placeholder-slate-400"
                />
              </div>
            </div>

            {/* Empty State */}
            {!isLoading && filteredCollapseRules.length === 0 && (
              <div className="p-6 text-center text-slate-500">
                <Combine className="h-6 w-6 text-slate-300 mx-auto mb-1.5" />
                <p className="text-xs font-bold text-slate-700">No Collapse Rules Defined</p>
                <p className="text-[10px] text-slate-400 mt-0.5">
                  {collapseTableSearchTerm
                    ? `No collapse rules match "${collapseTableSearchTerm}".`
                    : "Create a collapse group above to merge 2 or more service groups together."}
                </p>
              </div>
            )}

            {/* Collapse Rules Table (Exact Row Height & Font Sizes Matching Patient Count) */}
            {!isLoading && filteredCollapseRules.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-[9px] border-collapse min-w-full">
                  <thead className="bg-slate-100 text-slate-700 border-b border-slate-200">
                    <tr>
                      <th className="border border-slate-200 py-[1.5px] px-2 text-center font-bold text-[9px] text-slate-800 w-10 leading-tight">
                        #
                      </th>
                      <th className="border border-slate-200 py-[1.5px] px-2.5 text-left font-bold text-[9px] text-slate-800 leading-tight w-48 sm:w-60">
                        Display Name
                      </th>
                      <th className="border border-slate-200 py-[1.5px] px-2.5 text-left font-bold text-[9px] text-slate-800 leading-tight">
                        Collapsed Service Groups
                      </th>
                      <th className="border border-slate-200 py-[1.5px] px-2.5 text-center font-bold text-[9px] text-slate-800 w-24 leading-tight">
                        Status
                      </th>
                      <th className="border border-slate-200 py-[1.5px] px-2.5 text-right font-bold text-[9px] text-slate-800 w-20 leading-tight">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredCollapseRules.map((rule, idx) => (
                      <tr
                        key={rule.id}
                        className={`hover:bg-slate-50 transition-colors ${
                          rule.enabled ? "bg-white" : "bg-slate-50/60 opacity-75"
                        }`}
                      >
                        {/* Index */}
                        <td className="border border-slate-200 py-[1.5px] px-2 text-center text-[9px] font-mono text-slate-400 leading-tight">
                          {idx + 1}
                        </td>

                        {/* Display Name */}
                        <td className="border border-slate-200 py-[1.5px] px-2.5 text-left font-bold text-slate-800 leading-tight">
                          <div className="flex items-center gap-1.5">
                            <Combine
                              className={`h-3 w-3 shrink-0 ${
                                rule.enabled ? "text-emerald-600" : "text-slate-400"
                              }`}
                            />
                            <span className={rule.enabled ? "text-slate-900" : "text-slate-400 line-through"}>
                              {rule.displayName}
                            </span>
                            <span className="text-[8px] font-normal px-1 py-0 rounded bg-slate-100 text-slate-500 border border-slate-200">
                              {rule.sourceGroups.length} groups
                            </span>
                          </div>
                        </td>

                        {/* Source Groups */}
                        <td className="border border-slate-200 py-[1.5px] px-2.5 text-left leading-tight">
                          <div className="flex flex-wrap gap-1">
                            {rule.sourceGroups.map((sgName) => (
                              <span
                                key={sgName}
                                className="px-1.5 py-0 rounded bg-slate-100 text-slate-700 text-[8.5px] font-semibold border border-slate-200 leading-tight"
                              >
                                {sgName}
                              </span>
                            ))}
                          </div>
                        </td>

                        {/* Status Toggle */}
                        <td className="border border-slate-200 py-[1.5px] px-2.5 text-center leading-tight">
                          <button
                            type="button"
                            onClick={() => handleToggleCollapseRule(rule.id)}
                            className={`inline-flex items-center gap-1 px-1.5 py-0 rounded text-[9px] font-bold border transition-all leading-tight ${
                              rule.enabled
                                ? "bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100"
                                : "bg-slate-100 text-slate-500 border-slate-300 hover:bg-slate-200"
                            }`}
                          >
                            {rule.enabled ? (
                              <>
                                <Check className="h-2.5 w-2.5 text-emerald-600" />
                                <span>Active</span>
                              </>
                            ) : (
                              <>
                                <X className="h-2.5 w-2.5 text-slate-400" />
                                <span>Disabled</span>
                              </>
                            )}
                          </button>
                        </td>

                        {/* Action buttons (Edit & Delete) */}
                        <td className="border border-slate-200 py-[1.5px] px-2.5 text-right leading-tight">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => handleStartEditCollapseRule(rule)}
                              className="p-0.5 text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 rounded transition-colors inline-flex items-center justify-center"
                              title={`Edit ${rule.displayName}`}
                            >
                              <Edit2 className="h-2.5 w-2.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteCollapseRule(rule.id, rule.displayName)}
                              className="p-0.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors inline-flex items-center justify-center"
                              title={`Delete ${rule.displayName}`}
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

          </div>

          {/* Summing Logic Explanation Banner */}
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-2 text-[10px] text-amber-900 flex items-start gap-2">
            <Info className="h-3.5 w-3.5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold block text-amber-950 text-[10px]">
                How Service Group Collapse &amp; Department Summing Works:
              </span>
              <p className="text-[9.5px] text-amber-800 mt-0.5 leading-snug">
                When you collapse 2 or more Service Groups (e.g. <strong>X</strong> and <strong>Y</strong>), any departments present in both groups will have their patient counts summed together:
              </p>
              <div className="mt-1 bg-white/70 border border-amber-200 rounded p-1.5 font-mono text-[9px] text-slate-700 leading-relaxed">
                Example: If Group <strong>X</strong> has General Medicine (OP: 10, IP: 20) and Group <strong>Y</strong> has General Medicine (OP: 6, IP: 8), the collapsed table displays General Medicine with <strong>OP: 16 (10 + 6)</strong> and <strong>IP: 28 (20 + 8)</strong> under your custom <strong>Display Name</strong>.
              </div>
            </div>
          </div>

        </div>
      )}

    </div>
  );
}
