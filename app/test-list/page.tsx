"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import Link from "next/link";
import { 
  FlaskConical, 
  TestTube2, 
  Search, 
  Plus, 
  Trash2, 
  Check, 
  X, 
  AlertCircle, 
  RefreshCw,
  CheckCircle2,
  Layers
} from "lucide-react";
import {
  type TestListItem,
  collectComponentSuggestions,
  getDefaultComponentsForTest,
  normalizeComponentList,
  resolveTestComponentInfo,
} from "@/app/metrics/test-components";
import type { SpecimenItem } from "@/app/api/specimens/route";

export default function TestListPage() {
  const [tests, setTests] = useState<TestListItem[]>([]);
  const [specimens, setSpecimens] = useState<SpecimenItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSpecimensLoading, setIsSpecimensLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);

  // Filters
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "mapped" | "unmapped" | "panels">("all");
  const [selectedServiceGroup, setSelectedServiceGroup] = useState<string>("all");
  const [selectedSpecimenFilter, setSelectedSpecimenFilter] = useState<string>("all");

  // Pagination
  const [rowsPerPage, setRowsPerPage] = useState<number>(100);
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Bulk Selection
  const [selectedTestIds, setSelectedTestIds] = useState<Set<string>>(new Set());
  const [bulkSpecimenId, setBulkSpecimenId] = useState<string>("");
  const [isBulkAssigning, setIsBulkAssigning] = useState(false);

  // Saving indicator for individual rows
  const [savingRowId, setSavingRowId] = useState<string | null>(null);
  const [savedRowSuccessId, setSavedRowSuccessId] = useState<string | null>(null);

  // Add Test Modal State
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newTestName, setNewTestName] = useState("");
  const [newSgName, setNewSgName] = useState("BIOCHEMISTRY");
  const [newSpecimenId, setNewSpecimenId] = useState("");
  const [newComponentsText, setNewComponentsText] = useState("");
  const [addModalError, setAddModalError] = useState<string | null>(null);
  const [isAddingTest, setIsAddingTest] = useState(false);

  // Edit Test Components Modal State
  const [editingComponentTest, setEditingComponentTest] = useState<TestListItem | null>(null);
  const [draftComponentInput, setDraftComponentInput] = useState("");
  const [draftComponents, setDraftComponents] = useState<string[]>([]);
  const [isSuggestOpen, setIsSuggestOpen] = useState(false);
  const [activeSuggestIndex, setActiveSuggestIndex] = useState<number>(-1);
  const [isSavingComponents, setIsSavingComponents] = useState(false);

  // Notifications
  const [notification, setNotification] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const showNotify = (type: "success" | "error", text: string) => {
    setNotification({ type, text });
    setTimeout(() => setNotification(null), 3500);
  };

  // Load all specimens from /api/specimens
  const fetchSpecimens = useCallback(async () => {
    try {
      const res = await fetch("/api/specimens", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setSpecimens(data.specimens || []);
      }
    } catch (e) {
      console.error("Failed to load specimens for dropdown:", e);
    } finally {
      setIsSpecimensLoading(false);
    }
  }, []);

  // Load test list
  const fetchTests = useCallback(async () => {
    try {
      const res = await fetch("/api/test-list", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setTests(data.tests || []);
      }
    } catch (e) {
      console.error("Failed to load test list:", e);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let ignore = false;
    const loadInitialData = async () => {
      try {
        const [specRes, testRes] = await Promise.all([
          fetch("/api/specimens", { cache: "no-store" }),
          fetch("/api/test-list", { cache: "no-store" }),
        ]);
        if (!ignore) {
          if (specRes.ok) {
            const sData = await specRes.json();
            setSpecimens(sData.specimens || []);
          }
          if (testRes.ok) {
            const tData = await testRes.json();
            setTests(tData.tests || []);
          }
        }
      } catch (e) {
        console.error("Failed to load initial data for test list:", e);
      } finally {
        if (!ignore) {
          setIsSpecimensLoading(false);
          setIsLoading(false);
        }
      }
    };
    loadInitialData();
    return () => {
      ignore = true;
    };
  }, []);

  // Specimen lookup map (id -> SpecimenItem)
  const specimenMap = useMemo(() => {
    const map = new Map<string, SpecimenItem>();
    specimens.forEach((s) => map.set(s.id, s));
    return map;
  }, [specimens]);

  // Distinct mapped groups for filter dropdown
  const availableServiceGroups = useMemo(() => {
    const sgSet = new Set<string>();
    tests.forEach((t) => {
      if (t.serviceGroupName) sgSet.add(t.serviceGroupName.trim());
    });
    return Array.from(sgSet).sort((a, b) => a.localeCompare(b));
  }, [tests]);

  // Counts
  const { totalCount, mappedCount, unmappedCount, panelCount } = useMemo(() => {
    let m = 0;
    let p = 0;
    tests.forEach((t) => {
      if (t.specimenId && t.specimenId.trim()) m++;
      const info = resolveTestComponentInfo(t.testName, t);
      if (info.componentCount > 1) p++;
    });
    return {
      totalCount: tests.length,
      mappedCount: m,
      unmappedCount: tests.length - m,
      panelCount: p,
    };
  }, [tests]);

  // Handle single test specimen change via dropdown
  const handleSpecimenChange = async (testId: string, newSpecId: string) => {
    setSavingRowId(testId);
    const matchedSpec = specimenMap.get(newSpecId);
    const specName = matchedSpec ? matchedSpec.name : "";

    // Optimistically update local state
    setTests((prev) =>
      prev.map((t) =>
        t.id === testId
          ? { ...t, specimenId: newSpecId, specimenName: specName }
          : t
      )
    );

    try {
      const res = await fetch("/api/test-list", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "assign_specimen",
          testId,
          specimenId: newSpecId,
          specimenName: specName,
        }),
      });

      if (!res.ok) {
        throw new Error("Failed to save specimen assignment");
      }

      setSavedRowSuccessId(testId);
      setTimeout(() => setSavedRowSuccessId((curr) => (curr === testId ? null : curr)), 2000);
    } catch (err) {
      console.error(err);
      showNotify("error", "Failed to update specimen for test");
      fetchTests();
    } finally {
      setSavingRowId((curr) => (curr === testId ? null : curr));
    }
  };

  // Bulk specimen assign
  const handleBulkAssign = async () => {
    if (selectedTestIds.size === 0) {
      alert("Please select at least one test.");
      return;
    }
    if (!bulkSpecimenId) {
      alert("Please select a specimen to assign to the selected tests.");
      return;
    }

    setIsBulkAssigning(true);
    const matchedSpec = specimenMap.get(bulkSpecimenId);
    const specName = matchedSpec ? matchedSpec.name : "";
    const testIdsArr = Array.from(selectedTestIds);

    try {
      const res = await fetch("/api/test-list", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "bulk_assign",
          testIds: testIdsArr,
          specimenId: bulkSpecimenId,
          specimenName: specName,
        }),
      });

      if (res.ok) {
        showNotify("success", `Assigned "${specName || "None"}" to ${testIdsArr.length} tests.`);
        setTests((prev) =>
          prev.map((t) =>
            selectedTestIds.has(t.id)
              ? { ...t, specimenId: bulkSpecimenId, specimenName: specName }
              : t
          )
        );
        setSelectedTestIds(new Set());
        setBulkSpecimenId("");
      } else {
        const err = await res.json().catch(() => ({}));
        showNotify("error", err.error || "Failed bulk assignment");
      }
    } catch {
      showNotify("error", "Network error during bulk assignment");
    } finally {
      setIsBulkAssigning(false);
    }
  };

  // Re-sync from diagnostic files
  const handleSyncFromDiagnostics = async () => {
    setIsSyncing(true);
    try {
      const res = await fetch("/api/test-list", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync_from_diagnostics" }),
      });
      if (res.ok) {
        const data = await res.json();
        showNotify("success", data.message || "Synced tests from diagnostic data.");
        fetchTests();
        fetchSpecimens();
      } else {
        showNotify("error", "Failed to sync tests.");
      }
    } catch {
      showNotify("error", "Network error during sync.");
    } finally {
      setIsSyncing(false);
    }
  };

  // Add new test
  const handleAddTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTestName.trim()) {
      setAddModalError("Test name is required.");
      return;
    }

    setIsAddingTest(true);
    setAddModalError(null);
    const matchedSpec = specimenMap.get(newSpecimenId);

    try {
      const res = await fetch("/api/test-list", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_test",
          testName: newTestName.trim(),
          serviceGroupName: newSgName.trim(),
          departmentName: "",
          specimenId: newSpecimenId,
          specimenName: matchedSpec ? matchedSpec.name : "",
          components: normalizeComponentList(newComponentsText),
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || "Failed to add test.");
      }

      showNotify("success", `Added test "${newTestName.trim()}"`);
      setIsAddModalOpen(false);
      setNewTestName("");
      setNewComponentsText("");
      fetchTests();
    } catch (err: unknown) {
      setAddModalError(err instanceof Error ? err.message : "Error adding test");
    } finally {
      setIsAddingTest(false);
    }
  };

  // Delete test
  const handleDeleteTest = async (testItem: TestListItem) => {
    if (!confirm(`Are you sure you want to delete test "${testItem.testName}"?`)) return;

    try {
      const res = await fetch("/api/test-list", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete_test", testId: testItem.id }),
      });
      if (res.ok) {
        showNotify("success", `Deleted test "${testItem.testName}"`);
        setTests((prev) => prev.filter((t) => t.id !== testItem.id));
        setSelectedTestIds((prev) => {
          const next = new Set(prev);
          next.delete(testItem.id);
          return next;
        });
      } else {
        showNotify("error", "Failed to delete test.");
      }
    } catch {
      showNotify("error", "Network error deleting test.");
    }
  };

  // Component mapping editor modal helpers
  const allComponentSuggestions = useMemo(() => {
    if (!editingComponentTest) return [];
    return collectComponentSuggestions(tests, editingComponentTest.serviceGroupName);
  }, [tests, editingComponentTest]);

  const activeComponentToken = useMemo(() => {
    const parts = draftComponentInput.split(/[\n,;]+/);
    return (parts[parts.length - 1] || "").trim().toLowerCase();
  }, [draftComponentInput]);

  const filteredComponentSuggestions = useMemo(() => {
    if (!editingComponentTest) return [];
    const existingSet = new Set(draftComponents.map((c) => c.toLowerCase()));
    const q = activeComponentToken;
    const candidates = allComponentSuggestions.filter((item) => {
      if (existingSet.has(item.name.toLowerCase())) return false;
      if (!q) return true;
      return item.name.toLowerCase().includes(q);
    });

    if (q) {
      candidates.sort((a, b) => {
        const aStarts = a.name.toLowerCase().startsWith(q) ? 1 : 0;
        const bStarts = b.name.toLowerCase().startsWith(q) ? 1 : 0;
        if (aStarts !== bStarts) return bStarts - aStarts;
        if (a.sameGroup !== b.sameGroup) return a.sameGroup ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
    }

    return candidates.slice(0, 10);
  }, [editingComponentTest, allComponentSuggestions, draftComponents, activeComponentToken]);

  const openComponentEditor = (testItem: TestListItem) => {
    const info = resolveTestComponentInfo(testItem.testName, testItem);
    setEditingComponentTest(testItem);
    setDraftComponents(info.components);
    setDraftComponentInput("");
    setIsSuggestOpen(false);
    setActiveSuggestIndex(-1);
  };

  const handleSelectSuggestedComponent = (suggestedName: string) => {
    const parts = draftComponentInput.split(/[\n,;]+/);
    const completedTokens = parts.slice(0, -1).map((s) => s.trim()).filter(Boolean);
    setDraftComponents((prev) =>
      normalizeComponentList([...prev, ...completedTokens, suggestedName])
    );
    setDraftComponentInput("");
    setActiveSuggestIndex(-1);
  };

  const handleAddDraftComponent = () => {
    const incoming = normalizeComponentList(draftComponentInput);
    if (incoming.length === 0) return;
    setDraftComponents((prev) => normalizeComponentList([...prev, ...incoming]));
    setDraftComponentInput("");
    setActiveSuggestIndex(-1);
  };

  const handleRemoveDraftComponent = (compToRemove: string) => {
    setDraftComponents((prev) => prev.filter((c) => c !== compToRemove));
  };

  const handleSaveComponents = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingComponentTest) return;

    const pendingExtra = normalizeComponentList(draftComponentInput);
    const finalComponents = normalizeComponentList(
      [...draftComponents, ...pendingExtra],
      editingComponentTest.testName
    );

    setIsSavingComponents(true);
    try {
      const res = await fetch("/api/test-list", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_components",
          testId: editingComponentTest.id,
          components: finalComponents,
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || "Failed to update test components.");
      }

      const data = await res.json();
      setTests((prev) =>
        prev.map((t) =>
          t.id === editingComponentTest.id
            ? {
                ...t,
                components: data.test?.components || finalComponents,
                componentCount: data.test?.componentCount || finalComponents.length,
              }
            : t
        )
      );
      showNotify(
        "success",
        `Saved ${finalComponents.length} component(s) for "${editingComponentTest.testName}".`
      );
      setEditingComponentTest(null);
    } catch (err: unknown) {
      showNotify("error", err instanceof Error ? err.message : "Failed to save components");
    } finally {
      setIsSavingComponents(false);
    }
  };

  // Filtered tests list
  const filteredTests = useMemo(() => {
    let result = tests;

    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase().trim();
      result = result.filter((t) => {
        const info = resolveTestComponentInfo(t.testName, t);
        return (
          t.testName.toLowerCase().includes(q) ||
          t.serviceGroupName.toLowerCase().includes(q) ||
          (t.specimenName && t.specimenName.toLowerCase().includes(q)) ||
          info.components.some((c) => c.toLowerCase().includes(q))
        );
      });
    }

    if (statusFilter === "mapped") {
      result = result.filter((t) => Boolean(t.specimenId && t.specimenId.trim()));
    } else if (statusFilter === "unmapped") {
      result = result.filter((t) => !t.specimenId || !t.specimenId.trim());
    } else if (statusFilter === "panels") {
      result = result.filter((t) => resolveTestComponentInfo(t.testName, t).componentCount > 1);
    }

    if (selectedServiceGroup !== "all") {
      result = result.filter((t) => t.serviceGroupName === selectedServiceGroup);
    }

    if (selectedSpecimenFilter !== "all") {
      if (selectedSpecimenFilter === "none") {
        result = result.filter((t) => !t.specimenId);
      } else {
        result = result.filter((t) => t.specimenId === selectedSpecimenFilter);
      }
    }

    return result;
  }, [
    tests,
    searchTerm,
    statusFilter,
    selectedServiceGroup,
    selectedSpecimenFilter,
  ]);

  // Pagination calculations
  const totalPages = Math.ceil(filteredTests.length / rowsPerPage) || 1;
  const currentTests = useMemo(() => {
    const start = (currentPage - 1) * rowsPerPage;
    return filteredTests.slice(start, start + rowsPerPage);
  }, [filteredTests, currentPage, rowsPerPage]);

  // Bulk selection toggles
  const areAllOnPageSelected = useMemo(() => {
    if (currentTests.length === 0) return false;
    return currentTests.every((t) => selectedTestIds.has(t.id));
  }, [currentTests, selectedTestIds]);

  const toggleSelectAllOnPage = () => {
    const next = new Set(selectedTestIds);
    if (areAllOnPageSelected) {
      currentTests.forEach((t) => next.delete(t.id));
    } else {
      currentTests.forEach((t) => next.add(t.id));
    }
    setSelectedTestIds(next);
  };

  const toggleSelectTest = (id: string) => {
    const next = new Set(selectedTestIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedTestIds(next);
  };

  return (
    <div className="flex flex-col h-full flex-1 min-h-0 max-h-full max-w-7xl mx-auto w-full p-2 sm:p-2.5 overflow-hidden print:p-0 print:h-auto print:overflow-visible">
      {/* Toast Notification */}
      {notification && (
        <div
          className={`shrink-0 mb-1 px-2.5 py-1 text-[9px] font-bold rounded-md flex items-center justify-between transition-all ${
            notification.type === "success"
              ? "bg-emerald-600 text-white"
              : "bg-rose-600 text-white"
          }`}
        >
          <span>{notification.text}</span>
          <button type="button" onClick={() => setNotification(null)} className="hover:opacity-80">
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {/* TOP CONTROLS BAR */}
      <div className="shrink-0 pb-1.5 z-20 print:hidden">
        <div className="bg-white rounded-lg border border-slate-200 shadow-xs px-2.5 py-1.5">
          <div className="flex items-center justify-between gap-1.5 flex-nowrap overflow-x-auto overflow-y-hidden">
            {/* Filters */}
            <div className="flex items-center gap-2 shrink-0">
              {/* Status Toggle Pills */}
              <div className="flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200 shrink-0 text-[8.5px] font-bold">
                {[
                  { id: "all", label: `All (${totalCount})` },
                  { id: "mapped", label: `Mapped (${mappedCount})` },
                  { id: "unmapped", label: `Unassigned (${unmappedCount})` },
                  { id: "panels", label: `Panels (${panelCount})` },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setStatusFilter(tab.id as "all" | "mapped" | "unmapped" | "panels");
                      setCurrentPage(1);
                    }}
                    className={`px-1.5 py-0.5 rounded transition-all ${
                      statusFilter === tab.id
                        ? "bg-white text-emerald-800 shadow-2xs font-black"
                        : "text-slate-600 hover:text-slate-900 font-semibold"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Service Group Filter */}
              <select
                value={selectedServiceGroup}
                onChange={(e) => {
                  setSelectedServiceGroup(e.target.value);
                  setCurrentPage(1);
                }}
                className="bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5 text-[8.5px] font-bold text-slate-700 outline-none"
              >
                <option value="all">All Groups ({availableServiceGroups.length})</option>
                {availableServiceGroups.map((sg) => (
                  <option key={sg} value={sg}>
                    {sg}
                  </option>
                ))}
              </select>

              {/* Specimen Filter */}
              <select
                value={selectedSpecimenFilter}
                onChange={(e) => {
                  setSelectedSpecimenFilter(e.target.value);
                  setCurrentPage(1);
                }}
                className="bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5 text-[8.5px] font-bold text-slate-700 outline-none"
              >
                <option value="all">All Specimens ({specimens.length})</option>
                <option value="none">Unassigned / None</option>
                {specimens.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Right Side Controls */}
            <div className="flex items-center gap-1 shrink-0">
              {/* Search Box */}
              <div className="flex items-center gap-1 bg-slate-100 rounded-md px-1.5 py-0.5 border border-slate-200 w-28 sm:w-36 shrink-0">
                <Search className="h-3 w-3 text-slate-400 shrink-0" />
                <input
                  type="text"
                  placeholder="Search test..."
                  value={searchTerm}
                  onChange={(e) => {
                    setSearchTerm(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="bg-transparent border-none outline-none text-[9.5px] w-full text-slate-700 placeholder-slate-400 font-medium"
                />
                {searchTerm && (
                  <button onClick={() => setSearchTerm("")} className="text-slate-400 hover:text-slate-600">
                    <X className="h-2.5 w-2.5" />
                  </button>
                )}
              </div>

              {/* Re-sync Button */}
              <button
                type="button"
                onClick={handleSyncFromDiagnostics}
                disabled={isSyncing}
                className="p-1 text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md transition-colors shrink-0 disabled:opacity-50"
                title="Scan uploaded diagnostic records for newly added tests"
                aria-label="Re-sync"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? "animate-spin text-emerald-600" : ""}`} />
              </button>

              {/* Link to Specimen Master */}
              <Link
                href="/specimens"
                className="flex items-center gap-1 px-2 py-0.5 bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 rounded-md text-[8.5px] font-bold shadow-2xs transition-colors shrink-0"
                title="Open Specimen Master"
              >
                <TestTube2 className="h-3 w-3 text-emerald-600" />
                <span>Specimens ({specimens.length})</span>
              </Link>

              {/* Add Test Button */}
              <button
                type="button"
                onClick={() => {
                  fetchSpecimens();
                  setNewTestName("");
                  setNewSgName(availableServiceGroups[0] || "BIOCHEMISTRY");
                  setNewSpecimenId("");
                  setNewComponentsText("");
                  setAddModalError(null);
                  setIsAddModalOpen(true);
                }}
                className="flex items-center gap-1 px-2 py-0.5 text-[9.5px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-md transition-colors shadow-xs shrink-0"
              >
                <Plus className="h-3 w-3" />
                <span>Add Test</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* BULK SELECTION ACTION TOOLBAR */}
      {selectedTestIds.size > 0 && (
        <div className="shrink-0 pb-1.5 z-10 print:hidden">
          <div className="bg-emerald-50 border border-emerald-300 rounded-lg px-2.5 py-1 flex items-center justify-between gap-2 shadow-xs text-[8.5px]">
            <div className="flex items-center gap-1.5 font-bold text-emerald-900">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
              <span>{selectedTestIds.size} tests selected</span>
              <button
                type="button"
                onClick={() => setSelectedTestIds(new Set())}
                className="text-slate-500 hover:text-slate-800 underline ml-2 text-[8px]"
              >
                Deselect all
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-emerald-900">Assign:</span>
              <select
                value={bulkSpecimenId}
                onChange={(e) => setBulkSpecimenId(e.target.value)}
                className="bg-white border border-emerald-300 rounded px-1.5 py-0.5 text-[8.5px] font-semibold text-slate-800 outline-none"
              >
                <option value="">— Select Specimen —</option>
                {specimens.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} {s.code ? `(${s.code})` : ""}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={handleBulkAssign}
                disabled={isBulkAssigning || !bulkSpecimenId}
                className="px-2 py-0.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[8.5px] font-bold shadow-xs disabled:opacity-50 transition-colors"
              >
                {isBulkAssigning ? "Applying..." : "Apply to Selected"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MAIN TABLE CARD */}
      <div className="flex-1 overflow-hidden min-h-0 bg-white rounded-lg border border-slate-200 shadow-xs flex flex-col">
        {isLoading ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <RefreshCw className="h-8 w-8 animate-spin text-emerald-600 mb-2" />
            <h3 className="text-xs font-bold text-slate-700">Loading Diagnostic Tests...</h3>
            <p className="text-[10px] text-slate-400 mt-0.5">Fetching test master and specimen mappings</p>
          </div>
        ) : filteredTests.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <FlaskConical className="h-8 w-8 text-slate-300 mb-2" />
            <h3 className="text-xs font-bold text-slate-700">No Tests Found</h3>
            <p className="text-[10px] text-slate-400 max-w-sm mt-0.5">
              No laboratory tests match your current search query or active filters.
            </p>
          </div>
        ) : (
          <div className="flex-1 overflow-auto min-h-0">
            <table className="w-full border-collapse text-left text-slate-800 text-[9px] sm:text-[9.5px]">
              <thead className="sticky top-0 z-20 bg-slate-900 text-slate-100 uppercase tracking-wider text-[8px] sm:text-[8.5px]">
                <tr className="border-b border-slate-800">
                  <th className="px-2 py-1.5 w-8 text-center">
                    <input
                      type="checkbox"
                      checked={areAllOnPageSelected}
                      onChange={toggleSelectAllOnPage}
                      className="h-3 w-3 rounded text-emerald-600 focus:ring-emerald-500 border-slate-300 cursor-pointer"
                      title="Select / Deselect all on current page"
                    />
                  </th>
                  <th className="px-2 py-1.5 w-10 text-center text-slate-400 font-bold">#</th>
                  <th className="px-2.5 py-1.5 font-bold text-white">Test / Investigation Name</th>
                  <th className="px-2.5 py-1.5 font-bold text-emerald-300">Service Group</th>
                  <th className="px-2.5 py-1.5 font-bold text-indigo-300">
                    <div className="flex items-center gap-1">
                      <Layers className="h-3 w-3 text-indigo-300" />
                      <span>Components</span>
                    </div>
                  </th>
                  <th className="px-2.5 py-1.5 font-bold text-amber-300 w-72">
                    <div className="flex items-center gap-1">
                      <TestTube2 className="h-3 w-3 text-amber-300" />
                      <span>Specimen (Assigned)</span>
                    </div>
                  </th>
                  <th className="px-2 py-1.5 text-center w-12 text-slate-300">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70">
                {currentTests.map((testItem, idx) => {
                  const rowNumber = (currentPage - 1) * rowsPerPage + idx + 1;
                  const isChecked = selectedTestIds.has(testItem.id);
                  const isSaving = savingRowId === testItem.id;
                  const isJustSaved = savedRowSuccessId === testItem.id;
                  const matchedSpecimen = testItem.specimenId ? specimenMap.get(testItem.specimenId) : null;

                  return (
                    <tr
                      key={testItem.id}
                      className={`hover:bg-slate-50 transition-colors ${
                        isChecked ? "bg-emerald-50/50" : ""
                      }`}
                    >
                      {/* Checkbox */}
                      <td className="px-2 py-1 text-center">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleSelectTest(testItem.id)}
                          className="h-3 w-3 rounded text-emerald-600 focus:ring-emerald-500 border-slate-300 cursor-pointer"
                        />
                      </td>

                      {/* Row # */}
                      <td className="px-2 py-1 text-center text-slate-400 font-mono text-[8.5px]">
                        {rowNumber}
                      </td>

                      {/* Test Name */}
                      <td className="px-2.5 py-1 font-bold text-slate-900 text-[9.5px] leading-tight">
                        {testItem.testName}
                      </td>

                      {/* Service Group */}
                      <td className="px-2.5 py-1 text-slate-700">
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[8.5px] font-semibold text-slate-700 border border-slate-200">
                          {testItem.serviceGroupName || "General"}
                        </span>
                      </td>

                      {/* Components Mapping Cell */}
                      <td className="px-2.5 py-1 max-w-[230px]">
                        {(() => {
                          const compInfo = resolveTestComponentInfo(testItem.testName, testItem);
                          return (
                            <button
                              type="button"
                              onClick={() => openComponentEditor(testItem)}
                              className={`flex items-center gap-1.5 max-w-full px-1.5 py-0.5 rounded border text-left transition-colors ${
                                compInfo.componentCount > 1
                                  ? "bg-indigo-50/90 border-indigo-200 text-indigo-900 hover:bg-indigo-100"
                                  : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                              }`}
                              title={`Edit components: ${compInfo.components.join(", ")}`}
                            >
                              <span
                                className={`px-1 py-0 rounded text-[8px] font-black shrink-0 ${
                                  compInfo.componentCount > 1
                                    ? "bg-indigo-600 text-white"
                                    : "bg-slate-200 text-slate-700"
                                }`}
                              >
                                {compInfo.componentCount}
                              </span>
                              <span className="truncate text-[8.5px] font-medium">
                                {compInfo.componentCount > 1
                                  ? compInfo.components.join(", ")
                                  : "Single component (edit)"}
                              </span>
                            </button>
                          );
                        })()}
                      </td>

                      {/* SPECIMEN DROPDOWN ELEMENT */}
                      <td className="px-2.5 py-1">
                        <div className="flex items-center gap-1.5">
                          <div className="relative flex-1">
                            <select
                              value={testItem.specimenId || ""}
                              onChange={(e) => handleSpecimenChange(testItem.id, e.target.value)}
                              disabled={isSpecimensLoading}
                              className={`w-full text-[9px] font-semibold rounded px-1.5 py-0.5 border transition-all outline-none cursor-pointer ${
                                testItem.specimenId
                                  ? "bg-emerald-50/80 border-emerald-300 text-emerald-950 font-bold focus:border-emerald-500 shadow-2xs"
                                  : "bg-white border-slate-300 text-slate-500 hover:border-slate-400 focus:border-emerald-500"
                              }`}
                            >
                              <option value="" className="text-slate-400 font-normal">
                                — None / Unassigned —
                              </option>
                              {specimens.map((s) => (
                                <option key={s.id} value={s.id} className="text-slate-900 font-semibold">
                                  {s.name} {s.code ? `(${s.code})` : ""}
                                </option>
                              ))}
                            </select>
                          </div>

                          {/* Tube color dot badge */}
                          {matchedSpecimen && (
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0 shadow-2xs border border-white"
                              style={{ backgroundColor: matchedSpecimen.color || "#10b981" }}
                              title={`Specimen: ${matchedSpecimen.name}`}
                            />
                          )}

                          {/* Saving spinner */}
                          {isSaving && (
                            <RefreshCw className="h-2.5 w-2.5 animate-spin text-emerald-600 shrink-0" />
                          )}
                          {/* Saved Feedback */}
                          {isJustSaved && (
                            <span className="flex items-center text-[8px] text-emerald-700 font-bold shrink-0 animate-fade-in">
                              <Check className="h-2.5 w-2.5 text-emerald-600 mr-0.5" />
                              <span>Saved</span>
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Actions */}
                      <td className="px-2 py-1 text-center">
                        <button
                          type="button"
                          onClick={() => handleDeleteTest(testItem)}
                          className="p-0.5 text-slate-400 hover:text-rose-600 rounded transition-colors"
                          title="Delete test"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* FOOTER & PAGINATION */}
        <div className="shrink-0 px-2.5 py-1.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-[9px] text-slate-600 font-medium">
          <span>
            Showing {filteredTests.length === 0 ? 0 : Math.min((currentPage - 1) * rowsPerPage + 1, filteredTests.length)} –{" "}
            {Math.min(currentPage * rowsPerPage, filteredTests.length)} of {filteredTests.length} tests
          </span>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 text-[8.5px]">
              <span className="text-slate-500 font-medium">Show:</span>
              <select
                value={rowsPerPage}
                onChange={(e) => {
                  setRowsPerPage(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="bg-white border border-slate-200 rounded px-1 py-0.5 text-[8.5px] font-semibold text-slate-700 outline-none"
              >
                <option value={50}>50</option>
                <option value={100}>100</option>
                <option value={200}>200</option>
                <option value={500}>500</option>
              </select>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={currentPage === 1}
                onClick={() => setCurrentPage(1)}
                className="px-1.5 py-0.5 border border-slate-200 rounded bg-white hover:bg-slate-100 disabled:opacity-40 text-[8.5px] font-bold"
              >
                First
              </button>
              <button
                type="button"
                disabled={currentPage === 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="px-1.5 py-0.5 border border-slate-200 rounded bg-white hover:bg-slate-100 disabled:opacity-40 text-[8.5px] font-bold"
              >
                Prev
              </button>
              <span className="px-1 font-bold text-slate-800 text-[8.5px]">
                {currentPage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={currentPage === totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="px-1.5 py-0.5 border border-slate-200 rounded bg-white hover:bg-slate-100 disabled:opacity-40 text-[8.5px] font-bold"
              >
                Next
              </button>
              <button
                type="button"
                disabled={currentPage === totalPages}
                onClick={() => setCurrentPage(totalPages)}
                className="px-1.5 py-0.5 border border-slate-200 rounded bg-white hover:bg-slate-100 disabled:opacity-40 text-[8.5px] font-bold"
              >
                Last
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ADD TEST MODAL */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-sm text-slate-800">
                <Plus className="h-4 w-4 text-emerald-600" />
                <span>Add Diagnostic Test</span>
              </div>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-md"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleAddTest} className="p-4 space-y-3.5 text-xs">
              {addModalError && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 text-xs flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
                  <span>{addModalError}</span>
                </div>
              )}

              {/* Test Name */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Test / Investigation Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. Serum Ferritin, Thyroid Profile..."
                  value={newTestName}
                  onChange={(e) => setNewTestName(e.target.value)}
                  className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-emerald-500 focus:bg-white"
                  required
                />
              </div>

              {/* Service Group (Mapped Laboratory Groups) */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Service Group <span className="text-rose-500">*</span>
                </label>
                <select
                  value={newSgName}
                  onChange={(e) => setNewSgName(e.target.value)}
                  className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-900 outline-none focus:border-emerald-500 focus:bg-white"
                  required
                >
                  {availableServiceGroups.map((sg) => (
                    <option key={sg} value={sg}>
                      {sg}
                    </option>
                  ))}
                </select>
              </div>

              {/* Specimen Selection Dropdown */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Specimen (Sample Type)
                </label>
                <select
                  value={newSpecimenId}
                  onChange={(e) => setNewSpecimenId(e.target.value)}
                  className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-900 outline-none focus:border-emerald-500 focus:bg-white"
                >
                  <option value="">— Unassigned —</option>
                  {specimens.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} {s.code ? `(${s.code})` : ""}
                    </option>
                  ))}
                </select>
                <p className="text-[10px] text-slate-400 mt-1">
                  Specimens are loaded directly from the Specimen Master.
                </p>
              </div>

              {/* Optional Components / Parameters */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Components / Parameters (optional, comma-separated)
                </label>
                <textarea
                  rows={2}
                  placeholder="e.g. HB, RBC, WBC (TC), DC, Platelets (leave blank for auto-detect or single component)"
                  value={newComponentsText}
                  onChange={(e) => setNewComponentsText(e.target.value)}
                  className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-emerald-500 focus:bg-white resize-none"
                />
              </div>

              {/* Modal Buttons */}
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-3 py-1.5 border border-slate-300 text-slate-700 rounded-lg text-xs font-semibold hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isAddingTest}
                  className="px-4 py-1.5 bg-emerald-600 text-white rounded-lg text-xs font-bold hover:bg-emerald-700 shadow-xs flex items-center gap-1.5 disabled:opacity-50"
                >
                  {isAddingTest && <RefreshCw className="h-3 w-3 animate-spin" />}
                  <span>Save Test</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT TEST COMPONENTS MODAL */}
      {editingComponentTest && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-visible">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 rounded-t-xl flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-sm text-slate-800 min-w-0">
                <Layers className="h-4 w-4 text-indigo-600 shrink-0" />
                <div className="truncate">
                  <div className="truncate">{editingComponentTest.testName}</div>
                  <div className="text-[10px] font-medium text-slate-500">
                    {editingComponentTest.serviceGroupName} • {draftComponents.length || 1} component(s)
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingComponentTest(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-md"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveComponents} className="p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-700">
                  Configured Components ({draftComponents.length})
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setDraftComponents(getDefaultComponentsForTest(editingComponentTest.testName))
                    }
                    className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 text-[10px] font-bold"
                  >
                    Auto-Detect Defaults
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraftComponents([editingComponentTest.testName])}
                    className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200 text-[10px] font-bold"
                  >
                    Single Test (1)
                  </button>
                </div>
              </div>

              {/* Chips list */}
              <div className="max-h-40 overflow-y-auto p-2 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap gap-1.5">
                {draftComponents.length === 0 ? (
                  <span className="text-[11px] text-slate-400">
                    No custom components added — saving will default to single test (1).
                  </span>
                ) : (
                  draftComponents.map((comp) => (
                    <span
                      key={comp}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-indigo-200 text-indigo-900 font-semibold text-[11px] shadow-2xs"
                    >
                      <span>{comp}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveDraftComponent(comp)}
                        className="text-slate-400 hover:text-rose-600"
                        title={`Remove ${comp}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))
                )}
              </div>

              {/* Add new component input with auto-suggest */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Add Component(s) (comma-separated)
                </label>
                <div className="relative flex items-center gap-1.5">
                  <div className="relative flex-1">
                    <input
                      type="text"
                      placeholder="Type to search or add (e.g. HB, WBC, DC, Neutrophils)..."
                      value={draftComponentInput}
                      onFocus={() => setIsSuggestOpen(true)}
                      onBlur={() => setTimeout(() => setIsSuggestOpen(false), 120)}
                      onChange={(e) => {
                        setDraftComponentInput(e.target.value);
                        setIsSuggestOpen(true);
                        setActiveSuggestIndex(0);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "ArrowDown" && filteredComponentSuggestions.length > 0) {
                          e.preventDefault();
                          setIsSuggestOpen(true);
                          setActiveSuggestIndex((prev) =>
                            prev + 1 >= filteredComponentSuggestions.length ? 0 : prev + 1
                          );
                        } else if (e.key === "ArrowUp" && filteredComponentSuggestions.length > 0) {
                          e.preventDefault();
                          setIsSuggestOpen(true);
                          setActiveSuggestIndex((prev) =>
                            prev <= 0 ? filteredComponentSuggestions.length - 1 : prev - 1
                          );
                        } else if (e.key === "Escape") {
                          setIsSuggestOpen(false);
                          setActiveSuggestIndex(-1);
                        } else if (e.key === "Enter") {
                          e.preventDefault();
                          if (
                            isSuggestOpen &&
                            activeSuggestIndex >= 0 &&
                            filteredComponentSuggestions[activeSuggestIndex] &&
                            activeComponentToken.length > 0
                          ) {
                            handleSelectSuggestedComponent(
                              filteredComponentSuggestions[activeSuggestIndex].name
                            );
                          } else {
                            handleAddDraftComponent();
                          }
                        }
                      }}
                      className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-indigo-500 focus:bg-white"
                      autoComplete="off"
                    />

                    {isSuggestOpen && filteredComponentSuggestions.length > 0 && (
                      <div className="absolute left-0 right-0 top-full mt-1 z-50 bg-white border border-slate-200 rounded-lg shadow-xl max-h-48 overflow-y-auto py-1">
                        <div className="px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100">
                          Suggestions ({filteredComponentSuggestions.length})
                        </div>
                        {filteredComponentSuggestions.map((s, idx) => {
                          const isHighlighted = idx === activeSuggestIndex;
                          return (
                            <button
                              key={s.name}
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                handleSelectSuggestedComponent(s.name);
                              }}
                              onMouseEnter={() => setActiveSuggestIndex(idx)}
                              className={`w-full px-2.5 py-1.5 text-left flex items-center justify-between gap-2 text-[11px] transition-colors ${
                                isHighlighted
                                  ? "bg-indigo-50 text-indigo-900 font-bold"
                                  : "text-slate-800 hover:bg-slate-50 font-medium"
                              }`}
                            >
                              <span className="truncate">{s.name}</span>
                              <span className="shrink-0 flex items-center gap-1">
                                {s.sameGroup && (
                                  <span className="px-1 py-0 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[8.5px] font-bold">
                                    Same Group
                                  </span>
                                )}
                                <span className="px-1 py-0 rounded bg-slate-100 text-slate-500 text-[8.5px] font-semibold capitalize">
                                  {s.source}
                                </span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleAddDraftComponent}
                    disabled={!draftComponentInput.trim()}
                    className="px-3 py-1.5 bg-indigo-600 text-white rounded-lg text-xs font-bold hover:bg-indigo-700 disabled:opacity-40"
                  >
                    Add
                  </button>
                </div>
                <p className="text-[10px] text-slate-400 mt-1">
                  In Component Wise mode on Test Count pages, each occurrence of this test counts as{" "}
                  <strong className="text-slate-600">{Math.max(1, draftComponents.length)}</strong> component(s).
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setEditingComponentTest(null)}
                  className="px-3 py-1.5 border border-slate-300 text-slate-700 rounded-lg text-xs font-semibold hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingComponents}
                  className="px-4 py-1.5 bg-emerald-600 text-white rounded-lg text-xs font-bold hover:bg-emerald-700 shadow-xs flex items-center gap-1.5 disabled:opacity-50"
                >
                  {isSavingComponents && <RefreshCw className="h-3 w-3 animate-spin" />}
                  <span>Save Components</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
