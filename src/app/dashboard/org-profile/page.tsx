"use client";

import React, { useEffect, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { createBrowserClient } from "@supabase/ssr";
import { Building2, ShieldCheck, Users, Save, CheckCircle2, AlertCircle } from "lucide-react";

type Organization = {
  id: string;
  name: string;
  compliance_mode: "NABL_FSSAI" | "PHARMA_CDSCO";
  nabl_cert_no: string | null;
  fssai_license_no: string | null;
  cdsco_reg_no: string | null;
  ulr_format: "16-char" | "17-char" | "26-char";
  is_mobile_lab: boolean;
  subdomain_slug: string | null;
  transition_deadline: string | null;
};

type StaffMember = {
  id: string;
  full_name: string;
  email: string;
  role: "ADMIN" | "TECHNICAL_MANAGER" | "ANALYST" | "QA_HEAD";
  esign_pin_hash: string | null;
  is_active: boolean;
};

export default function OrgProfilePage() {
  const { session } = useAuth();
  const supabase = createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [org, setOrg] = useState<Organization | null>(null);
  const [staff, setStaff] = useState<StaffMember[]>([]);

  useEffect(() => {
    async function loadData() {
      const orgId = session?.profile?.organization_id || session?.organization?.id;
      if (!orgId) {
        setLoading(false);
        return;
      }

      const { data: orgData } = await supabase
        .from("organizations")
        .select("*")
        .eq("id", orgId)
        .single();

      if (orgData) setOrg(orgData as Organization);

      const { data: staffData } = await supabase
        .from("user_profiles")
        .select("id, full_name, email, role, esign_pin_hash, is_active")
        .eq("organization_id", orgId)
        .order("created_at", { ascending: true });

      if (staffData) setStaff(staffData as StaffMember[]);
      setLoading(false);
    }
    loadData();
  }, [session]);

  const getUlrPreview = (certNo: string | null, format: string) => {
    const cleanCert = (certNo || "TC12345").replace(/[^A-Za-z0-9]/g, "").toUpperCase().padEnd(7, "0").slice(0, 7);
    if (format === "17-char") return `${cleanCert}26000000001F`;
    if (format === "26-char") return `${cleanCert}26000000001NABL01F`;
    return `${cleanCert}260000001F`;
  };

  const handleSaveOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!org) return;
    setSaving(true);
    setMessage(null);

    const { error } = await supabase
      .from("organizations")
      .update({
        name: org.name,
        compliance_mode: org.compliance_mode,
        nabl_cert_no: org.nabl_cert_no,
        fssai_license_no: org.fssai_license_no,
        cdsco_reg_no: org.cdsco_reg_no,
        ulr_format: org.ulr_format,
        is_mobile_lab: org.is_mobile_lab,
        subdomain_slug: org.subdomain_slug || null,
        transition_deadline: org.transition_deadline || null,
      })
      .eq("id", org.id);

    if (error) {
      setMessage({ type: "error", text: error.message });
    } else {
      await supabase.from("audit_logs").insert({
        organization_id: org.id,
        user_id: session?.profile?.id,
        table_name: "organizations",
        record_id: org.id,
        action: "UPDATE",
        new_value: org,
        reason_for_change: "Updated Organization Regulatory Profile",
      });
      setMessage({ type: "success", text: "Regulatory profile saved and logged to ALCOA++ audit trail." });
    }
    setSaving(false);
  };

  const handleUpdateStaff = async (member: StaffMember) => {
    if (!org) return;
    setMessage(null);
    const { error } = await supabase
      .from("user_profiles")
      .update({
        role: member.role,
        is_active: member.is_active,
        esign_pin_hash: member.esign_pin_hash,
      })
      .eq("id", member.id);

    if (error) {
      setMessage({ type: "error", text: error.message });
    } else {
      await supabase.from("audit_logs").insert({
        organization_id: org.id,
        user_id: session?.profile?.id,
        table_name: "user_profiles",
        record_id: member.id,
        action: "UPDATE",
        new_value: { role: member.role, is_active: member.is_active },
        reason_for_change: `Updated RBAC / E-Sign PIN for ${member.email}`,
      });
      setMessage({ type: "success", text: `Updated RBAC settings for ${member.full_name}.` });
    }
  };

  if (loading) {
    return <div className="p-8 text-slate-600">Loading Regulatory Profile...</div>;
  }

  if (!org) {
    return <div className="p-8 text-red-600">Organization record not found for your profile.</div>;
  }

  const isAdmin = session?.profile?.role === "ADMIN";

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Building2 className="w-6 h-6 text-[#0D9488]" />
            Organization & Regulatory Profile
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Configure NABL / FSSAI / CDSCO credentials, ULR numbering format, and staff RBAC permissions.
          </p>
        </div>
        <span className="px-3 py-1 rounded-full text-xs font-semibold bg-teal-50 text-teal-700 border border-teal-200">
          {org.compliance_mode === "NABL_FSSAI" ? "Track 1: NABL / FSSAI Mode" : "Track 2: Pharma CDSCO Mode"}
        </span>
      </div>

      {message && (
        <div
          className={`p-4 rounded-lg border flex items-center gap-2 text-sm ${
            message.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          {message.type === "success" ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
          {message.text}
        </div>
      )}

      <form onSubmit={handleSaveOrg} className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-6">
        <div className="flex items-center gap-2 text-lg font-semibold text-slate-800 border-b border-slate-100 pb-3">
          <ShieldCheck className="w-5 h-5 text-[#0D9488]" />
          Statutory Credentials & ULR Configuration
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Laboratory Name</label>
            <input
              type="text"
              disabled={!isAdmin}
              value={org.name}
              onChange={(e) => setOrg({ ...org, name: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#0D9488] focus:outline-none disabled:bg-slate-100"
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Active Compliance Track</label>
            <select
              disabled={!isAdmin}
              value={org.compliance_mode}
              onChange={(e) => setOrg({ ...org, compliance_mode: e.target.value as Organization["compliance_mode"] })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#0D9488] focus:outline-none disabled:bg-slate-100"
            >
              <option value="NABL_FSSAI">NABL / FSSAI / BIS (Testing Lab)</option>
              <option value="PHARMA_CDSCO">Pharma CDSCO / Schedule M</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">NABL Certificate Number</label>
            <input
              type="text"
              disabled={!isAdmin}
              placeholder="e.g., TC-12345"
              value={org.nabl_cert_no || ""}
              onChange={(e) => setOrg({ ...org, nabl_cert_no: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#0D9488] focus:outline-none disabled:bg-slate-100"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">FSSAI License Number</label>
            <input
              type="text"
              disabled={!isAdmin}
              placeholder="e.g., 10023043000123"
              value={org.fssai_license_no || ""}
              onChange={(e) => setOrg({ ...org, fssai_license_no: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#0D9488] focus:outline-none disabled:bg-slate-100"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">CDSCO Registration (Form 39 / MD-39)</label>
            <input
              type="text"
              disabled={!isAdmin}
              placeholder="Optional for NABL track"
              value={org.cdsco_reg_no || ""}
              onChange={(e) => setOrg({ ...org, cdsco_reg_no: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#0D9488] focus:outline-none disabled:bg-slate-100"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">ULR Format Standard</label>
            <select
              disabled={!isAdmin}
              value={org.ulr_format || "16-char"}
              onChange={(e) => setOrg({ ...org, ulr_format: e.target.value as Organization["ulr_format"] })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#0D9488] focus:outline-none disabled:bg-slate-100"
            >
              <option value="16-char">16-Character Standard ULR</option>
              <option value="17-char">17-Character Extended ULR</option>
              <option value="26-char">26-Character Multi-Discipline ULR</option>
            </select>
            <p className="text-xs text-slate-500 mt-1.5">
              Live ULR Preview:{" "}
              <span className="font-mono font-semibold text-[#0D9488] bg-teal-50 px-2 py-0.5 rounded">
                {getUlrPreview(org.nabl_cert_no, org.ulr_format)}
              </span>
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Portal Subdomain Slug</label>
            <input
              type="text"
              disabled={!isAdmin}
              placeholder="e.g., bengaluru-labs"
              value={org.subdomain_slug || ""}
              onChange={(e) => setOrg({ ...org, subdomain_slug: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#0D9488] focus:outline-none disabled:bg-slate-100"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">6-Month Transition Deadline</label>
            <input
              type="date"
              disabled={!isAdmin}
              value={org.transition_deadline || ""}
              onChange={(e) => setOrg({ ...org, transition_deadline: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#0D9488] focus:outline-none disabled:bg-slate-100"
            />
          </div>
        </div>

        <div className="flex items-center justify-between pt-3 border-t border-slate-100">
          <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              disabled={!isAdmin}
              checked={org.is_mobile_lab}
              onChange={(e) => setOrg({ ...org, is_mobile_lab: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 text-[#0D9488] focus:ring-[#0D9488]"
            />
            Mobile Food Testing Laboratory (MFTL)
          </label>

          {isAdmin && (
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0D9488] px-4 py-2 text-sm font-medium text-white hover:bg-[#0f766e] disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {saving ? "Saving..." : "Save Regulatory Profile"}
            </button>
          )}
        </div>
      </form>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2 text-lg font-semibold text-slate-800">
            <Users className="w-5 h-5 text-[#0D9488]" />
            Lab Staff RBAC & E-Sign PIN Roster
          </div>
          <span className="text-xs text-slate-500">Individual IDs enforced (No shared logins)</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 bg-slate-50">
                <th className="py-2.5 px-3 font-medium">Staff Name</th>
                <th className="py-2.5 px-3 font-medium">Email</th>
                <th className="py-2.5 px-3 font-medium">Compliance Role</th>
                <th className="py-2.5 px-3 font-medium">E-Sign PIN (4-6 digits)</th>
                <th className="py-2.5 px-3 font-medium">Active</th>
                {isAdmin && <th className="py-2.5 px-3 font-medium text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {staff.map((member, idx) => (
                <tr key={member.id} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-3 font-medium text-slate-900">{member.full_name}</td>
                  <td className="py-2.5 px-3 text-slate-600">{member.email}</td>
                  <td className="py-2.5 px-3">
                    <select
                      disabled={!isAdmin}
                      value={member.role}
                      onChange={(e) => {
                        const updated = [...staff];
                        updated[idx] = { ...member, role: e.target.value as StaffMember["role"] };
                        setStaff(updated);
                      }}
                      className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-800 bg-white"
                    >
                      <option value="ADMIN">ADMIN</option>
                      <option value="TECHNICAL_MANAGER">TECHNICAL_MANAGER</option>
                      <option value="ANALYST">ANALYST</option>
                      <option value="QA_HEAD">QA_HEAD</option>
                    </select>
                  </td>
                  <td className="py-2.5 px-3">
                    <input
                      type="password"
                      maxLength={6}
                      disabled={!isAdmin}
                      placeholder="••••"
                      value={member.esign_pin_hash || ""}
                      onChange={(e) => {
                        const updated = [...staff];
                        updated[idx] = { ...member, esign_pin_hash: e.target.value };
                        setStaff(updated);
                      }}
                      className="w-24 rounded border border-slate-300 px-2 py-1 text-xs font-mono text-slate-800"
                    />
                  </td>
                  <td className="py-2.5 px-3">
                    <input
                      type="checkbox"
                      disabled={!isAdmin}
                      checked={member.is_active}
                      onChange={(e) => {
                        const updated = [...staff];
                        updated[idx] = { ...member, is_active: e.target.checked };
                        setStaff(updated);
                      }}
                      className="h-4 w-4 rounded border-slate-300 text-[#0D9488]"
                    />
                  </td>
                  {isAdmin && (
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleUpdateStaff(member)}
                        className="rounded bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-700"
                      >
                        Save Row
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}