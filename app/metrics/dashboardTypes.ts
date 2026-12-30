export interface SplitMetricCounts {
  total: number;
  op: number;
  ip: number;
  rural: number;
  urban: number;
  opRural: number;
  opUrban: number;
  ipRural: number;
  ipUrban: number;
}

export interface NestedBreakdownMetric {
  name: string;
  patients: SplitMetricCounts;
  bills: SplitMetricCounts;
  specimens: SplitMetricCounts;
  tests: SplitMetricCounts;
  components?: SplitMetricCounts;
  testTypesCount: number;
  doctorsCount: number;
}

export interface DateBreakdownMetric {
  date: string;
  displayDate: string;
  patients: SplitMetricCounts;
  bills: SplitMetricCounts;
  specimens: SplitMetricCounts;
  tests: SplitMetricCounts;
  components?: SplitMetricCounts;
  testTypesCount: number;
  doctorsCount: number;
}

export interface ServiceGroupUnifiedMetric {
  name: string;
  isCollapsed: boolean;
  sourceGroups: string[];
  patients: SplitMetricCounts; // Unique UMRs
  bills: SplitMetricCounts;    // Unique Bills
  specimens: SplitMetricCounts;
  tests: SplitMetricCounts;
  components?: SplitMetricCounts;
  departmentCount: number;
  testTypesCount: number;
  specimenTypesCount: number;
  rawRowsCount: number;
  departments: NestedBreakdownMetric[];
  byDate: DateBreakdownMetric[];
  specimenBreakdown: SpecimenBreakdownMetric[];
}

export interface DepartmentUnifiedMetric {
  name: string;
  patients: SplitMetricCounts;
  bills: SplitMetricCounts;
  specimens: SplitMetricCounts;
  tests: SplitMetricCounts;
  components?: SplitMetricCounts;
  serviceGroupsCount: number;
  doctorsCount: number;
  serviceGroups: NestedBreakdownMetric[];
  byDate: DateBreakdownMetric[];
  specimenBreakdown: SpecimenBreakdownMetric[];
}

export interface SpecimenBreakdownMetric {
  name: string;
  code: string;
  color: string;
  count: SplitMetricCounts;
  testsCount: number;
  componentsCount?: number;
  serviceGroups: string[];
  byDepartment?: Array<{
    name: string;
    count: SplitMetricCounts;
    testsCount: number;
    componentsCount?: number;
  }>;
}

export interface TestBreakdownMetric {
  testName: string;
  serviceGroupName: string;
  specimenName: string;
  specimenColor: string;
  count: SplitMetricCounts;
  componentCount?: number;
  components?: string[];
  uniqueBills: number;
  uniquePatients: number;
}

export interface ComponentBreakdownMetric {
  componentName: string;
  serviceGroupName: string;
  sourceTests: string[];
  count: SplitMetricCounts;
  uniqueBills: number;
  uniquePatients: number;
}

export interface DoctorMetric {
  doctorName: string;
  departmentName: string;
  isMapped: boolean;
  patients: number;
  bills: number;
  specimens: number;
  tests: number;
  opTests: number;
  ipTests: number;
  components?: number;
  opComponents?: number;
  ipComponents?: number;
}

export interface DailyTrendPoint {
  date: string;        // YYYY-MM-DD
  displayDate: string; // DD-MMM-YYYY
  monthKey: string;    // YYYY-MM
  patients: number;    // unique UMR
  bills: number;       // unique Bills
  specimens: number;
  tests: number;
  components?: number;
  opPatients: number;
  ipPatients: number;
  opTests: number;
  ipTests: number;
  ruralTests: number;
  urbanTests: number;
  opComponents?: number;
  ipComponents?: number;
  ruralComponents?: number;
  urbanComponents?: number;
}

export interface DemographicBucket {
  label: string;
  patients: number;
  tests: number;
  components?: number;
}

export interface UnmappedConsultantItem {
  id: string;
  doctorName: string;
  recordCount: number;
  sampleDate?: string;
  samplePatient?: string;
  sampleService?: string;
}

export interface AllMetricsDashboardResponse {
  success: boolean;
  generatedAt: string;
  datasetMeta: {
    reportTitle: string;
    fileName: string;
    updatedAt: string;
    totalRawRowsInStore: number;
    configuredRowsMatched: number;
    excludedRowsCount: number;
    availableMonths: string[];
    availableDates: Array<{ iso: string; display: string }>;
    appliedFilters: {
      from: string;
      to: string;
      month: string;
      patientType: "all" | "op" | "ip";
      recordType: "all" | "rural" | "urban" | "total";
      serviceGroups: string[];
      departments: string[];
      specimens: string[];
    };
  };
  summary: {
    // Primary diagnostic KPIs (deduplicated across filtered selection)
    uniquePatients: SplitMetricCounts; // Unique UMRs
    uniqueBills: SplitMetricCounts;    // Unique Bills
    serviceGroupBillsSum: SplitMetricCounts; // Sum of unique bills per SG (matches Patient Count Day/Master sheet totals)
    serviceGroupUmrsSum: SplitMetricCounts;  // Sum of unique UMRs per SG
    totalSpecimens: SplitMetricCounts;
    totalTests: SplitMetricCounts;
    totalComponents?: SplitMetricCounts;
    avgTestsPerBill: number;
    avgTestsPerPatient: number;
    avgComponentsPerBill?: number;
    avgComponentsPerTest?: number;
    avgSpecimensPerBill: number;
    // Coverage & configuration counts
    activeServiceGroupsCount: number;
    configuredServiceGroupsTotal: number;
    activeCollapseRulesCount: number;
    activeDepartmentsCount: number;
    totalConfiguredDepartments: number;
    totalDoctors: number;
    mappedDoctors: number;
    unmappedDoctors: number;
    totalTestListItems: number;
    mappedTestsToSpecimen: number;
    unmappedTestsToSpecimen: number;
    configuredSpecimensCount: number;
    // Financial totals (if present in data)
    totalAmount: number;
    totalConcession: number;
    totalNetAmount: number;
    // Backward-compatible summary key for existing sub-pages
    totalRegisteredPatients: number;
  };
  serviceGroups: ServiceGroupUnifiedMetric[];
  departments: DepartmentUnifiedMetric[];
  specimens: SpecimenBreakdownMetric[];
  tests: TestBreakdownMetric[];
  components?: ComponentBreakdownMetric[];
  topDoctors: DoctorMetric[];
  dailyTrend: DailyTrendPoint[];
  demographics: {
    gender: DemographicBucket[];
    ageGroups: DemographicBucket[];
    billTypes: DemographicBucket[];
    recordTypes: DemographicBucket[];
  };
  configurations: {
    serviceGroups: Array<{ id: string; name: string; enabled: boolean }>;
    collapseRules: Array<{ id: string; displayName: string; sourceGroups: string[]; enabled: boolean }>;
    unmappedConsultants: UnmappedConsultantItem[];
    specimenCatalog: Array<{ id: string; name: string; code?: string; color?: string }>;
  };
  filterOptions: {
    serviceGroups: string[];
    departments: string[];
    specimens: string[];
  };
  systemModules: {
    dbConnected: boolean;
    patientRecordsCount: number;
    admissionsCount: number;
    mappingDictionaryCount: number;
    activeStaffCount: number;
    rosterDepartmentsCount: number;
    rosterSchedulesCount: number;
    holidaysCount: number;
  };
  // Kept for compatibility with /metrics/turnaround
  tatBreakdown: Array<{
    category: string;
    targetHours: number;
    actualHours: number;
    compliance: number;
  }>;
}
