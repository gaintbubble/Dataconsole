export type QcLevel = "L1" | "L2" | "L3";

export type WestgardRuleCode = "1-2s" | "1-3s" | "2-2s" | "R-4s" | "4-1s" | "10x";

export type QcRunStatus = "PASS" | "WARN" | "REJECT";

export interface QcServiceGroup {
  id: string;
  name: string;
  code?: string;
  description?: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface QcInstrument {
  id: string;
  name: string;
  code: string;
  manufacturer?: string;
  department: string;
  serviceGroup: string;
  serialNo?: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface QcParameterMaster {
  id: string;
  parameterName: string;
  serviceGroup?: string;
  method: string;
  unit?: string;
  decimals: number;
  displayOrder: number;
  cvMin: number;
  cvMax: number;
  sdLimit: number;
  targetMean?: number;
  targetSd?: number;
  targetCv?: number;
  showInSummary: boolean;
  instrumentCode?: string; // "*" for all instruments, or analyzer code / id
  updatedAt: string;
}

export interface QcLotConfig {
  id: string;
  instrumentId: string;
  parameterName: string;
  serviceGroup: string;
  unit: string;
  lotNumber: string;
  expiryDate: string; // YYYY-MM-DD
  level: QcLevel;
  targetMean: number;
  targetSd: number;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface QcRunEntry {
  id: string;
  lotId: string;
  instrumentId: string;
  parameterName: string;
  level: QcLevel;
  runDate: string; // YYYY-MM-DD
  runTime: string; // HH:mm
  value: number;
  zScore: number;
  westgardStatus: QcRunStatus;
  violatedRules: WestgardRuleCode[];
  operatorName?: string;
  comment?: string;
  correctiveAction?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface QcStoreData {
  version: string;
  updatedAt: string;
  instruments: QcInstrument[];
  lots: QcLotConfig[];
  runs: QcRunEntry[];
  parameterMasters?: QcParameterMaster[];
  serviceGroups?: QcServiceGroup[];
}

export interface QcRunStatistics {
  count: number;
  observedMean: number;
  observedSd: number;
  observedCvPercent: number;
  passCount: number;
  warnCount: number;
  rejectCount: number;
  acceptRatePct: number;
}

export interface QcDashboardSummary {
  totalInstruments: number;
  activeInstruments: number;
  totalLots: number;
  activeLots: number;
  expiringSoonLots: number;
  totalRuns: number;
  passRuns: number;
  warnRuns: number;
  rejectRuns: number;
  unreviewedAlerts: number;
  complianceRatePct: number;
  ruleBreakdown: Record<WestgardRuleCode, number>;
}

export interface SavedQcFileMeta {
  id: string;
  fileName: string;
  relativePath: string;
  folderName: string;
  size: number;
  analyzerId: string;
  lotNumber: string;
  version: string;
  runsCount: number;
  paramsCount: number;
  minDate: string;
  maxDate: string;
  uploadedAt: string;
  importedToIqc?: boolean;
  importedAt?: string;
}

export interface SavedQcFileRecord extends SavedQcFileMeta {
  rawText: string;
}
