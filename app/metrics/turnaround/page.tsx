"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { Clock, CheckCircle, ArrowLeft, Zap, ShieldAlert } from "lucide-react";

interface TatItem {
  category: string;
  targetHours: number;
  actualHours: number;
  compliance: number;
}

export default function TurnaroundTimePage() {
  const [categories, setCategories] = useState<TatItem[]>([
    { category: "STAT / Emergency Tests", targetHours: 1.0, actualHours: 0.8, compliance: 98.4 },
    { category: "Inpatient (IP) Routine", targetHours: 3.0, actualHours: 2.2, compliance: 96.8 },
    { category: "Outpatient (OP) Routine", targetHours: 4.0, actualHours: 2.9, compliance: 97.5 },
    { category: "Specialized Microbiology", targetHours: 24.0, actualHours: 21.5, compliance: 94.2 },
    { category: "Histopathology Biopsies", targetHours: 48.0, actualHours: 42.0, compliance: 95.1 },
  ]);

  useEffect(() => {
    let ignore = false;
    async function load() {
      try {
        const res = await fetch('/api/metrics');
        if (res.ok && !ignore) {
          const json = await res.json();
          if (json.tatBreakdown) {
            setCategories(json.tatBreakdown);
          }
        }
      } catch (err) {
        if (!ignore) {
          console.error(err);
        }
      }
    }
    load();
    return () => {
      ignore = true;
    };
  }, []);

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-7xl mx-auto w-full">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Link href="/metrics" className="text-xs font-bold text-emerald-600 hover:text-emerald-700 flex items-center gap-1">
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Overview
            </Link>
          </div>
          <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
            <Clock className="h-6 w-6 text-emerald-600" />
            Turnaround Time (TAT) Surveillance
          </h1>
          <p className="text-xs text-slate-500 font-medium">
            Benchmarking laboratory accession-to-verification speed against clinical accreditation standards.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1.5">
            <Zap className="h-3.5 w-3.5 text-emerald-600" /> SLA Target: 95%+
          </span>
        </div>
      </div>

      {/* SLA Category Performance Breakdown */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {categories.map((cat, i) => {
          const isCompliant = cat.compliance >= 95;
          const ratio = Math.min(100, Math.round((cat.actualHours / cat.targetHours) * 100));

          return (
            <div key={i} className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between">
                  <h3 className="text-sm font-bold text-slate-800 pr-2">{cat.category}</h3>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${isCompliant ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>
                    {cat.compliance}% SLA
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
                  <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                    <span className="text-[10px] text-slate-500 font-bold block uppercase">Target SLA</span>
                    <span className="text-base font-extrabold text-slate-700">{cat.targetHours}h</span>
                  </div>
                  <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                    <span className="text-[10px] text-slate-500 font-bold block uppercase">Actual Avg</span>
                    <span className={`text-base font-extrabold ${cat.actualHours <= cat.targetHours ? "text-emerald-600" : "text-amber-600"}`}>
                      {cat.actualHours}h
                    </span>
                  </div>
                </div>

                <div className="mt-4">
                  <div className="flex justify-between text-[11px] text-slate-500 font-medium mb-1">
                    <span>Target consumption</span>
                    <span className="font-bold text-slate-700">{ratio}%</span>
                  </div>
                  <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden">
                    <div 
                      className={`h-full rounded-full transition-all ${ratio <= 100 ? "bg-emerald-500" : "bg-red-500"}`}
                      style={{ width: `${Math.min(100, ratio)}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                <span className="flex items-center gap-1 text-emerald-600 font-semibold">
                  <CheckCircle className="h-3.5 w-3.5" /> Within Tolerance
                </span>
                <span>Active Track</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Delay Root Cause & Optimization Guide */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <h2 className="text-sm font-bold text-slate-800 mb-1 flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-emerald-600" />
            Turnaround Bottleneck Analysis
          </h2>
          <p className="text-xs text-slate-500 mb-4">Primary factors impacting test turnaround during peak operation hours.</p>

          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-100">
              <span className="font-semibold text-slate-700">Specimen Transport & Phlebotomy Handover</span>
              <span className="font-bold text-slate-800">22% of total cycle</span>
            </div>
            <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-100">
              <span className="font-semibold text-slate-700">Centrifugation & Pre-analytical Preparation</span>
              <span className="font-bold text-slate-800">18% of total cycle</span>
            </div>
            <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-100">
              <span className="font-semibold text-slate-700">Analyzer Processing & Measurement</span>
              <span className="font-bold text-slate-800">42% of total cycle</span>
            </div>
            <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-100">
              <span className="font-semibold text-slate-700">Pathologist Technical Verification & Sign-off</span>
              <span className="font-bold text-slate-800">18% of total cycle</span>
            </div>
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-800 mb-1">Active TAT Improvement Goals</h2>
            <p className="text-xs text-slate-500 mb-4">Quarterly performance objectives set by Laboratory Directorate.</p>
            
            <div className="space-y-3">
              <div className="border-l-4 border-emerald-500 pl-3 py-1">
                <h4 className="text-xs font-bold text-slate-800">STAT Troponin & Cardiac Panels</h4>
                <p className="text-xs text-slate-500">Achieve &lt; 45 minutes door-to-result for all emergency cardiac orders.</p>
              </div>
              <div className="border-l-4 border-blue-500 pl-3 py-1">
                <h4 className="text-xs font-bold text-slate-800">Automated Reflex Testing</h4>
                <p className="text-xs text-slate-500">Enable automatic reflex rules for abnormal urine cultures to eliminate manual re-queuing.</p>
              </div>
              <div className="border-l-4 border-teal-500 pl-3 py-1">
                <h4 className="text-xs font-bold text-slate-800">Duty Roster Synchronization</h4>
                <p className="text-xs text-slate-500">Align shift handovers in Roster module with peak specimen intake hours.</p>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100">
            <Link href="/roster" className="text-xs font-bold text-emerald-600 hover:text-emerald-700 flex items-center justify-center gap-1">
              Coordinate Duty Rosters with Peak Hours &rarr;
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
