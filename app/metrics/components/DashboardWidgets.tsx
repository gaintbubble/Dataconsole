"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Users,
  Receipt,
  FlaskConical,
  TestTube2,
  Building2,
  Layers,
  ArrowUpRight,
  Search,
  AlertTriangle,
  CheckCircle2,
  Stethoscope,
  CalendarDays,
  PieChart,
  Database,
  CalendarClock,
  ShieldCheck,
  Sparkles,
  ArrowUpDown,
  ChevronRight,
  ChevronDown,
} from "lucide-react";
import type {
  AllMetricsDashboardResponse,
  ComponentBreakdownMetric,
  DailyTrendPoint,
  DemographicBucket,
  DepartmentUnifiedMetric,
  DoctorMetric,
  ServiceGroupUnifiedMetric,
  SpecimenBreakdownMetric,
  SplitMetricCounts,
  TestBreakdownMetric,
} from "@/app/metrics/dashboardTypes";
import type { TestCountMode } from "@/app/metrics/test-components";

function getModeSplitCounts(
  item: { tests: SplitMetricCounts; components?: SplitMetricCounts },
  countMode: TestCountMode
): SplitMetricCounts {
  return countMode === "component" && item.components ? item.components : item.tests;
}

function pct(part: number, total: number): string {
  if (!total || total <= 0) return "0.0%";
  return `${((part / total) * 100).toFixed(1)}%`;
}

function pctNum(part: number, total: number): number {
  if (!total || total <= 0) return 0;
  return Math.min(100, Math.max(0, (part / total) * 100));
}

function formatAreaSplitText(counts: SplitMetricCounts, recordType: "all" | "rural" | "urban" | "total"): string {
  if (recordType === "rural") return `Rural Only: ${counts.rural.toLocaleString()}`;
  if (recordType === "urban") return `Urban Only: ${counts.urban.toLocaleString()}`;
  if (recordType === "total") return `Total (R+U): ${(counts.rural + counts.urban).toLocaleString()}`;
  return `Rural: ${counts.rural.toLocaleString()} · Urban: ${counts.urban.toLocaleString()}`;
}

