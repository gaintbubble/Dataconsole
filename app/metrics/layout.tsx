"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { 
  UserCheck,
  TestTube2,
  Layers,
  ArrowLeft, 
  LogOut, 
  Menu, 
  BarChart3,
  SlidersHorizontal,
  Table,
  ChevronDown,
  FlaskConical,
  RotateCcw,
  Building2,
  Bell,
  AlertTriangle,
  X,
  CheckCircle2,
  Stethoscope,
  LayoutDashboard,
  Landmark,
} from "lucide-react";
import type {
  DepartmentConfigItem,
  UnmappedConsultantSummary,
} from "@/app/metrics/departmentResolver";
import {
  DEFAULT_INSTITUTE_PROFILE,
  type InstituteProfile,
} from "@/app/metrics/instituteProfile";
import { emitMetricsSync } from "@/app/metrics/syncEvents";

export default function MetricsLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [isResettingAll, setIsResettingAll] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const [resetBanner, setResetBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Unmapped Consultant Notification state
  const [unmappedConsultants, setUnmappedConsultants] = useState<UnmappedConsultantSummary[]>([]);
  const [availableDepartments, setAvailableDepartments] = useState<DepartmentConfigItem[]>([]);
  const [isNotifyOpen, setIsNotifyOpen] = useState(false);
  const [assigningId, setAssigningId] = useState<string | null>(null);
  const notifyWrapperRef = useRef<HTMLDivElement>(null);
  const [instituteProfile, setInstituteProfile] = useState<InstituteProfile>({
    ...DEFAULT_INSTITUTE_PROFILE,
  });

  const loadInstituteProfile = useCallback(async () => {
    try {
      const res = await fetch("/api/metrics/profile", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (data.profile) {
        setInstituteProfile(data.profile as InstituteProfile);
      }
    } catch {
      // ignore background profile load errors
    }
  }, []);

  const loadUnmappedConsultants = useCallback(async () => {
    try {
      const res = await fetch("/api/metrics/departments", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.unmappedConsultants)) {
        setUnmappedConsultants(data.unmappedConsultants);
      }
      if (Array.isArray(data.departments)) {
        setAvailableDepartments(
          (data.departments as DepartmentConfigItem[]).filter((d) => d.enabled)
        );
      }
    } catch {
      // ignore network errors in background header check
    }
  }, []);

  useEffect(() => {
    let ignore = false;
    const init = async () => {
      await Promise.resolve();
      if (!ignore) {
        await Promise.all([loadUnmappedConsultants(), loadInstituteProfile()]);
      }
    };
    void init();

    const handleRefresh = () => {
      void loadUnmappedConsultants();
    };
    const handleProfileRefresh = () => {
      void loadInstituteProfile();
    };
    const handleStorage = (e: StorageEvent) => {
      if (e.key === "metrics_patient_count_last_sync") {
        void loadUnmappedConsultants();
      } else if (e.key === "metrics_profile_last_sync") {
        void loadInstituteProfile();
      }
    };

    window.addEventListener("patient-count-data-updated", handleRefresh);
    window.addEventListener("metrics-data-reset", handleRefresh);
    window.addEventListener("institute-profile-updated", handleProfileRefresh);
    window.addEventListener("focus", handleRefresh);
    window.addEventListener("storage", handleStorage);

    return () => {
      ignore = true;
      window.removeEventListener("patient-count-data-updated", handleRefresh);
      window.removeEventListener("metrics-data-reset", handleRefresh);
      window.removeEventListener("institute-profile-updated", handleProfileRefresh);
      window.removeEventListener("focus", handleRefresh);
      window.removeEventListener("storage", handleStorage);
    };
  }, [loadUnmappedConsultants, loadInstituteProfile]);

  useEffect(() => {
    if (!isNotifyOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (notifyWrapperRef.current && !notifyWrapperRef.current.contains(e.target as Node)) {
        setIsNotifyOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsNotifyOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [isNotifyOpen]);

  const handleQuickMapConsultant = async (mappingId: string, departmentId: string) => {
    if (!departmentId) return;
    setAssigningId(mappingId);
    const dept = availableDepartments.find((d) => d.id === departmentId);
    try {
      const res = await fetch("/api/metrics/departments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "assign_department",
          mappingId,
          departmentId,
          departmentName: dept?.name || "",
        }),
      });
      if (res.ok) {
        setUnmappedConsultants((prev) => prev.filter((item) => item.id !== mappingId));
        emitMetricsSync();
        setResetKey((k) => k + 1);
      }
    } catch {
      // ignore
    } finally {
      setAssigningId(null);
    }
  };

  const handleResetAllData = async () => {
    const confirmed = window.confirm(
      "Reset All will permanently remove all uploaded and master data in Patient Count, Specimen Count, and Test Count.\n\nAre you sure you want to continue?"
    );
    if (!confirmed) return;

    setIsResettingAll(true);
    setResetBanner(null);
    try {
      const res = await fetch("/api/metrics/reset-all", { method: "POST" });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to reset all metrics data.");
      }
      try {
        localStorage.setItem("metrics_patient_count_last_sync", Date.now().toString());
        window.dispatchEvent(new Event("patient-count-data-updated"));
        window.dispatchEvent(new Event("metrics-data-reset"));
      } catch {
        // ignore storage errors
      }
      setResetKey((k) => k + 1);
      setResetBanner({ type: "success", text: "All Patient, Specimen & Test Count data reset." });
      setTimeout(() => setResetBanner(null), 4000);
    } catch (err: unknown) {
      setResetBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to reset metrics data.",
      });
      setTimeout(() => setResetBanner(null), 5000);
    } finally {
      setIsResettingAll(false);
    }
  };

  // Check if current route is part of Patient Count Module
  const isPatientCountActive =
    pathname === "/masters" ||
    pathname === "/metrics/patient-count" ||
    Boolean(pathname?.startsWith("/metrics/patient-count/"));

  const [isPatientCountManuallyToggled, setIsPatientCountManuallyToggled] = useState<boolean | null>(null);
  const isPatientCountOpen = isPatientCountManuallyToggled !== null ? isPatientCountManuallyToggled : isPatientCountActive;
  const [isFlyoutOpen, setIsFlyoutOpen] = useState(false);

  // Check if current route is part of Test Count Module
  const isTestCountActive =
    pathname === "/metrics/test-count" ||
    Boolean(pathname?.startsWith("/metrics/test-count/"));

  const [isTestCountManuallyToggled, setIsTestCountManuallyToggled] = useState<boolean | null>(null);
  const isTestCountOpen = isTestCountManuallyToggled !== null ? isTestCountManuallyToggled : isTestCountActive;
  const [isTestFlyoutOpen, setIsTestFlyoutOpen] = useState(false);

  // Check if current route is part of Specimen Count Module
  const isSpecimenCountActive =
    pathname === "/metrics/specimen-count" ||
    Boolean(pathname?.startsWith("/metrics/specimen-count/"));

  const [isSpecimenCountManuallyToggled, setIsSpecimenCountManuallyToggled] = useState<boolean | null>(null);
  const isSpecimenCountOpen = isSpecimenCountManuallyToggled !== null ? isSpecimenCountManuallyToggled : isSpecimenCountActive;
  const [isSpecimenFlyoutOpen, setIsSpecimenFlyoutOpen] = useState(false);

  const patientCountSubmenu = [
    {
      name: "Master Sheet",
      href: "/metrics/patient-count/masters",
      icon: SlidersHorizontal,
      desc: "1–31 Days Sheet",
      color: "text-emerald-400",
    },
    {
      name: "Day Count",
      href: "/metrics/patient-count/day-count",
      icon: Layers,
      desc: "Daily Summary",
      color: "text-blue-400",
    },
    {
      name: "Raw Data",
      href: "/metrics/patient-count/raw-data",
      icon: Table,
      desc: "Diagnostic Records",
      color: "text-teal-400",
    },
  ];

  const testCountSubmenu = [
    {
      name: "Master Sheet",
      href: "/metrics/test-count/masters",
      icon: SlidersHorizontal,
      desc: "1–31 Days Sheet",
      color: "text-emerald-400",
    },
    {
      name: "Day Count",
      href: "/metrics/test-count/day-count",
      icon: Layers,
      desc: "Daily Summary",
      color: "text-blue-400",
    },
    {
      name: "Raw Data",
      href: "/metrics/test-count/raw-data",
      icon: Table,
      desc: "Diagnostic Records",
      color: "text-teal-400",
    },
  ];

  const specimenCountSubmenu = [
    {
      name: "Master Sheet",
      href: "/metrics/specimen-count/masters",
      icon: SlidersHorizontal,
      desc: "1–31 Days Sheet",
      color: "text-emerald-400",
    },
    {
      name: "Day Count",
      href: "/metrics/specimen-count/day-count",
      icon: Layers,
      desc: "Daily Summary",
      color: "text-blue-400",
    },
    {
      name: "Raw Data",
      href: "/metrics/specimen-count/raw-data",
      icon: Table,
      desc: "Diagnostic Records",
      color: "text-teal-400",
    },
  ];

  // Metrics-specific navigation menu: Test List, Specimen Master, Service Groups, Departments, Profile
  const metricsNavItems = [
    { name: "Test List", href: "/metrics/test-list", icon: FlaskConical },
    { name: "Specimen Master", href: "/metrics/specimens", icon: TestTube2 },
    { name: "Service Groups", href: "/metrics/service-groups", icon: Layers },
    { name: "Departments", href: "/metrics/departments", icon: Building2 },
    { name: "Profile", href: "/metrics/profile", icon: Landmark },
  ];

  return (
    <div className="flex h-screen w-full overflow-hidden bg-slate-50 print:bg-white print:h-auto print:overflow-visible">
      
      {/* MOBILE OVERLAY */}
      {isMobileOpen && (
        <div 
          className="fixed inset-0 bg-slate-900/50 z-40 md:hidden print:hidden"
          onClick={() => setIsMobileOpen(false)}
        />
      )}

      {/* METRICS-SPECIFIC SIDEBAR */}
      <aside data-sidebar="true" className={`
        fixed inset-y-0 left-0 z-50 transform transition-transform duration-300 md:relative md:translate-x-0
        ${isMobileOpen ? 'translate-x-0' : '-translate-x-full'}
        ${isCollapsed ? 'md:w-14' : 'md:w-[152px]'} 
        w-44 bg-slate-900 text-slate-300 flex flex-col h-full shadow-lg shrink-0 print:hidden ${
          isCollapsed && !isMobileOpen ? 'overflow-hidden md:overflow-visible' : 'overflow-hidden'
        }
      `}>
        
        {/* Brand Header */}
        <div className={`px-2.5 py-2.5 border-b border-slate-800 flex items-center bg-slate-950 ${isCollapsed ? 'md:justify-center md:flex-col md:gap-1.5' : 'gap-2'} ${!isCollapsed || isMobileOpen ? 'gap-2' : ''}`}>
          <button 
            onClick={() => {
              if (window.innerWidth >= 768) {
                setIsCollapsed(!isCollapsed);
              } else {
                setIsMobileOpen(false);
              }
            }}
            className="text-slate-400 hover:text-white transition-colors"
            title={isCollapsed ? "Expand Sidebar" : "Collapse Sidebar"}
          >
            <Menu className="h-4 w-4 shrink-0" />
          </button>
          {(!isCollapsed || isMobileOpen) && (
            <div className="flex items-center gap-1.5 overflow-hidden">
              <BarChart3 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
              <span className="font-bold text-slate-100 tracking-wide text-[11px] truncate">Metrics Hub</span>
            </div>
          )}
        </div>

        {/* Navigation Links */}
        <nav className={`flex-1 py-2 flex flex-col gap-1 px-1.5 overflow-y-auto no-scrollbar pb-3 ${
          isCollapsed && !isMobileOpen ? "md:overflow-visible" : "overflow-x-hidden"
        }`}>
          {/* All-in-One Metrics Dashboard & Data Summary */}
          {[
            { name: "Dashboard", href: "/metrics", icon: LayoutDashboard },
            { name: "Data Summary", href: "/metrics/data-summary", icon: Table },
          ].map((topItem) => {
            const isActive = pathname === topItem.href;
            const TopIcon = topItem.icon;
            return (
              <Link
                key={topItem.href}
                href={topItem.href}
                onClick={() => setIsMobileOpen(false)}
                title={isCollapsed && !isMobileOpen ? topItem.name : undefined}
                className={`flex items-center rounded-md font-medium transition-colors ${
                  isCollapsed && !isMobileOpen
                    ? "md:flex-col md:justify-center md:py-2 md:px-0.5 md:gap-0.5 md:text-center"
                    : "flex-row py-1.5 px-2 gap-2 text-[11px]"
                } ${
                  isActive
                    ? "bg-emerald-600/20 text-emerald-400 border border-emerald-500/30"
                    : "hover:bg-slate-800 hover:text-slate-100 border border-transparent"
                }`}
              >
                <TopIcon
                  className={`${isCollapsed && !isMobileOpen ? "md:h-4 md:w-4" : "h-3.5 w-3.5"} shrink-0 ${
                    isActive ? "text-emerald-400" : "text-slate-400"
                  }`}
                />
                <span
                  className={`${
                    isCollapsed && !isMobileOpen
                      ? "md:text-[8px] md:w-full md:line-clamp-2 md:leading-tight"
                      : "truncate font-semibold"
                  }`}
                >
                  {topItem.name}
                </span>
              </Link>
            );
          })}

          {/* Patient Count Module with Small Popup Menu */}
          {isCollapsed && !isMobileOpen ? (
            /* Collapsed mode: Icon with Floating Flyout Popup */
            <div
              className="relative"
              onMouseEnter={() => setIsFlyoutOpen(true)}
              onMouseLeave={() => setIsFlyoutOpen(false)}
            >
              <button
                type="button"
                onClick={() => setIsFlyoutOpen(!isFlyoutOpen)}
                className={`flex items-center rounded-md font-medium transition-colors md:flex-col md:justify-center md:py-2 md:px-0.5 md:gap-0.5 md:text-center w-full ${
                  isPatientCountActive
                    ? "bg-emerald-600/20 text-emerald-400 border border-emerald-500/30"
                    : "hover:bg-slate-800 hover:text-slate-100 border border-transparent text-slate-300"
                }`}
                title="Patient Count Module"
              >
                <UserCheck
                  className={`md:h-4 md:w-4 shrink-0 ${
                    isPatientCountActive ? "text-emerald-400" : "text-slate-400"
                  }`}
                />
                <span className="md:text-[8px] md:w-full md:line-clamp-2 md:leading-tight font-semibold">
                  Patient Count
                </span>
              </button>

              {/* Floating Small Popup Menu on hover/click */}
              {isFlyoutOpen && (
                <div className="absolute left-full top-0 ml-2 w-44 bg-slate-900 border border-slate-700/80 rounded-lg shadow-2xl p-1.5 z-50 flex flex-col gap-1 text-[11px] select-none">
                  <div className="px-2 py-1 text-[8.5px] font-extrabold uppercase tracking-wider text-slate-400 border-b border-slate-800 flex items-center justify-between">
                    <span>Patient Count Views</span>
                  </div>

                  {patientCountSubmenu.map((sub) => {
                    const isSubActive =
                      sub.href === "/metrics/patient-count/day-count"
                        ? pathname === "/metrics/patient-count/day-count" ||
                          pathname === "/metrics/patient-count"
                        : pathname === sub.href;
                    const SubIcon = sub.icon;

                    return (
                      <Link
                        key={sub.name}
                        href={sub.href}
                        onClick={() => {
                          setIsFlyoutOpen(false);
                          setIsMobileOpen(false);
                        }}
                        className={`flex items-center gap-2 px-2 py-1.5 rounded-md transition-colors ${
                          isSubActive
                            ? "bg-emerald-600/25 text-white font-bold border border-emerald-500/40"
                            : "text-slate-300 hover:bg-slate-800 hover:text-white"
                        }`}
                      >
                        <SubIcon className={`h-3.5 w-3.5 shrink-0 ${sub.color}`} />
                        <div className="flex flex-col min-w-0 leading-tight">
                          <span className="truncate font-semibold">{sub.name}</span>
                          <span className="text-[7.5px] text-slate-400 font-normal">
                            {sub.desc}
                          </span>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            /* Expanded Mode: Accordion Trigger + Small Popup Box */
            <div className="flex flex-col">
              <button
                type="button"
                onClick={() => setIsPatientCountManuallyToggled(!isPatientCountOpen)}
                className={`flex items-center justify-between rounded-md font-medium transition-colors py-1.5 px-2 gap-2 text-[11px] w-full text-left ${
                  isPatientCountActive
                    ? "bg-emerald-600/20 text-emerald-400 border border-emerald-500/30"
                    : "hover:bg-slate-800 hover:text-slate-100 border border-transparent text-slate-300"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <UserCheck
                    className={`h-3.5 w-3.5 shrink-0 ${
                      isPatientCountActive ? "text-emerald-400" : "text-slate-400"
                    }`}
                  />
                  <span className="truncate font-semibold">Patient Count</span>
                </div>
                <ChevronDown
                  className={`h-3 w-3 text-slate-400 transition-transform duration-200 shrink-0 ${
                    isPatientCountOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {/* Small Popup / Submenu Box */}
              {isPatientCountOpen && (
                <div className="mt-1 ml-2 pl-2 border-l-2 border-slate-700/60 flex flex-col gap-0.5 py-0.5 bg-slate-950/60 rounded-r-md">
                  <div className="px-1.5 py-0.5 text-[7.5px] font-extrabold uppercase tracking-wider text-slate-500">
                    Views
                  </div>

                  {patientCountSubmenu.map((sub) => {
                    const isSubActive =
                      sub.href === "/metrics/patient-count/day-count"
                        ? pathname === "/metrics/patient-count/day-count" ||
                          pathname === "/metrics/patient-count"
                        : pathname === sub.href;
                    const SubIcon = sub.icon;

                    return (
                      <Link
                        key={sub.name}
                        href={sub.href}
                        onClick={() => setIsMobileOpen(false)}
                        className={`flex items-center gap-1.5 px-1.5 py-1 rounded-md text-[10px] transition-colors ${
                          isSubActive
                            ? "bg-emerald-600/25 text-white font-bold border border-emerald-500/40"
                            : "text-slate-300 hover:bg-slate-800 hover:text-white"
                        }`}
                      >
                        <SubIcon className={`h-3 w-3 shrink-0 ${sub.color}`} />
                        <div className="flex flex-col min-w-0 leading-tight">
                          <span className="truncate font-semibold">{sub.name}</span>
                          <span className="text-[7px] text-slate-400 font-normal truncate">
                            {sub.desc}
                          </span>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Test Count Module with Small Popup Menu */}
          {isCollapsed && !isMobileOpen ? (
            /* Collapsed mode: Icon with Floating Flyout Popup */
            <div
              className="relative"
              onMouseEnter={() => setIsTestFlyoutOpen(true)}
              onMouseLeave={() => setIsTestFlyoutOpen(false)}
            >
              <button
                type="button"
                onClick={() => setIsTestFlyoutOpen(!isTestFlyoutOpen)}
                className={`flex items-center rounded-md font-medium transition-colors md:flex-col md:justify-center md:py-2 md:px-0.5 md:gap-0.5 md:text-center w-full ${
                  isTestCountActive
                    ? "bg-emerald-600/20 text-emerald-400 border border-emerald-500/30"
                    : "hover:bg-slate-800 hover:text-slate-100 border border-transparent text-slate-300"
                }`}
                title="Test Count Module"
              >
                <FlaskConical
                  className={`md:h-4 md:w-4 shrink-0 ${
                    isTestCountActive ? "text-emerald-400" : "text-slate-400"
                  }`}
                />
                <span className="md:text-[8px] md:w-full md:line-clamp-2 md:leading-tight font-semibold">
                  Test Count
                </span>
              </button>

              {/* Floating Small Popup Menu on hover/click */}
              {isTestFlyoutOpen && (
                <div className="absolute left-full top-0 ml-2 w-44 bg-slate-900 border border-slate-700/80 rounded-lg shadow-2xl p-1.5 z-50 flex flex-col gap-1 text-[11px] select-none">
                  <div className="px-2 py-1 text-[8.5px] font-extrabold uppercase tracking-wider text-slate-400 border-b border-slate-800 flex items-center justify-between">
                    <span>Test Count Views</span>
                  </div>

                  {testCountSubmenu.map((sub) => {
                    const isSubActive =
                      sub.href === "/metrics/test-count/day-count"
                        ? pathname === "/metrics/test-count/day-count" ||
                          pathname === "/metrics/test-count"
                        : pathname === sub.href;
                    const SubIcon = sub.icon;

                    return (
                      <Link
                        key={sub.name}
                        href={sub.href}
                        onClick={() => {
                          setIsTestFlyoutOpen(false);
                          setIsMobileOpen(false);
                        }}
                        className={`flex items-center gap-2 px-2 py-1.5 rounded-md transition-colors ${
                          isSubActive
                            ? "bg-emerald-600/25 text-white font-bold border border-emerald-500/40"
                            : "text-slate-300 hover:bg-slate-800 hover:text-white"
                        }`}
                      >
                        <SubIcon className={`h-3.5 w-3.5 shrink-0 ${sub.color}`} />
                        <div className="flex flex-col min-w-0 leading-tight">
                          <span className="truncate font-semibold">{sub.name}</span>
                          <span className="text-[7.5px] text-slate-400 font-normal">
                            {sub.desc}
                          </span>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            /* Expanded Mode: Accordion Trigger + Small Popup Box */
            <div className="flex flex-col">
              <button
                type="button"
                onClick={() => setIsTestCountManuallyToggled(!isTestCountOpen)}
                className={`flex items-center justify-between rounded-md font-medium transition-colors py-1.5 px-2 gap-2 text-[11px] w-full text-left ${
                  isTestCountActive
                    ? "bg-emerald-600/20 text-emerald-400 border border-emerald-500/30"
                    : "hover:bg-slate-800 hover:text-slate-100 border border-transparent text-slate-300"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <FlaskConical
                    className={`h-3.5 w-3.5 shrink-0 ${
                      isTestCountActive ? "text-emerald-400" : "text-slate-400"
                    }`}
                  />
                  <span className="truncate font-semibold">Test Count</span>
                </div>
                <ChevronDown
                  className={`h-3 w-3 text-slate-400 transition-transform duration-200 shrink-0 ${
                    isTestCountOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {/* Small Popup / Submenu Box */}
              {isTestCountOpen && (
                <div className="mt-1 ml-2 pl-2 border-l-2 border-slate-700/60 flex flex-col gap-0.5 py-0.5 bg-slate-950/60 rounded-r-md">
                  <div className="px-1.5 py-0.5 text-[7.5px] font-extrabold uppercase tracking-wider text-slate-500">
                    Views
                  </div>

                  {testCountSubmenu.map((sub) => {
                    const isSubActive =
                      sub.href === "/metrics/test-count/day-count"
                        ? pathname === "/metrics/test-count/day-count" ||
                          pathname === "/metrics/test-count"
                        : pathname === sub.href;
                    const SubIcon = sub.icon;

                    return (
                      <Link
                        key={sub.name}
                        href={sub.href}
                        onClick={() => setIsMobileOpen(false)}
                        className={`flex items-center gap-1.5 px-1.5 py-1 rounded-md text-[10px] transition-colors ${
                          isSubActive
                            ? "bg-emerald-600/25 text-white font-bold border border-emerald-500/40"
                            : "text-slate-300 hover:bg-slate-800 hover:text-white"
                        }`}
                      >
                        <SubIcon className={`h-3 w-3 shrink-0 ${sub.color}`} />
                        <div className="flex flex-col min-w-0 leading-tight">
                          <span className="truncate font-semibold">{sub.name}</span>
                          <span className="text-[7px] text-slate-400 font-normal truncate">
                            {sub.desc}
                          </span>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Specimen Count Module with Small Popup Menu */}
          {isCollapsed && !isMobileOpen ? (
            /* Collapsed mode: Icon with Floating Flyout Popup */
            <div
              className="relative"
              onMouseEnter={() => setIsSpecimenFlyoutOpen(true)}
              onMouseLeave={() => setIsSpecimenFlyoutOpen(false)}
            >
              <button
                type="button"
                onClick={() => setIsSpecimenFlyoutOpen(!isSpecimenFlyoutOpen)}
                className={`flex items-center rounded-md font-medium transition-colors md:flex-col md:justify-center md:py-2 md:px-0.5 md:gap-0.5 md:text-center w-full ${
                  isSpecimenCountActive
                    ? "bg-emerald-600/20 text-emerald-400 border border-emerald-500/30"
                    : "hover:bg-slate-800 hover:text-slate-100 border border-transparent text-slate-300"
                }`}
                title="Specimen Count Module"
              >
                <TestTube2
                  className={`md:h-4 md:w-4 shrink-0 ${
                    isSpecimenCountActive ? "text-emerald-400" : "text-slate-400"
                  }`}
                />
                <span className="md:text-[8px] md:w-full md:line-clamp-2 md:leading-tight font-semibold">
                  Specimen Count
                </span>
              </button>

              {/* Floating Small Popup Menu on hover/click */}
              {isSpecimenFlyoutOpen && (
                <div className="absolute left-full top-0 ml-2 w-44 bg-slate-900 border border-slate-700/80 rounded-lg shadow-2xl p-1.5 z-50 flex flex-col gap-1 text-[11px] select-none">
                  <div className="px-2 py-1 text-[8.5px] font-extrabold uppercase tracking-wider text-slate-400 border-b border-slate-800 flex items-center justify-between">
                    <span>Specimen Count Views</span>
                  </div>

                  {specimenCountSubmenu.map((sub) => {
                    const isSubActive =
                      sub.href === "/metrics/specimen-count/day-count"
                        ? pathname === "/metrics/specimen-count/day-count" ||
                          pathname === "/metrics/specimen-count"
                        : pathname === sub.href;
                    const SubIcon = sub.icon;

                    return (
                      <Link
                        key={sub.name}
                        href={sub.href}
                        onClick={() => {
                          setIsSpecimenFlyoutOpen(false);
                          setIsMobileOpen(false);
                        }}
                        className={`flex items-center gap-2 px-2 py-1.5 rounded-md transition-colors ${
                          isSubActive
                            ? "bg-emerald-600/25 text-white font-bold border border-emerald-500/40"
                            : "text-slate-300 hover:bg-slate-800 hover:text-white"
                        }`}
                      >
                        <SubIcon className={`h-3.5 w-3.5 shrink-0 ${sub.color}`} />
                        <div className="flex flex-col min-w-0 leading-tight">
                          <span className="truncate font-semibold">{sub.name}</span>
                          <span className="text-[7.5px] text-slate-400 font-normal">
                            {sub.desc}
                          </span>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            /* Expanded Mode: Accordion Trigger + Small Popup Box */
            <div className="flex flex-col">
              <button
                type="button"
                onClick={() => setIsSpecimenCountManuallyToggled(!isSpecimenCountOpen)}
                className={`flex items-center justify-between rounded-md font-medium transition-colors py-1.5 px-2 gap-2 text-[11px] w-full text-left ${
                  isSpecimenCountActive
                    ? "bg-emerald-600/20 text-emerald-400 border border-emerald-500/30"
                    : "hover:bg-slate-800 hover:text-slate-100 border border-transparent text-slate-300"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <TestTube2
                    className={`h-3.5 w-3.5 shrink-0 ${
                      isSpecimenCountActive ? "text-emerald-400" : "text-slate-400"
                    }`}
                  />
                  <span className="truncate font-semibold">Specimen Count</span>
                </div>
                <ChevronDown
                  className={`h-3 w-3 text-slate-400 transition-transform duration-200 shrink-0 ${
                    isSpecimenCountOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {/* Small Popup / Submenu Box */}
              {isSpecimenCountOpen && (
                <div className="mt-1 ml-2 pl-2 border-l-2 border-slate-700/60 flex flex-col gap-0.5 py-0.5 bg-slate-950/60 rounded-r-md">
                  <div className="px-1.5 py-0.5 text-[7.5px] font-extrabold uppercase tracking-wider text-slate-500">
                    Views
                  </div>

                  {specimenCountSubmenu.map((sub) => {
                    const isSubActive =
                      sub.href === "/metrics/specimen-count/day-count"
                        ? pathname === "/metrics/specimen-count/day-count" ||
                          pathname === "/metrics/specimen-count"
                        : pathname === sub.href;
                    const SubIcon = sub.icon;

                    return (
                      <Link
                        key={sub.name}
                        href={sub.href}
                        onClick={() => setIsMobileOpen(false)}
                        className={`flex items-center gap-1.5 px-1.5 py-1 rounded-md text-[10px] transition-colors ${
                          isSubActive
                            ? "bg-emerald-600/25 text-white font-bold border border-emerald-500/40"
                            : "text-slate-300 hover:bg-slate-800 hover:text-white"
                        }`}
                      >
                        <SubIcon className={`h-3 w-3 shrink-0 ${sub.color}`} />
                        <div className="flex flex-col min-w-0 leading-tight">
                          <span className="truncate font-semibold">{sub.name}</span>
                          <span className="text-[7px] text-slate-400 font-normal truncate">
                            {sub.desc}
                          </span>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Service Groups & Specimen Count */}
          {metricsNavItems.map((item) => {
            const isActive = pathname === item.href;
            const Icon = item.icon;
            
            return (
              <Link
                key={item.name}
                href={item.href}
                onClick={() => setIsMobileOpen(false)}
                title={isCollapsed && !isMobileOpen ? item.name : undefined}
                className={`flex items-center rounded-md font-medium transition-colors ${
                  isCollapsed && !isMobileOpen
                    ? 'md:flex-col md:justify-center md:py-2 md:px-0.5 md:gap-0.5 md:text-center' 
                    : 'flex-row py-1.5 px-2 gap-2 text-[11px]'
                } ${
                  isActive
                    ? "bg-emerald-600/20 text-emerald-400 border border-emerald-500/30"
                    : "hover:bg-slate-800 hover:text-slate-100 border border-transparent"
                }`}
              >
                <Icon className={`${isCollapsed && !isMobileOpen ? 'md:h-4 md:w-4' : 'h-3.5 w-3.5'} shrink-0 ${isActive ? "text-emerald-400" : "text-slate-400"}`} />
                <span className={`${isCollapsed && !isMobileOpen ? 'md:text-[8px] md:w-full md:line-clamp-2 md:leading-tight' : 'truncate font-semibold'}`}>
                  {item.name}
                </span>
              </Link>
            );
          })}
        </nav>

        {/* Sidebar Footer Live Indicator */}
        <div className={`px-2 py-2 border-t border-slate-800 bg-slate-950/60 text-[10px] text-slate-400 flex items-center ${isCollapsed ? 'justify-center' : 'justify-between'}`}>
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse"></span>
            {(!isCollapsed || isMobileOpen) && <span className="text-[10px] font-medium text-slate-400">Live Monitor</span>}
          </div>
        </div>
      </aside>

      {/* METRICS MAIN CONTENT AREA */}
      <div className="flex flex-col flex-1 min-w-0 print:block">
        
        {/* Metrics-Specific Header */}
        <header className="bg-white h-12 border-b border-slate-200 flex items-center justify-between px-2 sm:px-4 shadow-sm shrink-0 print:hidden">
          <div className="flex items-center gap-2 sm:gap-3">
            <button 
              onClick={() => setIsMobileOpen(true)}
              className="md:hidden text-slate-500 hover:text-slate-800 transition-colors p-1 rounded hover:bg-slate-100"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 min-w-0">
              {instituteProfile.logoDataUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={instituteProfile.logoDataUrl}
                  alt={instituteProfile.instituteName}
                  className="h-7 w-7 object-contain rounded border border-slate-200 bg-white p-0.5 shrink-0"
                />
              )}
              <div className="flex flex-col min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-slate-800 text-xs sm:text-sm tracking-tight truncate max-w-[180px] sm:max-w-xs">
                    {instituteProfile.instituteName || "Hospital Metrics & Analytics"}
                  </span>
                  <span className="hidden lg:inline-flex items-center px-2 py-0.5 rounded-full text-[9.5px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200 shrink-0">
                    Real-time
                  </span>
                </div>
                {instituteProfile.subHeading && (
                  <span className="hidden sm:block text-[9.5px] text-slate-500 font-medium truncate max-w-xs leading-tight">
                    {instituteProfile.subHeading}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Header Actions */}
          <div className="flex items-center space-x-2 sm:space-x-4">
            {resetBanner && (
              <span
                className={`hidden md:inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold border ${
                  resetBanner.type === "success"
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : "bg-red-50 text-red-700 border-red-200"
                }`}
              >
                {resetBanner.text}
              </span>
            )}
            <div className="flex items-center space-x-1 sm:space-x-3">
              {/* Unmapped Consultants Notification Bell */}
              <div className="relative" ref={notifyWrapperRef}>
                <button
                  type="button"
                  onClick={() => {
                    if (!isNotifyOpen) void loadUnmappedConsultants();
                    setIsNotifyOpen((v) => !v);
                  }}
                  title={
                    unmappedConsultants.length > 0
                      ? `${unmappedConsultants.length} unmapped consultant name(s) found`
                      : "All consultant names are mapped"
                  }
                  aria-label="Unmapped consultant notifications"
                  className={`relative flex items-center space-x-1.5 text-[11px] font-bold transition-colors px-2 py-1 rounded border ${
                    unmappedConsultants.length > 0
                      ? "bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-300"
                      : "bg-white hover:bg-slate-100 text-slate-500 border-slate-200"
                  }`}
                >
                  <Bell
                    className={`h-3.5 w-3.5 shrink-0 ${
                      unmappedConsultants.length > 0 ? "text-amber-600" : "text-slate-400"
                    }`}
                  />
                  {unmappedConsultants.length > 0 && (
                    <>
                      <span className="hidden sm:inline">Unmapped</span>
                      <span className="px-1.5 py-0.2 rounded-full bg-rose-600 text-white text-[9px] font-black leading-tight animate-pulse">
                        {unmappedConsultants.length}
                      </span>
                    </>
                  )}
                </button>

                {isNotifyOpen && (
                  <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white text-black rounded-xl border border-slate-200 shadow-2xl z-50 overflow-hidden">
                    <div className="px-3.5 py-2.5 bg-slate-900 text-white flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <AlertTriangle
                          className={`h-4 w-4 shrink-0 ${
                            unmappedConsultants.length > 0 ? "text-amber-400" : "text-emerald-400"
                          }`}
                        />
                        <span className="text-xs font-bold">
                          Unmapped Consultants ({unmappedConsultants.length})
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsNotifyOpen(false)}
                        className="text-slate-300 hover:text-white"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                      {unmappedConsultants.length === 0 ? (
                        <div className="p-5 text-center text-xs text-slate-600">
                          <CheckCircle2 className="h-7 w-7 text-emerald-500 mx-auto mb-1.5" />
                          <p className="font-bold text-black">All consultant names are mapped</p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            Every consultation name in your data is assigned to a department.
                          </p>
                        </div>
                      ) : (
                        unmappedConsultants.map((item) => (
                          <div key={item.id} className="p-3 hover:bg-slate-50 space-y-1.5">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <Stethoscope className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                                <span className="text-xs font-bold text-black truncate">
                                  {item.doctorName}
                                </span>
                              </div>
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold shrink-0">
                                {item.recordCount} {item.recordCount === 1 ? "row" : "rows"}
                              </span>
                            </div>

                            {(item.sampleDate || item.sampleService || item.samplePatient) && (
                              <div className="text-[10px] text-slate-600 truncate">
                                {[item.sampleDate, item.samplePatient, item.sampleService]
                                  .filter(Boolean)
                                  .join(" • ")}
                              </div>
                            )}

                            <select
                              value=""
                              disabled={assigningId === item.id}
                              onChange={(e) => handleQuickMapConsultant(item.id, e.target.value)}
                              className="w-full bg-white text-black border border-slate-300 rounded-md px-2 py-1 text-[11px] font-semibold outline-none focus:border-emerald-500"
                            >
                              <option value="" className="bg-white text-black">
                                {assigningId === item.id ? "Saving..." : "— Quick Assign Department —"}
                              </option>
                              {availableDepartments.map((d) => (
                                <option key={d.id} value={d.id} className="bg-white text-black">
                                  {d.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        ))
                      )}
                    </div>

                    <div className="px-3.5 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
                      <span className="text-[10px] text-slate-500 font-medium">
                        {unmappedConsultants.length > 0
                          ? "Map here or open Departments"
                          : "Up to date"}
                      </span>
                      <Link
                        href="/metrics/departments?status=unmapped"
                        onClick={() => {
                          setIsNotifyOpen(false);
                          window.dispatchEvent(new Event("open-unmapped-departments"));
                        }}
                        className="text-[11px] font-bold text-emerald-700 hover:text-emerald-800 hover:underline"
                      >
                        Open Departments →
                      </Link>
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={handleResetAllData}
                disabled={isResettingAll}
                title="Remove all data in Patient Count, Specimen Count, and Test Count"
                className="flex items-center space-x-1.5 text-[11px] font-bold text-red-600 hover:text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 transition-colors px-2.5 py-1 rounded disabled:opacity-50"
              >
                <RotateCcw className={`h-3.5 w-3.5 shrink-0 ${isResettingAll ? "animate-spin" : ""}`} />
                <span>{isResettingAll ? "Resetting..." : "Reset All"}</span>
              </button>
              <Link
                href="/portal"
                className="flex items-center space-x-1.5 text-[11px] font-bold text-slate-500 hover:text-emerald-600 transition-colors px-2 py-1 rounded hover:bg-emerald-50"
              >
                <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">Portal</span>
              </Link>
              <button 
                onClick={() => signOut({ callbackUrl: '/login' })}
                className="flex items-center space-x-1.5 text-[11px] font-bold text-slate-500 hover:text-red-600 transition-colors px-2 py-1 rounded hover:bg-red-50"
              >
                <LogOut className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            </div>

            <div className="flex items-center space-x-3 border-l border-slate-200 pl-2 sm:pl-4">
              <div className="text-right hidden md:block">
                <div className="text-[10px] font-bold text-slate-800 leading-tight">Admin User</div>
                <div className="text-[9px] font-medium text-emerald-600">Metrics Analyst</div>
              </div>
              <div className="h-8 w-8 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-700 font-bold border border-emerald-200 shrink-0">
                M
              </div>
            </div>
          </div>
        </header>

        {/* Active Metrics Page */}
        <main key={resetKey} className="flex-1 overflow-auto bg-slate-100 print:overflow-visible print:bg-white relative flex flex-col">
          {children}
        </main>
      </div>
    </div>
  );
}
