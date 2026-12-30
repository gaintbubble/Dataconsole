"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import Link from "next/link";
import { 
  TestTube2, 
  Plus, 
  Trash2, 
  Edit2, 
  Search, 
  X, 
  AlertCircle, 
  RefreshCw,
  Sparkles,
  FlaskConical
} from "lucide-react";
import { SpecimenItem } from "@/app/api/specimens/route";

const TUBE_COLORS = [
  { name: "Red (Plain / Clot)", hex: "#ef4444" },
  { name: "Lavender (EDTA)", hex: "#a855f7" },
  { name: "Light Blue (Citrate)", hex: "#3b82f6" },
  { name: "Yellow (SST / Urine)", hex: "#eab308" },
  { name: "Grey (Fluoride)", hex: "#64748b" },
  { name: "Green (Heparin)", hex: "#22c55e" },
  { name: "Brown (Stool)", hex: "#78350f" },
  { name: "Cyan (CSF)", hex: "#06b6d4" },
  { name: "Orange (Swab)", hex: "#f97316" },
  { name: "Pink (Biopsy)", hex: "#ec4899" },
  { name: "Teal (Fluid)", hex: "#14b8a6" },
];

const SUGGESTED_SPECIMENS = [
  { name: "Serum", code: "SRM", color: "#ef4444", description: "Clotted blood in plain or gel tube" },
  { name: "EDTA Whole Blood", code: "EDTA", color: "#a855f7", description: "Whole blood for hematology / CBC" },
  { name: "Urine", code: "URN", color: "#eab308", description: "Random or 24-hr urine in sterile container" },
  { name: "Sodium Citrate Plasma", code: "CITR", color: "#3b82f6", description: "Coagulation tests (PT, INR, APTT)" },
  { name: "Fluoride Blood / Plasma", code: "FLUR", color: "#64748b", description: "Glucose estimation tube" },
  { name: "Stool", code: "STL", color: "#78350f", description: "Stool sample in screw-cap cup" },
  { name: "Sputum", code: "SPT", color: "#10b981", description: "Deep expectorated sputum container" },
  { name: "Cerebrospinal Fluid (CSF)", code: "CSF", color: "#06b6d4", description: "Spinal tap fluid in plain sterile tube" },
  { name: "Swab", code: "SWB", color: "#f97316", description: "Pus / throat / nasal sterile swab" },
  { name: "Biopsy / Tissue", code: "BIO", color: "#ec4899", description: "Surgical tissue in 10% formalin" },
  { name: "Body Fluid (Pleural / Ascitic / Synovial)", code: "FLD", color: "#14b8a6", description: "Aspirated serous fluid" },
];

