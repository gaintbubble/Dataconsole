"use client";

import React, { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import TestCountContent from "./TestCountContent";

function TestCountPageInner() {
  const searchParams = useSearchParams();
  const view = searchParams.get("view") === "raw" ? "raw" : "summary";
  return <TestCountContent defaultView={view} />;
}

export default function TestCountPage() {
  return (
    <Suspense fallback={<div className="p-4 text-xs text-slate-500 font-medium">Loading Test Count Module...</div>}>
      <TestCountPageInner />
    </Suspense>
  );
}
