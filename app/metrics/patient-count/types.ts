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

export interface DepartmentGroupCount {
  departmentName: string;
  uniqueBillCount: number;
  uniqueUmrCount: number;
  totalTests: number;
  ipBillsCount: number;
  opBillsCount: number;
  ipUmrCount: number;
  opUmrCount: number;
  bills: string[];
  umrs: string[];
  patientList: Array<{
    umrNo: string;
    patientName: string;
    billNo: string;
    billType: string;
    doctorName: string;
    gender: string;
    age: string;
  }>;
}

export interface ServiceGroupSummary {
  serviceGroupName: string;
  totalUniqueBills: number;
  totalUniqueUmrs: number;
  totalTests: number;
  totalOp: number;
  totalIp: number;
  totalCount: number;
  departments: DepartmentGroupCount[];
}

export interface ServiceGroupCollapseRule {
  id: string;
  displayName: string;
  sourceGroups: string[];
  enabled: boolean;
  createdAt: string;
}

export interface OverallSummary {
  totalRecords: number;
  overallUniqueBills: number;
  overallUniqueUmrs: number;
  totalServiceGroups: number;
  totalDepartments: number;
  totalIpBills: number;
  totalOpBills: number;
  totalIpUmrs: number;
  totalOpUmrs: number;
  reportTitle: string;
  dateRange: string;
}

