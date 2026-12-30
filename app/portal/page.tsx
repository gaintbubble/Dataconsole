"use client";

import React from "react";
import Link from "next/link";
import { signOut } from "next-auth/react";
import {
  Database,
  CalendarDays,
  Activity,
  LogOut,
  BarChart3,
  ShieldCheck,
  ArrowUpRight,
} from "lucide-react";

const PORTAL_MODULES = [
  {
    name: "Data Console",
    href: "/database",
    description:
      "Manage patient database records, process laboratory mappings, and print consolidated reports.",
    icon: Database,
    tags: ["Records", "Mappings"],
    cardHover: "hover:border-teal-500/70 hover:shadow-teal-500/10",
    glow: "from-teal-500/15 via-transparent to-transparent",
    iconWrap:
      "bg-teal-500/10 border-teal-500/25 text-teal-400 group-hover:bg-teal-500/15 group-hover:border-teal-400/50",
    tagClass: "bg-teal-500/10 text-teal-300 border-teal-500/20",
    arrowClass: "group-hover:text-teal-400",
  },
  {
    name: "Roster",
    href: "/roster",
    description:
      "Manage employee schedules, shift timings, department assignments, and public holidays.",
    icon: CalendarDays,
    tags: ["Schedules", "Shifts"],
    cardHover: "hover:border-blue-500/70 hover:shadow-blue-500/10",
    glow: "from-blue-500/15 via-transparent to-transparent",
    iconWrap:
      "bg-blue-500/10 border-blue-500/25 text-blue-400 group-hover:bg-blue-500/15 group-hover:border-blue-400/50",
    tagClass: "bg-blue-500/10 text-blue-300 border-blue-500/20",
    arrowClass: "group-hover:text-blue-400",
  },
  {
    name: "Metrics",
    href: "/metrics",
    description:
      "Monitor clinical throughput, turnaround times (TAT), department KPIs, and operational analytics.",
    icon: BarChart3,
    tags: ["Patient Count", "Service Groups"],
    cardHover: "hover:border-emerald-500/70 hover:shadow-emerald-500/10",
    glow: "from-emerald-500/15 via-transparent to-transparent",
    iconWrap:
      "bg-emerald-500/10 border-emerald-500/25 text-emerald-400 group-hover:bg-emerald-500/15 group-hover:border-emerald-400/50",
    tagClass: "bg-emerald-500/10 text-emerald-300 border-emerald-500/20",
    arrowClass: "group-hover:text-emerald-400",
  },
  {
    name: "Quality Control",
    href: "/quality-control",
    description:
      "Daily Internal QC runs, Levey-Jennings charts, Westgard multi-rule alerts, and CAPA sign-offs.",
    icon: ShieldCheck,
    tags: ["IQC & L-J", "Westgard"],
    cardHover: "hover:border-violet-500/70 hover:shadow-violet-500/10",
    glow: "from-violet-500/15 via-transparent to-transparent",
    iconWrap:
      "bg-violet-500/10 border-violet-500/25 text-violet-400 group-hover:bg-violet-500/15 group-hover:border-violet-400/50",
    tagClass: "bg-violet-500/10 text-violet-300 border-violet-500/20",
    arrowClass: "group-hover:text-violet-400",
  },
];

export default function PortalPage() {
  return (
    <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-6 relative overflow-hidden">
      {/* Subtle Grid & Ambient Glow */}
      <div className="absolute inset-0 bg-[linear-gradient(to_right,#80808010_1px,transparent_1px),linear-gradient(to_bottom,#80808010_1px,transparent_1px)] bg-[size:28px_28px]" />
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 h-72 w-[38rem] rounded-full bg-teal-500/10 blur-3xl pointer-events-none" />

      <div className="relative z-10 w-full max-w-5xl">
        {/* Compact Brand Header */}
        <div className="text-center mb-9">
          <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-teal-500/20 to-slate-900 border border-teal-500/30 shadow-md shadow-teal-950/50 inline-flex items-center justify-center mb-3">
            <Activity className="h-5 w-5 text-teal-400" />
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">MedParser OS</h1>
          <p className="text-slate-400 mt-1 text-xs font-medium">
            Select a module workspace to continue
          </p>
        </div>

        {/* Sleek Module Launcher Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {PORTAL_MODULES.map((mod) => {
            const Icon = mod.icon;
            return (
              <Link
                key={mod.href}
                href={mod.href}
                className={`group relative overflow-hidden bg-slate-900/75 backdrop-blur-sm border border-slate-800 rounded-xl p-5 flex flex-col text-left transition-all duration-200 hover:-translate-y-0.5 hover:bg-slate-900 shadow-lg ${mod.cardHover}`}
              >
                <div
                  className={`absolute inset-x-0 top-0 h-20 bg-gradient-to-b ${mod.glow} opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none`}
                />

                <div className="relative flex items-start justify-between mb-4">
                  <div
                    className={`h-10 w-10 rounded-lg border flex items-center justify-center transition-all duration-200 ${mod.iconWrap}`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <ArrowUpRight
                    className={`h-4 w-4 text-slate-600 transition-all duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 ${mod.arrowClass}`}
                  />
                </div>

                <h2 className="relative text-base font-semibold text-slate-100 mb-1.5 tracking-tight">
                  {mod.name}
                </h2>
                <p className="relative text-xs text-slate-400 leading-relaxed">
                  {mod.description}
                </p>

                <div className="relative mt-auto pt-4 flex flex-wrap gap-1.5">
                  {mod.tags.map((tag) => (
                    <span
                      key={tag}
                      className={`text-[10px] font-medium px-2 py-0.5 rounded-md border ${mod.tagClass}`}
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </Link>
            );
          })}
        </div>

        {/* Secure Logout Footer */}
        <div className="mt-10 text-center">
          <button
            onClick={() => signOut({ callbackUrl: "/login" })}
            className="text-xs font-medium text-slate-500 hover:text-red-400 hover:bg-red-500/10 border border-transparent hover:border-red-500/20 px-3 py-1.5 rounded-lg transition-colors inline-flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Secure Logout</span>
          </button>
        </div>
      </div>
    </div>
  );
}
