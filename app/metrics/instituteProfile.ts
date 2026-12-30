export interface InstituteProfile {
  instituteName: string;
  subHeading: string;
  shortCode: string;
  logoDataUrl: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  registrationNo: string;
  reportHeaderTitle: string;
  reportFooterNote: string;
  preparedBy: string;
  verifiedBy: string;
  authorizedSignatory: string;
  updatedAt: string;
}

export const DEFAULT_INSTITUTE_PROFILE: InstituteProfile = {
  instituteName: "Hospital Diagnostic Services",
  subHeading: "Clinical Laboratory & Diagnostic MIS Analytics",
  shortCode: "HDS",
  logoDataUrl: "",
  address: "",
  phone: "",
  email: "",
  website: "",
  registrationNo: "",
  reportHeaderTitle: "",
  reportFooterNote: "Official System-Generated Diagnostic Summary Report",
  preparedBy: "",
  verifiedBy: "",
  authorizedSignatory: "",
  updatedAt: "",
};

export function sanitizeInstituteProfile(
  raw: Partial<InstituteProfile> | null | undefined
): InstituteProfile {
  const src = raw || {};
  const str = (v: unknown, fallback = "", max = 300): string =>
    typeof v === "string" ? v.trim().slice(0, max) : fallback;

  const logoRaw = typeof src.logoDataUrl === "string" ? src.logoDataUrl.trim() : "";
  const isSafeImage =
    !logoRaw || /^data:image\/(png|jpeg|jpg|webp|svg\+xml|gif);base64,/i.test(logoRaw);

  return {
    instituteName: str(src.instituteName, DEFAULT_INSTITUTE_PROFILE.instituteName, 180),
    subHeading: str(src.subHeading, DEFAULT_INSTITUTE_PROFILE.subHeading, 220),
    shortCode: str(src.shortCode, DEFAULT_INSTITUTE_PROFILE.shortCode, 20).toUpperCase(),
    logoDataUrl: isSafeImage ? logoRaw.slice(0, 2_000_000) : "",
    address: str(src.address, "", 320),
    phone: str(src.phone, "", 80),
    email: str(src.email, "", 120),
    website: str(src.website, "", 160),
    registrationNo: str(src.registrationNo, "", 120),
    reportHeaderTitle: str(src.reportHeaderTitle, "", 180),
    reportFooterNote: str(
      src.reportFooterNote,
      DEFAULT_INSTITUTE_PROFILE.reportFooterNote,
      240
    ),
    preparedBy: str(src.preparedBy, "", 100),
    verifiedBy: str(src.verifiedBy, "", 100),
    authorizedSignatory: str(src.authorizedSignatory, "", 100),
    updatedAt: typeof src.updatedAt === "string" ? src.updatedAt : "",
  };
}

export function buildInstituteContactLine(profile: InstituteProfile): string {
  return [
    profile.address,
    profile.phone && `Tel: ${profile.phone}`,
    profile.email,
    profile.website,
    profile.registrationNo && `Reg: ${profile.registrationNo}`,
  ]
    .filter(Boolean)
    .join(" · ");
}
