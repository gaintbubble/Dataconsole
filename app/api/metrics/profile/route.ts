import { NextResponse } from "next/server";
import { DEFAULT_INSTITUTE_PROFILE, type InstituteProfile } from "@/app/metrics/instituteProfile";
import {
  getStoredInstituteProfile,
  saveStoredInstituteProfile,
} from "@/app/metrics/instituteProfileStore";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const profile = await getStoredInstituteProfile();
    return NextResponse.json({ success: true, profile }, { status: 200 });
  } catch (err) {
    console.error("GET /api/metrics/profile error:", err);
    return NextResponse.json({ error: "Failed to load institute profile." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      action?: string;
      profile?: Partial<InstituteProfile>;
    } & Partial<InstituteProfile>;

    if (body.action === "reset") {
      const reset = await saveStoredInstituteProfile({ ...DEFAULT_INSTITUTE_PROFILE });
      return NextResponse.json({
        success: true,
        profile: reset,
        message: "Institute profile reset to defaults.",
      });
    }

    const payload = body.profile ?? body;
    const instituteName = String(payload.instituteName || "").trim();
    if (!instituteName) {
      return NextResponse.json(
        { error: "Institute / Hospital name is required." },
        { status: 400 }
      );
    }

    const saved = await saveStoredInstituteProfile(payload);
    return NextResponse.json({
      success: true,
      profile: saved,
      message: "Institute profile saved successfully.",
    });
  } catch (err) {
    console.error("POST /api/metrics/profile error:", err);
    return NextResponse.json({ error: "Failed to save institute profile." }, { status: 500 });
  }
}
