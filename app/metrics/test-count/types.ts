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

export interface DepartmentTestCount {
  departmentName: string;
  totalTests: number;
  opTests: number;
  ipTests: number;
  ruralTests: number;
  urbanTests: number;
  opRuralTests?: number;
  opUrbanTests?: number;
  ipRuralTests?: number;
  ipUrbanTests?: number;
}

export interface ServiceGroupTestSummary {
  serviceGroupName: string;
  totalTests: number;
  totalOp: number;
  totalIp: number;
  ruralTests: number;
  urbanTests: number;
  opRuralTests?: number;
  opUrbanTests?: number;
  ipRuralTests?: number;
  ipUrbanTests?: number;
  departments: DepartmentTestCount[];
}

export interface OverallTestSummary {
  totalRecords: number;
  totalTests: number;
  totalOpTests: number;
  totalIpTests: number;
  totalRuralTests: number;
  totalUrbanTests: number;
  totalServiceGroups: number;
  totalDepartments: number;
  reportTitle?: string;
  dateRange?: string;
}

export interface MasterTestItemDayCount {
  testName: string;
  totalTestsCount: number;
  opTestsCount: number;
  ipTestsCount: number;
  ruralTestsCount?: number;
  urbanTestsCount?: number;
  opRuralTestsCount?: number;
  opUrbanTestsCount?: number;
  ipRuralTestsCount?: number;
  ipUrbanTestsCount?: number;
}

export interface MasterDepartmentDayCount {
  departmentName: string;
  totalTestsCount: number;
  opTestsCount: number;
  ipTestsCount: number;
  ruralTestsCount?: number;
  urbanTestsCount?: number;
  opRuralTestsCount?: number;
  opUrbanTestsCount?: number;
  ipRuralTestsCount?: number;
  ipUrbanTestsCount?: number;
  tests?: MasterTestItemDayCount[];
}

export interface MasterServiceGroupDayCount {
  serviceGroupName: string;
  totalTestsCount: number;
  opTestsCount: number;
  ipTestsCount: number;
  ruralTestsCount?: number;
  urbanTestsCount?: number;
  opRuralTestsCount?: number;
  opUrbanTestsCount?: number;
  ipRuralTestsCount?: number;
  ipUrbanTestsCount?: number;
  departments: MasterDepartmentDayCount[];
  tests?: MasterTestItemDayCount[];
}

export interface DayMasterTestRecord {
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
    totalTestsCount: number;
    opTestsCount: number;
    ipTestsCount: number;
    ruralTestsCount?: number;
    urbanTestsCount?: number;
    opRuralTestsCount?: number;
    opUrbanTestsCount?: number;
    ipRuralTestsCount?: number;
    ipUrbanTestsCount?: number;
  };
}

export interface TestMasterStore {
  version: string;
  updatedAt: string;
  dates: Record<string, DayMasterTestRecord>;
}
