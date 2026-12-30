export type TestCountMode = "test" | "component";

export interface TestListItem {
  id: string;
  testName: string;
  serviceGroupName: string;
  departmentName: string;
  specimenId?: string;
  specimenName?: string;
  code?: string;
  components?: string[];
  componentCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface ResolvedTestComponentInfo {
  testName: string;
  components: string[];
  componentCount: number;
  isPanel: boolean;
}

const PANEL_DEFAULT_RULES: Array<{ match: (upper: string) => boolean; components: string[] }> = [
  {
    match: (u) =>
      u.includes("CBP") ||
      u.includes("COMPLETE BLOOD PICTURE") ||
      u.includes("COMPLETE BLOOD COUNT") ||
      u.startsWith("CBC") ||
      u === "HAEMOGRAM" ||
      u === "HEMOGRAM",
    components: ["HB", "RBC", "WBC (TC)", "DC", "Platelet Count", "PCV", "MCV", "MCH", "MCHC"],
  },
  {
    match: (u) => u.includes("HB,TC,DC,ESR") || (u.includes("HB") && u.includes("TC") && u.includes("DC") && u.includes("ESR")),
    components: ["HB", "TC", "DC", "ESR"],
  },
  {
    match: (u) => u === "HB,TC,DC" || (u.includes("HB") && u.includes("TC") && u.includes("DC")),
    components: ["HB", "TC", "DC"],
  },
  {
    match: (u) => u.includes("TC,DC,ESR") || (u.includes("TC") && u.includes("DC") && u.includes("ESR")),
    components: ["TC", "DC", "ESR"],
  },
  {
    match: (u) => u.includes("TC,DC") || (u.includes("TOTAL WBC") && u.includes("DIFFERENT")),
    components: ["TC (Total WBC)", "DC (Differential Count)"],
  },
  {
    match: (u) => u.includes("APTT/PT/INR") || (u.includes("APTT") && u.includes("PT") && u.includes("INR")),
    components: ["APTT", "PT", "INR"],
  },
  {
    match: (u) => u === "PT/INR" || (u.includes("PT/INR") && !u.includes("APTT")),
    components: ["PT", "INR"],
  },
  {
    match: (u) => u.includes("BT & CT") || (u.includes("BLEEDING TIME") && u.includes("CLOTTING TIME")),
    components: ["Bleeding Time (BT)", "Clotting Time (CT)"],
  },
  {
    match: (u) => u.includes("HEPATIC PANEL") || u.includes("LIVER FUNCTION") || u === "LFT",
    components: [
      "Total Bilirubin",
      "Direct Bilirubin",
      "Indirect Bilirubin",
      "AST (SGOT)",
      "ALT (SGPT)",
      "ALP",
      "Total Protein",
      "Albumin",
      "Globulin",
      "A/G Ratio",
    ],
  },
  {
    match: (u) => u.includes("LIPID PANEL") || u.includes("LIPID PROFILE"),
    components: [
      "Total Cholesterol",
      "Triglycerides",
      "HDL Cholesterol",
      "LDL Cholesterol",
      "VLDL Cholesterol",
    ],
  },
  {
    match: (u) => u.includes("RENAL FUNCTION") || u.includes("R.F.T") || u.includes("KIDNEY FUNCTION") || u === "RFT",
    components: ["Urea", "Creatinine", "Uric Acid", "Sodium", "Potassium", "Chloride"],
  },
  {
    match: (u) => u.includes("ELECTROLYTES PANEL") || u.includes("SERUM ELECTROLYTES"),
    components: ["Sodium", "Potassium", "Chloride"],
  },
  {
    match: (u) => u.includes("THYROID PROFILE") || u.includes("THYROID PANEL"),
    components: ["T3", "T4", "TSH"],
  },
  {
    match: (u) => u.includes("DENGUE") && u.includes("NS1") && u.includes("IGM") && u.includes("IGG"),
    components: ["Dengue NS1 Antigen", "Dengue IgM", "Dengue IgG"],
  },
  {
    match: (u) => u.includes("IHC BREAST PANEL") && u.includes("ER") && u.includes("PR"),
    components: ["ER", "PR", "HER2/neu", "Ki-67"],
  },
  {
    match: (u) => u.includes("A/G RATIO") || u.includes("ALBUMIN & GLOBULIN RATIO"),
    components: ["Albumin", "Globulin", "A/G Ratio"],
  },
  {
    match: (u) => u.includes("PROTEIN/CREATININE RATIO") || u.includes("PROTEIN & CREATNINE RATIO"),
    components: ["Urine Protein", "Urine Creatinine", "Protein/Creatinine Ratio"],
  },
  {
    match: (u) => u.includes("URINE SUGAR + KETONES") || (u.includes("SUGAR") && u.includes("KETONES")),
    components: ["Urine Sugar", "Urine Ketones"],
  },
  {
    match: (u) => u.includes("URINE ROUTINE EXAMINATION") || u === "CUE" || u.includes("COMPLETE URINE"),
    components: ["Physical Exam", "Urine Sugar", "Urine Protein", "Microscopy"],
  },
  {
    match: (u) => u.includes("STOOL ROUTINE EXAMINATION"),
    components: ["Physical Exam", "Chemical Exam", "Microscopy"],
  },
  {
    match: (u) => u.includes("SEMEN ANALYSIS"),
    components: ["Volume & Liquefaction", "Sperm Count", "Motility", "Morphology"],
  },
  {
    match: (u) => u.includes("CELL COUNT AND CELL TYPE"),
    components: ["Total Cell Count", "Differential Cell Type"],
  },
  {
    match: (u) => u.includes("BONE MARROW ASPIRATION & BIOPSY"),
    components: ["Bone Marrow Aspiration", "Bone Marrow Biopsy"],
  },
  {
    match: (u) => u === "ABG" || u.includes("ARTERIAL BLOOD GAS"),
    components: ["pH", "pCO2", "pO2", "HCO3", "SpO2", "Lactate"],
  },
];

/**
 * Returns default lab component names for a given test/panel name.
 * Single-parameter investigations default to a 1-element list containing the test name itself.
 */
export function getDefaultComponentsForTest(testName: string): string[] {
  const cleanName = (testName || "").trim();
  if (!cleanName) return ["Test"];
  const upper = cleanName.toUpperCase();

  for (const rule of PANEL_DEFAULT_RULES) {
    if (rule.match(upper)) {
      return [...rule.components];
    }
  }

  return [cleanName];
}

/**
 * Normalizes a component array or delimiter-separated string into a unique, ordered string array.
 */
export function normalizeComponentList(raw: unknown, fallbackTestName?: string): string[] {
  let parts: string[] = [];

  if (Array.isArray(raw)) {
    parts = raw.map((v) => String(v ?? "").trim());
  } else if (typeof raw === "string") {
    parts = raw
      .split(/[\n,;]+/)
      .map((s) => s.trim());
  }

  const seen = new Set<string>();
  const normalized: string[] = [];

  for (const p of parts) {
    if (!p) continue;
    const key = p.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      normalized.push(p);
    }
  }

