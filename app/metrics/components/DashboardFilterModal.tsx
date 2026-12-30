"use client";

import React, { useMemo, useState } from "react";
import { Filter, RotateCcw, Search, X } from "lucide-react";
import DateRangeFilter from "@/app/components/DateRangeFilter";

function formatDateToIso(d: Date | null): string {
  if (!d) return "";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function parseIsoToDate(iso: string): Date | null {
  if (!iso) return null;
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

interface CheckboxFilterListProps {
  label: string;
  placeholder: string;
  options: string[];
  selected: string[];
  onChange: (next: string[]) => void;
}

function CheckboxFilterList({
  label,
  placeholder,
  options,
  selected,
  onChange,
}: CheckboxFilterListProps) {
  const [search, setSearch] = useState("");

  const filteredOptions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? options.filter((opt) => opt.toLowerCase().includes(q)) : options;
  }, [options, search]);

  const isChecked = (val: string) => {
    if (selected.includes("__NONE__")) return false;
    if (selected.length === 0) return true;
    return selected.includes(val);
  };

  const toggleItem = (val: string) => {
    let base: string[];
    if (selected.includes("__NONE__")) {
      base = [];
    } else if (selected.length === 0) {
      base = [...options];
    } else {
      base = [...selected];
    }

    const exists = base.includes(val);
    const next = exists ? base.filter((x) => x !== val) : [...base, val];

    if (next.length === 0) {
      onChange(["__NONE__"]);
    } else if (next.length >= options.length && options.every((o) => next.includes(o))) {
      onChange([]);
    } else {
      onChange(next);
    }
  };

  const selectedCount = options.filter((o) => isChecked(o)).length;

  return (
    <div className="space-y-1 flex flex-col">
      <div className="flex items-center justify-between">
        <span className="text-[9.5px] font-bold text-slate-800">{label}:</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onChange([])}
            className="text-[8px] text-emerald-700 hover:underline font-bold"
          >
            All
          </button>
          <span className="text-slate-300">|</span>
          <button
            type="button"
            onClick={() => onChange(["__NONE__"])}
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
          placeholder={placeholder}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="bg-transparent border-none outline-none text-[8.5px] w-full text-slate-700 placeholder-slate-400"
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch("")}
            className="text-slate-400 hover:text-slate-600"
          >
            <X className="h-2.5 w-2.5" />
          </button>
        )}
      </div>

      <div className="max-h-28 overflow-y-auto space-y-0.5 border border-slate-200 rounded p-1 bg-slate-50/50">
        {filteredOptions.length === 0 ? (
          <div className="py-2 text-center text-[8.5px] text-slate-400">No matches</div>
        ) : (
          filteredOptions.map((opt) => {
            const checked = isChecked(opt);
            return (
              <label
                key={opt}
                className="flex items-center gap-1.5 px-1 py-0.5 rounded hover:bg-white text-[8.5px] cursor-pointer select-none transition-colors"
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleItem(opt)}
                  className="h-2.5 w-2.5 rounded text-emerald-600 border-slate-300 accent-emerald-600 cursor-pointer shrink-0"
                />
                <span
                  className={`truncate ${checked ? "font-bold text-slate-900" : "text-slate-500"}`}
                  title={opt}
                >
                  {opt}
                </span>
              </label>
            );
          })
        )}
      </div>

      <div className="text-[7.5px] text-slate-400 text-right">
        {selectedCount} of {options.length} selected
      </div>
    </div>
  );
}

function ReportViewToggle({
  label,
  value,
  onChange,
  detailedTooltip,
}: {
  label: string;
  value: "summary" | "detailed";
  onChange: (next: "summary" | "detailed") => void;
  detailedTooltip: string;
}) {
  return (
    <div className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded px-1.5 py-1">
      <span className="text-[8.5px] font-bold text-slate-700">{label}:</span>
      <div className="grid grid-cols-2 gap-1 w-36">
        {(["summary", "detailed"] as const).map((vm) => (
          <button
            key={vm}
            type="button"
            onClick={() => onChange(vm)}
            className={`px-1.5 py-0.5 rounded text-[8.5px] font-bold border capitalize transition-colors text-center ${
              value === vm
                ? "bg-emerald-600 text-white border-emerald-600 shadow-2xs"
                : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
            }`}
            title={vm === "summary" ? "Summary: All dates combined as one" : detailedTooltip}
          >
            {vm}
          </button>
        ))}
      </div>
    </div>
  );
}

export interface DashboardFilterValues {
  dateFrom: string;
  dateTo: string;
  dateLabel: string;
  patientType: "all" | "op" | "ip";
  recordType: "all" | "rural" | "urban" | "total";
  serviceGroupViewMode: "summary" | "detailed";
  departmentViewMode: "summary" | "detailed";
  serviceGroups: string[];
  departments: string[];
  specimens: string[];
}

interface DashboardFilterModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialValues: DashboardFilterValues;
  serviceGroupOptions: string[];
  departmentOptions: string[];
  specimenOptions: string[];
  onApply: (values: DashboardFilterValues) => void;
}

