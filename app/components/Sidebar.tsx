"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Database,
  Printer,
  Layers,
  BookOpen,
  Activity,
  Menu,
  UserCheck,
  TestTube2,
  BarChart3,
  SlidersHorizontal,
  Table,
  ChevronDown,
  FlaskConical,
} from "lucide-react";

export default function Sidebar({
  isMobileOpen,
  setIsMobileOpen,
}: {
  isMobileOpen?: boolean;
  setIsMobileOpen?: (open: boolean) => void;
}) {
  const pathname = usePathname();
  const [isCollapsed, setIsCollapsed] = useState(false);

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

  const navItems = [
    { name: "Database", href: "/database", icon: Database },
    { name: "Result Bank", href: "/result-bank", icon: Layers },
    { name: "Print Box", href: "/print-box", icon: Printer },
    { name: "Dictionary Rules", href: "/short-names", icon: BookOpen },
    { name: "Test List", href: "/test-list", icon: FlaskConical },
    { name: "Specimens", href: "/specimens", icon: TestTube2 },
    { name: "Service Groups", href: "/metrics/service-groups", icon: Layers },
    { name: "Metrics Hub", href: "/metrics", icon: BarChart3 },
  ];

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

  return (
    <>
      {/* MOBILE OVERLAY */}
      {isMobileOpen && setIsMobileOpen && (
        <div
          className="fixed inset-0 bg-slate-900/50 z-40 md:hidden print:hidden"
          onClick={() => setIsMobileOpen(false)}
        />
      )}

      <div
        data-sidebar="true"
        className={`fixed inset-y-0 left-0 z-50 transform transition-transform duration-300 md:relative md:translate-x-0 ${
          isMobileOpen ? "translate-x-0" : "-translate-x-full"
        } ${isCollapsed ? "md:w-14" : "md:w-[152px]"} w-44 bg-slate-900 text-slate-300 flex flex-col h-full shadow-lg shrink-0 print:hidden ${
          isCollapsed && !isMobileOpen ? "overflow-hidden md:overflow-visible" : "overflow-hidden"
        }`}
      >
        {/* Brand Header */}
        <div
          className={`px-2.5 py-2.5 border-b border-slate-700/50 flex items-center bg-slate-950 ${
            isCollapsed ? "md:justify-center md:flex-col md:gap-1.5" : "gap-2"
          } ${!isCollapsed || isMobileOpen ? "gap-2" : ""}`}
        >
          <button
            onClick={() => {
              if (window.innerWidth >= 768) {
                setIsCollapsed(!isCollapsed);
              } else if (setIsMobileOpen) {
                setIsMobileOpen(false);
              }
            }}
            className="text-slate-400 hover:text-white transition-colors"
          >
            <Menu className="h-4 w-4 shrink-0" />
          </button>
          {(!isCollapsed || isMobileOpen) && (
            <div className="flex items-center gap-1.5 overflow-hidden">
              <Activity className="h-3.5 w-3.5 text-teal-500 shrink-0" />
              <span className="font-bold text-slate-100 tracking-wide text-[11px] truncate">
                MedParser OS
              </span>
            </div>
          )}
        </div>

        {/* Navigation Links */}
        <nav
          className={`flex-1 py-2 flex flex-col gap-1 px-1.5 overflow-y-auto no-scrollbar pb-3 ${
            isCollapsed && !isMobileOpen ? "md:overflow-visible" : "overflow-x-hidden"
          }`}
        >
          {/* Top Items: Database, Result Bank, Print Box, Dictionary Rules */}
          {navItems.slice(0, 4).map((item) => {
            const isActive = pathname === item.href;
            const Icon = item.icon;

            return (
              <Link
                key={item.name}
                href={item.href}
                onClick={() => {
                  if (setIsMobileOpen) setIsMobileOpen(false);
                }}
                title={isCollapsed && !isMobileOpen ? item.name : undefined}
                className={`flex items-center rounded-md font-medium transition-colors ${
                  isCollapsed && !isMobileOpen
                    ? "md:flex-col md:justify-center md:py-2 md:px-0.5 md:gap-0.5 md:text-center"
                    : "flex-row py-1.5 px-2 gap-2 text-[11px]"
                } ${
                  isActive
                    ? "bg-blue-600/20 text-blue-400 border border-blue-500/30"
                    : "hover:bg-slate-800 hover:text-slate-100 border border-transparent"
                }`}
              >
                <Icon
                  className={`${
                    isCollapsed && !isMobileOpen ? "md:h-4 md:w-4" : "h-3.5 w-3.5"
                  } shrink-0 ${isActive ? "text-blue-400" : "text-slate-400"}`}
                />
                <span
                  className={`${
                    isCollapsed && !isMobileOpen
                      ? "md:text-[8px] md:w-full md:line-clamp-2 md:leading-tight"
                      : "truncate font-semibold"
                  }`}
                >
                  {item.name}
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
                    ? "bg-blue-600/20 text-blue-400 border border-blue-500/30"
                    : "hover:bg-slate-800 hover:text-slate-100 border border-transparent text-slate-300"
                }`}
                title="Patient Count Module"
              >
                <UserCheck
                  className={`md:h-4 md:w-4 shrink-0 ${
                    isPatientCountActive ? "text-blue-400" : "text-slate-400"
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
                          if (setIsMobileOpen) setIsMobileOpen(false);
                        }}
                        className={`flex items-center gap-2 px-2 py-1.5 rounded-md transition-colors ${
                          isSubActive
                            ? "bg-blue-600/25 text-white font-bold border border-blue-500/40"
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
                    ? "bg-blue-600/20 text-blue-400 border border-blue-500/30"
                    : "hover:bg-slate-800 hover:text-slate-100 border border-transparent text-slate-300"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <UserCheck
                    className={`h-3.5 w-3.5 shrink-0 ${
                      isPatientCountActive ? "text-blue-400" : "text-slate-400"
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
                        onClick={() => {
                          if (setIsMobileOpen) setIsMobileOpen(false);
                        }}
                        className={`flex items-center gap-1.5 px-1.5 py-1 rounded-md text-[10px] transition-colors ${
                          isSubActive
                            ? "bg-blue-600/25 text-white font-bold border border-blue-500/40"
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
                    ? "bg-blue-600/20 text-blue-400 border border-blue-500/30"
                    : "hover:bg-slate-800 hover:text-slate-100 border border-transparent text-slate-300"
                }`}
                title="Test Count Module"
              >
                <FlaskConical
                  className={`md:h-4 md:w-4 shrink-0 ${
                    isTestCountActive ? "text-blue-400" : "text-slate-400"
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
                          if (setIsMobileOpen) setIsMobileOpen(false);
                        }}
                        className={`flex items-center gap-2 px-2 py-1.5 rounded-md transition-colors ${
                          isSubActive
                            ? "bg-blue-600/25 text-white font-bold border border-blue-500/40"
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
                    ? "bg-blue-600/20 text-blue-400 border border-blue-500/30"
                    : "hover:bg-slate-800 hover:text-slate-100 border border-transparent text-slate-300"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <FlaskConical
                    className={`h-3.5 w-3.5 shrink-0 ${
                      isTestCountActive ? "text-blue-400" : "text-slate-400"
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
                        onClick={() => {
                          if (setIsMobileOpen) setIsMobileOpen(false);
                        }}
                        className={`flex items-center gap-1.5 px-1.5 py-1 rounded-md text-[10px] transition-colors ${
                          isSubActive
                            ? "bg-blue-600/25 text-white font-bold border border-blue-500/40"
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
                    ? "bg-blue-600/20 text-blue-400 border border-blue-500/30"
                    : "hover:bg-slate-800 hover:text-slate-100 border border-transparent text-slate-300"
                }`}
                title="Specimen Count Module"
              >
                <TestTube2
                  className={`md:h-4 md:w-4 shrink-0 ${
                    isSpecimenCountActive ? "text-blue-400" : "text-slate-400"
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
                          if (setIsMobileOpen) setIsMobileOpen(false);
                        }}
                        className={`flex items-center gap-2 px-2 py-1.5 rounded-md transition-colors ${
                          isSubActive
                            ? "bg-blue-600/25 text-white font-bold border border-blue-500/40"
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
                    ? "bg-blue-600/20 text-blue-400 border border-blue-500/30"
                    : "hover:bg-slate-800 hover:text-slate-100 border border-transparent text-slate-300"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <TestTube2
                    className={`h-3.5 w-3.5 shrink-0 ${
                      isSpecimenCountActive ? "text-blue-400" : "text-slate-400"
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
                        onClick={() => {
                          if (setIsMobileOpen) setIsMobileOpen(false);
                        }}
                        className={`flex items-center gap-1.5 px-1.5 py-1 rounded-md text-[10px] transition-colors ${
                          isSubActive
                            ? "bg-blue-600/25 text-white font-bold border border-blue-500/40"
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

          {/* Remaining Items: Specimen Count, Service Groups, Metrics Hub */}
          {navItems.slice(4).map((item) => {
            const isActive = pathname === item.href;
            const Icon = item.icon;

            return (
              <Link
                key={item.name}
                href={item.href}
                onClick={() => {
                  if (setIsMobileOpen) setIsMobileOpen(false);
                }}
                title={isCollapsed && !isMobileOpen ? item.name : undefined}
                className={`flex items-center rounded-md font-medium transition-colors ${
                  isCollapsed && !isMobileOpen
                    ? "md:flex-col md:justify-center md:py-2 md:px-0.5 md:gap-0.5 md:text-center"
                    : "flex-row py-1.5 px-2 gap-2 text-[11px]"
                } ${
                  isActive
                    ? "bg-blue-600/20 text-blue-400 border border-blue-500/30"
                    : "hover:bg-slate-800 hover:text-slate-100 border border-transparent"
                }`}
              >
                <Icon
                  className={`${
                    isCollapsed && !isMobileOpen ? "md:h-4 md:w-4" : "h-3.5 w-3.5"
                  } shrink-0 ${isActive ? "text-blue-400" : "text-slate-400"}`}
                />
                <span
                  className={`${
                    isCollapsed && !isMobileOpen
                      ? "md:text-[8px] md:w-full md:line-clamp-2 md:leading-tight"
                      : "truncate font-semibold"
                  }`}
                >
                  {item.name}
                </span>
              </Link>
            );
          })}
        </nav>
      </div>
    </>
  );
}
