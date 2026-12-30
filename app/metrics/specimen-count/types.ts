export interface DiagnosticRow {
  id: string;
  billType: string;
  umrNo: string;
  billNo: string;
  admnNo: string;
  billDt: string;
  patientName: string;
  resPersonName: string;
  imrDt: string;
  imrNo: string;
  gender: string;
  age: string;
  doctorName: string;
  departmentName: string;
  serviceGroupName: string;
  originalServiceGroupName?: string;
  serviceDeptName: string;
  serviceName: string;
  serviceTypeName: string;
  amount: number;
  concessionAmount: number;
  netAmount: number;
  createdBy: string;
  recordTypeName: string;
  companyName: string;
  locationName: string;
  specimenNo?: string;
  specimenName?: string;
  sampleType?: string;
  accessionNo?: string;
  barcode?: string;
}

export interface DepartmentSpecimenCount {
  departmentName: string;
  totalSpecimens: number;
  opSpecimens: number;
  ipSpecimens: number;
  ruralSpecimens: number;
  urbanSpecimens: number;
  opRuralSpecimens?: number;
  opUrbanSpecimens?: number;
  ipRuralSpecimens?: number;
  ipUrbanSpecimens?: number;
}

export interface ServiceGroupSpecimenSummary {
  serviceGroupName: string;
  totalSpecimens: number;
  totalOp: number;
  totalIp: number;
  ruralSpecimens: number;
  urbanSpecimens: number;
  opRuralSpecimens?: number;
  opUrbanSpecimens?: number;
  ipRuralSpecimens?: number;
  ipUrbanSpecimens?: number;
  departments: DepartmentSpecimenCount[];
}

export interface OverallSpecimenSummary {
  totalRecords: number;
  totalSpecimens: number;
  totalOpSpecimens: number;
  totalIpSpecimens: number;
  totalRuralSpecimens: number;
  totalUrbanSpecimens: number;
  totalServiceGroups: number;
  totalDepartments: number;
  reportTitle?: string;
  dateRange?: string;
}

export interface MasterSpecimenItemDayCount {
  specimenName: string;
  totalSpecimensCount: number;
  opSpecimensCount: number;
  ipSpecimensCount: number;
  ruralSpecimensCount?: number;
  urbanSpecimensCount?: number;
  opRuralSpecimensCount?: number;
  opUrbanSpecimensCount?: number;
  ipRuralSpecimensCount?: number;
  ipUrbanSpecimensCount?: number;
}

export interface MasterDepartmentDayCount {
  departmentName: string;
  totalSpecimensCount: number;
  opSpecimensCount: number;
  ipSpecimensCount: number;
  ruralSpecimensCount?: number;
  urbanSpecimensCount?: number;
  opRuralSpecimensCount?: number;
  opUrbanSpecimensCount?: number;
  ipRuralSpecimensCount?: number;
  ipUrbanSpecimensCount?: number;
  specimens?: MasterSpecimenItemDayCount[];
}

export interface MasterServiceGroupDayCount {
  serviceGroupName: string;
  totalSpecimensCount: number;
  opSpecimensCount: number;
  ipSpecimensCount: number;
  ruralSpecimensCount?: number;
  urbanSpecimensCount?: number;
  opRuralSpecimensCount?: number;
  opUrbanSpecimensCount?: number;
  ipRuralSpecimensCount?: number;
  ipUrbanSpecimensCount?: number;
  departments: MasterDepartmentDayCount[];
  specimens?: MasterSpecimenItemDayCount[];
}

export interface DayMasterSpecimenRecord {
  date: string; // YYYY-MM-DD
  displayDate: string; // DD-MMM-YYYY
  year: number;
  month: number;
  day: number;
  monthKey: string; // YYYY-MM
  sourceFile?: string;
  updatedAt: string;
  serviceGroups: MasterServiceGroupDayCount[];
  totals: {
    totalSpecimensCount: number;
    opSpecimensCount: number;
    ipSpecimensCount: number;
    ruralSpecimensCount?: number;
    urbanSpecimensCount?: number;
    opRuralSpecimensCount?: number;
    opUrbanSpecimensCount?: number;
    ipRuralSpecimensCount?: number;
    ipUrbanSpecimensCount?: number;
  };
}

export interface SpecimenMasterStore {
  version: string;
  updatedAt: string;
  deletedDates?: string[];
  dates: Record<string, DayMasterSpecimenRecord>;
}

export interface ServiceGroupCollapseRule {
  id: string;
  displayName: string;
  sourceGroups: string[];
  enabled: boolean;
}
