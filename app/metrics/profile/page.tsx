"use client";

import React, { useEffect, useState, useRef } from "react";
import {
  Landmark,
  Upload,
  Trash2,
  Save,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  FileText,
  Phone,
  Mail,
  Globe,
  MapPin,
  ShieldCheck,
  UserCheck,
  Image as ImageIcon,
} from "lucide-react";
import {
  DEFAULT_INSTITUTE_PROFILE,
  buildInstituteContactLine,
  type InstituteProfile,
} from "@/app/metrics/instituteProfile";
import { emitProfileSync } from "@/app/metrics/syncEvents";

function readAndResizeLogo(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Failed to read logo file."));
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      if (!dataUrl) {
        reject(new Error("Invalid logo file."));
        return;
      }
      // Preserve SVGs cleanly without rasterizing
      if (file.type === "image/svg+xml" || dataUrl.startsWith("data:image/svg+xml")) {
        if (dataUrl.length > 500_000) {
          reject(new Error("SVG logo is too large (max 500 KB)."));
          return;
        }
        resolve(dataUrl);
        return;
      }

      const img = new window.Image();
      img.onerror = () => reject(new Error("Could not decode image."));
      img.onload = () => {
        const maxDim = 320;
        let w = img.width || maxDim;
        let h = img.height || maxDim;
        if (w > maxDim || h > maxDim) {
          const ratio = Math.min(maxDim / w, maxDim / h);
          w = Math.max(1, Math.round(w * ratio));
          h = Math.max(1, Math.round(h * ratio));
        }
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const compressed = canvas.toDataURL("image/png", 0.92);
        resolve(compressed);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export default function InstituteProfilePage() {
  const [profile, setProfile] = useState<InstituteProfile>({ ...DEFAULT_INSTITUTE_PROFILE });
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [status, setStatus] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const showToast = (type: "success" | "error", text: string) => {
    setStatus({ type, text });
    setTimeout(() => setStatus(null), 4000);
  };

  useEffect(() => {
    let ignore = false;
    async function load() {
      try {
        const res = await fetch("/api/metrics/profile", { cache: "no-store" });
        if (!res.ok) throw new Error("Failed to load profile.");
        const json = await res.json();
        if (!ignore && json.profile) {
          setProfile(json.profile as InstituteProfile);
        }
      } catch (err) {
        if (!ignore) {
          showToast(
            "error",
            err instanceof Error ? err.message : "Could not load institute profile."
          );
        }
      } finally {
        if (!ignore) setIsLoading(false);
      }
    }
    void load();
    return () => {
      ignore = true;
    };
  }, []);

  const updateField = <K extends keyof InstituteProfile>(key: K, value: InstituteProfile[K]) => {
    setProfile((prev) => ({ ...prev, [key]: value }));
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      showToast("error", "Please select a valid image file (PNG, JPG, WEBP, SVG).");
      return;
    }
    try {
      const resized = await readAndResizeLogo(file);
      updateField("logoDataUrl", resized);
      showToast("success", "Logo loaded. Click Save Profile to apply everywhere.");
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Failed to process logo.");
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile.instituteName.trim()) {
      showToast("error", "Institute / Hospital Name is required.");
      return;
    }
    setIsSaving(true);
    try {
      const res = await fetch("/api/metrics/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Failed to save institute profile.");
      }
      if (json.profile) setProfile(json.profile as InstituteProfile);
      emitProfileSync();
      showToast("success", json.message || "Institute profile saved.");
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Save failed.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = async () => {
    if (!window.confirm("Reset Institute Profile fields and remove custom logo?")) return;
    setIsSaving(true);
    try {
      const res = await fetch("/api/metrics/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset" }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to reset profile.");
      if (json.profile) setProfile(json.profile as InstituteProfile);
      emitProfileSync();
      showToast("success", "Institute profile reset to defaults.");
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Reset failed.");
    } finally {
      setIsSaving(false);
    }
  };

  const contactLine = buildInstituteContactLine(profile);

  return (
    <div className="flex-1 overflow-y-auto p-3 sm:p-4 max-w-6xl mx-auto w-full space-y-3">
      {/* Page Top Header */}
      <div className="bg-white rounded-lg border border-slate-200 shadow-xs px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 shrink-0">
            <Landmark className="h-4 w-4" />
          </div>
          <div>
            <h1 className="text-sm font-black text-slate-900 tracking-tight">
              Institute Profile &amp; Branding
            </h1>
            <p className="text-[10.5px] text-slate-500">
              Configure institute name, sub heading, logo, address, accreditation, and report signatories used across headers &amp; prints
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleReset}
            disabled={isSaving || isLoading}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-bold transition-colors disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset</span>
          </button>
          <button
            type="submit"
            form="institute-profile-form"
            disabled={isSaving || isLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold shadow-xs transition-colors disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{isSaving ? "Saving..." : "Save Profile"}</span>
          </button>
        </div>
      </div>

      {/* Status Toast */}
      {status && (
        <div
          className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-2 ${
            status.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {status.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
          )}
          <span>{status.text}</span>
        </div>
      )}

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
        {/* Form (7 cols) */}
        <form
          id="institute-profile-form"
          onSubmit={handleSave}
          className="lg:col-span-7 space-y-3"
        >
          {/* Logo & Core Identity */}
          <div className="bg-white rounded-lg border border-slate-200 shadow-xs p-3.5 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h2 className="text-[11px] font-black uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                <ImageIcon className="h-3.5 w-3.5 text-emerald-600" />
                Institute Logo &amp; Headings
              </h2>
              {profile.updatedAt && (
                <span className="text-[9.5px] text-slate-400">
                  Last saved: {new Date(profile.updatedAt).toLocaleString("en-GB")}
                </span>
              )}
            </div>

            {/* Logo Uploader */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 p-2.5 rounded-lg border border-dashed border-slate-300 bg-slate-50/70">
              <div className="h-20 w-20 rounded-lg bg-white border border-slate-200 flex items-center justify-center overflow-hidden shrink-0">
                {profile.logoDataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={profile.logoDataUrl}
                    alt="Institute Logo"
                    className="h-full w-full object-contain p-1"
                  />
                ) : (
                  <div className="text-center text-slate-400">
                    <Landmark className="h-6 w-6 mx-auto mb-0.5" />
                    <span className="text-[8.5px] font-bold block">No Logo</span>
                  </div>
                )}
              </div>

              <div className="flex-1 space-y-1.5">
                <div className="text-[11px] font-bold text-slate-800">
                  Official Institute / Hospital Logo
                </div>
                <p className="text-[10px] text-slate-500">
                  Upload PNG, JPG, WEBP, or SVG. Shown at the top of printed reports and dashboard header.
                </p>
                <div className="flex items-center gap-2 pt-0.5">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    onChange={handleLogoUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-900 hover:bg-slate-800 text-white text-[10px] font-bold transition-colors"
                  >
                    <Upload className="h-3 w-3" />
                    <span>{profile.logoDataUrl ? "Change Logo" : "Upload Logo"}</span>
                  </button>
                  {profile.logoDataUrl && (
                    <button
                      type="button"
                      onClick={() => updateField("logoDataUrl", "")}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[10px] font-bold transition-colors"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>Remove</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="sm:col-span-2 space-y-1">
                <label className="text-[10px] font-bold text-slate-700 block">
                  Institute / Hospital Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={profile.instituteName}
                  onChange={(e) => updateField("instituteName", e.target.value)}
                  placeholder="e.g. Sri Venkateswara Institute of Medical Sciences"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 outline-none focus:border-emerald-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-700 block">
                  Short Code / Badge
                </label>
                <input
                  type="text"
                  value={profile.shortCode}
                  onChange={(e) => updateField("shortCode", e.target.value.toUpperCase())}
                  placeholder="e.g. SVIMS"
                  maxLength={20}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 font-mono uppercase outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-700 block">
                  Sub Heading / Tagline
                </label>
                <input
                  type="text"
                  value={profile.subHeading}
                  onChange={(e) => updateField("subHeading", e.target.value)}
                  placeholder="e.g. Central Diagnostic Laboratory & Pathology Wing"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 outline-none focus:border-emerald-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-700 flex items-center gap-1">
                  <ShieldCheck className="h-3 w-3 text-emerald-600" />
                  Registration / NABL / NABH No.
                </label>
                <input
                  type="text"
                  value={profile.registrationNo}
                  onChange={(e) => updateField("registrationNo", e.target.value)}
                  placeholder="e.g. NABL MC-1234 / Reg No. 98765"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 outline-none focus:border-emerald-500"
                />
              </div>
            </div>
          </div>

          {/* Contact & Address */}
          <div className="bg-white rounded-lg border border-slate-200 shadow-xs p-3.5 space-y-2.5">
            <h2 className="text-[11px] font-black uppercase tracking-wider text-slate-800 border-b border-slate-100 pb-2 flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 text-teal-600" />
              Address &amp; Contact Information
            </h2>

            <div className="space-y-1">
              <label className="text-[10px] font-bold text-slate-700 block">
                Full Address / Location
              </label>
              <input
                type="text"
                value={profile.address}
                onChange={(e) => updateField("address", e.target.value)}
                placeholder="e.g. Main Hospital Block, Tirupati, Andhra Pradesh - 517507"
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 outline-none focus:border-emerald-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-700 flex items-center gap-1">
                  <Phone className="h-3 w-3 text-slate-400" /> Phone
                </label>
                <input
                  type="text"
                  value={profile.phone}
                  onChange={(e) => updateField("phone", e.target.value)}
                  placeholder="e.g. +91 877-2287777"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 outline-none focus:border-emerald-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-700 flex items-center gap-1">
                  <Mail className="h-3 w-3 text-slate-400" /> Email
                </label>
                <input
                  type="email"
                  value={profile.email}
                  onChange={(e) => updateField("email", e.target.value)}
                  placeholder="e.g. lab@hospital.org"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 outline-none focus:border-emerald-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-700 flex items-center gap-1">
                  <Globe className="h-3 w-3 text-slate-400" /> Website
                </label>
                <input
                  type="text"
                  value={profile.website}
                  onChange={(e) => updateField("website", e.target.value)}
                  placeholder="e.g. www.hospital.org"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 outline-none focus:border-emerald-500"
                />
              </div>
            </div>
          </div>

          {/* Report Headings & Signatories */}
          <div className="bg-white rounded-lg border border-slate-200 shadow-xs p-3.5 space-y-2.5">
            <h2 className="text-[11px] font-black uppercase tracking-wider text-slate-800 border-b border-slate-100 pb-2 flex items-center gap-1.5">
              <FileText className="h-3.5 w-3.5 text-indigo-600" />
              Report Header, Footer &amp; Signatories
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-700 block">
                  Custom Report Title (Optional)
                </label>
                <input
                  type="text"
                  value={profile.reportHeaderTitle}
                  onChange={(e) => updateField("reportHeaderTitle", e.target.value)}
                  placeholder="e.g. Monthly Diagnostic MIS Summary"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 outline-none focus:border-emerald-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-700 block">
                  Print Footer Note
                </label>
                <input
                  type="text"
                  value={profile.reportFooterNote}
                  onChange={(e) => updateField("reportFooterNote", e.target.value)}
                  placeholder="e.g. Official System-Generated Diagnostic Summary Report"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-700 flex items-center gap-1">
                  <UserCheck className="h-3 w-3 text-slate-400" /> Prepared By
                </label>
                <input
                  type="text"
                  value={profile.preparedBy}
                  onChange={(e) => updateField("preparedBy", e.target.value)}
                  placeholder="e.g. Lab Incharge"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 outline-none focus:border-emerald-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-700 block">
                  Verified By
                </label>
                <input
                  type="text"
                  value={profile.verifiedBy}
                  onChange={(e) => updateField("verifiedBy", e.target.value)}
                  placeholder="e.g. HOD Diagnostics"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 outline-none focus:border-emerald-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-700 block">
                  Authorized Signatory
                </label>
                <input
                  type="text"
                  value={profile.authorizedSignatory}
                  onChange={(e) => updateField("authorizedSignatory", e.target.value)}
                  placeholder="e.g. Medical Superintendent"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 outline-none focus:border-emerald-500"
                />
              </div>
            </div>
          </div>
        </form>

        {/* Live Print Preview (5 cols) */}
        <div className="lg:col-span-5 bg-white rounded-lg border border-slate-200 shadow-xs p-3.5 space-y-3 sticky top-3">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h2 className="text-[11px] font-black uppercase tracking-wider text-slate-800">
              Live Print Header &amp; Footer Preview
            </h2>
            <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[9px] font-bold">
              Auto-applied to Reports
            </span>
          </div>

          <div className="border border-slate-300 rounded bg-white p-3 space-y-3 text-slate-900 shadow-inner">
            {/* Simulated Print Letterhead */}
            <div className="border-b-2 border-slate-900 pb-2 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                {profile.logoDataUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={profile.logoDataUrl}
                    alt="Preview Logo"
                    className="h-11 w-11 object-contain shrink-0 border border-slate-200 rounded p-0.5 bg-white"
                  />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-black uppercase tracking-wide text-slate-950 leading-tight truncate">
                    {profile.instituteName || "Institute / Hospital Name"}
                  </div>
                  {profile.subHeading && (
                    <div className="text-[9.5px] font-bold text-slate-600 leading-tight truncate">
                      {profile.subHeading}
                    </div>
                  )}
                  {contactLine && (
                    <div className="text-[8px] text-slate-500 mt-0.5 leading-tight line-clamp-2">
                      {contactLine}
                    </div>
                  )}
                </div>
              </div>
              {profile.shortCode && (
                <span className="px-1.5 py-0.5 rounded bg-slate-900 text-white text-[9px] font-black tracking-wider shrink-0">
                  {profile.shortCode}
                </span>
              )}
            </div>

            {/* Simulated Report Title & Meta */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[9px]">
                <span className="font-black uppercase text-slate-800">
                  {profile.reportHeaderTitle || "Data Summary Report"}
                </span>
                <span className="text-slate-500">Generated: DD/MM/YYYY</span>
              </div>
              <div className="h-16 rounded border border-dashed border-slate-200 bg-slate-50/70 flex items-center justify-center text-[9px] text-slate-400 font-medium">
                Report Tables Area (Cross-Metric Matrix, Service Groups, Specimens...)
              </div>
            </div>

            {/* Simulated Signatories & Footer */}
            {(profile.preparedBy || profile.verifiedBy || profile.authorizedSignatory) && (
              <div className="grid grid-cols-3 gap-2 pt-4 text-center text-[8px] text-slate-700">
                <div>
                  {profile.preparedBy && (
                    <>
                      <div className="border-t border-slate-400 pt-1 font-bold">{profile.preparedBy}</div>
                      <div className="text-slate-400">Prepared By</div>
                    </>
                  )}
                </div>
                <div>
                  {profile.verifiedBy && (
                    <>
                      <div className="border-t border-slate-400 pt-1 font-bold">{profile.verifiedBy}</div>
                      <div className="text-slate-400">Verified By</div>
                    </>
                  )}
                </div>
                <div>
                  {profile.authorizedSignatory && (
                    <>
                      <div className="border-t border-slate-400 pt-1 font-bold">
                        {profile.authorizedSignatory}
                      </div>
                      <div className="text-slate-400">Authorized Signatory</div>
                    </>
                  )}
                </div>
              </div>
            )}

            <div className="border-t border-slate-300 pt-1.5 flex items-center justify-between text-[7.5px] text-slate-500">
              <span>{profile.reportFooterNote || "Official Diagnostic Summary Report"}</span>
              <span>Page 1</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