export function DashboardFilterModal({
  isOpen,
  onClose,
  initialValues,
  serviceGroupOptions,
  departmentOptions,
  specimenOptions,
  onApply,
}: DashboardFilterModalProps) {
  const [draft, setDraft] = useState<DashboardFilterValues>(initialValues);

  if (!isOpen) return null;

  const handleResetDefaults = () => {
    setDraft({
      dateFrom: "",
      dateTo: "",
      dateLabel: "All Time",
      patientType: "all",
      recordType: "all",
      serviceGroupViewMode: "summary",
      departmentViewMode: "summary",
      serviceGroups: [],
      departments: [],
      specimens: [],
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-2xs p-2 sm:p-4 print:hidden">
      <div className="bg-white rounded-lg shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-150">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-3 py-2 border-b border-slate-200 bg-slate-50 shrink-0">
          <div className="flex items-center gap-1.5">
            <div className="p-1 rounded bg-emerald-100 text-emerald-800">
              <Filter className="h-3.5 w-3.5" />
            </div>
            <div>
              <h3 className="text-xs font-bold text-slate-900">Dashboard Filters</h3>
              <p className="text-[9px] text-slate-500">
                Filter by service groups, departments, specimens, dates, patient type, and area
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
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
            <div className="space-y-1.5">
              <ReportViewToggle
                label="Service Group Report"
                value={draft.serviceGroupViewMode}
                onChange={(vm) => setDraft((prev) => ({ ...prev, serviceGroupViewMode: vm }))}
                detailedTooltip="Detailed: Individual date-wise & department-wise breakdown per group"
              />
              <CheckboxFilterList
                label="Service Groups"
                placeholder="Filter groups..."
                options={serviceGroupOptions}
                selected={draft.serviceGroups}
                onChange={(next) => setDraft((prev) => ({ ...prev, serviceGroups: next }))}
              />
            </div>

            <div className="pt-2 border-t border-slate-100 space-y-1.5">
              <ReportViewToggle
                label="Department Report"
                value={draft.departmentViewMode}
                onChange={(vm) => setDraft((prev) => ({ ...prev, departmentViewMode: vm }))}
                detailedTooltip="Detailed: Individual date-wise & service group-wise breakdown per department"
              />
              <CheckboxFilterList
                label="Departments"
                placeholder="Filter departments..."
                options={departmentOptions}
                selected={draft.departments}
                onChange={(next) => setDraft((prev) => ({ ...prev, departments: next }))}
              />
            </div>
          </div>

          {/* Right Column: Date Range, Patient Type, Area, Specimens */}
          <div className="space-y-2.5 flex flex-col min-h-0 pl-0 sm:pl-1">
            {/* Date Range */}
            <div className="space-y-1">
              <label className="text-[9.5px] font-bold text-slate-800">Calendar / Date Range:</label>
              <DateRangeFilter
                onFilterChange={(range) =>
                  setDraft((prev) => ({
                    ...prev,
                    dateFrom: formatDateToIso(range.from),
                    dateTo: formatDateToIso(range.to),
                    dateLabel: range.label,
                  }))
                }
                initialRange={{
                  from: parseIsoToDate(draft.dateFrom),
                  to: parseIsoToDate(draft.dateTo),
                  label: draft.dateLabel || "All Time",
                }}
                align="start"
                buttonClassName="w-full flex items-center justify-between gap-1 px-2 py-1 bg-white hover:bg-slate-50 border border-slate-200 rounded text-[9px] font-bold text-slate-700"
              />
            </div>

            {/* Patient Type */}
            <div className="space-y-1">
              <label className="text-[9.5px] font-bold text-slate-800">Patient Type (Category):</label>
              <div className="grid grid-cols-3 gap-1">
                {(["all", "op", "ip"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, patientType: m }))}
                    className={`px-1.5 py-1 rounded text-[9px] font-bold border uppercase transition-colors text-center ${
                      draft.patientType === m
                        ? "bg-emerald-600 text-white border-emerald-600 shadow-2xs"
                        : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    {m === "all" ? "Both" : m.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            {/* Record Type (Area) */}
            <div className="space-y-1">
              <label className="text-[9.5px] font-bold text-slate-800">Area (Record Type):</label>
              <div className="grid grid-cols-4 gap-1">
                {(["all", "rural", "urban", "total"] as const).map((rt) => (
                  <button
                    key={rt}
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, recordType: rt }))}
                    className={`px-1.5 py-1 rounded text-[9px] font-bold border uppercase transition-colors text-center ${
                      draft.recordType === rt
                        ? "bg-slate-800 text-white border-slate-800 shadow-2xs"
                        : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    {rt}
                  </button>
                ))}
              </div>
            </div>

            {/* Specimen Types */}
            <div className="pt-1 border-t border-slate-100">
              <CheckboxFilterList
                label="Specimen Types"
                placeholder="Filter specimens..."
                options={specimenOptions}
                selected={draft.specimens}
                onChange={(next) => setDraft((prev) => ({ ...prev, specimens: next }))}
              />
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-3 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between shrink-0">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="flex items-center gap-1 text-[9px] font-bold text-slate-600 hover:text-slate-900"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Reset to Defaults</span>
          </button>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onClose}
              className="px-2.5 py-1 text-[9.5px] font-bold rounded border border-slate-300 text-slate-700 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onApply(draft);
                onClose();
              }}
              className="px-3 py-1 text-[9.5px] font-bold rounded bg-emerald-600 text-white hover:bg-emerald-700 shadow-xs"
            >
              Apply Filters
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