  if (normalized.length === 0 && fallbackTestName && fallbackTestName.trim()) {
    return [fallbackTestName.trim()];
  }

  return normalized;
}

/**
 * Resolves the effective component list and count for a test, preserving consistency
 * between component names and componentCount.
 */
export function resolveTestComponentInfo(
  testName: string,
  item?: Pick<TestListItem, "testName" | "components" | "componentCount"> | null
): ResolvedTestComponentInfo {
  const canonicalName = (item?.testName || testName || "").trim() || "Unknown Test";

  const savedComponents = Array.isArray(item?.components)
    ? normalizeComponentList(item.components)
    : [];

  if (savedComponents.length > 0) {
    return {
      testName: canonicalName,
      components: savedComponents,
      componentCount: savedComponents.length,
      isPanel: savedComponents.length > 1,
    };
  }

  const defaults = getDefaultComponentsForTest(canonicalName);
  const explicitCount =
    typeof item?.componentCount === "number" && Number.isFinite(item.componentCount) && item.componentCount >= 1
      ? Math.floor(item.componentCount)
      : defaults.length;

  let finalComponents = [...defaults];
  if (explicitCount > finalComponents.length) {
    while (finalComponents.length < explicitCount) {
      finalComponents.push(`${canonicalName} (${finalComponents.length + 1})`);
    }
  } else if (explicitCount < finalComponents.length && explicitCount >= 1) {
    finalComponents = finalComponents.slice(0, explicitCount);
  }

  if (finalComponents.length === 0) {
    finalComponents = [canonicalName];
  }

  return {
    testName: canonicalName,
    components: finalComponents,
    componentCount: finalComponents.length,
    isPanel: finalComponents.length > 1,
  };
}

/**
 * Builds a case-insensitive lookup map from testName -> ResolvedTestComponentInfo.
 */
