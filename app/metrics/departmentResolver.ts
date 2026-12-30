import { getMetricsDocument, saveMetricsDocument } from "@/app/lib/metricsStore";

export interface DepartmentConfigItem {
  id: string;
  name: string;
  code?: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DoctorDepartmentMapping {
  id: string;
  doctorName: string;
  sourceDepartment?: string;
  departmentId: string;
  departmentName: string;
  createdAt: string;
  updatedAt: string;
}

export interface MetricsDepartmentsStore {
  version: string;
  updatedAt: string;
  departments: DepartmentConfigItem[];
  mappings: DoctorDepartmentMapping[];
}

export const METRICS_DEPARTMENTS_KEY = "metrics-departments";

const DEFAULT_DEPARTMENTS: Array<{ name: string; code: string }> = [
  { name: "GENERAL MEDICINE", code: "MED" },
  { name: "GENERAL SURGERY", code: "SURG" },
  { name: "ORTHOPAEDICS", code: "ORTHO" },
  { name: "OBSTETRICS", code: "OBST" },
  { name: "GYNAECOLOGY", code: "GYN" },
  { name: "PAEDIATRICS", code: "PAED" },
  { name: "ENT", code: "ENT" },
  { name: "OPHTHALMOLOGY", code: "OPHTH" },
  { name: "DERMATOLOGY, VENEREOLOGY AND LEPROSY(DVL)", code: "DVL" },
  { name: "DENTAL AND ORAL SURGERY", code: "DENT" },
  { name: "RESPIRATORY MEDICINE", code: "RESP" },
  { name: "PSYCHIATRY", code: "PSYCH" },
  { name: "CARDIOLOGY", code: "CARD" },
  { name: "UROLOGY", code: "URO" },
  { name: "MEDICAL ONCOLOGY", code: "MEDONC" },
  { name: "SURGICAL ONCOLOGY", code: "SURGONC" },
  { name: "RADIATION ONCOLOGY", code: "RADONC" },
  { name: "NEURO SURGERY", code: "NEURO" },
  { name: "EMERGENCY MEDICINE", code: "EMERG" },
];

const DEPT_KEYWORD_ALIASES: Array<{ keywords: string[]; deptName: string }> = [
  { keywords: ["general medicine", "gen med"], deptName: "GENERAL MEDICINE" },
  { keywords: ["general surgery", "gen surg"], deptName: "GENERAL SURGERY" },
  { keywords: ["orthopaed", "orthoped", "ortho"], deptName: "ORTHOPAEDICS" },
  { keywords: ["obst"], deptName: "OBSTETRICS" },
  { keywords: ["gynec", "gynaec", "gyn"], deptName: "GYNAECOLOGY" },
  { keywords: ["paediat", "pediat", "paed"], deptName: "PAEDIATRICS" },
  { keywords: ["ophthalm"], deptName: "OPHTHALMOLOGY" },
  { keywords: ["respiratory", "pulmon", "tb", "chest"], deptName: "RESPIRATORY MEDICINE" },
  { keywords: ["psychiat"], deptName: "PSYCHIATRY" },
  { keywords: ["cardio"], deptName: "CARDIOLOGY" },
  { keywords: ["neuro"], deptName: "NEURO SURGERY" },
  { keywords: ["urolog"], deptName: "UROLOGY" },
  { keywords: ["dental", "oral surgery"], deptName: "DENTAL AND ORAL SURGERY" },
  { keywords: ["surgical oncology"], deptName: "SURGICAL ONCOLOGY" },
  { keywords: ["radiation oncology"], deptName: "RADIATION ONCOLOGY" },
  { keywords: ["medical oncology"], deptName: "MEDICAL ONCOLOGY" },
  { keywords: ["emergency", "casualty"], deptName: "EMERGENCY MEDICINE" },
  {
    keywords: ["dvl", "dermat", "venereolog", "leprosy"],
    deptName: "DERMATOLOGY, VENEREOLOGY AND LEPROSY(DVL)",
  },
  { keywords: ["ent"], deptName: "ENT" },
];

export function normalizeDoctorKey(name: string): string {
  return (name || "")
    .trim()
    .toLowerCase()
    .replace(/^dr\.?\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function createDefaultStore(): MetricsDepartmentsStore {
  const now = new Date().toISOString();
  return {
    version: "1.0",
    updatedAt: now,
    departments: DEFAULT_DEPARTMENTS.map((d, idx) => ({
      id: `dept-${idx + 1}`,
      name: d.name,
      code: d.code,
      enabled: true,
      createdAt: now,
      updatedAt: now,
    })),
    mappings: [],
  };
}

export async function getStoredMetricsDepartments(): Promise<MetricsDepartmentsStore> {
  const parsed = await getMetricsDocument<Partial<MetricsDepartmentsStore> | null>(
    METRICS_DEPARTMENTS_KEY,
    null
  );
  if (parsed && typeof parsed === "object") {
    return {
      version: parsed.version || "1.0",
      updatedAt: parsed.updatedAt || new Date().toISOString(),
      departments: Array.isArray(parsed.departments) ? parsed.departments : [],
      mappings: Array.isArray(parsed.mappings) ? parsed.mappings : [],
    };
  }
  const initial = createDefaultStore();
  await saveMetricsDocument(METRICS_DEPARTMENTS_KEY, initial);
  return initial;
}

export async function saveStoredMetricsDepartments(
  store: MetricsDepartmentsStore
): Promise<void> {
  store.updatedAt = new Date().toISOString();
  await saveMetricsDocument(METRICS_DEPARTMENTS_KEY, store);
}

function autoMatchDepartment(
  doctorName: string,
  deptByLowerName: Map<string, DepartmentConfigItem>
): DepartmentConfigItem | null {
  const lower = normalizeDoctorKey(doctorName);
  for (const [deptLower, deptObj] of deptByLowerName.entries()) {
    if (deptObj.enabled && deptLower.length >= 3 && lower.includes(deptLower)) {
      return deptObj;
    }
  }
  for (const rule of DEPT_KEYWORD_ALIASES) {
    if (rule.keywords.some((kw) => lower.includes(kw))) {
      const matched = deptByLowerName.get(rule.deptName.toLowerCase());
      if (matched && matched.enabled) return matched;
    }
  }
  return null;
}

export async function bulkImportDoctorMappings(
  entries: Array<{ doctorName: string; departmentName: string }>,
  overwriteExisting = true
): Promise<{
  store: MetricsDepartmentsStore;
  addedDepartments: number;
  addedMappings: number;
  updatedMappings: number;
}> {
  const store = await getStoredMetricsDepartments();
  const now = new Date().toISOString();

  const deptByLowerName = new Map<string, DepartmentConfigItem>();
  store.departments.forEach((d) => deptByLowerName.set(d.name.trim().toLowerCase(), d));

  const mappingByKey = new Map<string, DoctorDepartmentMapping>();
  store.mappings.forEach((m) => mappingByKey.set(normalizeDoctorKey(m.doctorName), m));

  let addedDepartments = 0;
  let addedMappings = 0;
  let updatedMappings = 0;

  for (const entry of entries) {
    const rawDoc = String(entry.doctorName || "").trim();
    const rawDept = String(entry.departmentName || "").trim();
    if (!rawDoc || !rawDept) continue;

    const deptKey = rawDept.toLowerCase();
    let deptObj = deptByLowerName.get(deptKey);
    if (!deptObj) {
      deptObj = {
        id: `dept-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        name: rawDept,
        code: "",
        enabled: true,
        createdAt: now,
        updatedAt: now,
      };
      store.departments.push(deptObj);
      deptByLowerName.set(deptKey, deptObj);
      addedDepartments++;
    } else if (!deptObj.enabled) {
      deptObj.enabled = true;
      deptObj.updatedAt = now;
    }

    const docKey = normalizeDoctorKey(rawDoc);
    const existing = mappingByKey.get(docKey);
    if (!existing) {
      const newMap: DoctorDepartmentMapping = {
        id: `docmap-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        doctorName: rawDoc,
        sourceDepartment: "",
        departmentId: deptObj.id,
        departmentName: deptObj.name,
        createdAt: now,
        updatedAt: now,
      };
      store.mappings.push(newMap);
      mappingByKey.set(docKey, newMap);
      addedMappings++;
    } else if (overwriteExisting || !existing.departmentId) {
      if (existing.departmentId !== deptObj.id || existing.departmentName !== deptObj.name) {
        existing.departmentId = deptObj.id;
        existing.departmentName = deptObj.name;
        existing.updatedAt = now;
        updatedMappings++;
      }
    }
  }

  store.departments.sort((a, b) => a.name.localeCompare(b.name));
  store.mappings.sort((a, b) => a.doctorName.localeCompare(b.doctorName));
  await saveStoredMetricsDepartments(store);

  return { store, addedDepartments, addedMappings, updatedMappings };
}

export async function syncDoctorsFromDiagnosticData(): Promise<{
  store: MetricsDepartmentsStore;
  addedCount: number;
}> {
  const [store, raw] = await Promise.all([
    getStoredMetricsDepartments(),
    getMetricsDocument<{ rows?: Array<{ doctorName?: string; departmentName?: string }> } | null>(
      "patient-count-data",
      null
    ),
  ]);

  const rows = raw && Array.isArray(raw.rows) ? raw.rows : [];
  if (rows.length === 0) return { store, addedCount: 0 };

  const deptByLowerName = new Map<string, DepartmentConfigItem>();
  store.departments.forEach((d) => deptByLowerName.set(d.name.trim().toLowerCase(), d));

  const existingByDoctor = new Map<string, DoctorDepartmentMapping>();
  store.mappings.forEach((m) => existingByDoctor.set(normalizeDoctorKey(m.doctorName), m));

  let addedCount = 0;
  const now = new Date().toISOString();

  rows.forEach((r) => {
    const docName = (r.doctorName || "").trim();
    if (!docName) return;
    const key = normalizeDoctorKey(docName);
    if (!key || existingByDoctor.has(key)) return;

    const autoDept = autoMatchDepartment(docName, deptByLowerName);
    const newItem: DoctorDepartmentMapping = {
      id: `docmap-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      doctorName: docName,
      sourceDepartment: (r.departmentName || "").trim(),
      departmentId: autoDept ? autoDept.id : "",
      departmentName: autoDept ? autoDept.name : "",
      createdAt: now,
      updatedAt: now,
    };
    existingByDoctor.set(key, newItem);
    store.mappings.push(newItem);
    addedCount++;
  });

  store.mappings.sort((a, b) => a.doctorName.localeCompare(b.doctorName));
  if (addedCount > 0) {
    await saveStoredMetricsDepartments(store);
  }
  return { store, addedCount };
}

export interface UnmappedConsultantSummary {
  id: string;
  doctorName: string;
  recordCount: number;
  sampleDate?: string;
  samplePatient?: string;
  sampleService?: string;
}

export async function getUnmappedConsultantsSummary(
  storeInput?: MetricsDepartmentsStore
): Promise<UnmappedConsultantSummary[]> {
  const store = storeInput || (await getStoredMetricsDepartments());
  const unmapped = store.mappings.filter((m) => !m.departmentId || !m.departmentName);
  if (unmapped.length === 0) return [];

  const statsByDocKey = new Map<
    string,
    { count: number; sampleDate?: string; samplePatient?: string; sampleService?: string }
  >();

  const raw = await getMetricsDocument<{
    rows?: Array<{
      doctorName?: string;
      billDt?: string;
      patientName?: string;
      serviceName?: string;
    }>;
  } | null>("patient-count-data", null);

  if (raw && Array.isArray(raw.rows)) {
    for (const r of raw.rows) {
      const key = normalizeDoctorKey(r.doctorName || "");
      if (!key) continue;
      const existing = statsByDocKey.get(key);
      if (!existing) {
        statsByDocKey.set(key, {
          count: 1,
          sampleDate: r.billDt || "",
          samplePatient: r.patientName || "",
          sampleService: r.serviceName || "",
        });
      } else {
        existing.count += 1;
      }
    }
  }

  return unmapped
    .map((m) => {
      const stat = statsByDocKey.get(normalizeDoctorKey(m.doctorName));
      return {
        id: m.id,
        doctorName: m.doctorName,
        recordCount: stat?.count ?? 0,
        sampleDate: stat?.sampleDate || "",
        samplePatient: stat?.samplePatient || "",
        sampleService: stat?.sampleService || "",
      };
    })
    .sort((a, b) => b.recordCount - a.recordCount || a.doctorName.localeCompare(b.doctorName));
}

export async function buildDoctorDepartmentResolver(): Promise<
  (r: { doctorName?: string; departmentName?: string }) => string
> {
  const store = await getStoredMetricsDepartments();
  const enabledDeptById = new Map<string, DepartmentConfigItem>();
  store.departments.forEach((d) => {
    if (d.enabled) enabledDeptById.set(d.id, d);
  });

  const doctorToDept = new Map<string, string>();
  store.mappings.forEach((m) => {
    const docKey = normalizeDoctorKey(m.doctorName || "");
    if (!docKey) return;
    const deptObj = m.departmentId ? enabledDeptById.get(m.departmentId) : undefined;
    const resolvedName = (deptObj?.name || m.departmentName || "").trim();
    if (resolvedName && (!m.departmentId || deptObj)) {
      doctorToDept.set(docKey, resolvedName);
    }
  });

  return (r: { doctorName?: string; departmentName?: string }): string => {
    const docKey = normalizeDoctorKey(r.doctorName || "");
    if (docKey) {
      if (doctorToDept.has(docKey)) {
        return doctorToDept.get(docKey)!;
      }
      return (r.departmentName || "").trim() || "Unmapped";
    }
    return (r.departmentName || "General").trim() || "General";
  };
}

export async function applyDoctorDepartmentMappings<
  T extends { doctorName?: string; departmentName?: string }
>(rows: T[]): Promise<T[]> {
  if (!rows || rows.length === 0) return rows;
  const resolve = await buildDoctorDepartmentResolver();
  return rows.map((r) => {
    const resolved = resolve(r);
    if (resolved && resolved !== r.departmentName) {
      return { ...r, departmentName: resolved };
    }
    return r;
  });
}
