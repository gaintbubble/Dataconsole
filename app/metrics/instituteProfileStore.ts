import { prisma } from "@/app/lib/prisma";
import {
  DEFAULT_INSTITUTE_PROFILE,
  sanitizeInstituteProfile,
  type InstituteProfile,
} from "@/app/metrics/instituteProfile";

export async function getStoredInstituteProfile(): Promise<InstituteProfile> {
  try {
    const row = await prisma.instituteProfile.findUnique({
      where: { id: "singleton" },
    });
    if (!row) {
      return { ...DEFAULT_INSTITUTE_PROFILE };
    }
    return sanitizeInstituteProfile({
      instituteName: row.instituteName,
      subHeading: row.subHeading,
      shortCode: row.shortCode,
      logoDataUrl: row.logoDataUrl,
      address: row.address,
      phone: row.phone,
      email: row.email,
      website: row.website,
      registrationNo: row.registrationNo,
      reportHeaderTitle: row.reportHeaderTitle,
      reportFooterNote: row.reportFooterNote,
      preparedBy: row.preparedBy,
      verifiedBy: row.verifiedBy,
      authorizedSignatory: row.authorizedSignatory,
      updatedAt: row.updatedAt.toISOString(),
    });
  } catch (err) {
    console.error("Failed to read InstituteProfile from Prisma:", err);
    return { ...DEFAULT_INSTITUTE_PROFILE };
  }
}

export async function saveStoredInstituteProfile(
  input: Partial<InstituteProfile>
): Promise<InstituteProfile> {
  const clean = sanitizeInstituteProfile({
    ...input,
    updatedAt: new Date().toISOString(),
  });
  await prisma.instituteProfile.upsert({
    where: { id: "singleton" },
    update: {
      instituteName: clean.instituteName,
      subHeading: clean.subHeading,
      shortCode: clean.shortCode,
      logoDataUrl: clean.logoDataUrl,
      address: clean.address,
      phone: clean.phone,
      email: clean.email,
      website: clean.website,
      registrationNo: clean.registrationNo,
      reportHeaderTitle: clean.reportHeaderTitle,
      reportFooterNote: clean.reportFooterNote,
      preparedBy: clean.preparedBy,
      verifiedBy: clean.verifiedBy,
      authorizedSignatory: clean.authorizedSignatory,
    },
    create: {
      id: "singleton",
      instituteName: clean.instituteName,
      subHeading: clean.subHeading,
      shortCode: clean.shortCode,
      logoDataUrl: clean.logoDataUrl,
      address: clean.address,
      phone: clean.phone,
      email: clean.email,
      website: clean.website,
      registrationNo: clean.registrationNo,
      reportHeaderTitle: clean.reportHeaderTitle,
      reportFooterNote: clean.reportFooterNote,
      preparedBy: clean.preparedBy,
      verifiedBy: clean.verifiedBy,
      authorizedSignatory: clean.authorizedSignatory,
    },
  });
  return clean;
}
