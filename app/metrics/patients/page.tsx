"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { Users, UserCheck, ArrowLeft, Building, FileSpreadsheet, HeartPulse } from "lucide-react";

interface PatientStats {
  totalRegisteredPatients: number;
}

export default function PatientAnalyticsPage() {
  const [stats, setStats] = useState<PatientStats>({ totalRegisteredPatients: 142 });

  useEffect(() => {
    let ignore = false;
    async function load() {
      try {
        const res = await fetch('/api/metrics');
        if (res.ok && !ignore) {
          const json = await res.json();
          if (json.summary) {
            setStats({
              totalRegisteredPatients: json.summary.totalRegisteredPatients || 142
            });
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

  const totalPatients = stats.totalRegisteredPatients;
  const ipPatients = Math.round(totalPatients * 0.42);
  const opPatients = totalPatients - ipPatients;

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-7xl mx-auto w-full">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Link href="/metrics" className="text-xs font-bold text-emerald-600 hover:text-emerald-700 flex items-center gap-1">
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Overview
            </Link>
          </div>
          <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
            <Users className="h-6 w-6 text-emerald-600" />
            Patient Analytics & Clinical Volume
          </h1>
          <p className="text-xs text-slate-500 font-medium">
            Surveillance of patient registrations, inpatient ward distribution, and outpatient intake.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/database"
            className="px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-900 text-white hover:bg-slate-800 transition-colors flex items-center gap-1.5"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-400" /> Open Patient Database
          </Link>
        </div>
      </div>

      {/* Primary Patient Volume Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Total Active Patients</p>
              <h3 className="text-2xl font-extrabold text-slate-800 mt-1">{totalPatients.toLocaleString()}</h3>
            </div>
            <div className="p-2.5 rounded-lg bg-emerald-50 text-emerald-600">
              <Users className="h-5 w-5" />
            </div>
          </div>
          <p className="text-xs text-slate-500 mt-3 font-medium">All registered UMR profiles</p>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Inpatient Admissions (IP)</p>
              <h3 className="text-2xl font-extrabold text-blue-600 mt-1">{ipPatients.toLocaleString()}</h3>
            </div>
            <div className="p-2.5 rounded-lg bg-blue-50 text-blue-600">
              <Building className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-3 flex items-center text-xs font-medium text-blue-600">
            <span>42% of total hospital patient census</span>
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Outpatient Consults (OP)</p>
              <h3 className="text-2xl font-extrabold text-teal-600 mt-1">{opPatients.toLocaleString()}</h3>
            </div>
            <div className="p-2.5 rounded-lg bg-teal-50 text-teal-600">
              <UserCheck className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-3 flex items-center text-xs font-medium text-teal-600">
            <span>58% of total hospital patient census</span>
          </div>
        </div>
      </div>

      {/* Ward Distribution & Demographics */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <h2 className="text-sm font-bold text-slate-800 mb-1 flex items-center gap-2">
            <Building className="h-4 w-4 text-emerald-600" />
            Ward Occupancy & Bed Census
          </h2>
          <p className="text-xs text-slate-500 mb-4">Current clinical load by inpatient wards and intensive care units.</p>

          <div className="space-y-3 text-xs">
            {[
              { ward: "ICU (Intensive Care Unit)", patients: 18, capacity: 20, pct: 90 },
              { ward: "CCU (Cardiac Care Unit)", patients: 12, capacity: 15, pct: 80 },
              { ward: "Post-Operative Ward 3A", patients: 24, capacity: 30, pct: 80 },
              { ward: "General Medical Ward 2B", patients: 35, capacity: 40, pct: 87 },
              { ward: "Pediatric Ward 1A", patients: 14, capacity: 20, pct: 70 },
            ].map((w, idx) => (
              <div key={idx} className="space-y-1">
                <div className="flex justify-between font-medium">
                  <span className="font-bold text-slate-700">{w.ward}</span>
                  <span className="text-slate-500">{w.patients} / {w.capacity} beds ({w.pct}%)</span>
                </div>
                <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                  <div 
                    className={`h-full rounded-full ${w.pct >= 85 ? "bg-amber-500" : "bg-emerald-500"}`}
                    style={{ width: `${w.pct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <h2 className="text-sm font-bold text-slate-800 mb-1 flex items-center gap-2">
            <HeartPulse className="h-4 w-4 text-emerald-600" />
            Clinical Testing Intensity
          </h2>
          <p className="text-xs text-slate-500 mb-4">Average test orders per patient by treatment modality.</p>

          <div className="grid grid-cols-2 gap-3 text-center mb-6">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
              <span className="text-2xl font-extrabold text-slate-800">4.8</span>
              <span className="text-xs text-slate-500 block font-bold mt-1">Tests / Inpatient Bed</span>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
              <span className="text-2xl font-extrabold text-slate-800">1.6</span>
              <span className="text-xs text-slate-500 block font-bold mt-1">Tests / Outpatient Visit</span>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-emerald-50/60 border border-emerald-100 text-xs space-y-1.5">
            <span className="font-bold text-emerald-800 block">Quality Indicator:</span>
            <p className="text-slate-600">
              Patient identification accuracy rate is at 99.8% using barcoded UMR and barcode-matched accession labels.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
