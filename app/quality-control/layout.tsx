"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import {
  ShieldCheck,
  LayoutDashboard,
  ClipboardPlus,
  LineChart,
  AlertTriangle,
  SlidersHorizontal,
  ArrowLeft,
  LogOut,
  Menu,
  Landmark,
  FileCode2,
  Upload,
  FileSpreadsheet,
  ChevronDown,
  Cpu,
  FlaskConical,
  Layers,
  Table2,
} from "lucide-react";
import { DEFAULT_INSTITUTE_PROFILE, type InstituteProfile } from "@/app/metrics/instituteProfile";
import type { QcInstrument } from "./qcTypes";

export default function QualityControlLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [unreviewedAlerts, setUnreviewedAlerts] = useState(0);
  const [instruments, setInstruments] = useState<QcInstrument[]>([]);
  const [instituteProfile, setInstituteProfile] = useState<InstituteProfile>({
    ...DEFAULT_INSTITUTE_PROFILE,
  });

  const loadHeaderMeta = useCallback(async () => {
    try {
      const [qcRes, profRes] = await Promise.all([
        fetch("/api/quality-control", { cache: "no-store" }),
        fetch("/api/metrics/profile", { cache: "no-store" }),
      ]);
      if (qcRes.ok) {
        const qcJson = await qcRes.json();
        setUnreviewedAlerts(qcJson.summary?.unreviewedAlerts ?? 0);
        setInstruments(
          Array.isArray(qcJson.instruments)
            ? (qcJson.instruments as QcInstrument[]).filter((i) => i.enabled !== false)
            : []
        );
      }
      if (profRes.ok) {
        const profJson = await profRes.json();
        if (profJson.profile) {
          setInstituteProfile(profJson.profile as InstituteProfile);
        }
      }
    } catch {
      // ignore background header fetch failure
    }
  }, []);

  useEffect(() => {
    let ignore = false;
    const init = async () => {
      await Promise.resolve();
      if (!ignore) await loadHeaderMeta();
    };
    void init();

    const refresh = () => void loadHeaderMeta();
    window.addEventListener("qc-data-updated", refresh);
    window.addEventListener("institute-profile-updated", refresh);
    return () => {
      ignore = true;
      window.removeEventListener("qc-data-updated", refresh);
      window.removeEventListener("institute-profile-updated", refresh);
    };
  }, [loadHeaderMeta]);

  const qcNavItems = [
    { name: "QC Dashboard", href: "/quality-control", icon: LayoutDashboard },
    { name: "Daily QC Entry", href: "/quality-control/daily-entry", icon: ClipboardPlus },
    { name: "QC File Uploader", href: "/quality-control/file-uploader", icon: Upload },
    { name: "QC Editor", href: "/quality-control/qc-editor", icon: FileCode2 },
    { name: "Summary", href: "/quality-control/summary", icon: FileSpreadsheet },
    { name: "Levey-Jennings", href: "/quality-control/levey-jennings", icon: LineChart },
    {
      name: "Westgard Alerts",
      href: "/quality-control/alerts",
      icon: AlertTriangle,
      badge: unreviewedAlerts > 0 ? unreviewedAlerts : undefined,
    },
  ];

  const mastersSubmenu = [
    { name: "Parameters", href: "/quality-control/masters/parameters", icon: SlidersHorizontal },
    { name: "Instruments", href: "/quality-control/masters/instruments", icon: Cpu },
    { name: "Service Groups", href: "/quality-control/masters/service-groups", icon: Layers },
    { name: "QC Lots", href: "/quality-control/masters", icon: FlaskConical },
  ];

  const rawDataSubmenu = [
    { name: "All Machines", href: "/quality-control/raw-data", icon: Table2 },
    ...instruments.map((inst) => ({
      name: inst.name,
      href: `/quality-control/raw-data/${encodeURIComponent(inst.id)}`,
      icon: Cpu,
      title: `${inst.name}${inst.serialNo ? ` (SN: ${inst.serialNo})` : ` (${inst.code})`}`,
    })),
  ];

  const isRawDataActive =
    pathname === "/quality-control/raw-data" ||
    Boolean(pathname?.startsWith("/quality-control/raw-data/"));
  const [isRawDataManuallyToggled, setIsRawDataManuallyToggled] = useState<boolean | null>(null);
  const isRawDataOpen =
    isRawDataManuallyToggled !== null ? isRawDataManuallyToggled : isRawDataActive;
  const [isRawDataFlyoutOpen, setIsRawDataFlyoutOpen] = useState(false);
  const [rawDataFlyoutPos, setRawDataFlyoutPos] = useState<{ top: number; left: number; maxHeight: number }>({
    top: 8,
    left: 56,
    maxHeight: 288,
  });

  const isMastersActive =
    pathname === "/quality-control/masters" ||
    Boolean(pathname?.startsWith("/quality-control/masters/"));
  const [isMastersManuallyToggled, setIsMastersManuallyToggled] = useState<boolean | null>(null);
  const isMastersOpen =
    isMastersManuallyToggled !== null ? isMastersManuallyToggled : isMastersActive;
  const [isMastersFlyoutOpen, setIsMastersFlyoutOpen] = useState(false);
  const [mastersFlyoutPos, setMastersFlyoutPos] = useState<{ top: number; left: number; maxHeight: number }>({
    top: 8,
    left: 56,
    maxHeight: 288,
  });

  const computeFlyoutPos = (el: HTMLElement, itemCount: number) => {
    const rect = el.getBoundingClientRect();
    const vh = window.innerHeight;
    const maxHeight = Math.max(120, Math.min(320, vh - 16));
    const estHeight = Math.min(maxHeight, itemCount * 31 + 36);
    const top = Math.max(8, Math.min(rect.top, vh - estHeight - 8));
    return { top, left: rect.right, maxHeight };
  };

  const matchedRawDataSub = rawDataSubmenu.find((item) => item.href === pathname);
  const activeTitle =
    matchedRawDataSub
      ? `Raw Data · ${matchedRawDataSub.name}`
      : mastersSubmenu.find((item) => item.href === pathname)?.name
        ? `Masters · ${mastersSubmenu.find((item) => item.href === pathname)?.name}`
        : qcNavItems.find((item) => item.href === pathname)?.name || "Quality Control Portal";

  return (
    <div className="flex h-screen w-full overflow-hidden bg-slate-50 print:bg-white print:h-auto print:overflow-visible">
      {/* MOBILE OVERLAY */}
      {isMobileOpen && (
        <div
          className="fixed inset-0 bg-slate-900/50 z-40 md:hidden print:hidden"
          onClick={() => setIsMobileOpen(false)}
        />
      )}

      {/* SIDEBAR */}
      <aside
        data-sidebar="true"
        className={`
          fixed inset-y-0 left-0 z-50 transform transition-transform duration-300 md:relative md:translate-x-0
          ${isMobileOpen ? "translate-x-0" : "-translate-x-full"}
          ${isCollapsed ? "md:w-14" : "md:w-[152px]"}
          w-44 bg-slate-800 text-slate-300 flex flex-col h-full shadow-lg shrink-0 print:hidden overflow-hidden
        `}
      >
        <div
          className={`px-2.5 py-2.5 border-b border-slate-700 flex items-center bg-slate-900 ${
            isCollapsed ? "md:justify-center md:flex-col md:gap-1.5" : "gap-2"
          }`}
        >
          <button
            type="button"
            onClick={() => {
              if (window.innerWidth >= 768) {
                setIsCollapsed(!isCollapsed);
              } else {
                setIsMobileOpen(false);
              }
            }}
            className="text-slate-400 hover:text-white transition-colors"
            title="Toggle navigation"
          >
            <Menu className="h-4 w-4 shrink-0" />
          </button>
          {(!isCollapsed || isMobileOpen) && (
            <div className="flex items-center gap-1.5 overflow-hidden">
              <ShieldCheck className="h-3.5 w-3.5 text-violet-400 shrink-0" />
              <span className="font-bold text-slate-100 tracking-wide text-[11px] truncate">
                Quality Control
              </span>
            </div>
          )}
        </div>

        <nav
          onScroll={() => {
            if (isRawDataFlyoutOpen) setIsRawDataFlyoutOpen(false);
            if (isMastersFlyoutOpen) setIsMastersFlyoutOpen(false);
          }}
          className="flex-1 min-h-0 py-2 flex flex-col gap-1 px-1.5 overflow-y-auto overflow-x-hidden no-scrollbar pb-4"
        >
          {qcNavItems.map((item) => {
            const isActive = pathname === item.href;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setIsMobileOpen(false)}
                title={isCollapsed && !isMobileOpen ? item.name : undefined}
                className={`relative flex items-center rounded-md font-medium transition-colors ${
                  isCollapsed && !isMobileOpen
                    ? "md:flex-col md:justify-center md:py-2 md:px-0.5 md:gap-0.5 md:text-center"
                    : "flex-row py-1.5 px-2 justify-between text-[11px]"
                } ${
                  isActive
                    ? "bg-violet-600/25 text-violet-300 border border-violet-500/40"
                    : "hover:bg-slate-700 hover:text-slate-100 border border-transparent"
                }`}
              >
                <div
                  className={`flex items-center min-w-0 ${
                    isCollapsed && !isMobileOpen ? "flex-col gap-0.5" : "gap-2"
                  }`}
                >
                  <Icon
                    className={`${isCollapsed && !isMobileOpen ? "md:h-4 md:w-4" : "h-3.5 w-3.5"} shrink-0 ${
                      isActive ? "text-violet-300" : "text-slate-400"
                    }`}
                  />
                  <span
                    className={`${
                      isCollapsed && !isMobileOpen
                        ? "md:text-[8px] md:w-full md:line-clamp-2 md:leading-tight"
                        : "truncate"
                    }`}
                  >
                    {item.name}
                  </span>
                </div>
                {item.badge !== undefined && (!isCollapsed || isMobileOpen) && (
                  <span className="px-1 py-0 rounded-full bg-rose-600 text-white text-[8px] font-black shrink-0">
                    {item.badge}
                  </span>
                )}
                {item.badge !== undefined && isCollapsed && !isMobileOpen && (
                  <span className="absolute top-1 right-1.5 h-1.5 w-1.5 rounded-full bg-rose-500" />
                )}
              </Link>
            );
          })}

          {/* Raw Data Module — Auto-generated sub-page per machine (instrument) */}
          {isCollapsed && !isMobileOpen ? (
            <div
              onMouseEnter={(e) => {
                setRawDataFlyoutPos(computeFlyoutPos(e.currentTarget, rawDataSubmenu.length));
                setIsMastersFlyoutOpen(false);
                setIsRawDataFlyoutOpen(true);
              }}
              onMouseLeave={() => setIsRawDataFlyoutOpen(false)}
            >
              <button
                type="button"
                onClick={(e) => {
                  if (!isRawDataFlyoutOpen) {
                    setRawDataFlyoutPos(computeFlyoutPos(e.currentTarget, rawDataSubmenu.length));
                  }
                  setIsMastersFlyoutOpen(false);
                  setIsRawDataFlyoutOpen(!isRawDataFlyoutOpen);
                }}
                title="Raw Data (Per Machine)"
                className={`flex items-center rounded-md font-medium transition-colors md:flex-col md:justify-center md:py-2 md:px-0.5 md:gap-0.5 md:text-center w-full cursor-pointer ${
                  isRawDataActive
                    ? "bg-violet-600/25 text-violet-300 border border-violet-500/40"
                    : "hover:bg-slate-700 hover:text-slate-100 border border-transparent text-slate-300"
                }`}
              >
                <Table2
                  className={`md:h-4 md:w-4 shrink-0 ${
                    isRawDataActive ? "text-violet-300" : "text-slate-400"
                  }`}
                />
                <span className="md:text-[8px] md:w-full md:line-clamp-2 md:leading-tight">
                  Raw Data
                </span>
              </button>

              {isRawDataFlyoutOpen && (
                <div
                  style={{
                    position: "fixed",
                    top: `${rawDataFlyoutPos.top}px`,
                    left: `${rawDataFlyoutPos.left}px`,
                  }}
                  className="pl-2 z-[70]"
                >
                  <div
                    style={{ maxHeight: `${rawDataFlyoutPos.maxHeight}px` }}
                    className="w-48 bg-slate-900 border border-slate-700/80 rounded-lg shadow-2xl p-1.5 flex flex-col gap-1 text-[11px] overflow-y-auto thin-scrollbar"
                  >
                    <div className="px-2 py-0.5 text-[8.5px] font-extrabold uppercase tracking-wider text-slate-400 border-b border-slate-800 shrink-0">
                      Raw Data · Machines ({instruments.length})
                    </div>
                    {rawDataSubmenu.map((sub) => {
                      const SubIcon = sub.icon;
                      const isSubActive = pathname === sub.href;
                      return (
                        <Link
                          key={sub.href}
                          href={sub.href}
                          title={"title" in sub ? sub.title : sub.name}
                          onClick={() => {
                            setIsRawDataFlyoutOpen(false);
                            setIsMobileOpen(false);
                          }}
                          className={`flex items-center gap-2 px-2 py-1.5 rounded-md transition-colors shrink-0 ${
                            isSubActive
                              ? "bg-violet-600/30 text-white font-bold border border-violet-500/40"
                              : "text-slate-300 hover:bg-slate-800 hover:text-white"
                          }`}
                        >
                          <SubIcon className="h-3.5 w-3.5 text-emerald-300 shrink-0" />
                          <span className="truncate">{sub.name}</span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col">
              <button
                type="button"
                onClick={() => setIsRawDataManuallyToggled(!isRawDataOpen)}
                className={`flex items-center justify-between rounded-md font-medium transition-colors py-1.5 px-2 gap-2 text-[11px] w-full text-left cursor-pointer ${
                  isRawDataActive
                    ? "bg-violet-600/25 text-violet-300 border border-violet-500/40"
                    : "hover:bg-slate-700 hover:text-slate-100 border border-transparent text-slate-300"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Table2
                    className={`h-3.5 w-3.5 shrink-0 ${
                      isRawDataActive ? "text-violet-300" : "text-slate-400"
                    }`}
                  />
                  <span className="truncate">Raw Data</span>
                </div>
                <ChevronDown
                  className={`h-3 w-3 text-slate-400 transition-transform duration-200 shrink-0 ${
                    isRawDataOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {isRawDataOpen && (
                <div className="mt-1 ml-2 pl-2 border-l-2 border-slate-700/60 flex flex-col gap-0.5 py-0.5 bg-slate-900/60 rounded-r-md">
                  {rawDataSubmenu.map((sub) => {
                    const SubIcon = sub.icon;
                    const isSubActive = pathname === sub.href;
                    return (
                      <Link
                        key={sub.href}
                        href={sub.href}
                        title={"title" in sub ? sub.title : sub.name}
                        onClick={() => setIsMobileOpen(false)}
                        className={`flex items-center gap-1.5 px-1.5 py-1 rounded text-[10.5px] font-medium transition-colors ${
                          isSubActive
                            ? "bg-violet-600/30 text-white font-bold"
                            : "text-slate-300 hover:bg-slate-700/70 hover:text-white"
                        }`}
                      >
                        <SubIcon className="h-3 w-3 text-emerald-300 shrink-0" />
                        <span className="truncate">{sub.name}</span>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Masters Module with Sub-pages (Parameters, Instruments, QC Lots) */}
          {isCollapsed && !isMobileOpen ? (
            <div
              onMouseEnter={(e) => {
                setMastersFlyoutPos(computeFlyoutPos(e.currentTarget, mastersSubmenu.length));
                setIsRawDataFlyoutOpen(false);
                setIsMastersFlyoutOpen(true);
              }}
              onMouseLeave={() => setIsMastersFlyoutOpen(false)}
            >
              <button
                type="button"
                onClick={(e) => {
                  if (!isMastersFlyoutOpen) {
                    setMastersFlyoutPos(computeFlyoutPos(e.currentTarget, mastersSubmenu.length));
                  }
                  setIsRawDataFlyoutOpen(false);
                  setIsMastersFlyoutOpen(!isMastersFlyoutOpen);
                }}
                title="Masters (Parameters & Instruments)"
                className={`flex items-center rounded-md font-medium transition-colors md:flex-col md:justify-center md:py-2 md:px-0.5 md:gap-0.5 md:text-center w-full cursor-pointer ${
                  isMastersActive
                    ? "bg-violet-600/25 text-violet-300 border border-violet-500/40"
                    : "hover:bg-slate-700 hover:text-slate-100 border border-transparent text-slate-300"
                }`}
              >
                <SlidersHorizontal
                  className={`md:h-4 md:w-4 shrink-0 ${
                    isMastersActive ? "text-violet-300" : "text-slate-400"
                  }`}
                />
                <span className="md:text-[8px] md:w-full md:line-clamp-2 md:leading-tight">
                  Masters
                </span>
              </button>

              {isMastersFlyoutOpen && (
                <div
                  style={{
                    position: "fixed",
                    top: `${mastersFlyoutPos.top}px`,
                    left: `${mastersFlyoutPos.left}px`,
                  }}
                  className="pl-2 z-[70]"
                >
                  <div
                    style={{ maxHeight: `${mastersFlyoutPos.maxHeight}px` }}
                    className="w-40 bg-slate-900 border border-slate-700/80 rounded-lg shadow-2xl p-1.5 flex flex-col gap-1 text-[11px] overflow-y-auto thin-scrollbar"
                  >
                    <div className="px-2 py-0.5 text-[8.5px] font-extrabold uppercase tracking-wider text-slate-400 border-b border-slate-800 shrink-0">
                      Masters
                    </div>
                    {mastersSubmenu.map((sub) => {
                      const SubIcon = sub.icon;
                      const isSubActive = pathname === sub.href;
                      return (
                        <Link
                          key={sub.href}
                          href={sub.href}
                          onClick={() => {
                            setIsMastersFlyoutOpen(false);
                            setIsMobileOpen(false);
                          }}
                          className={`flex items-center gap-2 px-2 py-1.5 rounded-md transition-colors shrink-0 ${
                            isSubActive
                              ? "bg-violet-600/30 text-white font-bold border border-violet-500/40"
                              : "text-slate-300 hover:bg-slate-800 hover:text-white"
                          }`}
                        >
                          <SubIcon className="h-3.5 w-3.5 text-violet-300 shrink-0" />
                          <span className="truncate">{sub.name}</span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col">
              <button
                type="button"
                onClick={() => setIsMastersManuallyToggled(!isMastersOpen)}
                className={`flex items-center justify-between rounded-md font-medium transition-colors py-1.5 px-2 gap-2 text-[11px] w-full text-left cursor-pointer ${
                  isMastersActive
                    ? "bg-violet-600/25 text-violet-300 border border-violet-500/40"
                    : "hover:bg-slate-700 hover:text-slate-100 border border-transparent text-slate-300"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <SlidersHorizontal
                    className={`h-3.5 w-3.5 shrink-0 ${
                      isMastersActive ? "text-violet-300" : "text-slate-400"
                    }`}
                  />
                  <span className="truncate">Masters</span>
                </div>
                <ChevronDown
                  className={`h-3 w-3 text-slate-400 transition-transform duration-200 shrink-0 ${
                    isMastersOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {isMastersOpen && (
                <div className="mt-1 ml-2 pl-2 border-l-2 border-slate-700/60 flex flex-col gap-0.5 py-0.5 bg-slate-900/60 rounded-r-md">
                  {mastersSubmenu.map((sub) => {
                    const SubIcon = sub.icon;
                    const isSubActive = pathname === sub.href;
                    return (
                      <Link
                        key={sub.href}
                        href={sub.href}
                        onClick={() => setIsMobileOpen(false)}
                        className={`flex items-center gap-1.5 px-1.5 py-1 rounded text-[10.5px] font-medium transition-colors ${
                          isSubActive
                            ? "bg-violet-600/30 text-white font-bold"
                            : "text-slate-300 hover:bg-slate-700/70 hover:text-white"
                        }`}
                      >
                        <SubIcon className="h-3 w-3 text-violet-300 shrink-0" />
                        <span className="truncate">{sub.name}</span>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </nav>

        <div className="px-2 py-2 border-t border-slate-700/80 text-[9.5px] text-slate-400 hidden md:block">
          {!isCollapsed && (
            <div className="flex items-center gap-1.5 truncate" title={instituteProfile.instituteName}>
              <Landmark className="h-3 w-3 text-violet-400 shrink-0" />
              <span className="truncate font-semibold text-slate-300">
                {instituteProfile.instituteName}
              </span>
            </div>
          )}
        </div>
      </aside>

      {/* MAIN CONTENT */}
      <div className="flex flex-col flex-1 min-w-0 print:block">
        <header className="bg-white h-12 border-b border-slate-200 flex items-center justify-between px-2 sm:px-4 shadow-2xs shrink-0 print:hidden">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setIsMobileOpen(true)}
              className="md:hidden text-slate-500 hover:text-slate-800 transition-colors p-1 rounded hover:bg-slate-100"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="font-bold text-slate-800 text-xs sm:text-sm truncate">
              {activeTitle}
            </div>
            <span className="hidden lg:inline-flex items-center px-2 py-0.5 rounded bg-violet-50 text-violet-700 border border-violet-200 text-[10px] font-bold">
              IQC &amp; Westgard System
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <Link
              href="/quality-control/daily-entry"
              className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-bold shadow-2xs transition-colors"
            >
              <ClipboardPlus className="h-3.5 w-3.5" />
              <span>Log QC Run</span>
            </Link>

            <Link
              href="/portal"
              className="flex items-center space-x-1 text-[11px] font-bold text-slate-500 hover:text-violet-600 transition-colors px-2 py-1 rounded hover:bg-violet-50"
            >
              <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">Portal</span>
            </Link>

            <button
              type="button"
              onClick={() => signOut({ callbackUrl: "/login" })}
              className="flex items-center space-x-1 text-[11px] font-bold text-slate-500 hover:text-red-600 transition-colors px-2 py-1 rounded hover:bg-red-50"
            >
              <LogOut className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-auto bg-slate-100 print:overflow-visible print:bg-white flex flex-col">
          {children}
        </main>
      </div>
    </div>
  );
}