export function HeadlineKpiStrip({
  data,
  recordType = "all",
  countMode = "test",
}: {
  data: AllMetricsDashboardResponse;
  recordType?: "all" | "rural" | "urban" | "total";
  countMode?: TestCountMode;
}) {
  const { summary } = data;
  const docMappedPct = pct(summary.mappedDoctors, summary.totalDoctors);
  const testMappedPct = pct(summary.mappedTestsToSpecimen, summary.totalTestListItems);
  const totalCompCounts = summary.totalComponents ?? summary.totalTests;
  const isComp = countMode === "component";
  const activeVolumeCounts = isComp ? totalCompCounts : summary.totalTests;

  const cards = [
    {
      title: "Unique Patients (UMR)",
      value: summary.uniquePatients.total.toLocaleString(),
      subtext: `OP: ${summary.uniquePatients.op.toLocaleString()} · IP: ${summary.uniquePatients.ip.toLocaleString()}`,
      splitText: formatAreaSplitText(summary.uniquePatients, recordType),
      ratioLabel: `SG Sum: ${summary.serviceGroupUmrsSum.total.toLocaleString()}`,
      href: "/metrics/patient-count/day-count",
      linkText: "Day Count",
      icon: Users,
      accent: "emerald",
      opRatio: pctNum(summary.uniquePatients.op, summary.uniquePatients.total),
    },
    {
      title: "Unique Bills",
      value: summary.uniqueBills.total.toLocaleString(),
      subtext: `OP: ${summary.uniqueBills.op.toLocaleString()} · IP: ${summary.uniqueBills.ip.toLocaleString()}`,
      splitText: formatAreaSplitText(summary.uniqueBills, recordType),
      ratioLabel: `SG Bills: ${summary.serviceGroupBillsSum.total.toLocaleString()}`,
      href: "/metrics/patient-count/masters",
      linkText: "Master Sheet",
      icon: Receipt,
      accent: "teal",
      opRatio: pctNum(summary.uniqueBills.op, summary.uniqueBills.total),
    },
    {
      title: isComp ? "Total Components" : "Total Tests",
      value: activeVolumeCounts.total.toLocaleString(),
      subtext: `OP: ${activeVolumeCounts.op.toLocaleString()} · IP: ${activeVolumeCounts.ip.toLocaleString()}`,
      splitText: formatAreaSplitText(activeVolumeCounts, recordType),
      ratioLabel: isComp
        ? `Tests: ${summary.totalTests.total.toLocaleString()} · ${summary.avgComponentsPerBill ?? summary.avgTestsPerBill}/bill`
        : `Comp: ${totalCompCounts.total.toLocaleString()} (${summary.avgComponentsPerTest ?? 1}/test)`,
      href: "/metrics/test-count/day-count",
      linkText: "Test Count",
      icon: FlaskConical,
      accent: "blue",
      opRatio: pctNum(activeVolumeCounts.op, activeVolumeCounts.total),
    },
    {
      title: "Total Specimens",
      value: summary.totalSpecimens.total.toLocaleString(),
      subtext: `OP: ${summary.totalSpecimens.op.toLocaleString()} · IP: ${summary.totalSpecimens.ip.toLocaleString()}`,
      splitText: formatAreaSplitText(summary.totalSpecimens, recordType),
      ratioLabel: `${summary.avgSpecimensPerBill}/bill · ${data.specimens.length} types`,
      href: "/metrics/specimen-count/day-count",
      linkText: "Specimen Count",
      icon: TestTube2,
      accent: "purple",
      opRatio: pctNum(summary.totalSpecimens.op, summary.totalSpecimens.total),
    },
    {
      title: "Groups & Depts",
      value: `${data.serviceGroups.length} / ${data.departments.length}`,
      subtext: `${summary.activeServiceGroupsCount} active groups (${summary.activeCollapseRulesCount} collapsed)`,
      splitText: `${summary.activeDepartmentsCount} enabled depts (${summary.totalConfiguredDepartments} total)`,
      ratioLabel: `${data.datasetMeta.availableDates.length} day(s)`,
      href: "/metrics/service-groups",
      linkText: "Groups",
      icon: Layers,
      accent: "indigo",
      opRatio: pctNum(summary.activeServiceGroupsCount, Math.max(1, summary.configuredServiceGroupsTotal)),
    },
    {
      title: "Mapping Health",
      value: docMappedPct,
      subtext: `Doctors: ${summary.mappedDoctors}/${summary.totalDoctors} mapped`,
      splitText: `Tests→Spec: ${summary.mappedTestsToSpecimen}/${summary.totalTestListItems} (${testMappedPct})`,
      ratioLabel:
        summary.unmappedDoctors > 0
          ? `${summary.unmappedDoctors} unmapped`
          : "All mapped",
      href: summary.unmappedDoctors > 0 ? "/metrics/departments?status=unmapped" : "/metrics/test-list",
      linkText: summary.unmappedDoctors > 0 ? "Resolve" : "Test List",
      icon: summary.unmappedDoctors > 0 ? AlertTriangle : ShieldCheck,
      accent: summary.unmappedDoctors > 0 ? "amber" : "emerald",
      opRatio: pctNum(summary.mappedDoctors, Math.max(1, summary.totalDoctors)),
    },
  ];

  const accentClasses: Record<string, { badge: string; bar: string; border: string }> = {
    emerald: {
      badge: "bg-emerald-50 text-emerald-600 border-emerald-200",
      bar: "bg-emerald-500",
      border: "hover:border-emerald-300",
    },
    teal: {
      badge: "bg-teal-50 text-teal-600 border-teal-200",
      bar: "bg-teal-500",
      border: "hover:border-teal-300",
    },
    blue: {
      badge: "bg-blue-50 text-blue-600 border-blue-200",
      bar: "bg-blue-500",
      border: "hover:border-blue-300",
    },
    purple: {
      badge: "bg-purple-50 text-purple-600 border-purple-200",
      bar: "bg-purple-500",
      border: "hover:border-purple-300",
    },
    indigo: {
      badge: "bg-indigo-50 text-indigo-600 border-indigo-200",
      bar: "bg-indigo-500",
      border: "hover:border-indigo-300",
    },
    amber: {
      badge: "bg-amber-50 text-amber-600 border-amber-200",
      bar: "bg-amber-500",
      border: "hover:border-amber-300",
    },
  };

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
      {cards.map((card) => {
        const Icon = card.icon;
        const style = accentClasses[card.accent] || accentClasses.emerald;
        return (
          <div
            key={card.title}
            className={`bg-white px-2.5 py-2 rounded-lg border border-slate-200 shadow-xs transition-all flex flex-col justify-between print:rounded-none print:shadow-none print:border-slate-300 ${style.border}`}
          >
            <div>
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[8.5px] font-extrabold uppercase tracking-wider text-slate-500 truncate">
                  {card.title}
                </span>
                <div className={`p-1 rounded-md border shrink-0 print:hidden ${style.badge}`}>
                  <Icon className="h-3 w-3" />
                </div>
              </div>
              <div className="mt-0.5 text-base sm:text-lg font-black text-slate-900 tracking-tight leading-tight tabular-nums">
                {card.value}
              </div>
              <p className="mt-0.5 text-[9.5px] font-semibold text-slate-600 truncate" title={card.subtext}>
                {card.subtext}
              </p>
              <p className="text-[8.5px] text-slate-500 truncate" title={card.splitText}>
                {card.splitText}
              </p>
            </div>

            <div className="mt-1.5 pt-1.5 border-t border-slate-100 space-y-1">
              <div className="w-full h-1 bg-slate-100 rounded-full overflow-hidden print:hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${style.bar}`}
                  style={{ width: `${card.opRatio}%` }}
                />
              </div>
              <div className="flex items-center justify-between gap-1 text-[8.5px]">
                <span className="text-slate-500 font-medium truncate" title={card.ratioLabel}>
                  {card.ratioLabel}
                </span>
                <Link
                  href={card.href}
                  className="font-bold text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-0.5 shrink-0 print:hidden"
                >
                  <span>{card.linkText}</span>
                  <ArrowUpRight className="h-2.5 w-2.5" />
                </Link>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

interface CrossMatrixSubRow {
  id: string;
  tag: string;
  tagClass: string;
  rowClass: string;
  borderClass: string;
  name: string;
  counts: SplitMetricCounts;
}

interface CrossMatrixRowItem {
  key: "patients" | "bills" | "specimens" | "tests" | "components";
  label: string;
  subtitle: string;
  counts: SplitMetricCounts;
  color: string;
  subRows?: CrossMatrixSubRow[];
}

interface CrossMatrixColumnDef {
  key: string;
  label: string;
  thClass: string;
  tdClass: string;
  getValue: (c: SplitMetricCounts) => number;
  visible: boolean;
}

function CrossMatrixMixCell({
  counts,
  mixMode,
  compact = false,
}: {
  counts: SplitMetricCounts;
  mixMode: "op_ip" | "rural_urban" | "none";
  compact?: boolean;
}) {
  if (mixMode === "none") return null;
  const firstPct =
    mixMode === "op_ip"
      ? pctNum(counts.op, counts.total)
      : pctNum(counts.rural, counts.total);
  const secondPct =
    mixMode === "op_ip"
      ? pctNum(counts.ip, counts.total)
      : pctNum(counts.urban, counts.total);

  return (
    <td className={compact ? "py-0.5 px-2.5" : "py-1 px-2.5"}>
      <div className="flex items-center gap-1.5">
        <div
          className={`flex-1 ${compact ? "h-1" : "h-1.5"} rounded-full overflow-hidden flex print:hidden ${
            mixMode === "op_ip" ? "bg-indigo-100" : "bg-emerald-100"
          }`}
        >
          <div
            className={`h-full ${mixMode === "op_ip" ? "bg-blue-500" : "bg-amber-500"}`}
            style={{ width: `${firstPct}%` }}
            title={
              mixMode === "op_ip"
                ? `OP: ${firstPct.toFixed(1)}%`
                : `Rural: ${firstPct.toFixed(1)}%`
            }
          />
          <div
            className={`h-full ${mixMode === "op_ip" ? "bg-indigo-600" : "bg-emerald-500"}`}
            style={{ width: `${secondPct}%` }}
            title={
              mixMode === "op_ip"
                ? `IP: ${secondPct.toFixed(1)}%`
                : `Urban: ${secondPct.toFixed(1)}%`
            }
          />
        </div>
        <span className="text-[8px] font-bold text-slate-500 tabular-nums whitespace-nowrap">
          {firstPct.toFixed(0)}/{secondPct.toFixed(0)}
        </span>
      </div>
    </td>
  );
}

interface DeptSplitMetricItem {
  name: string;
  patients: SplitMetricCounts;
  bills: SplitMetricCounts;
  specimens: SplitMetricCounts;
  tests: SplitMetricCounts;
  components?: SplitMetricCounts;
}

function buildCrossMatrixRows(
  patients: SplitMetricCounts,
  bills: SplitMetricCounts,
  specimens: SplitMetricCounts,
  tests: SplitMetricCounts,
  components?: SplitMetricCounts,
  deptItems: DeptSplitMetricItem[] = []
): CrossMatrixRowItem[] {
  const buildSubRows = (
    key: "patients" | "bills" | "specimens" | "tests" | "components"
  ): CrossMatrixSubRow[] =>
    deptItems.map((d) => ({
      id: `dept::${key}::${d.name}`,
      tag: "Dept",
      tagClass: "bg-teal-100 text-teal-800",
      rowClass: "bg-teal-50/30 hover:bg-teal-50/60",
      borderClass: "border-l-2 border-teal-500",
      name: d.name,
      counts: key === "components" ? (d.components ?? d.tests) : d[key],
    }));

  return [
    {
      key: "patients",
      label: "Unique Patients (UMR)",
      subtitle: "Deduplicated patient UMRs",
      counts: patients,
      color: "bg-emerald-500",
      subRows: buildSubRows("patients"),
    },
    {
      key: "bills",
      label: "Unique Bills",
      subtitle: "Deduplicated billing events",
      counts: bills,
      color: "bg-teal-500",
      subRows: buildSubRows("bills"),
    },
    {
      key: "specimens",
      label: "Total Specimens",
      subtitle: "SG × Bill × Specimen Type",
      counts: specimens,
      color: "bg-purple-500",
      subRows: buildSubRows("specimens"),
    },
    {
      key: "tests",
      label: "Total Tests",
      subtitle: "All diagnostic service items",
      counts: tests,
      color: "bg-blue-500",
      subRows: buildSubRows("tests"),
    },
    {
      key: "components",
      label: "Total Components",
      subtitle: "Lab parameters & panel components",
      counts: components ?? tests,
      color: "bg-indigo-500",
      subRows: buildSubRows("components"),
    },
  ];
}

function CrossMatrixTable({
  rows,
  columns,
  mixMode,
}: {
  rows: CrossMatrixRowItem[];
  columns: CrossMatrixColumnDef[];
  mixMode: "op_ip" | "rural_urban" | "none";
}) {
  const [collapsedKeys, setCollapsedKeys] = useState<Set<string>>(new Set());

  const toggleMetricCollapse = (key: string) => {
    setCollapsedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  return (
    <div className="overflow-x-auto max-h-[520px] overflow-y-auto print:max-h-none print:overflow-visible">
      <table className="w-full text-left border-collapse text-[9.5px]">
        <thead className="sticky top-0 z-10 print:static bg-slate-900 text-slate-100 uppercase tracking-wider text-[8px] font-bold">
          <tr className="border-b border-slate-800">
            <th className="py-1.5 px-2.5">Metric Dimension</th>
            {columns.map((col) => (
              <th key={col.key} className={`py-1.5 px-2.5 text-right ${col.thClass}`}>
                {col.label}
              </th>
            ))}
            {mixMode !== "none" && (
              <th className="py-1.5 px-2.5 w-28">
                {mixMode === "op_ip" ? "OP vs IP Mix" : "Rural vs Urban Mix"}
              </th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200/70">
          {rows.map((r) => {
            const hasSubRows = Boolean(r.subRows && r.subRows.length > 0);
            const isOpen = hasSubRows && !collapsedKeys.has(r.key);
            return (
              <React.Fragment key={r.key}>
                <tr
                  onClick={hasSubRows ? () => toggleMetricCollapse(r.key) : undefined}
                  className={`hover:bg-slate-50 transition-colors ${
                    hasSubRows ? "cursor-pointer bg-slate-50/40" : ""
                  }`}
                >
                  <td className="py-1 px-2.5">
                    <div className="flex items-center gap-1.5">
                      {hasSubRows &&
                        (isOpen ? (
                          <ChevronDown className="h-3 w-3 text-emerald-600 shrink-0 print:hidden" />
                        ) : (
                          <ChevronRight className="h-3 w-3 text-slate-400 shrink-0 print:hidden" />
                        ))}
                      <span className={`h-2 w-2 rounded-full shrink-0 print:hidden ${r.color}`} />
                      <span className="font-bold text-slate-900">{r.label}</span>
                      <span className="hidden md:inline print:hidden text-[8.5px] text-slate-400">
                        ({r.subtitle})
                      </span>
                    </div>
                  </td>
                  {columns.map((col) => (
                    <td key={col.key} className={`py-1 px-2.5 text-right tabular-nums ${col.tdClass}`}>
                      {col.getValue(r.counts).toLocaleString()}
                    </td>
                  ))}
                  <CrossMatrixMixCell counts={r.counts} mixMode={mixMode} />
                </tr>

                {isOpen &&
                  r.subRows!.map((sub) => (
                    <tr key={sub.id} className={`${sub.rowClass} text-[9px] transition-colors print:bg-white`}>
                      <td className={`py-0.5 px-2.5 pl-7 ${sub.borderClass} print:border-l print:border-slate-300 print:pl-5`}>
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`px-1 py-0.2 rounded text-[7px] font-black uppercase shrink-0 print:hidden ${sub.tagClass}`}
                          >
                            {sub.tag}
                          </span>
                          <span className="font-semibold text-slate-700 truncate">{sub.name}</span>
                        </div>
                      </td>
                      {columns.map((col) => (
                        <td
                          key={col.key}
                          className="py-0.5 px-2.5 text-right tabular-nums text-slate-700 font-medium"
                        >
                          {col.getValue(sub.counts).toLocaleString()}
                        </td>
                      ))}
                      <CrossMatrixMixCell counts={sub.counts} mixMode={mixMode} compact />
                    </tr>
                  ))}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function CrossMatrixSection({
  summary,
  serviceGroups = [],
  departments = [],
  patientType = "all",
  recordType = "all",
  serviceGroupViewMode = "summary",
  departmentViewMode = "summary",
}: {
  summary: AllMetricsDashboardResponse["summary"];
  serviceGroups?: ServiceGroupUnifiedMetric[];
  departments?: DepartmentUnifiedMetric[];
  patientType?: "all" | "op" | "ip";
  recordType?: "all" | "rural" | "urban" | "total";
  serviceGroupViewMode?: "summary" | "detailed";
  departmentViewMode?: "summary" | "detailed";
}) {
  const rows = buildCrossMatrixRows(
    summary.uniquePatients,
    summary.uniqueBills,
    summary.totalSpecimens,
    summary.totalTests,
    summary.totalComponents ?? summary.totalTests,
    departmentViewMode === "detailed" ? departments : []
  );

  const showOp = patientType === "all" || patientType === "op";
  const showIp = patientType === "all" || patientType === "ip";
  const isTotalArea = recordType === "total";
  const showRural = recordType === "all" || recordType === "rural";
  const showUrban = recordType === "all" || recordType === "urban";
  const bothCat = patientType === "all";
  const bothArea = recordType === "all";
  const showSummedAreaTotals = bothArea || isTotalArea;

  const allColumns: CrossMatrixColumnDef[] = [
    {
      key: "opRural",
      label: "OP Rural",
      thClass: !bothCat && !bothArea ? "bg-slate-950 text-white" : "",
      tdClass:
        !bothCat && !bothArea
          ? "font-black text-slate-900 bg-slate-50"
          : "font-medium text-slate-700",
      getValue: (c) => c.opRural,
      visible: showOp && showRural,
    },
    {
      key: "opUrban",
      label: "OP Urban",
      thClass: !bothCat && !bothArea ? "bg-slate-950 text-white" : "",
      tdClass:
        !bothCat && !bothArea
          ? "font-black text-slate-900 bg-slate-50"
          : "font-medium text-slate-700",
      getValue: (c) => c.opUrban,
      visible: showOp && showUrban,
    },
    {
      key: "opTotal",
      label: "OP Total",
      thClass: !bothCat
        ? "bg-slate-950 text-white"
        : "text-blue-300 bg-slate-950/60",
      tdClass: !bothCat
        ? "font-black text-slate-900 bg-slate-50"
        : "font-bold text-blue-700 bg-blue-50/40",
      getValue: (c) => c.opRural + c.opUrban,
      visible: showOp && showSummedAreaTotals,
    },
    {
      key: "ipRural",
      label: "IP Rural",
      thClass: !bothCat && !bothArea ? "bg-slate-950 text-white" : "",
      tdClass:
        !bothCat && !bothArea
          ? "font-black text-slate-900 bg-slate-50"
          : "font-medium text-slate-700",
      getValue: (c) => c.ipRural,
      visible: showIp && showRural,
    },
    {
      key: "ipUrban",
      label: "IP Urban",
      thClass: !bothCat && !bothArea ? "bg-slate-950 text-white" : "",
      tdClass:
        !bothCat && !bothArea
          ? "font-black text-slate-900 bg-slate-50"
          : "font-medium text-slate-700",
      getValue: (c) => c.ipUrban,
      visible: showIp && showUrban,
    },
    {
      key: "ipTotal",
      label: "IP Total",
      thClass: !bothCat
        ? "bg-slate-950 text-white"
        : "text-teal-300 bg-slate-950/60",
      tdClass: !bothCat
        ? "font-black text-slate-900 bg-slate-50"
        : "font-bold text-indigo-700 bg-indigo-50/40",
      getValue: (c) => c.ipRural + c.ipUrban,
      visible: showIp && showSummedAreaTotals,
    },
    {
      key: "ruralAll",
      label: bothArea ? "Rural All" : "Rural Total",
      thClass: !bothArea ? "bg-slate-950 text-white" : "text-amber-300",
      tdClass: !bothArea
        ? "font-black text-slate-900 bg-slate-50"
        : "font-semibold text-amber-700",
      getValue: (c) => c.rural,
      visible: bothCat && showRural,
    },
    {
      key: "urbanAll",
      label: bothArea ? "Urban All" : "Urban Total",
      thClass: !bothArea ? "bg-slate-950 text-white" : "text-emerald-300",
      tdClass: !bothArea
        ? "font-black text-slate-900 bg-slate-50"
        : "font-semibold text-emerald-700",
      getValue: (c) => c.urban,
      visible: bothCat && showUrban,
    },
    {
      key: "grandTotal",
      label: isTotalArea ? "Total (Rural + Urban)" : "Grand Total",
      thClass: "bg-slate-950 text-white",
      tdClass: "font-black text-slate-900 bg-slate-50",
      getValue: (c) => c.rural + c.urban,
      visible: bothCat && showSummedAreaTotals,
    },
  ];
  const columns = allColumns.filter((col) => col.visible);

  const mixMode: "op_ip" | "rural_urban" | "none" = bothCat
    ? "op_ip"
    : bothArea
    ? "rural_urban"
    : "none";

  const areaLabel =
    recordType === "rural"
      ? "Rural"
      : recordType === "urban"
      ? "Urban"
      : recordType === "total"
      ? "Total (Rural + Urban)"
      : "Rural & Urban";

  const titleText =
    bothCat && bothArea
      ? "OP / IP & Rural / Urban Cross-Metric Matrix"
      : isTotalArea
      ? bothCat
        ? "OP / IP Total Matrix (Rural + Urban)"
        : `${patientType.toUpperCase()} Total (Rural + Urban)`
      : !bothCat && bothArea
      ? `${patientType.toUpperCase()} — Rural / Urban Breakdown`
      : bothCat && !bothArea
      ? `${areaLabel} — OP / IP Breakdown`
      : `${patientType.toUpperCase()} ${areaLabel} Metrics`;

  const subtitleText =
    bothCat && bothArea
      ? "— Complete breakdown across patient category & area"
      : `— Showing ${!bothCat ? patientType.toUpperCase() : "OP & IP"} · ${areaLabel}`;

  const activeBadgeText = [
    !bothCat && patientType.toUpperCase(),
    !bothArea && (isTotalArea ? "Total (Rural+Urban)" : areaLabel),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="bg-white rounded-lg border border-slate-200 shadow-xs overflow-hidden print:rounded-none print:shadow-none print:border-slate-300 print:overflow-visible">
      <div className="px-2.5 py-1.5 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50/80 print:bg-slate-100">
        <div className="flex items-center gap-1.5">
          <PieChart className="h-3.5 w-3.5 text-emerald-600 shrink-0 print:hidden" />
          <h2 className="text-[10.5px] font-black text-slate-800 uppercase tracking-wide">
            {titleText}
          </h2>
          <span className="hidden sm:inline print:hidden text-[9px] text-slate-500 font-medium">
            {subtitleText}
          </span>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap print:hidden">
          {serviceGroupViewMode === "detailed" && (
            <span className="px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[8.5px] font-bold">
              SG Detailed · {serviceGroups.length}
            </span>
          )}
          {departmentViewMode === "detailed" && (
            <span className="px-1.5 py-0.2 rounded bg-teal-50 text-teal-700 border border-teal-200 text-[8.5px] font-bold">
              Dept Detailed · {departments.length}
            </span>
          )}
          {activeBadgeText && (
            <span className="px-1.5 py-0.2 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[8.5px] font-bold">
              {activeBadgeText}
            </span>
          )}
        </div>
      </div>

      <div className="print-no-break">
        {serviceGroupViewMode === "detailed" && serviceGroups.length > 0 && (
          <div className="px-2.5 py-1 bg-slate-100/80 border-b border-slate-200 text-[8.5px] font-extrabold uppercase tracking-wider text-slate-700">
            Overall Total (All Groups &amp; Departments Combined)
          </div>
        )}

        <CrossMatrixTable rows={rows} columns={columns} mixMode={mixMode} />
      </div>

      {serviceGroupViewMode === "detailed" && serviceGroups.length > 0 && (
        <div className="border-t-2 border-slate-200 bg-slate-50/70 p-2 space-y-2 print:bg-white print:p-0 print:pt-2 print:border-t print:border-slate-300">
          <div className="flex items-center justify-between px-0.5 print-no-break">
            <span className="text-[9px] font-black uppercase tracking-wider text-slate-700">
              Individual Service Group Totals ({serviceGroups.length})
            </span>
          </div>
          {serviceGroups.map((sg) => (
            <div
              key={sg.name}
              className="print-no-break bg-white rounded-md border border-slate-200 shadow-2xs overflow-hidden print:rounded-none print:shadow-none print:border-slate-300 print:overflow-visible"
            >
              <div className="px-2.5 py-1 bg-emerald-50/70 border-b border-slate-200 flex items-center justify-between gap-2 print:bg-slate-100">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="h-2 w-2 rounded-full bg-emerald-600 shrink-0 print:hidden" />
                  <span className="text-[10px] font-black text-slate-900 truncate">
                    {sg.name}
                  </span>
                  {sg.isCollapsed && (
                    <span className="text-[8px] font-semibold text-indigo-700 truncate">
                      ({sg.sourceGroups.join(" + ")})
                    </span>
                  )}
                </div>
                <span className="text-[8.5px] font-semibold text-slate-500 whitespace-nowrap shrink-0">
                  {sg.departmentCount} depts · {sg.testTypesCount} test types
                </span>
              </div>
              <CrossMatrixTable
                rows={buildCrossMatrixRows(
                  sg.patients,
                  sg.bills,
                  sg.specimens,
                  sg.tests,
                  sg.components ?? sg.tests,
                  departmentViewMode === "detailed" ? sg.departments : []
                )}
                columns={columns}
                mixMode={mixMode}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function formatAreaTestColumnHeader(
  recordType: "all" | "rural" | "urban" | "total",
  countMode: TestCountMode = "test"
): string {
  const unit = countMode === "component" ? "Comp" : "Tests";
  if (recordType === "rural") return `Rural ${unit}`;
  if (recordType === "urban") return `Urban ${unit}`;
  if (recordType === "total") return `Total (R+U) ${unit}`;
  return `Rural / Urban ${unit}`;
}

function formatAreaTestCell(
  rural: number,
  urban: number,
  recordType: "all" | "rural" | "urban" | "total"
): string {
  if (recordType === "rural") return rural.toLocaleString();
  if (recordType === "urban") return urban.toLocaleString();
  if (recordType === "total") return (rural + urban).toLocaleString();
  return `${rural.toLocaleString()} / ${urban.toLocaleString()}`;
}

export function DailyTrendAndDemographics({
  dailyTrend,
  demographics,
  summary,
  recordType = "all",
  countMode = "test",
}: {
  dailyTrend: DailyTrendPoint[];
  demographics: AllMetricsDashboardResponse["demographics"];
  summary: AllMetricsDashboardResponse["summary"];
  recordType?: "all" | "rural" | "urban" | "total";
  countMode?: TestCountMode;
}) {
  const isComp = countMode === "component";
  const maxTests = useMemo(
    () => Math.max(1, ...dailyTrend.map((d) => (isComp ? d.components ?? d.tests : d.tests))),
    [dailyTrend, isComp]
  );

  const totalDemoPatients = useMemo(
    () => demographics.gender.reduce((acc, g) => acc + g.patients, 0),
    [demographics.gender]
  );

  const hasFinancials = summary.totalAmount > 0 || summary.totalNetAmount > 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-2">
      {/* Daily Volume & Velocity (2 cols) */}
      <div className="lg:col-span-2 bg-white rounded-lg border border-slate-200 shadow-xs flex flex-col overflow-hidden print:rounded-none print:shadow-none print:border-slate-300 print:overflow-visible">
        <div className="px-2.5 py-1.5 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50/80 print:bg-slate-100">
          <div className="flex items-center gap-1.5">
            <CalendarDays className="h-3.5 w-3.5 text-emerald-600 shrink-0 print:hidden" />
            <h2 className="text-[10.5px] font-black text-slate-800 uppercase tracking-wide">
              Daily Volume Trend ({dailyTrend.length} {dailyTrend.length === 1 ? "Day" : "Days"})
            </h2>
          </div>
          <div className="flex items-center gap-2.5 text-[8.5px] font-bold text-slate-600 print:hidden">
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-xs bg-emerald-500 inline-block" /> Patients
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-xs bg-purple-500 inline-block" /> Specimens
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-xs bg-blue-500 inline-block" /> {isComp ? "Components" : "Tests"}
            </span>
          </div>
        </div>

        {dailyTrend.length === 0 ? (
          <div className="p-6 text-center text-[10px] text-slate-400">
            No dated records match the current filters.
          </div>
        ) : (
          <div className="p-2.5 space-y-2.5 flex-1 flex flex-col justify-between">
            {/* Visual Bars */}
            <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1 print:hidden">
              {dailyTrend.map((d) => {
                const metricVal = isComp ? d.components ?? d.tests : d.tests;
                const testW = pctNum(metricVal, maxTests);
                const specW = pctNum(d.specimens, maxTests);
                const patW = pctNum(d.patients, maxTests);
                return (
                  <div key={d.date} className="space-y-0.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[9.5px]">
                      <span className="font-bold text-slate-800">{d.displayDate}</span>
                      <div className="flex items-center gap-2.5 text-slate-600 font-bold tabular-nums">
                        <span className="text-emerald-700">Pts: {d.patients.toLocaleString()}</span>
                        <span className="text-teal-700">Bills: {d.bills.toLocaleString()}</span>
                        <span className="text-purple-700">Spec: {d.specimens.toLocaleString()}</span>
                        <span className="text-blue-700">Tests: {d.tests.toLocaleString()}</span>
                        <span className="text-indigo-700">
                          Comp: {(d.components ?? d.tests).toLocaleString()}
                        </span>
                      </div>
                    </div>
                    <div className="space-y-0.5">
                      <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-blue-500 rounded-full transition-all duration-500"
                          style={{ width: `${testW}%` }}
                          title={`${isComp ? "Components" : "Tests"}: ${metricVal.toLocaleString()}`}
                        />
                      </div>
                      <div className="w-full h-1 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-purple-500 rounded-full transition-all duration-500"
                          style={{ width: `${specW}%` }}
                          title={`Specimens: ${d.specimens.toLocaleString()}`}
                        />
                      </div>
                      <div className="w-full h-1 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-emerald-500 rounded-full transition-all duration-500"
                          style={{ width: `${patW}%` }}
                          title={`Patients (UMR): ${d.patients.toLocaleString()}`}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Compact Daily Table */}
            <div className="overflow-x-auto border border-slate-200 rounded-md max-h-40 overflow-y-auto print:max-h-none print:overflow-visible print:rounded-none">
              <table className="w-full text-left border-collapse text-[9.5px]">
                <thead className="sticky top-0 print:static bg-slate-900 text-slate-100 uppercase tracking-wider text-[8px] font-bold">
                  <tr>
                    <th className="py-1 px-2.5">Date</th>
                    <th className="py-1 px-2 text-right">Patients (OP/IP)</th>
                    <th className="py-1 px-2 text-right">Bills</th>
                    <th className="py-1 px-2 text-right">Specimens</th>
                    <th className="py-1 px-2 text-right">
                      {isComp ? "Components (OP/IP)" : "Tests (OP/IP)"}
                    </th>
                    <th className="py-1 px-2.5 text-right">{formatAreaTestColumnHeader(recordType, countMode)}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70">
                  {dailyTrend.map((d) => {
                    const totVal = isComp ? d.components ?? d.tests : d.tests;
                    const opVal = isComp ? d.opComponents ?? d.opTests : d.opTests;
                    const ipVal = isComp ? d.ipComponents ?? d.ipTests : d.ipTests;
                    const rurVal = isComp ? d.ruralComponents ?? d.ruralTests : d.ruralTests;
                    const urbVal = isComp ? d.urbanComponents ?? d.urbanTests : d.urbanTests;
                    return (
                      <tr key={d.date} className="hover:bg-slate-50">
                        <td className="py-1 px-2.5 font-bold text-slate-800 whitespace-nowrap">
                          {d.displayDate}
                        </td>
                        <td className="py-1 px-2 text-right tabular-nums">
                          <span className="font-bold text-emerald-700">{d.patients.toLocaleString()}</span>{" "}
                          <span className="text-[8.5px] text-slate-400">
                            ({d.opPatients}/{d.ipPatients})
                          </span>
                        </td>
                        <td className="py-1 px-2 text-right font-semibold text-teal-700 tabular-nums">
                          {d.bills.toLocaleString()}
                        </td>
                        <td className="py-1 px-2 text-right font-semibold text-purple-700 tabular-nums">
                          {d.specimens.toLocaleString()}
                        </td>
                        <td className="py-1 px-2 text-right tabular-nums">
                          <span className="font-bold text-blue-700">{totVal.toLocaleString()}</span>{" "}
                          <span className="text-[8.5px] text-slate-400">
                            ({opVal}/{ipVal})
                          </span>
                        </td>
                        <td className="py-1 px-2.5 text-right text-slate-600 tabular-nums">
                          {formatAreaTestCell(rurVal, urbVal, recordType)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Demographics & Billing Profile (1 col) */}
      <div className="bg-white rounded-lg border border-slate-200 shadow-xs flex flex-col overflow-hidden">
        <div className="px-2.5 py-1.5 border-b border-slate-200 bg-slate-50/80 flex items-center gap-1.5">
          <Users className="h-3.5 w-3.5 text-teal-600 shrink-0" />
          <h2 className="text-[10.5px] font-black text-slate-800 uppercase tracking-wide">
            Demographics &amp; Billing
          </h2>
        </div>

        <div className="p-2.5 space-y-2.5 flex-1">
          {/* Gender */}
          <div>
            <h3 className="text-[8.5px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
              Gender Distribution
            </h3>
            <div className="space-y-1.5">
              {demographics.gender.map((g: DemographicBucket) => {
                const share = pctNum(g.patients, totalDemoPatients);
                const barColor =
                  g.label === "Male"
                    ? "bg-blue-500"
                    : g.label === "Female"
                    ? "bg-pink-500"
                    : "bg-slate-400";
                return (
                  <div key={g.label} className="space-y-0.5">
                    <div className="flex justify-between text-[9.5px]">
                      <span className="font-bold text-slate-700">{g.label}</span>
                      <span className="text-slate-600 font-semibold tabular-nums">
                        {g.patients.toLocaleString()} ({share.toFixed(1)}%) ·{" "}
                        {(isComp ? g.components ?? g.tests : g.tests).toLocaleString()}{" "}
                        {isComp ? "comp" : "tests"}
                      </span>
                    </div>
                    <div className="w-full h-1 bg-slate-100 rounded-full overflow-hidden">
                      <div className={`h-full rounded-full ${barColor}`} style={{ width: `${share}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Age Groups */}
          <div className="pt-2 border-t border-slate-100">
            <h3 className="text-[8.5px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
              Age Brackets
            </h3>
            <div className="space-y-1">
              {demographics.ageGroups.map((a) => {
                const metricVal = isComp ? a.components ?? a.tests : a.tests;
                const totalDenom = isComp
                  ? (summary.totalComponents ?? summary.totalTests).total
                  : summary.totalTests.total;
                const share = pctNum(metricVal, totalDenom);
                return (
                  <div key={a.label} className="flex items-center justify-between gap-2 text-[9.5px]">
                    <span className="font-semibold text-slate-700 truncate w-28">{a.label}</span>
                    <div className="flex-1 h-1 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-teal-500 rounded-full"
                        style={{ width: `${share}%` }}
                      />
                    </div>
                    <span className="font-bold text-slate-700 tabular-nums w-16 text-right">
                      {a.patients.toLocaleString()}{" "}
                      <span className="text-slate-400 font-normal">({share.toFixed(0)}%)</span>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Financial / Billing Summary */}
          <div className="pt-2 border-t border-slate-100">
            <h3 className="text-[8.5px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
              Billing Summary
            </h3>
            {hasFinancials ? (
              <div className="grid grid-cols-3 gap-1.5 text-center">
                <div className="p-1.5 rounded-md bg-slate-50 border border-slate-200">
                  <div className="text-[8.5px] text-slate-500 font-semibold">Gross</div>
                  <div className="text-[10px] font-extrabold text-slate-800">
                    ₹{summary.totalAmount.toLocaleString()}
                  </div>
                </div>
                <div className="p-1.5 rounded-md bg-amber-50 border border-amber-200">
                  <div className="text-[8.5px] text-amber-700 font-semibold">Concession</div>
                  <div className="text-[10px] font-extrabold text-amber-800">
                    ₹{summary.totalConcession.toLocaleString()}
                  </div>
                </div>
                <div className="p-1.5 rounded-md bg-emerald-50 border border-emerald-200">
                  <div className="text-[8.5px] text-emerald-700 font-semibold">Net</div>
                  <div className="text-[10px] font-extrabold text-emerald-800">
                    ₹{summary.totalNetAmount.toLocaleString()}
                  </div>
                </div>
              </div>
            ) : (
              <div className="px-2 py-1.5 rounded-md bg-slate-50 border border-slate-200 text-[9.5px] text-slate-600 flex items-center justify-between">
                <span>Zero-billed / Institutional records</span>
                <span className="font-bold text-slate-800">
                  {summary.uniqueBills.total.toLocaleString()} bills
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

type SgSortKey = "name" | "patients" | "bills" | "specimens" | "tests";

function formatOpIpSub(counts: SplitMetricCounts, patientType: "all" | "op" | "ip"): string {
  if (patientType !== "all") return "";
  return `(${counts.op.toLocaleString()}/${counts.ip.toLocaleString()})`;
}

export function ServiceGroupsUnifiedTable({
  serviceGroups,
  summary,
  patientType = "all",
  recordType = "all",
  countMode = "test",
  viewMode: propViewMode,
  departmentViewMode = "summary",
  onViewModeChange,
}: {
  serviceGroups: ServiceGroupUnifiedMetric[];
  summary: AllMetricsDashboardResponse["summary"];
  patientType?: "all" | "op" | "ip";
  recordType?: "all" | "rural" | "urban" | "total";
  countMode?: TestCountMode;
  viewMode?: "summary" | "detailed";
  departmentViewMode?: "summary" | "detailed";
  onViewModeChange?: (mode: "summary" | "detailed") => void;
}) {
  const [localViewMode, setLocalViewMode] = useState<"summary" | "detailed">(propViewMode || "summary");
  const [prevPropViewMode, setPrevPropViewMode] = useState(propViewMode);
  const [prevDeptViewMode, setPrevDeptViewMode] = useState(departmentViewMode);
  const [selectedSingleGroup, setSelectedSingleGroup] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState<SgSortKey>("tests");
  const [sortAsc, setSortAsc] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());

  if (propViewMode !== prevPropViewMode) {
    setPrevPropViewMode(propViewMode);
    if (propViewMode) {
      setLocalViewMode(propViewMode);
      setExpandedGroups(
        propViewMode === "detailed" || departmentViewMode === "detailed"
          ? new Set(serviceGroups.map((sg) => sg.name))
          : new Set()
      );
    }
  }

  if (departmentViewMode !== prevDeptViewMode) {
    setPrevDeptViewMode(departmentViewMode);
    setExpandedGroups(
      departmentViewMode === "detailed" || localViewMode === "detailed"
        ? new Set(serviceGroups.map((sg) => sg.name))
        : new Set()
    );
  }

  const viewMode = localViewMode;

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list =
      selectedSingleGroup !== "all"
        ? serviceGroups.filter((sg) => sg.name === selectedSingleGroup)
        : [...serviceGroups];

    if (q) {
      list = list.filter(
        (sg) =>
          sg.name.toLowerCase().includes(q) ||
          sg.sourceGroups.some((s) => s.toLowerCase().includes(q)) ||
          (sg.departments || []).some((d) => d.name.toLowerCase().includes(q))
      );
    }

    list.sort((a, b) => {
      let diff = 0;
      if (sortKey === "name") diff = a.name.localeCompare(b.name);
      else if (sortKey === "patients") diff = a.patients.total - b.patients.total;
      else if (sortKey === "bills") diff = a.bills.total - b.bills.total;
      else if (sortKey === "specimens") diff = a.specimens.total - b.specimens.total;
      else diff = getModeSplitCounts(a, countMode).total - getModeSplitCounts(b, countMode).total;
      return sortAsc ? diff : -diff;
    });
    return list;
  }, [serviceGroups, selectedSingleGroup, search, sortKey, sortAsc, countMode]);

  const handleSetViewMode = (mode: "summary" | "detailed") => {
    setLocalViewMode(mode);
    setExpandedGroups(mode === "detailed" ? new Set(rows.map((sg) => sg.name)) : new Set());
    onViewModeChange?.(mode);
  };

  const toggleSort = (key: SgSortKey) => {
    if (sortKey === key) setSortAsc(!sortAsc);
    else {
      setSortKey(key);
      setSortAsc(key === "name");
    }
  };

  const allExpanded = rows.length > 0 && rows.every((sg) => expandedGroups.has(sg.name));

  const toggleGroupExpand = (name: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const toggleExpandAll = () => {
    if (allExpanded) {
      setExpandedGroups(new Set());
    } else {
      setExpandedGroups(new Set(rows.map((sg) => sg.name)));
    }
  };

  const opIpColSuffix = patientType === "all" ? " (OP/IP)" : ` (${patientType.toUpperCase()})`;

  return (
    <div className="bg-white rounded-lg border border-slate-200 shadow-xs overflow-hidden print:rounded-none print:shadow-none print:border-slate-300 print:overflow-visible">
      <div className="px-2.5 py-1.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 bg-slate-50/80 print:bg-slate-100">
        <div className="flex items-center gap-1.5 flex-wrap">
          <Layers className="h-3.5 w-3.5 text-emerald-600 shrink-0 print:hidden" />
          <h2 className="text-[10.5px] font-black text-slate-800 uppercase tracking-wide">
            Service Groups ({rows.length})
          </h2>

          {/* Summary vs Detailed Pill Toggle */}
          <div className="flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200 shrink-0 text-[8.5px] font-bold print:hidden">
            {(["summary", "detailed"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => handleSetViewMode(mode)}
                className={`px-1.5 py-0.5 rounded transition-all capitalize ${
                  viewMode === mode
                    ? "bg-white text-emerald-800 shadow-2xs font-black"
                    : "text-slate-600 hover:text-slate-900 font-semibold"
                }`}
                title={
                  mode === "summary"
                    ? "All dates combined as one consolidated summary per group"
                    : "Individual date-wise and department-wise report per group"
                }
              >
                {mode}
              </button>
            ))}
          </div>

          {/* Individual Group Report Selector */}
          <select
            value={selectedSingleGroup}
            onChange={(e) => {
              const val = e.target.value;
              setSelectedSingleGroup(val);
              if (val !== "all") {
                setExpandedGroups(new Set([val]));
              }
            }}
            className="px-1.5 py-0.5 text-[8.5px] font-bold bg-white border border-slate-200 rounded-md text-slate-700 outline-none max-w-[140px] print:hidden"
            aria-label="Select individual service group"
          >
            <option value="all">All Groups</option>
            {serviceGroups.map((sg) => (
              <option key={sg.name} value={sg.name}>
                {sg.name}
              </option>
            ))}
          </select>

          <span className="hidden xl:inline text-[8.5px] text-slate-500 font-medium print:hidden">
            {viewMode === "summary"
              ? "— All dates combined as one"
              : "— Date-wise & Department-wise detailed report"}
          </span>
        </div>

        <div className="flex items-center gap-1.5 print:hidden">
          <button
            type="button"
            onClick={toggleExpandAll}
            className="flex items-center gap-0.5 px-1.5 py-0.5 bg-white border border-slate-300 hover:border-slate-400 text-slate-700 rounded-md text-[8.5px] font-bold shadow-2xs transition-colors shrink-0 print:hidden"
            title={allExpanded ? "Collapse all rows" : "Expand all groups"}
          >
            <ChevronDown className={`h-2.5 w-2.5 text-slate-500 transition-transform ${allExpanded ? "rotate-180" : ""}`} />
            <span>{allExpanded ? "Collapse All" : "Expand All"}</span>
          </button>
          <div className="flex items-center gap-1 bg-slate-100 rounded-md px-1.5 py-0.5 border border-slate-200 w-36 shrink-0">
            <Search className="h-3 w-3 text-slate-400 shrink-0" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search group or dept..."
              className="bg-transparent border-none outline-none text-[9.5px] w-full text-slate-700 placeholder-slate-400 font-medium"
            />
          </div>
          <Link
            href="/metrics/service-groups"
            className="text-[9px] font-bold text-emerald-700 hover:underline whitespace-nowrap print:hidden"
          >
            Manage &rarr;
          </Link>
        </div>
      </div>

      <div className="overflow-x-auto print:overflow-visible">
        <table className="w-full text-left border-collapse text-[9.5px]">
          <thead className="bg-slate-900 text-slate-100 uppercase tracking-wider text-[8px] font-bold">
            <tr className="border-b border-slate-800">
              <th className="py-1.5 px-2.5">
                <button
                  type="button"
                  onClick={() => toggleSort("name")}
                  className="inline-flex items-center gap-1 hover:text-white"
                >
                  Service Group / Department <ArrowUpDown className="h-2.5 w-2.5 print:hidden" />
                </button>
              </th>
              <th className="py-1.5 px-2 text-right">
                <button
                  type="button"
                  onClick={() => toggleSort("patients")}
                  className="inline-flex items-center gap-1 hover:text-white"
                >
                  Patients{opIpColSuffix} <ArrowUpDown className="h-2.5 w-2.5 print:hidden" />
                </button>
              </th>
              <th className="py-1.5 px-2 text-right">
                <button
                  type="button"
                  onClick={() => toggleSort("bills")}
                  className="inline-flex items-center gap-1 hover:text-white"
                >
                  Bills{opIpColSuffix} <ArrowUpDown className="h-2.5 w-2.5 print:hidden" />
                </button>
              </th>
              <th className="py-1.5 px-2 text-right">
                <button
                  type="button"
                  onClick={() => toggleSort("specimens")}
                  className="inline-flex items-center gap-1 hover:text-white"
                >
                  Specimens{opIpColSuffix} <ArrowUpDown className="h-2.5 w-2.5 print:hidden" />
                </button>
              </th>
              <th className="py-1.5 px-2 text-right">
                <button
                  type="button"
                  onClick={() => toggleSort("tests")}
                  className="inline-flex items-center gap-1 hover:text-white"
                >
                  {countMode === "component" ? "Components" : "Tests"}
                  {opIpColSuffix} <ArrowUpDown className="h-2.5 w-2.5 print:hidden" />
                </button>
              </th>
              <th className="py-1.5 px-2 text-right">{formatAreaTestColumnHeader(recordType, countMode)}</th>
              <th className="py-1.5 px-2 text-center">Depts / Test Types</th>
              <th className="py-1.5 px-2.5 w-28">
                {countMode === "component" ? "Comp Share" : "Test Share"}
              </th>
            </tr>
          </thead>
          {rows.length === 0 ? (
            <tbody className="divide-y divide-slate-200/70">
              <tr>
                <td colSpan={8} className="py-4 text-center text-slate-400">
                  No service groups match your filter.
                </td>
              </tr>
            </tbody>
          ) : (
            rows.map((sg) => {
              const sgVolume = getModeSplitCounts(sg, countMode);
              const totalDenom =
                countMode === "component"
                  ? (summary.totalComponents ?? summary.totalTests).total
                  : summary.totalTests.total;
              const share = pctNum(sgVolume.total, totalDenom);
              const q = search.trim().toLowerCase();
              const isExpanded =
                expandedGroups.has(sg.name) ||
                (q.length > 0 && !sg.name.toLowerCase().includes(q));
              const nestedDepts =
                q.length > 0 && !sg.name.toLowerCase().includes(q)
                  ? (sg.departments || []).filter((d) => d.name.toLowerCase().includes(q))
                  : sg.departments || [];

              return (
                <tbody key={sg.name} className="divide-y divide-slate-200/70 print-no-break">
                    <tr
                      onClick={() => toggleGroupExpand(sg.name)}
                      className="hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <td className="py-1 px-2.5">
                        <div className="flex items-center gap-1.5">
                          {isExpanded ? (
                            <ChevronDown className="h-3 w-3 text-emerald-600 shrink-0 print:hidden" />
                          ) : (
                            <ChevronRight className="h-3 w-3 text-slate-400 shrink-0 print:hidden" />
                          )}
                          <span className="font-bold text-slate-900">{sg.name}</span>
                          {sg.isCollapsed && (
                            <span className="text-[8.5px] text-indigo-600 font-semibold">
                              ({sg.sourceGroups.join(" + ")})
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-1 px-2 text-right tabular-nums">
                        <span className="font-bold text-emerald-700">{sg.patients.total.toLocaleString()}</span>{" "}
                        {patientType === "all" && (
                          <span className="text-[8.5px] text-slate-400">
                            {formatOpIpSub(sg.patients, patientType)}
                          </span>
                        )}
                      </td>
                      <td className="py-1 px-2 text-right tabular-nums">
                        <span className="font-bold text-teal-700">{sg.bills.total.toLocaleString()}</span>{" "}
                        {patientType === "all" && (
                          <span className="text-[8.5px] text-slate-400">
                            {formatOpIpSub(sg.bills, patientType)}
                          </span>
                        )}
                      </td>
                      <td className="py-1 px-2 text-right tabular-nums">
                        <span className="font-bold text-purple-700">{sg.specimens.total.toLocaleString()}</span>{" "}
                        {patientType === "all" && (
                          <span className="text-[8.5px] text-slate-400">
                            {formatOpIpSub(sg.specimens, patientType)}
                          </span>
                        )}
                      </td>
                      <td className="py-1 px-2 text-right tabular-nums">
                        <span className="font-bold text-blue-700">{sgVolume.total.toLocaleString()}</span>{" "}
                        {patientType === "all" && (
                          <span className="text-[8.5px] text-slate-400">
                            {formatOpIpSub(sgVolume, patientType)}
                          </span>
                        )}
                      </td>
                      <td className="py-1 px-2 text-right text-slate-600 font-medium tabular-nums">
                        {formatAreaTestCell(sgVolume.rural, sgVolume.urban, recordType)}
                      </td>
                      <td className="py-1 px-2 text-center text-[9px] text-slate-600 font-semibold">
                        {sg.departmentCount} depts · {sg.testTypesCount} tests
                      </td>
                      <td className="py-1 px-2.5">
                        <div className="flex items-center gap-1.5 justify-end">
                          <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden print:hidden">
                            <div
                              className="h-full bg-emerald-500 rounded-full"
                              style={{ width: `${share}%` }}
                            />
                          </div>
                          <span className="text-[8.5px] font-bold text-slate-600 w-9 text-right tabular-nums">
                            {share.toFixed(1)}%
                          </span>
                        </div>
                      </td>
                    </tr>

                    {isExpanded && viewMode === "detailed" && (sg.byDate || []).length > 0 && (
                      <>
                        {(sg.byDate || []).map((dt) => (
                          <tr
                            key={`${sg.name}::date::${dt.date}`}
                            className="bg-emerald-50/40 hover:bg-emerald-50/70 text-[9px] print:bg-white"
                          >
                            <td className="py-0.5 px-2.5 pl-7 border-l-2 border-teal-500 print:border-l print:border-slate-300 print:pl-5">
                              <div className="flex items-center gap-1.5">
                                <span className="px-1 py-0.2 rounded bg-teal-100 text-teal-800 text-[7.5px] font-black uppercase print:hidden">
                                  Date
                                </span>
                                <span className="font-bold text-slate-800">{dt.displayDate}</span>
                              </div>
                            </td>
                            <td className="py-0.5 px-2 text-right tabular-nums text-slate-700">
                              <span className="font-semibold text-emerald-700">
                                {dt.patients.total.toLocaleString()}
                              </span>{" "}
                              {patientType === "all" && (
                                <span className="text-[8px] text-slate-400">
                                  {formatOpIpSub(dt.patients, patientType)}
                                </span>
                              )}
                            </td>
                            <td className="py-0.5 px-2 text-right tabular-nums text-slate-700">
                              <span className="font-semibold text-teal-700">
                                {dt.bills.total.toLocaleString()}
                              </span>{" "}
                              {patientType === "all" && (
                                <span className="text-[8px] text-slate-400">
                                  {formatOpIpSub(dt.bills, patientType)}
                                </span>
                              )}
                            </td>
                            <td className="py-0.5 px-2 text-right tabular-nums text-slate-700">
                              <span className="font-semibold text-purple-700">
                                {dt.specimens.total.toLocaleString()}
                              </span>{" "}
                              {patientType === "all" && (
                                <span className="text-[8px] text-slate-400">
                                  {formatOpIpSub(dt.specimens, patientType)}
                                </span>
                              )}
                            </td>
                            <td className="py-0.5 px-2 text-right tabular-nums text-slate-700">
                              <span className="font-semibold text-blue-700">
                                {getModeSplitCounts(dt, countMode).total.toLocaleString()}
                              </span>{" "}
                              {patientType === "all" && (
                                <span className="text-[8px] text-slate-400">
                                  {formatOpIpSub(getModeSplitCounts(dt, countMode), patientType)}
                                </span>
                              )}
                            </td>
                            <td className="py-0.5 px-2 text-right text-slate-500 tabular-nums">
                              {formatAreaTestCell(
                                getModeSplitCounts(dt, countMode).rural,
                                getModeSplitCounts(dt, countMode).urban,
                                recordType
                              )}
                            </td>
                            <td className="py-0.5 px-2 text-center text-[8.5px] text-slate-500">
                              {dt.doctorsCount} dr · {dt.testTypesCount} tests
                            </td>
                            <td className="py-0.5 px-2.5 text-right text-[8.5px] text-slate-500 tabular-nums">
                              {pct(getModeSplitCounts(dt, countMode).total, sgVolume.total)}
                            </td>
                          </tr>
                        ))}
                      </>
                    )}

                    {isExpanded &&
                      nestedDepts.map((dept) => {
                        const deptVol = getModeSplitCounts(dept, countMode);
                        const deptShare = pctNum(deptVol.total, sgVolume.total);
                        return (
                          <tr
                            key={`${sg.name}::${dept.name}`}
                            className="bg-slate-50/75 hover:bg-emerald-50/30 text-[9px]"
                          >
                            <td className="py-0.5 px-2.5 pl-7 border-l-2 border-emerald-400 print:border-l print:border-slate-300 print:pl-5">
                              <div className="flex items-center gap-1.5">
                                <span className="h-1.5 w-1.5 rounded-full bg-indigo-400 shrink-0 print:hidden" />
                                <span className="font-semibold text-slate-700">{dept.name}</span>
                              </div>
                            </td>
                            <td className="py-0.5 px-2 text-right tabular-nums text-slate-700">
                              <span className="font-semibold text-emerald-700">
                                {dept.patients.total.toLocaleString()}
                              </span>{" "}
                              {patientType === "all" && (
                                <span className="text-[8px] text-slate-400">
                                  {formatOpIpSub(dept.patients, patientType)}
                                </span>
                              )}
                            </td>
                            <td className="py-0.5 px-2 text-right tabular-nums text-slate-700">
                              <span className="font-semibold text-teal-700">
                                {dept.bills.total.toLocaleString()}
                              </span>{" "}
                              {patientType === "all" && (
                                <span className="text-[8px] text-slate-400">
                                  {formatOpIpSub(dept.bills, patientType)}
                                </span>
                              )}
                            </td>
                            <td className="py-0.5 px-2 text-right tabular-nums text-slate-700">
                              <span className="font-semibold text-purple-700">
                                {dept.specimens.total.toLocaleString()}
                              </span>{" "}
                              {patientType === "all" && (
                                <span className="text-[8px] text-slate-400">
                                  {formatOpIpSub(dept.specimens, patientType)}
                                </span>
                              )}
                            </td>
                            <td className="py-0.5 px-2 text-right tabular-nums text-slate-700">
                              <span className="font-semibold text-blue-700">
                                {deptVol.total.toLocaleString()}
                              </span>{" "}
                              {patientType === "all" && (
                                <span className="text-[8px] text-slate-400">
                                  {formatOpIpSub(deptVol, patientType)}
                                </span>
                              )}
                            </td>
                            <td className="py-0.5 px-2 text-right text-slate-500 tabular-nums">
                              {formatAreaTestCell(deptVol.rural, deptVol.urban, recordType)}
                            </td>
                            <td className="py-0.5 px-2 text-center text-[8.5px] text-slate-500">
                              {dept.doctorsCount} dr · {dept.testTypesCount} tests
                            </td>
                            <td className="py-0.5 px-2.5 text-right text-[8.5px] text-slate-500 tabular-nums">
                              {deptShare.toFixed(1)}% of group
                            </td>
                          </tr>
                        );
                      })}
                </tbody>
              );
            })
          )}
          {rows.length > 0 && (
            <tfoot>
              <tr className="bg-slate-900 text-white font-bold text-[9.5px]">
                <td className="py-1.5 px-2.5">
                  Grand Total (Deduplicated)
                  <span className="ml-1.5 text-[8px] font-normal text-slate-300">
                    [SG Sum: {summary.serviceGroupUmrsSum.total.toLocaleString()} UMR /{" "}
                    {summary.serviceGroupBillsSum.total.toLocaleString()} Bills]
                  </span>
                </td>
                <td className="py-1.5 px-2 text-right tabular-nums">
                  {summary.uniquePatients.total.toLocaleString()}{" "}
                  {patientType === "all" && (
                    <span className="text-[8px] font-normal text-slate-300">
                      {formatOpIpSub(summary.uniquePatients, patientType)}
                    </span>
                  )}
                </td>
                <td className="py-1.5 px-2 text-right tabular-nums">
                  {summary.uniqueBills.total.toLocaleString()}{" "}
                  {patientType === "all" && (
                    <span className="text-[8px] font-normal text-slate-300">
                      {formatOpIpSub(summary.uniqueBills, patientType)}
                    </span>
                  )}
                </td>
                <td className="py-1.5 px-2 text-right tabular-nums">
                  {summary.totalSpecimens.total.toLocaleString()}{" "}
                  {patientType === "all" && (
                    <span className="text-[8px] font-normal text-slate-300">
                      {formatOpIpSub(summary.totalSpecimens, patientType)}
                    </span>
                  )}
                </td>
                <td className="py-1.5 px-2 text-right tabular-nums">
                  {(() => {
                    const totVol =
                      countMode === "component"
                        ? (summary.totalComponents ?? summary.totalTests)
                        : summary.totalTests;
                    return (
                      <>
                        {totVol.total.toLocaleString()}{" "}
                        {patientType === "all" && (
                          <span className="text-[8px] font-normal text-slate-300">
                            {formatOpIpSub(totVol, patientType)}
                          </span>
                        )}
                      </>
                    );
                  })()}
                </td>
                <td className="py-1.5 px-2 text-right tabular-nums">
                  {(() => {
                    const totVol =
                      countMode === "component"
                        ? (summary.totalComponents ?? summary.totalTests)
                        : summary.totalTests;
                    return formatAreaTestCell(totVol.rural, totVol.urban, recordType);
                  })()}
                </td>
                <td className="py-1.5 px-2 text-center text-[8.5px]">
                  {serviceGroups.reduce((acc, g) => acc + g.testTypesCount, 0)} SG-tests
                </td>
                <td className="py-1.5 px-2.5 text-right">100.0%</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}

function SpecimenTypesTable({
  specimens,
  totalSpecimens,
  showDeptDetails = false,
  countMode = "test",
}: {
  specimens: SpecimenBreakdownMetric[];
  totalSpecimens: number;
  showDeptDetails?: boolean;
  countMode?: TestCountMode;
}) {
  const [collapsedSpecimens, setCollapsedSpecimens] = useState<Set<string>>(new Set());

  const toggleSpecimen = (name: string) => {
    setCollapsedSpecimens((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  return (
    <table className="w-full text-left border-collapse text-[9.5px]">
      <thead className="sticky top-0 z-10 print:static bg-slate-900 text-slate-100 uppercase tracking-wider text-[8px] font-bold">
        <tr>
          <th className="py-1.5 px-2.5">Specimen Type</th>
          <th className="py-1.5 px-2 text-right">Specimens</th>
          <th className="py-1.5 px-2 text-right">OP / IP</th>
          <th className="py-1.5 px-2 text-right">
            {countMode === "component" ? "Components" : "Tests"}
          </th>
          <th className="py-1.5 px-2.5 text-right">Share</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-200/70">
        {specimens.length === 0 ? (
          <tr>
            <td colSpan={5} className="py-3 text-center text-slate-400">
              No specimens recorded.
            </td>
          </tr>
        ) : (
          specimens.map((s) => {
            const share = pctNum(s.count.total, totalSpecimens);
            const deptRows = showDeptDetails ? s.byDepartment || [] : [];
            const hasSubRows = deptRows.length > 0;
            const isOpen = hasSubRows && !collapsedSpecimens.has(s.name);

            return (
              <React.Fragment key={s.name}>
                <tr
                  onClick={hasSubRows ? () => toggleSpecimen(s.name) : undefined}
                  className={`hover:bg-slate-50 ${hasSubRows ? "cursor-pointer bg-slate-50/40" : ""}`}
                >
                  <td className="py-1 px-2.5">
                    <div className="flex items-center gap-1.5">
                      {hasSubRows &&
                        (isOpen ? (
                          <ChevronDown className="h-3 w-3 text-purple-600 shrink-0 print:hidden" />
                        ) : (
                          <ChevronRight className="h-3 w-3 text-slate-400 shrink-0 print:hidden" />
                        ))}
                      <span
                        className="h-2 w-2 rounded-full shrink-0 border border-black/10 print:hidden"
                        style={{ backgroundColor: s.color }}
                      />
                      <div className="min-w-0">
                        <span className="font-bold text-slate-900 truncate">{s.name}</span>
                        {s.code && (
                          <span className="ml-1 text-[8px] font-mono text-slate-400">({s.code})</span>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="py-1 px-2 text-right font-bold text-purple-700 tabular-nums">
                    {s.count.total.toLocaleString()}
                  </td>
                  <td className="py-1 px-2 text-right text-[9px] text-slate-600 tabular-nums">
                    {s.count.op.toLocaleString()} / {s.count.ip.toLocaleString()}
                  </td>
                  <td className="py-1 px-2 text-right font-medium text-slate-700 tabular-nums">
                    {(countMode === "component"
                      ? s.componentsCount ?? s.testsCount
                      : s.testsCount
                    ).toLocaleString()}
                  </td>
                  <td className="py-1 px-2.5 text-right font-semibold text-slate-600 tabular-nums">
                    {share.toFixed(1)}%
                  </td>
                </tr>

                {isOpen &&
                  deptRows.map((d) => (
                    <tr
                      key={`${s.name}::dept::${d.name}`}
                      className="bg-teal-50/30 hover:bg-teal-50/60 text-[9px] print:bg-white"
                    >
                      <td className="py-0.5 px-2.5 pl-6 border-l-2 border-teal-500 print:border-l print:border-slate-300 print:pl-5">
                        <div className="flex items-center gap-1.5">
                          <span className="px-1 py-0.2 rounded bg-teal-100 text-teal-800 text-[7px] font-black uppercase shrink-0 print:hidden">
                            Dept
                          </span>
                          <span className="font-semibold text-slate-700 truncate">{d.name}</span>
                        </div>
                      </td>
                      <td className="py-0.5 px-2 text-right font-semibold text-purple-700 tabular-nums">
                        {d.count.total.toLocaleString()}
                      </td>
                      <td className="py-0.5 px-2 text-right text-[8.5px] text-slate-500 tabular-nums">
                        {d.count.op.toLocaleString()} / {d.count.ip.toLocaleString()}
                      </td>
                      <td className="py-0.5 px-2 text-right text-slate-600 tabular-nums">
                        {(countMode === "component"
                          ? d.componentsCount ?? d.testsCount
                          : d.testsCount
                        ).toLocaleString()}
                      </td>
                      <td className="py-0.5 px-2.5 text-right text-[8.5px] text-slate-500 tabular-nums">
                        {pct(d.count.total, s.count.total)}
                      </td>
                    </tr>
                  ))}
              </React.Fragment>
            );
          })
        )}
      </tbody>
    </table>
  );
}

export function SpecimenTypesPanel({
  specimens,
  totalSpecimens,
  countMode = "test",
  serviceGroups = [],
  serviceGroupViewMode = "summary",
  departmentViewMode = "summary",
  className = "",
}: {
  specimens: SpecimenBreakdownMetric[];
  totalSpecimens: number;
  countMode?: TestCountMode;
  serviceGroups?: ServiceGroupUnifiedMetric[];
  serviceGroupViewMode?: "summary" | "detailed";
  departmentViewMode?: "summary" | "detailed";
  className?: string;
}) {
  const showDeptDetails = departmentViewMode === "detailed";
  const showSgTables = serviceGroupViewMode === "detailed" && serviceGroups.length > 0;
  const isExpandedHeight = showSgTables || showDeptDetails;

  return (
    <div className={`bg-white rounded-lg border border-slate-200 shadow-xs flex flex-col overflow-hidden print:rounded-none print:shadow-none print:border-slate-300 print:overflow-visible ${className}`}>
      <div className="px-2.5 py-1.5 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50/80 print:bg-slate-100">
        <div className="flex items-center gap-1.5">
          <TestTube2 className="h-3.5 w-3.5 text-purple-600 shrink-0 print:hidden" />
          <h2 className="text-[10.5px] font-black text-slate-800 uppercase tracking-wide">
            Specimen Types ({specimens.length})
          </h2>
        </div>
        <Link
          href="/metrics/specimen-count/day-count"
          className="text-[9px] font-bold text-purple-700 hover:underline print:hidden"
        >
          Specimen Count &rarr;
        </Link>
      </div>

      <div
        className={`overflow-x-auto flex-1 overflow-y-auto print:max-h-none print:overflow-visible ${
          isExpandedHeight ? "max-h-[440px]" : "max-h-72"
        }`}
      >
        <div className="print-no-break">
          {showSgTables && (
            <div className="px-2.5 py-1 bg-slate-100/80 border-b border-slate-200 text-[8.5px] font-extrabold uppercase tracking-wider text-slate-700">
              Overall Specimen Totals ({totalSpecimens.toLocaleString()})
            </div>
          )}

          <SpecimenTypesTable
            specimens={specimens}
            totalSpecimens={totalSpecimens}
            showDeptDetails={showDeptDetails}
            countMode={countMode}
          />
        </div>

        {showSgTables && (
          <div className="border-t-2 border-slate-200 bg-slate-50/70 p-2 space-y-2 print:bg-white print:p-0 print:pt-2 print:border-t print:border-slate-300">
            <div className="px-0.5 text-[9px] font-black uppercase tracking-wider text-slate-700 print-no-break">
              Individual Service Group Specimen Totals ({serviceGroups.length})
            </div>
            {serviceGroups.map((sg) => (
              <div
                key={`spec-sg::${sg.name}`}
                className="print-no-break bg-white rounded-md border border-slate-200 shadow-2xs overflow-hidden print:rounded-none print:shadow-none print:border-slate-300 print:overflow-visible"
              >
                <div className="px-2.5 py-1 bg-emerald-50/70 border-b border-slate-200 flex items-center justify-between gap-2 print:bg-slate-100">
                  <span className="text-[9.5px] font-black text-slate-900 truncate">
                    {sg.name}
                  </span>
                  <span className="text-[8.5px] font-bold text-purple-700 tabular-nums shrink-0">
                    {sg.specimens.total.toLocaleString()} spec ·{" "}
                    {getModeSplitCounts(sg, countMode).total.toLocaleString()}{" "}
                    {countMode === "component" ? "comp" : "tests"}
                  </span>
                </div>
                <SpecimenTypesTable
                  specimens={sg.specimenBreakdown || []}
                  totalSpecimens={sg.specimens.total}
                  showDeptDetails={showDeptDetails}
                  countMode={countMode}
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function DiagnosticTestsPanel({
  tests,
  totalTests,
  isExpandedHeight = false,
  className = "",
}: {
  tests: TestBreakdownMetric[];
  totalTests: number;
  isExpandedHeight?: boolean;
  className?: string;
}) {
  const [testSearch, setTestSearch] = useState("");
  const [testLimit, setTestLimit] = useState<number>(20);

  const filteredTests = useMemo(() => {
    const q = testSearch.trim().toLowerCase();
    const list = q
      ? tests.filter(
          (t) =>
            t.testName.toLowerCase().includes(q) ||
            t.serviceGroupName.toLowerCase().includes(q) ||
            t.specimenName.toLowerCase().includes(q)
        )
      : tests;
    return testLimit === 0 ? list : list.slice(0, testLimit);
  }, [tests, testSearch, testLimit]);

  return (
    <div className={`bg-white rounded-lg border border-slate-200 shadow-xs flex flex-col overflow-hidden print:rounded-none print:shadow-none print:border-slate-300 print:overflow-visible ${className}`}>
      <div className="px-2.5 py-1.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 bg-slate-50/80 print:bg-slate-100">
        <div className="flex items-center gap-1.5">
          <FlaskConical className="h-3.5 w-3.5 text-blue-600 shrink-0 print:hidden" />
          <h2 className="text-[10.5px] font-black text-slate-800 uppercase tracking-wide">
            Diagnostic Tests Volume ({tests.length})
          </h2>
        </div>
        <div className="flex items-center gap-1.5 print:hidden">
          <div className="flex items-center gap-1 bg-slate-100 rounded-md px-1.5 py-0.5 border border-slate-200 w-36 shrink-0">
            <Search className="h-3 w-3 text-slate-400 shrink-0" />
            <input
              type="text"
              value={testSearch}
              onChange={(e) => setTestSearch(e.target.value)}
              placeholder="Search test or specimen..."
              className="bg-transparent border-none outline-none text-[9.5px] w-full text-slate-700 placeholder-slate-400 font-medium"
            />
          </div>
          <select
            value={testLimit}
            onChange={(e) => setTestLimit(Number(e.target.value))}
            className="px-1.5 py-0.5 text-[9px] font-bold bg-slate-50 border border-slate-200 rounded-md outline-none text-slate-700"
          >
            <option value={20}>Top 20</option>
            <option value={50}>Top 50</option>
            <option value={100}>Top 100</option>
            <option value={0}>All ({tests.length})</option>
          </select>
        </div>
      </div>

      <div
        className={`overflow-x-auto flex-1 overflow-y-auto print:max-h-none print:overflow-visible ${
          isExpandedHeight ? "max-h-[440px]" : "max-h-72"
        }`}
      >
        <table className="w-full text-left border-collapse text-[9.5px]">
          <thead className="sticky top-0 print:static bg-slate-900 text-slate-100 uppercase tracking-wider text-[8px] font-bold">
            <tr>
              <th className="py-1.5 px-2 w-7 text-center text-slate-400">#</th>
              <th className="py-1.5 px-2">Test / Investigation</th>
              <th className="py-1.5 px-2 text-emerald-300">Group</th>
              <th className="py-1.5 px-2 text-amber-300">Specimen</th>
              <th className="py-1.5 px-2 text-right">Tests</th>
              <th className="py-1.5 px-2 text-right text-indigo-300">Comp</th>
              <th className="py-1.5 px-2 text-right">OP / IP</th>
              <th className="py-1.5 px-2.5 text-right">Share</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/70">
            {filteredTests.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-4 text-center text-slate-400">
                  No tests match your search.
                </td>
              </tr>
            ) : (
              filteredTests.map((t, idx) => {
                const compCount = t.componentCount ?? 1;
                const totalCompVal = t.count.total * compCount;
                return (
                  <tr key={`${t.testName}-${t.serviceGroupName}`} className="hover:bg-slate-50">
                    <td className="py-1 px-2 text-center text-slate-400 font-mono text-[8.5px]">
                      {idx + 1}
                    </td>
                    <td className="py-1 px-2 font-bold text-slate-900 max-w-[180px] truncate print:max-w-none print:whitespace-normal" title={t.testName}>
                      <span>{t.testName}</span>
                      {compCount > 1 && (
                        <span
                          className="ml-1 px-1 py-0 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[7px] font-bold print:hidden"
                          title={t.components?.join(", ")}
                        >
                          ×{compCount}
                        </span>
                      )}
                    </td>
                    <td className="py-1 px-2">
                      <span className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-700 text-[8.5px] font-bold print:bg-transparent print:p-0">
                        {t.serviceGroupName}
                      </span>
                    </td>
                    <td className="py-1 px-2">
                      <span className="inline-flex items-center gap-1 text-[9px] text-slate-600 font-medium">
                        <span
                          className="h-1.5 w-1.5 rounded-full shrink-0 print:hidden"
                          style={{ backgroundColor: t.specimenColor }}
                        />
                        <span className="truncate max-w-[100px] print:max-w-none" title={t.specimenName}>
                          {t.specimenName}
                        </span>
                      </span>
                    </td>
                    <td className="py-1 px-2 text-right font-bold text-blue-700 tabular-nums">
                      {t.count.total.toLocaleString()}
                    </td>
                    <td className="py-1 px-2 text-right font-bold text-indigo-700 tabular-nums">
                      {totalCompVal.toLocaleString()}
                    </td>
                    <td className="py-1 px-2 text-right text-[9px] text-slate-600 tabular-nums">
                      {t.count.op.toLocaleString()} / {t.count.ip.toLocaleString()}
                    </td>
                    <td className="py-1 px-2.5 text-right font-semibold text-slate-600 tabular-nums">
                      {pct(t.count.total, totalTests)}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function DiagnosticComponentsPanel({
  components,
  totalComponents,
  isExpandedHeight = false,
  className = "",
}: {
  components: ComponentBreakdownMetric[];
  totalComponents: number;
  isExpandedHeight?: boolean;
  className?: string;
}) {
  const [compSearch, setCompSearch] = useState("");
  const [compLimit, setCompLimit] = useState<number>(20);

  const filteredComponents = useMemo(() => {
    const q = compSearch.trim().toLowerCase();
    const list = q
      ? components.filter(
          (c) =>
            c.componentName.toLowerCase().includes(q) ||
            c.serviceGroupName.toLowerCase().includes(q) ||
            c.sourceTests.some((t) => t.toLowerCase().includes(q))
        )
      : components;
    return compLimit === 0 ? list : list.slice(0, compLimit);
  }, [components, compSearch, compLimit]);

  return (
    <div className={`bg-white rounded-lg border border-slate-200 shadow-xs flex flex-col overflow-hidden print:rounded-none print:shadow-none print:border-slate-300 print:overflow-visible ${className}`}>
      <div className="px-2.5 py-1.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 bg-slate-50/80 print:bg-slate-100">
        <div className="flex items-center gap-1.5">
          <Layers className="h-3.5 w-3.5 text-indigo-600 shrink-0 print:hidden" />
          <h2 className="text-[10.5px] font-black text-slate-800 uppercase tracking-wide">
            Components Volume ({components.length})
          </h2>
        </div>
        <div className="flex items-center gap-1.5 print:hidden">
          <div className="flex items-center gap-1 bg-slate-100 rounded-md px-1.5 py-0.5 border border-slate-200 w-36 shrink-0">
            <Search className="h-3 w-3 text-slate-400 shrink-0" />
            <input
              type="text"
              value={compSearch}
              onChange={(e) => setCompSearch(e.target.value)}
              placeholder="Search component or test..."
              className="bg-transparent border-none outline-none text-[9.5px] w-full text-slate-700 placeholder-slate-400 font-medium"
            />
          </div>
          <select
            value={compLimit}
            onChange={(e) => setCompLimit(Number(e.target.value))}
            className="px-1.5 py-0.5 text-[9px] font-bold bg-slate-50 border border-slate-200 rounded-md outline-none text-slate-700"
          >
            <option value={20}>Top 20</option>
            <option value={50}>Top 50</option>
            <option value={100}>Top 100</option>
            <option value={0}>All ({components.length})</option>
          </select>
        </div>
      </div>

      <div
        className={`overflow-x-auto flex-1 overflow-y-auto print:max-h-none print:overflow-visible ${
          isExpandedHeight ? "max-h-[440px]" : "max-h-72"
        }`}
      >
        <table className="w-full text-left border-collapse text-[9.5px]">
          <thead className="sticky top-0 print:static bg-slate-900 text-slate-100 uppercase tracking-wider text-[8px] font-bold">
            <tr>
              <th className="py-1.5 px-2 w-7 text-center text-slate-400">#</th>
              <th className="py-1.5 px-2">Component / Parameter</th>
              <th className="py-1.5 px-2 text-emerald-300">Group</th>
              <th className="py-1.5 px-2 text-amber-300">Source Test(s)</th>
              <th className="py-1.5 px-2 text-right">Count</th>
              <th className="py-1.5 px-2 text-right">OP / IP</th>
              <th className="py-1.5 px-2.5 text-right">Share</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/70">
            {filteredComponents.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-4 text-center text-slate-400">
                  No components match your search.
                </td>
              </tr>
            ) : (
              filteredComponents.map((c, idx) => (
                <tr key={`${c.componentName}-${c.serviceGroupName}`} className="hover:bg-slate-50">
                  <td className="py-1 px-2 text-center text-slate-400 font-mono text-[8.5px]">
                    {idx + 1}
                  </td>
                  <td
                    className="py-1 px-2 font-bold text-slate-900 max-w-[170px] truncate print:max-w-none print:whitespace-normal"
                    title={c.componentName}
                  >
                    {c.componentName}
                  </td>
                  <td className="py-1 px-2">
                    <span className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-700 text-[8.5px] font-bold print:bg-transparent print:p-0">
                      {c.serviceGroupName}
                    </span>
                  </td>
                  <td
                    className="py-1 px-2 text-[8.5px] text-slate-600 max-w-[160px] truncate print:max-w-none print:whitespace-normal"
                    title={c.sourceTests.join(", ")}
                  >
                    {c.sourceTests.join(", ")}
                  </td>
                  <td className="py-1 px-2 text-right font-bold text-indigo-700 tabular-nums">
                    {c.count.total.toLocaleString()}
                  </td>
                  <td className="py-1 px-2 text-right text-[9px] text-slate-600 tabular-nums">
                    {c.count.op.toLocaleString()} / {c.count.ip.toLocaleString()}
                  </td>
                  <td className="py-1 px-2.5 text-right font-semibold text-slate-600 tabular-nums">
                    {pct(c.count.total, totalComponents)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function SpecimenAndTestPanels({
  specimens,
  tests,
  components = [],
  totalSpecimens,
  totalTests,
  totalComponents,
  countMode = "test",
  serviceGroups = [],
  serviceGroupViewMode = "summary",
  departmentViewMode = "summary",
}: {
  specimens: SpecimenBreakdownMetric[];
  tests: TestBreakdownMetric[];
  components?: ComponentBreakdownMetric[];
  totalSpecimens: number;
  totalTests: number;
  totalComponents?: number;
  countMode?: TestCountMode;
  serviceGroups?: ServiceGroupUnifiedMetric[];
  departments?: DepartmentUnifiedMetric[];
  serviceGroupViewMode?: "summary" | "detailed";
  departmentViewMode?: "summary" | "detailed";
}) {
  const isExpandedHeight = serviceGroupViewMode === "detailed" || departmentViewMode === "detailed";
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-2">
      <SpecimenTypesPanel
        specimens={specimens}
        totalSpecimens={totalSpecimens}
        countMode={countMode}
        serviceGroups={serviceGroups}
        serviceGroupViewMode={serviceGroupViewMode}
        departmentViewMode={departmentViewMode}
        className="lg:col-span-5"
      />
      {countMode === "component" && components.length > 0 ? (
        <DiagnosticComponentsPanel
          components={components}
          totalComponents={totalComponents ?? totalTests}
          isExpandedHeight={isExpandedHeight}
          className="lg:col-span-7"
        />
      ) : (
        <DiagnosticTestsPanel
          tests={tests}
          totalTests={totalTests}
          isExpandedHeight={isExpandedHeight}
          className="lg:col-span-7"
        />
      )}
    </div>
  );
}

export function DepartmentsPanel({
  departments,
  totalTests,
  patientType = "all",
  recordType = "all",
  countMode = "test",
  viewMode: propViewMode,
  serviceGroupViewMode = "summary",
  onViewModeChange,
  className = "",
}: {
  departments: DepartmentUnifiedMetric[];
  totalTests: number;
  patientType?: "all" | "op" | "ip";
  recordType?: "all" | "rural" | "urban" | "total";
  countMode?: TestCountMode;
  viewMode?: "summary" | "detailed";
  serviceGroupViewMode?: "summary" | "detailed";
  onViewModeChange?: (mode: "summary" | "detailed") => void;
  className?: string;
}) {
  const [deptViewMode, setDeptViewMode] = useState<"summary" | "detailed">(propViewMode || "summary");
  const [prevPropViewMode, setPrevPropViewMode] = useState(propViewMode);
  const [prevSgViewMode, setPrevSgViewMode] = useState(serviceGroupViewMode);
  const [selectedSingleDept, setSelectedSingleDept] = useState<string>("all");
  const [deptSearch, setDeptSearch] = useState("");
  const [expandedDepts, setExpandedDepts] = useState<Set<string>>(new Set());

  if (propViewMode !== prevPropViewMode) {
    setPrevPropViewMode(propViewMode);
    if (propViewMode) {
      setDeptViewMode(propViewMode);
      setExpandedDepts(
        propViewMode === "detailed" || serviceGroupViewMode === "detailed"
          ? new Set(departments.map((d) => d.name))
          : new Set()
      );
    }
  }

  if (serviceGroupViewMode !== prevSgViewMode) {
    setPrevSgViewMode(serviceGroupViewMode);
    setExpandedDepts(
      serviceGroupViewMode === "detailed" || deptViewMode === "detailed"
        ? new Set(departments.map((d) => d.name))
        : new Set()
    );
  }

  const filteredDepts = useMemo(() => {
    const q = deptSearch.trim().toLowerCase();
    let list =
      selectedSingleDept !== "all"
        ? departments.filter((d) => d.name === selectedSingleDept)
        : departments;
    if (q) {
      list = list.filter(
        (d) =>
          d.name.toLowerCase().includes(q) ||
          (d.serviceGroups || []).some((sg) => sg.name.toLowerCase().includes(q))
      );
    }
    return list;
  }, [departments, selectedSingleDept, deptSearch]);

  const handleSetDeptViewMode = (mode: "summary" | "detailed") => {
    setDeptViewMode(mode);
    setExpandedDepts(mode === "detailed" ? new Set(filteredDepts.map((d) => d.name)) : new Set());
    onViewModeChange?.(mode);
  };

  const allDeptsExpanded =
    filteredDepts.length > 0 && filteredDepts.every((d) => expandedDepts.has(d.name));

  const toggleDeptExpand = (name: string) => {
    setExpandedDepts((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const toggleExpandAllDepts = () => {
    if (allDeptsExpanded) {
      setExpandedDepts(new Set());
    } else {
      setExpandedDepts(new Set(filteredDepts.map((d) => d.name)));
    }
  };

  const opIpColSuffix = patientType === "all" ? " (OP/IP)" : ` (${patientType.toUpperCase()})`;

  return (
    <div className={`bg-white rounded-lg border border-slate-200 shadow-xs flex flex-col overflow-hidden print:rounded-none print:shadow-none print:border-slate-300 print:overflow-visible ${className}`}>
        <div className="px-2.5 py-1.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 bg-slate-50/80 print:bg-slate-100">
          <div className="flex items-center gap-1.5 flex-wrap">
            <Building2 className="h-3.5 w-3.5 text-emerald-600 shrink-0 print:hidden" />
            <h2 className="text-[10.5px] font-black text-slate-800 uppercase tracking-wide">
              Departments ({filteredDepts.length})
            </h2>

            {/* Summary vs Detailed Pill Toggle */}
            <div className="flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200 shrink-0 text-[8.5px] font-bold print:hidden">
              {(["summary", "detailed"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => handleSetDeptViewMode(mode)}
                  className={`px-1.5 py-0.5 rounded transition-all capitalize ${
                    deptViewMode === mode
                      ? "bg-white text-emerald-800 shadow-2xs font-black"
                      : "text-slate-600 hover:text-slate-900 font-semibold"
                  }`}
                  title={
                    mode === "summary"
                      ? "All dates combined as one consolidated summary per department"
                      : "Individual date-wise and service group-wise report per department"
                  }
                >
                  {mode}
                </button>
              ))}
            </div>

            {/* Individual Department Report Selector */}
            <select
              value={selectedSingleDept}
              onChange={(e) => {
                const val = e.target.value;
                setSelectedSingleDept(val);
                if (val !== "all") {
                  setExpandedDepts(new Set([val]));
                }
              }}
              className="px-1.5 py-0.5 text-[8.5px] font-bold bg-white border border-slate-200 rounded-md text-slate-700 outline-none max-w-[135px] print:hidden"
              aria-label="Select individual department"
            >
              <option value="all">All Depts</option>
              {departments.map((d) => (
                <option key={d.name} value={d.name}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-1.5 print:hidden">
            <button
              type="button"
              onClick={toggleExpandAllDepts}
              className="flex items-center gap-0.5 px-1.5 py-0.5 bg-white border border-slate-300 hover:border-slate-400 text-slate-700 rounded-md text-[8.5px] font-bold shadow-2xs transition-colors shrink-0 print:hidden"
              title={
                allDeptsExpanded
                  ? "Collapse all sub-rows"
                  : "Expand all departments"
              }
            >
              <ChevronDown
                className={`h-2.5 w-2.5 text-slate-500 transition-transform ${
                  allDeptsExpanded ? "rotate-180" : ""
                }`}
              />
              <span>{allDeptsExpanded ? "Collapse" : "Expand All"}</span>
            </button>
            <div className="flex items-center gap-1 bg-slate-100 rounded-md px-1.5 py-0.5 border border-slate-200 w-32 shrink-0">
              <Search className="h-3 w-3 text-slate-400 shrink-0" />
              <input
                type="text"
                value={deptSearch}
                onChange={(e) => setDeptSearch(e.target.value)}
                placeholder="Search dept or group..."
                className="bg-transparent border-none outline-none text-[9.5px] w-full text-slate-700 placeholder-slate-400 font-medium"
              />
            </div>
            <Link
              href="/metrics/departments"
              className="text-[9px] font-bold text-emerald-700 hover:underline print:hidden"
            >
              Manage &rarr;
            </Link>
          </div>
        </div>

        <div className="overflow-x-auto flex-1 max-h-80 overflow-y-auto print:max-h-none print:overflow-visible">
          <table className="w-full text-left border-collapse text-[9.5px]">
            <thead className="sticky top-0 print:static bg-slate-900 text-slate-100 uppercase tracking-wider text-[8px] font-bold">
              <tr>
                <th className="py-1.5 px-2.5">Department / Service Group</th>
                <th className="py-1.5 px-2 text-right">Patients</th>
                <th className="py-1.5 px-2 text-right">Bills</th>
                <th className="py-1.5 px-2 text-right">Specimens</th>
                <th className="py-1.5 px-2 text-right">
                  {countMode === "component" ? "Comp" : "Tests"}
                  {opIpColSuffix}
                </th>
                <th className="py-1.5 px-2 text-right">{formatAreaTestColumnHeader(recordType, countMode)}</th>
                <th className="py-1.5 px-2 text-right">Drs</th>
                <th className="py-1.5 px-2.5 text-right">Share</th>
              </tr>
            </thead>
            {filteredDepts.length === 0 ? (
              <tbody className="divide-y divide-slate-200/70">
                <tr>
                  <td colSpan={8} className="py-4 text-center text-slate-400">
                    No departments match your filter.
                  </td>
                </tr>
              </tbody>
            ) : (
              filteredDepts.map((d) => {
              const isUnmapped = d.name.toLowerCase() === "unmapped";
              const q = deptSearch.trim().toLowerCase();
              const isExpanded =
                expandedDepts.has(d.name) ||
                (q.length > 0 && !d.name.toLowerCase().includes(q));
              const nestedSgs =
                q.length > 0 && !d.name.toLowerCase().includes(q)
                  ? (d.serviceGroups || []).filter((sg) => sg.name.toLowerCase().includes(q))
                  : d.serviceGroups || [];

              return (
                <tbody key={d.name} className="divide-y divide-slate-200/70 print-no-break">
                    <tr
                      onClick={() => toggleDeptExpand(d.name)}
                      className={`hover:bg-slate-50 cursor-pointer ${isUnmapped ? "bg-amber-50/40" : ""}`}
                    >
                      <td className="py-1 px-2.5 font-bold text-slate-900">
                        <div className="flex items-center gap-1.5">
                          {isExpanded ? (
                            <ChevronDown className="h-3 w-3 text-emerald-600 shrink-0 print:hidden" />
                          ) : (
                            <ChevronRight className="h-3 w-3 text-slate-400 shrink-0 print:hidden" />
                          )}
                          <span
                            className={`h-1.5 w-1.5 rounded-full shrink-0 print:hidden ${
                              isUnmapped ? "bg-amber-500" : "bg-emerald-500"
                            }`}
                          />
                          <span className="truncate max-w-[165px] print:max-w-none print:whitespace-normal" title={d.name}>
                            {d.name}
                          </span>
                        </div>
                      </td>
                      <td className="py-1 px-2 text-right font-bold text-emerald-700 tabular-nums">
                        {d.patients.total.toLocaleString()}
                      </td>
                      <td className="py-1 px-2 text-right font-semibold text-teal-700 tabular-nums">
                        {d.bills.total.toLocaleString()}
                      </td>
                      <td className="py-1 px-2 text-right font-semibold text-purple-700 tabular-nums">
                        {d.specimens.total.toLocaleString()}
                      </td>
                      <td className="py-1 px-2 text-right tabular-nums">
                        <span className="font-bold text-blue-700">
                          {getModeSplitCounts(d, countMode).total.toLocaleString()}
                        </span>{" "}
                        {patientType === "all" && (
                          <span className="text-[8.5px] text-slate-400">
                            {formatOpIpSub(getModeSplitCounts(d, countMode), patientType)}
                          </span>
                        )}
                      </td>
                      <td className="py-1 px-2 text-right text-slate-600 tabular-nums">
                        {formatAreaTestCell(
                          getModeSplitCounts(d, countMode).rural,
                          getModeSplitCounts(d, countMode).urban,
                          recordType
                        )}
                      </td>
                      <td className="py-1 px-2 text-right text-slate-600 font-semibold tabular-nums">
                        {d.doctorsCount}
                      </td>
                      <td className="py-1 px-2.5 text-right font-semibold text-slate-600 tabular-nums">
                        {pct(getModeSplitCounts(d, countMode).total, totalTests)}
                      </td>
                    </tr>

                    {isExpanded && deptViewMode === "detailed" && (d.byDate || []).length > 0 && (
                      <>
                        {(d.byDate || []).map((dt) => (
                          <tr
                            key={`${d.name}::date::${dt.date}`}
                            className="bg-emerald-50/40 hover:bg-emerald-50/70 text-[9px] print:bg-white"
                          >
                            <td className="py-0.5 px-2.5 pl-7 border-l-2 border-teal-500 print:border-l print:border-slate-300 print:pl-5">
                              <div className="flex items-center gap-1.5">
                                <span className="px-1 py-0.2 rounded bg-teal-100 text-teal-800 text-[7.5px] font-black uppercase print:hidden">
                                  Date
                                </span>
                                <span className="font-bold text-slate-800">{dt.displayDate}</span>
                              </div>
                            </td>
                            <td className="py-0.5 px-2 text-right font-semibold text-emerald-700 tabular-nums">
                              {dt.patients.total.toLocaleString()}
                            </td>
                            <td className="py-0.5 px-2 text-right font-semibold text-teal-700 tabular-nums">
                              {dt.bills.total.toLocaleString()}
                            </td>
                            <td className="py-0.5 px-2 text-right font-semibold text-purple-700 tabular-nums">
                              {dt.specimens.total.toLocaleString()}
                            </td>
                            <td className="py-0.5 px-2 text-right tabular-nums">
                              <span className="font-semibold text-blue-700">
                                {getModeSplitCounts(dt, countMode).total.toLocaleString()}
                              </span>{" "}
                              {patientType === "all" && (
                                <span className="text-[8px] text-slate-400">
                                  {formatOpIpSub(getModeSplitCounts(dt, countMode), patientType)}
                                </span>
                              )}
                            </td>
                            <td className="py-0.5 px-2 text-right text-slate-500 tabular-nums">
                              {formatAreaTestCell(
                                getModeSplitCounts(dt, countMode).rural,
                                getModeSplitCounts(dt, countMode).urban,
                                recordType
                              )}
                            </td>
                            <td className="py-0.5 px-2 text-right text-slate-500 tabular-nums">
                              {dt.doctorsCount}
                            </td>
                            <td className="py-0.5 px-2.5 text-right text-[8.5px] text-slate-500 tabular-nums">
                              {pct(
                                getModeSplitCounts(dt, countMode).total,
                                getModeSplitCounts(d, countMode).total
                              )}
                            </td>
                          </tr>
                        ))}
                      </>
                    )}

                    {isExpanded &&
                      nestedSgs.map((sg) => (
                        <tr
                          key={`${d.name}::${sg.name}`}
                          className="bg-slate-50/75 hover:bg-emerald-50/30 text-[9px] print:bg-white"
                        >
                          <td className="py-0.5 px-2.5 pl-7 border-l-2 border-indigo-400 print:border-l print:border-slate-300 print:pl-5">
                            <div className="flex items-center gap-1.5">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shrink-0 print:hidden" />
                              <span className="font-semibold text-slate-700 truncate max-w-[155px] print:max-w-none print:whitespace-normal" title={sg.name}>
                                {sg.name}
                              </span>
                            </div>
                          </td>
                          <td className="py-0.5 px-2 text-right font-semibold text-emerald-700 tabular-nums">
                            {sg.patients.total.toLocaleString()}
                          </td>
                          <td className="py-0.5 px-2 text-right font-semibold text-teal-700 tabular-nums">
                            {sg.bills.total.toLocaleString()}
                          </td>
                          <td className="py-0.5 px-2 text-right font-semibold text-purple-700 tabular-nums">
                            {sg.specimens.total.toLocaleString()}
                          </td>
                          <td className="py-0.5 px-2 text-right tabular-nums">
                            <span className="font-semibold text-blue-700">
                              {getModeSplitCounts(sg, countMode).total.toLocaleString()}
                            </span>{" "}
                            {patientType === "all" && (
                              <span className="text-[8px] text-slate-400">
                                {formatOpIpSub(getModeSplitCounts(sg, countMode), patientType)}
                              </span>
                            )}
                          </td>
                          <td className="py-0.5 px-2 text-right text-slate-500 tabular-nums">
                            {formatAreaTestCell(
                              getModeSplitCounts(sg, countMode).rural,
                              getModeSplitCounts(sg, countMode).urban,
                              recordType
                            )}
                          </td>
                          <td className="py-0.5 px-2 text-right text-slate-500 tabular-nums">
                            {sg.doctorsCount}
                          </td>
                          <td className="py-0.5 px-2.5 text-right text-[8.5px] text-slate-500 tabular-nums">
                            {pct(
                              getModeSplitCounts(sg, countMode).total,
                              getModeSplitCounts(d, countMode).total
                            )}
                          </td>
                        </tr>
                      ))}
                </tbody>
              );
            })
          )}
        </table>
      </div>
    </div>
  );
}

export function ConsultantsPanel({
  topDoctors,
  unmappedConsultants,
  countMode = "test",
  className = "",
}: {
  topDoctors: DoctorMetric[];
  unmappedConsultants: AllMetricsDashboardResponse["configurations"]["unmappedConsultants"];
  countMode?: TestCountMode;
  className?: string;
}) {
  const [docSearch, setDocSearch] = useState("");
  const [docLimit, setDocLimit] = useState<number>(20);

  const filteredDocs = useMemo(() => {
    const q = docSearch.trim().toLowerCase();
    const list = q
      ? topDoctors.filter(
          (d) =>
            d.doctorName.toLowerCase().includes(q) || d.departmentName.toLowerCase().includes(q)
        )
      : topDoctors;
    return docLimit === 0 ? list : list.slice(0, docLimit);
  }, [topDoctors, docSearch, docLimit]);

  return (
    <div className={`bg-white rounded-lg border border-slate-200 shadow-xs flex flex-col overflow-hidden print:rounded-none print:shadow-none print:border-slate-300 print:overflow-visible ${className}`}>
      <div className="px-2.5 py-1.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 bg-slate-50/80 print:bg-slate-100">
        <div className="flex items-center gap-1.5">
          <Stethoscope className="h-3.5 w-3.5 text-teal-600 shrink-0 print:hidden" />
          <h2 className="text-[10.5px] font-black text-slate-800 uppercase tracking-wide">
            Consultants ({topDoctors.length})
          </h2>
        </div>
        <div className="flex items-center gap-1 print:hidden">
          <input
            type="text"
            value={docSearch}
            onChange={(e) => setDocSearch(e.target.value)}
            placeholder="Search doctor..."
            className="px-1.5 py-0.5 text-[9.5px] bg-slate-100 border border-slate-200 rounded-md outline-none focus:border-teal-500 w-28"
          />
          <select
            value={docLimit}
            onChange={(e) => setDocLimit(Number(e.target.value))}
            className="px-1.5 py-0.5 text-[9px] font-bold bg-slate-50 border border-slate-200 rounded-md outline-none text-slate-700"
          >
            <option value={20}>Top 20</option>
            <option value={50}>Top 50</option>
            <option value={0}>All ({topDoctors.length})</option>
          </select>
        </div>
      </div>

      {unmappedConsultants.length > 0 && (
        <div className="mx-2 mt-1.5 px-2 py-1 rounded-md bg-amber-50 border border-amber-200 flex items-center justify-between gap-2 print:hidden">
          <div className="flex items-center gap-1.5 min-w-0">
            <AlertTriangle className="h-3 w-3 text-amber-600 shrink-0" />
            <div className="text-[9.5px] text-amber-900 truncate">
              <span className="font-bold">{unmappedConsultants.length} unmapped consultant(s)</span>
            </div>
          </div>
          <Link
            href="/metrics/departments?status=unmapped"
            className="px-1.5 py-0.5 rounded bg-amber-600 text-white text-[8.5px] font-bold hover:bg-amber-700 shrink-0 print:hidden"
          >
            Map Now
          </Link>
        </div>
      )}

      <div className="overflow-x-auto flex-1 max-h-64 overflow-y-auto mt-1 print:max-h-none print:overflow-visible print:mt-0">
        <table className="w-full text-left border-collapse text-[9.5px]">
          <thead className="sticky top-0 print:static bg-slate-900 text-slate-100 uppercase tracking-wider text-[8px] font-bold">
            <tr>
              <th className="py-1.5 px-2.5">Consultant / Doctor</th>
              <th className="py-1.5 px-2">Department</th>
              <th className="py-1.5 px-2 text-right">Pts</th>
              <th className="py-1.5 px-2 text-right">Spec</th>
              <th className="py-1.5 px-2.5 text-right">
                {countMode === "component" ? "Comp" : "Tests"}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/70">
            {filteredDocs.map((doc) => (
              <tr key={doc.doctorName} className="hover:bg-slate-50">
                <td className="py-1 px-2.5">
                  <div className="font-bold text-slate-900 truncate max-w-[140px] print:max-w-none print:whitespace-normal" title={doc.doctorName}>
                    {doc.doctorName}
                  </div>
                </td>
                <td className="py-1 px-2">
                  <span
                    className={`inline-block px-1.5 py-0.2 rounded text-[8.5px] font-bold truncate max-w-[115px] print:max-w-none print:bg-transparent print:border-0 print:p-0 print:text-slate-700 ${
                      doc.isMapped
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : "bg-amber-50 text-amber-700 border border-amber-200"
                    }`}
                    title={doc.departmentName}
                  >
                    {doc.departmentName}
                  </span>
                </td>
                <td className="py-1 px-2 text-right font-semibold text-emerald-700 tabular-nums">
                  {doc.patients.toLocaleString()}
                </td>
                <td className="py-1 px-2 text-right font-semibold text-purple-700 tabular-nums">
                  {doc.specimens.toLocaleString()}
                </td>
                <td className="py-1 px-2.5 text-right font-bold text-blue-700 tabular-nums">
                  {(countMode === "component"
                    ? doc.components ?? doc.tests
                    : doc.tests
                  ).toLocaleString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function DepartmentsAndDoctorsPanels({
  departments,
  topDoctors,
  unmappedConsultants,
  totalTests,
  patientType = "all",
  recordType = "all",
  countMode = "test",
  viewMode,
  serviceGroupViewMode = "summary",
  onViewModeChange,
}: {
  departments: DepartmentUnifiedMetric[];
  topDoctors: DoctorMetric[];
  unmappedConsultants: AllMetricsDashboardResponse["configurations"]["unmappedConsultants"];
  totalTests: number;
  patientType?: "all" | "op" | "ip";
  recordType?: "all" | "rural" | "urban" | "total";
  countMode?: TestCountMode;
  viewMode?: "summary" | "detailed";
  serviceGroupViewMode?: "summary" | "detailed";
  onViewModeChange?: (mode: "summary" | "detailed") => void;
}) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-2">
      <DepartmentsPanel
        departments={departments}
        totalTests={totalTests}
        patientType={patientType}
        recordType={recordType}
        countMode={countMode}
        viewMode={viewMode}
        serviceGroupViewMode={serviceGroupViewMode}
        onViewModeChange={onViewModeChange}
        className="lg:col-span-7"
      />
      <ConsultantsPanel
        topDoctors={topDoctors}
        unmappedConsultants={unmappedConsultants}
        countMode={countMode}
        className="lg:col-span-5"
      />
    </div>
  );
}

export function SystemAndConfigFooter({ data }: { data: AllMetricsDashboardResponse }) {
  const { configurations, summary, systemModules } = data;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-2">
      {/* Masters & Rules Configuration Summary */}
      <div className="lg:col-span-2 bg-white rounded-lg border border-slate-200 shadow-xs p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[10.5px] font-black text-slate-800 uppercase tracking-wide flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
            Masters, Rules &amp; Configuration Coverage
          </h2>
          <span className="text-[9px] font-semibold text-slate-500">
            {data.datasetMeta.configuredRowsMatched.toLocaleString()} /{" "}
            {data.datasetMeta.totalRawRowsInStore.toLocaleString()} rows active
            {data.datasetMeta.excludedRowsCount > 0
              ? ` (${data.datasetMeta.excludedRowsCount.toLocaleString()} excluded)`
              : ""}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <Link
            href="/metrics/service-groups"
            className="px-2.5 py-1.5 rounded-md border border-slate-200 hover:border-emerald-300 bg-slate-50/70 transition-colors"
          >
            <div className="text-[8.5px] font-bold uppercase text-slate-500">Service Groups</div>
            <div className="text-sm font-black text-slate-800">
              {summary.activeServiceGroupsCount}/{summary.configuredServiceGroupsTotal}
            </div>
            <div className="text-[8.5px] text-emerald-700 font-semibold">
              {summary.activeCollapseRulesCount} collapse rule(s)
            </div>
          </Link>

          <Link
            href="/metrics/departments"
            className="px-2.5 py-1.5 rounded-md border border-slate-200 hover:border-emerald-300 bg-slate-50/70 transition-colors"
          >
            <div className="text-[8.5px] font-bold uppercase text-slate-500">Doctor Mappings</div>
            <div className="text-sm font-black text-slate-800">
              {summary.mappedDoctors}/{summary.totalDoctors}
            </div>
            <div
              className={`text-[8.5px] font-semibold ${
                summary.unmappedDoctors > 0 ? "text-amber-700" : "text-emerald-700"
              }`}
            >
              {summary.unmappedDoctors} unmapped
            </div>
          </Link>

          <Link
            href="/metrics/test-list"
            className="px-2.5 py-1.5 rounded-md border border-slate-200 hover:border-blue-300 bg-slate-50/70 transition-colors"
          >
            <div className="text-[8.5px] font-bold uppercase text-slate-500">Test List Master</div>
            <div className="text-sm font-black text-slate-800">
              {summary.totalTestListItems.toLocaleString()}
            </div>
            <div className="text-[8.5px] text-blue-700 font-semibold">
              {summary.mappedTestsToSpecimen} specimen-mapped
            </div>
          </Link>

          <Link
            href="/metrics/specimens"
            className="px-2.5 py-1.5 rounded-md border border-slate-200 hover:border-purple-300 bg-slate-50/70 transition-colors"
          >
            <div className="text-[8.5px] font-bold uppercase text-slate-500">Specimen Master</div>
            <div className="text-sm font-black text-slate-800">
              {summary.configuredSpecimensCount}
            </div>
            <div className="text-[8.5px] text-purple-700 font-semibold">Configured specimen types</div>
          </Link>
        </div>

        {/* Active Service Group & Collapse Pills */}
        <div className="pt-1.5 border-t border-slate-100 flex flex-wrap items-center gap-1">
          <span className="text-[8.5px] font-bold uppercase text-slate-500 mr-1">Active Groups:</span>
          {configurations.serviceGroups
            .filter((g) => g.enabled)
            .map((g) => (
              <span
                key={g.id}
                className="px-1.5 py-0.2 rounded text-[8.5px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200"
              >
                {g.name}
              </span>
            ))}
          {configurations.collapseRules
            .filter((r) => r.enabled)
            .map((r) => (
              <span
                key={r.id}
                className="px-1.5 py-0.2 rounded text-[8.5px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200"
              >
                {r.sourceGroups.join(" + ")} &rarr; {r.displayName}
              </span>
            ))}
        </div>
      </div>

      {/* Connected Workspace Modules (Data Console & Roster DB) */}
      <div className="bg-white rounded-lg border border-slate-200 shadow-xs p-2.5 flex flex-col justify-between space-y-2">
        <div>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <h2 className="text-[10.5px] font-black text-slate-800 uppercase tracking-wide flex items-center gap-1.5">
              <Database className="h-3.5 w-3.5 text-teal-600" />
              Workspace Modules
            </h2>
            <span
              className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded-full text-[8.5px] font-bold ${
                systemModules.dbConnected
                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                  : "bg-slate-100 text-slate-500 border border-slate-200"
              }`}
            >
              <CheckCircle2 className="h-2.5 w-2.5" />
              {systemModules.dbConnected ? "DB Online" : "File Store"}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5 text-[9.5px]">
            <Link
              href="/database"
              className="px-2 py-1.5 rounded-md border border-slate-200 hover:bg-slate-50 flex items-center justify-between"
            >
              <span className="text-slate-600 font-semibold">DB Records</span>
              <span className="font-black text-slate-800 tabular-nums">
                {systemModules.patientRecordsCount.toLocaleString()}
              </span>
            </Link>
            <Link
              href="/admissions"
              className="px-2 py-1.5 rounded-md border border-slate-200 hover:bg-slate-50 flex items-center justify-between"
            >
              <span className="text-slate-600 font-semibold">Admissions</span>
              <span className="font-black text-slate-800 tabular-nums">
                {systemModules.admissionsCount.toLocaleString()}
              </span>
            </Link>
            <Link
              href="/roster"
              className="px-2 py-1.5 rounded-md border border-slate-200 hover:bg-slate-50 flex items-center justify-between"
            >
              <span className="text-slate-600 font-semibold">Active Staff</span>
              <span className="font-black text-slate-800 tabular-nums">
                {systemModules.activeStaffCount.toLocaleString()}
              </span>
            </Link>
            <Link
              href="/roster/dashboard"
              className="px-2 py-1.5 rounded-md border border-slate-200 hover:bg-slate-50 flex items-center justify-between"
            >
              <span className="text-slate-600 font-semibold">Roster Shifts</span>
              <span className="font-black text-slate-800 tabular-nums">
                {systemModules.rosterSchedulesCount.toLocaleString()}
              </span>
            </Link>
          </div>
        </div>

        <div className="pt-1.5 border-t border-slate-100 flex flex-wrap gap-1 print:hidden">
          <Link
            href="/metrics/patient-count/raw-data"
            className="text-[8.5px] font-bold px-1.5 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700"
          >
            Patient Raw
          </Link>
          <Link
            href="/metrics/test-count/masters"
            className="text-[8.5px] font-bold px-1.5 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700"
          >
            Test Masters
          </Link>
          <Link
            href="/metrics/specimen-count/masters"
            className="text-[8.5px] font-bold px-1.5 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700"
          >
            Specimen Masters
          </Link>
          <Link
            href="/metrics/reports"
            className="text-[8.5px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-700 inline-flex items-center gap-1"
          >
            <CalendarClock className="h-2.5 w-2.5" /> QA Reports
          </Link>
        </div>
      </div>
    </div>
  );
}

export function DailyVolumeTablePanel({
  dailyTrend,
  recordType = "all",
  countMode = "test",
  className = "",
}: {
  dailyTrend: DailyTrendPoint[];
  recordType?: "all" | "rural" | "urban" | "total";
  countMode?: TestCountMode;
  className?: string;
}) {
  const isComp = countMode === "component";
  return (
    <div className={`bg-white rounded-lg border border-slate-200 shadow-xs flex flex-col overflow-hidden print:rounded-none print:shadow-none print:border-slate-300 print:overflow-visible ${className}`}>
      <div className="px-2.5 py-1.5 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50/80 print:bg-slate-100">
        <div className="flex items-center gap-1.5">
          <CalendarDays className="h-3.5 w-3.5 text-emerald-600 shrink-0 print:hidden" />
          <h2 className="text-[10.5px] font-black text-slate-800 uppercase tracking-wide">
            Daily Volume Summary ({dailyTrend.length} {dailyTrend.length === 1 ? "Day" : "Days"})
          </h2>
        </div>
      </div>
      <div className="overflow-x-auto flex-1 max-h-72 overflow-y-auto print:max-h-none print:overflow-visible">
        <table className="w-full text-left border-collapse text-[9.5px]">
          <thead className="sticky top-0 print:static bg-slate-900 text-slate-100 uppercase tracking-wider text-[8px] font-bold">
            <tr>
              <th className="py-1.5 px-2.5">Date</th>
              <th className="py-1.5 px-2 text-right">Patients (OP/IP)</th>
              <th className="py-1.5 px-2 text-right">Bills</th>
              <th className="py-1.5 px-2 text-right">Specimens</th>
              <th className="py-1.5 px-2 text-right">
                {isComp ? "Components (OP/IP)" : "Tests (OP/IP)"}
              </th>
              <th className="py-1.5 px-2.5 text-right">{formatAreaTestColumnHeader(recordType, countMode)}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/70">
            {dailyTrend.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-4 text-center text-slate-400">
                  No dated records match the current filters.
                </td>
              </tr>
            ) : (
              dailyTrend.map((d) => {
                const totVal = isComp ? d.components ?? d.tests : d.tests;
                const opVal = isComp ? d.opComponents ?? d.opTests : d.opTests;
                const ipVal = isComp ? d.ipComponents ?? d.ipTests : d.ipTests;
                const rurVal = isComp ? d.ruralComponents ?? d.ruralTests : d.ruralTests;
                const urbVal = isComp ? d.urbanComponents ?? d.urbanTests : d.urbanTests;
                return (
                  <tr key={d.date} className="hover:bg-slate-50">
                    <td className="py-1 px-2.5 font-bold text-slate-800 whitespace-nowrap">
                      {d.displayDate}
                    </td>
                    <td className="py-1 px-2 text-right tabular-nums">
                      <span className="font-bold text-emerald-700">{d.patients.toLocaleString()}</span>{" "}
                      <span className="text-[8.5px] text-slate-400">
                        ({d.opPatients}/{d.ipPatients})
                      </span>
                    </td>
                    <td className="py-1 px-2 text-right font-semibold text-teal-700 tabular-nums">
                      {d.bills.toLocaleString()}
                    </td>
                    <td className="py-1 px-2 text-right font-semibold text-purple-700 tabular-nums">
                      {d.specimens.toLocaleString()}
                    </td>
                    <td className="py-1 px-2 text-right tabular-nums">
                      <span className="font-bold text-blue-700">{totVal.toLocaleString()}</span>{" "}
                      <span className="text-[8.5px] text-slate-400">
                        ({opVal}/{ipVal})
                      </span>
                    </td>
                    <td className="py-1 px-2.5 text-right text-slate-600 tabular-nums">
                      {formatAreaTestCell(rurVal, urbVal, recordType)}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function DemographicsBillingTablePanel({
  demographics,
  summary,
  countMode = "test",
  className = "",
}: {
  demographics: AllMetricsDashboardResponse["demographics"];
  summary: AllMetricsDashboardResponse["summary"];
  countMode?: TestCountMode;
  className?: string;
}) {
  const isComp = countMode === "component";
  const hasFinancials = summary.totalAmount > 0 || summary.totalNetAmount > 0;
  const totalDemoPatients = useMemo(
    () => demographics.gender.reduce((acc, g) => acc + g.patients, 0),
    [demographics.gender]
  );
  const totalMetricDenom = isComp
    ? (summary.totalComponents ?? summary.totalTests).total
    : summary.totalTests.total;

  const demographicRows = [
    ...demographics.gender.map((g) => ({
      category: "Gender",
      label: g.label,
      patients: g.patients,
      tests: isComp ? g.components ?? g.tests : g.tests,
      share: pct(g.patients, totalDemoPatients),
    })),
    ...demographics.ageGroups.map((a) => ({
      category: "Age Bracket",
      label: a.label,
      patients: a.patients,
      tests: isComp ? a.components ?? a.tests : a.tests,
      share: pct(isComp ? a.components ?? a.tests : a.tests, totalMetricDenom),
    })),
    ...demographics.billTypes.map((b) => ({
      category: "Patient Category",
      label: b.label,
      patients: b.patients,
      tests: isComp ? b.components ?? b.tests : b.tests,
      share: pct(isComp ? b.components ?? b.tests : b.tests, totalMetricDenom),
    })),
    ...demographics.recordTypes.map((r) => ({
      category: "Area",
      label: r.label,
      patients: r.patients,
      tests: isComp ? r.components ?? r.tests : r.tests,
      share: pct(isComp ? r.components ?? r.tests : r.tests, totalMetricDenom),
    })),
  ];

  return (
    <div className={`bg-white rounded-lg border border-slate-200 shadow-xs flex flex-col overflow-hidden print:rounded-none print:shadow-none print:border-slate-300 print:overflow-visible ${className}`}>
      <div className="px-2.5 py-1.5 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50/80 print:bg-slate-100">
        <div className="flex items-center gap-1.5">
          <Users className="h-3.5 w-3.5 text-teal-600 shrink-0 print:hidden" />
          <h2 className="text-[10.5px] font-black text-slate-800 uppercase tracking-wide">
            Demographics &amp; Billing Table
          </h2>
        </div>
        <span className="text-[8.5px] font-bold text-slate-500 tabular-nums">
          {hasFinancials
            ? `Net: ₹${summary.totalNetAmount.toLocaleString()}`
            : `${summary.uniqueBills.total.toLocaleString()} Bills`}
        </span>
      </div>
      <div className="overflow-x-auto flex-1 max-h-72 overflow-y-auto print:max-h-none print:overflow-visible">
        <table className="w-full text-left border-collapse text-[9.5px]">
          <thead className="sticky top-0 print:static bg-slate-900 text-slate-100 uppercase tracking-wider text-[8px] font-bold">
            <tr>
              <th className="py-1.5 px-2.5">Category</th>
              <th className="py-1.5 px-2">Segment</th>
              <th className="py-1.5 px-2 text-right">Patients / Bills</th>
              <th className="py-1.5 px-2 text-right">
                {isComp ? "Comp / Amount" : "Tests / Amount"}
              </th>
              <th className="py-1.5 px-2.5 text-right">Share</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/70">
            {demographicRows.map((r) => (
              <tr key={`${r.category}::${r.label}`} className="hover:bg-slate-50">
                <td className="py-1 px-2.5 font-semibold text-slate-500">{r.category}</td>
                <td className="py-1 px-2 font-bold text-slate-800">{r.label}</td>
                <td className="py-1 px-2 text-right font-semibold text-emerald-700 tabular-nums">
                  {r.patients.toLocaleString()}
                </td>
                <td className="py-1 px-2 text-right font-semibold text-blue-700 tabular-nums">
                  {r.tests.toLocaleString()}
                </td>
                <td className="py-1 px-2.5 text-right font-medium text-slate-600 tabular-nums">
                  {r.share}
                </td>
              </tr>
            ))}
            {hasFinancials ? (
              <>
                <tr className="bg-slate-50/80">
                  <td className="py-1 px-2.5 font-semibold text-slate-500">Billing</td>
                  <td className="py-1 px-2 font-bold text-slate-800">Gross Amount</td>
                  <td className="py-1 px-2 text-right text-slate-500 tabular-nums">
                    {summary.uniqueBills.total.toLocaleString()} bills
                  </td>
                  <td className="py-1 px-2 text-right font-bold text-slate-800 tabular-nums">
                    ₹{summary.totalAmount.toLocaleString()}
                  </td>
                  <td className="py-1 px-2.5 text-right text-slate-500">—</td>
                </tr>
                <tr className="bg-amber-50/40">
                  <td className="py-1 px-2.5 font-semibold text-amber-700">Billing</td>
                  <td className="py-1 px-2 font-bold text-amber-800">Concession</td>
                  <td className="py-1 px-2 text-right text-slate-500 tabular-nums">—</td>
                  <td className="py-1 px-2 text-right font-bold text-amber-800 tabular-nums">
                    ₹{summary.totalConcession.toLocaleString()}
                  </td>
                  <td className="py-1 px-2.5 text-right text-slate-500">—</td>
                </tr>
                <tr className="bg-emerald-50/50">
                  <td className="py-1 px-2.5 font-semibold text-emerald-700">Billing</td>
                  <td className="py-1 px-2 font-bold text-emerald-800">Net Amount</td>
                  <td className="py-1 px-2 text-right text-slate-500 tabular-nums">—</td>
                  <td className="py-1 px-2 text-right font-bold text-emerald-800 tabular-nums">
                    ₹{summary.totalNetAmount.toLocaleString()}
                  </td>
                  <td className="py-1 px-2.5 text-right text-slate-500">—</td>
                </tr>
              </>
            ) : (
              <tr className="bg-slate-50/80">
                <td className="py-1 px-2.5 font-semibold text-slate-500">Billing</td>
                <td className="py-1 px-2 font-bold text-slate-700">Zero-billed / Institutional</td>
                <td className="py-1 px-2 text-right font-bold text-teal-700 tabular-nums">
                  {summary.uniqueBills.total.toLocaleString()}
                </td>
                <td className="py-1 px-2 text-right text-slate-500 tabular-nums">₹0</td>
                <td className="py-1 px-2.5 text-right text-slate-500">100.0%</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