export default function SpecimensPage() {
  const [specimens, setSpecimens] = useState<SpecimenItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<SpecimenItem | null>(null);

  // Form State
  const [formName, setFormName] = useState("");
  const [formCode, setFormCode] = useState("");
  const [formColor, setFormColor] = useState("#ef4444");
  const [formDescription, setFormDescription] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notification, setNotification] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const fetchSpecimens = useCallback(async () => {
    try {
      const res = await fetch("/api/specimens", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setSpecimens(data.specimens || []);
      }
    } catch (e) {
      console.error("Failed to load specimens:", e);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let ignore = false;
    const load = async () => {
      try {
        const res = await fetch("/api/specimens", { cache: "no-store" });
        if (!ignore && res.ok) {
          const data = await res.json();
          setSpecimens(data.specimens || []);
        }
      } catch (e) {
        console.error("Failed to load specimens:", e);
      } finally {
        if (!ignore) setIsLoading(false);
      }
    };
    load();
    return () => {
      ignore = true;
    };
  }, []);

  const showNotify = (type: "success" | "error", text: string) => {
    setNotification({ type, text });
    setTimeout(() => setNotification(null), 3500);
  };

  const openCreateModal = () => {
    setEditingItem(null);
    setFormName("");
    setFormCode("");
    setFormColor("#ef4444");
    setFormDescription("");
    setError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (item: SpecimenItem) => {
    setEditingItem(item);
    setFormName(item.name);
    setFormCode(item.code || "");
    setFormColor(item.color || "#64748b");
    setFormDescription(item.description || "");
    setError(null);
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) {
      setError("Specimen name is required.");
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const res = await fetch("/api/specimens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingItem?.id,
          name: formName.trim(),
          code: formCode.trim(),
          color: formColor,
          description: formDescription.trim(),
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || "Failed to save specimen");
      }

      await res.json();
      showNotify("success", editingItem ? `Updated "${formName}"` : `Added "${formName}"`);
      setIsModalOpen(false);
      fetchSpecimens();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error saving specimen");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (item: SpecimenItem) => {
    if (!confirm(`Are you sure you want to delete specimen "${item.name}"?`)) return;

    try {
      const res = await fetch(`/api/specimens?id=${item.id}`, { method: "DELETE" });
      if (res.ok) {
        showNotify("success", `Deleted specimen "${item.name}"`);
        setSpecimens((prev) => prev.filter((s) => s.id !== item.id));
      } else {
        const err = await res.json().catch(() => ({}));
        showNotify("error", err.error || "Failed to delete specimen");
      }
    } catch {
      showNotify("error", "Network error deleting specimen");
    }
  };

  const handleAddSuggested = async (suggested: typeof SUGGESTED_SPECIMENS[0]) => {
    try {
      const res = await fetch("/api/specimens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(suggested),
      });
      if (res.ok) {
        showNotify("success", `Added "${suggested.name}"`);
        fetchSpecimens();
      } else {
        const err = await res.json().catch(() => ({}));
        showNotify("error", err.error || "Failed to add specimen");
      }
    } catch {
      showNotify("error", "Network error adding specimen");
    }
  };

  const filteredSpecimens = useMemo(() => {
    if (!searchTerm.trim()) return specimens;
    const q = searchTerm.toLowerCase();
    return specimens.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.code && s.code.toLowerCase().includes(q)) ||
        (s.description && s.description.toLowerCase().includes(q))
    );
  }, [specimens, searchTerm]);

  // Find which suggested specimens are not yet in the list
  const missingSuggestions = useMemo(() => {
    const existingNames = new Set(specimens.map((s) => s.name.toLowerCase().trim()));
    return SUGGESTED_SPECIMENS.filter((s) => !existingNames.has(s.name.toLowerCase().trim()));
  }, [specimens]);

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
            {/* Title & Stats */}
            <div className="flex items-center gap-2 shrink-0">
              <div className="flex items-center gap-1.5">
                <div className="p-1 rounded-md bg-emerald-600 text-white shadow-xs">
                  <TestTube2 className="h-3.5 w-3.5" />
                </div>
                <div>
                  <h1 className="text-xs sm:text-sm font-black text-slate-900 tracking-tight leading-none">
                    Specimen Master
                  </h1>
                  <span className="text-[9px] text-slate-500 font-medium">
                    {specimens.length} specimen types configured
                  </span>
                </div>
              </div>
            </div>

            {/* Right Side Controls */}
            <div className="flex items-center gap-1 shrink-0">
              {/* Search Box */}
              <div className="flex items-center gap-1 bg-slate-100 rounded-md px-1.5 py-0.5 border border-slate-200 w-28 sm:w-44 shrink-0">
                <Search className="h-3 w-3 text-slate-400 shrink-0" />
                <input
                  type="text"
                  placeholder="Search specimen..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="bg-transparent border-none outline-none text-[9.5px] w-full text-slate-700 placeholder-slate-400 font-medium"
                />
                {searchTerm && (
                  <button onClick={() => setSearchTerm("")} className="text-slate-400 hover:text-slate-600">
                    <X className="h-2.5 w-2.5" />
                  </button>
                )}
              </div>

              {/* Refresh Button */}
              <button
                type="button"
                onClick={fetchSpecimens}
                disabled={isLoading}
                className="p-1 text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md transition-colors shrink-0 disabled:opacity-50"
                title="Refresh specimen list"
                aria-label="Refresh"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin text-emerald-600" : ""}`} />
              </button>

              {/* Link to Test List */}
              <Link
                href="/test-list"
                className="flex items-center gap-1 px-2 py-0.5 bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 rounded-md text-[8.5px] font-bold shadow-2xs transition-colors shrink-0"
                title="Go to Test List to map tests with specimens"
              >
                <FlaskConical className="h-3 w-3 text-emerald-600" />
                <span>Test List</span>
              </Link>

              {/* Add Specimen Button */}
              <button
                type="button"
                onClick={openCreateModal}
                className="flex items-center gap-1 px-2 py-0.5 text-[9.5px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-md transition-colors shadow-xs shrink-0"
              >
                <Plus className="h-3 w-3" />
                <span>Add Specimen</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* QUICK SUGGESTIONS STRIP (If any standard specimens are missing) */}
      {missingSuggestions.length > 0 && (
        <div className="shrink-0 pb-1.5 z-10 print:hidden">
          <div className="bg-emerald-50/80 border border-emerald-200 rounded-lg px-2.5 py-1 flex items-center justify-between gap-2 shadow-xs text-[8.5px]">
            <div className="flex items-center gap-1 font-bold text-emerald-900 shrink-0">
              <Sparkles className="h-3 w-3 text-emerald-600" />
              <span>Standard Suggestions ({missingSuggestions.length}):</span>
            </div>
            <div className="flex items-center gap-1 overflow-x-auto py-0.5">
              {missingSuggestions.map((s) => (
                <button
                  key={s.name}
                  type="button"
                  onClick={() => handleAddSuggested(s)}
                  className="flex items-center gap-1 px-1.5 py-0.5 bg-white hover:bg-emerald-100/70 border border-emerald-300 rounded text-[8px] font-bold text-slate-800 shadow-2xs transition-colors shrink-0"
                  title={`Add ${s.name} directly`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: s.color }}
                  />
                  <span>{s.name}</span>
                  <Plus className="h-2.5 w-2.5 text-emerald-600" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MAIN TABLE CARD */}
      <div className="flex-1 overflow-hidden min-h-0 bg-white rounded-lg border border-slate-200 shadow-xs flex flex-col">
        {isLoading ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <RefreshCw className="h-8 w-8 animate-spin text-emerald-600 mb-2" />
            <h3 className="text-xs font-bold text-slate-700">Loading Specimen Master...</h3>
            <p className="text-[10px] text-slate-400 mt-0.5">Fetching laboratory specimen configurations</p>
          </div>
        ) : filteredSpecimens.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <TestTube2 className="h-8 w-8 text-slate-300 mb-2" />
            <h3 className="text-xs font-bold text-slate-700">No Specimens Found</h3>
            <p className="text-[10px] text-slate-400 max-w-sm mt-0.5">
              No specimens match your search query. Add a new specimen or clear your search filter.
            </p>
          </div>
        ) : (
          <div className="flex-1 overflow-auto min-h-0">
            <table className="w-full border-collapse text-left text-slate-800 text-[9px] sm:text-[9.5px]">
              <thead className="sticky top-0 z-20 bg-slate-900 text-slate-100 uppercase tracking-wider text-[8px] sm:text-[8.5px]">
                <tr className="border-b border-slate-800">
                  <th className="px-2 py-1.5 w-10 text-center text-slate-400 font-bold">#</th>
                  <th className="px-2.5 py-1.5 font-bold text-white">Specimen / Sample Name</th>
                  <th className="px-2.5 py-1.5 font-bold text-emerald-300 w-32">Specimen Code</th>
                  <th className="px-2.5 py-1.5 font-bold text-blue-300 w-44">Tube / Container Color</th>
                  <th className="px-2.5 py-1.5 font-bold text-slate-300">Clinical Description / Notes</th>
                  <th className="px-2 py-1.5 text-center w-20 text-slate-300">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70">
                {filteredSpecimens.map((item, idx) => (
                  <tr
                    key={item.id}
                    className="hover:bg-slate-50 transition-colors"
                  >
                    {/* Row # */}
                    <td className="px-2 py-1 text-center text-slate-400 font-mono text-[8.5px]">
                      {idx + 1}
                    </td>

                    {/* Specimen Name */}
                    <td className="px-2.5 py-1 font-bold text-slate-900 text-[9.5px] leading-tight">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0 shadow-2xs border border-white"
                          style={{ backgroundColor: item.color || "#10b981" }}
                          title={`Container Color: ${item.color}`}
                        />
                        <span>{item.name}</span>
                      </div>
                    </td>

                    {/* Code */}
                    <td className="px-2.5 py-1 font-mono text-[8.5px] text-slate-700 font-bold">
                      {item.code ? (
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                          {item.code}
                        </span>
                      ) : (
                        <span className="text-slate-400 font-normal">—</span>
                      )}
                    </td>

                    {/* Tube Color Swatch & Hex */}
                    <td className="px-2.5 py-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0 border border-slate-300"
                          style={{ backgroundColor: item.color || "#64748b" }}
                        />
                        <span className="font-mono text-[8.5px] text-slate-600 uppercase font-bold">
                          {item.color}
                        </span>
                      </div>
                    </td>

                    {/* Description */}
                    <td className="px-2.5 py-1 text-slate-600 text-[8.5px] leading-tight truncate max-w-md">
                      {item.description || "—"}
                    </td>

                    {/* Actions */}
                    <td className="px-2 py-1 text-center">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(item)}
                          className="p-0.5 text-slate-400 hover:text-slate-800 rounded transition-colors"
                          title="Edit specimen"
                        >
                          <Edit2 className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(item)}
                          className="p-0.5 text-slate-400 hover:text-rose-600 rounded transition-colors"
                          title="Delete specimen"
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

        {/* FOOTER */}
        <div className="shrink-0 px-2.5 py-1.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-[9px] text-slate-600 font-medium">
          <span>
            Showing {filteredSpecimens.length} of {specimens.length} specimens
          </span>
          <span className="text-[8.5px] text-slate-400 font-mono">
            Directly mapped to Test List dropdowns
          </span>
        </div>
      </div>

      {/* CREATE / EDIT SPECIMEN MODAL */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-sm text-slate-800">
                <TestTube2 className="h-4 w-4 text-emerald-600" />
                <span>{editingItem ? "Edit Specimen" : "Add New Specimen"}</span>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-md"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-4 space-y-3.5 text-xs">
              {error && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 text-xs flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
                  <span>{error}</span>
                </div>
              )}

              {/* Specimen Name */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Specimen Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. Serum, EDTA Whole Blood, Urine"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs outline-none focus:border-emerald-500 focus:bg-white"
                  required
                />
              </div>

              {/* Code */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Specimen Code / Short Name (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. SRM, EDTA, URN, STL"
                  value={formCode}
                  onChange={(e) => setFormCode(e.target.value)}
                  className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs uppercase font-mono outline-none focus:border-emerald-500 focus:bg-white"
                />
              </div>

              {/* Tube Color / Container Color */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Container / Tube Color
                </label>
                <div className="flex items-center gap-2 mb-2">
                  <input
                    type="color"
                    value={formColor}
                    onChange={(e) => setFormColor(e.target.value)}
                    className="w-8 h-8 rounded border border-slate-300 p-0.5 cursor-pointer"
                  />
                  <input
                    type="text"
                    value={formColor}
                    onChange={(e) => setFormColor(e.target.value)}
                    className="w-24 px-2 py-1 bg-slate-50 border border-slate-200 rounded font-mono text-xs uppercase"
                  />
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {TUBE_COLORS.map((c) => (
                    <button
                      key={c.name}
                      type="button"
                      onClick={() => setFormColor(c.hex)}
                      className={`flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-medium transition-all ${
                        formColor.toLowerCase() === c.hex.toLowerCase()
                          ? "bg-slate-900 text-white border-slate-900"
                          : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: c.hex }}
                      />
                      <span>{c.name.split(" ")[0]}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Description */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Description / Container Type
                </label>
                <textarea
                  rows={2}
                  placeholder="e.g. Red top plain clot tube, sterile screw-cap container..."
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs outline-none focus:border-emerald-500 focus:bg-white"
                />
              </div>

              {/* Modal Buttons */}
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-3 py-1.5 border border-slate-300 text-slate-700 rounded-lg text-xs font-semibold hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-1.5 bg-emerald-600 text-white rounded-lg text-xs font-bold hover:bg-emerald-700 shadow-xs flex items-center gap-1.5 disabled:opacity-50"
                >
                  {isSubmitting && <RefreshCw className="h-3 w-3 animate-spin" />}
                  <span>{editingItem ? "Save Changes" : "Create Specimen"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