export function buildTestComponentLookup(items: TestListItem[]): Map<string, ResolvedTestComponentInfo> {
  const map = new Map<string, ResolvedTestComponentInfo>();
  for (const item of items) {
    const key = (item.testName || "").trim().toLowerCase();
    if (!key) continue;
    map.set(key, resolveTestComponentInfo(item.testName, item));
  }
  return map;
}

export interface ComponentSuggestionItem {
  name: string;
  serviceGroup: string;
  source: "component" | "test" | "standard";
  sameGroup: boolean;
}

const EXTRA_STANDARD_COMPONENTS: Array<{ name: string; serviceGroup: string }> = [
  { name: "Neutrophils", serviceGroup: "HAEMATOLOGY" },
  { name: "Lymphocytes", serviceGroup: "HAEMATOLOGY" },
  { name: "Monocytes", serviceGroup: "HAEMATOLOGY" },
  { name: "Eosinophils", serviceGroup: "HAEMATOLOGY" },
  { name: "Basophils", serviceGroup: "HAEMATOLOGY" },
  { name: "RDW", serviceGroup: "HAEMATOLOGY" },
  { name: "MPV", serviceGroup: "HAEMATOLOGY" },
  { name: "ESR", serviceGroup: "PATHOLOGY" },
  { name: "Platelets", serviceGroup: "PATHOLOGY" },
  { name: "GGT", serviceGroup: "BIOCHEMISTRY" },
  { name: "HbA1c", serviceGroup: "BIOCHEMISTRY" },
  { name: "Calcium", serviceGroup: "BIOCHEMISTRY" },
  { name: "Phosphorus", serviceGroup: "BIOCHEMISTRY" },
  { name: "Magnesium", serviceGroup: "BIOCHEMISTRY" },
  { name: "Iron", serviceGroup: "BIOCHEMISTRY" },
  { name: "Ferritin", serviceGroup: "BIOCHEMISTRY" },
  { name: "LDH", serviceGroup: "BIOCHEMISTRY" },
  { name: "Amylase", serviceGroup: "BIOCHEMISTRY" },
  { name: "Lipase", serviceGroup: "BIOCHEMISTRY" },
  { name: "CRP", serviceGroup: "SEROLOGY" },
  { name: "ASO", serviceGroup: "SEROLOGY" },
  { name: "RF", serviceGroup: "SEROLOGY" },
];

/**
 * Builds deduplicated component & test name suggestions prioritized by active service group.
 */
export function collectComponentSuggestions(
  items: TestListItem[],
  activeServiceGroup?: string
): ComponentSuggestionItem[] {
  const targetSg = (activeServiceGroup || "").trim().toLowerCase();
  const seen = new Map<string, ComponentSuggestionItem>();

  const addCandidate = (
    name: string,
    serviceGroup: string,
    source: ComponentSuggestionItem["source"]
  ) => {
    const clean = (name || "").trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    const sgClean = (serviceGroup || "").trim();
    const sameGroup = Boolean(targetSg && sgClean.toLowerCase() === targetSg);
    const existing = seen.get(key);
    if (!existing) {
      seen.set(key, { name: clean, serviceGroup: sgClean || "General", source, sameGroup });
    } else if (sameGroup && !existing.sameGroup) {
      seen.set(key, { ...existing, serviceGroup: sgClean || existing.serviceGroup, sameGroup: true });
    }
  };

  for (const item of items) {
    const info = resolveTestComponentInfo(item.testName, item);
    for (const c of info.components) {
      addCandidate(c, item.serviceGroupName, info.isPanel ? "component" : "test");
    }
    addCandidate(item.testName, item.serviceGroupName, "test");
  }

  for (const rule of PANEL_DEFAULT_RULES) {
    for (const c of rule.components) {
      addCandidate(c, "", "standard");
    }
  }

  for (const extra of EXTRA_STANDARD_COMPONENTS) {
    addCandidate(extra.name, extra.serviceGroup, "standard");
  }

  return Array.from(seen.values()).sort((a, b) => {
    if (a.sameGroup !== b.sameGroup) return a.sameGroup ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

/**
 * Looks up resolved component info for a diagnostic test name, falling back to auto-defaults
 * if the test has not yet been synced into the Test List master.
 */
export function lookupTestComponentInfo(
  testName: string,
  lookup?: Map<string, ResolvedTestComponentInfo> | null
): ResolvedTestComponentInfo {
  const cleanName = (testName || "").trim();
  const key = cleanName.toLowerCase();
  if (lookup && key) {
    const found = lookup.get(key);
    if (found) return found;
  }
  return resolveTestComponentInfo(cleanName, null);
}
