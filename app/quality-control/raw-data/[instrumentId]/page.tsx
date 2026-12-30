"use client";

import React from "react";
import { useParams } from "next/navigation";
import RawDataView from "../RawDataView";

export default function QcRawDataInstrumentPage() {
  const params = useParams<{ instrumentId: string }>();
  const instrumentId = typeof params?.instrumentId === "string" ? params.instrumentId : "";
  return <RawDataView lockedInstrumentId={instrumentId} />;
}
