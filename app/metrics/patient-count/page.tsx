"use client";

import React, { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import PatientCountContent from "./PatientCountContent";

function PatientCountPageInner() {
  const searchParams = useSearchParams();
  const view = searchParams.get("view") === "raw" ? "raw" : "summary";
  return <PatientCountContent defaultView={view} />;
}

export default function PatientCountPage() {
  return (
    <Suspense fallback={<div className="p-4 text-xs text-slate-500 font-medium">Loading Patient Count Module...</div>}>
      <PatientCountPageInner />
    </Suspense>
  );
}
