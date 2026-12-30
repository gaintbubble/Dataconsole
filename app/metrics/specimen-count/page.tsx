"use client";

import React, { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import SpecimenCountContent from "./SpecimenCountContent";

function SpecimenCountPageInner() {
  const searchParams = useSearchParams();
  const view = searchParams.get("view") === "raw" ? "raw" : "summary";
  return <SpecimenCountContent defaultView={view} />;
}

export default function SpecimenCountPage() {
  return (
    <Suspense fallback={<div className="p-4 text-xs text-slate-500 font-medium">Loading Specimen Count Module...</div>}>
      <SpecimenCountPageInner />
    </Suspense>
  );
}
