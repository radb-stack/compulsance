"use client";

import React, { useEffect, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { createBrowserClient } from "@supabase/ssr";
import {
  Building2,
  Save,
  ShieldCheck,
  KeyRound,
  CheckCircle2,
  AlertCircle,
  Upload,
  RefreshCw,
  Clock,
  X,
} from "lucide-react";

const ALL_MODULES = [
  { key: "org-profile", label: "Org Profile" },
  { key: "clients", label: "Clients" },
  { key: "specs", label: "Spec Master" },
  { key: "samples", label: "Inwarding" },
  { key: "bench", label: "Bench" },
  { key: "review", label: "TM Review" },
  { key: "portal", label: "COA Portal" },
  { key: "vault", label: "Audit Vault" },
  { key: "amend_coa", label: "Amended COA (R1)" },
];
type StaffMember = {
  id: string;
  emp_id?: string | null;
  full_name: string;
  email: string;
  role: string;
  esign_pin_hash: string | null;
  is_active: boolean;
  allowed_modules?: string[] | null;
  allowed_client_ids?: string[] | null;
  password_updated_at?: string | null;
  pin_updated_at?: string | null;
};

type PendingCert = {
  cert_no: string;
  issue_date: string;
  valid_until: string;
  legal_entity_name: string;
};

export default function OrgProfilePage() {
  const { session } = useAuth();
  const supabase = createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );

  const orgId = session?.profile?.organization_id || session?.organization?.id;
  const userId = session?.profile?.id;

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [parsingCert, setParsingCert] = useState(false);
  const [showRenewModal, setShowRenewModal] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [form, setForm] = useState({
    name: "",
    legal_entity_name: "",
    nabl_cert_no: "",
    nabl_issue_date: "",
    nabl_valid_until: "",
    fssai_license_no: "",
    cdsco_reg_no: "",
    ulr_format: "18-char",
    is_mobile_lab: false,
  });

  const [pendingCert, setPendingCert] = useState<PendingCert | null>(null);
  const [renewForm, setRenewForm] = useState({
    legal_entity_name: "",
    cert_no: "",
    issue_date: "",
    valid_until: "",
  });

  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [orgClients, setOrgClients] = useState<{ id: string; client_code: string; company_name: string }[]>([]);
  const [pinInputs, setPinInputs] = useState<Record<string, string>>({});
  const [newPasswordInput, setNewPasswordInput] = useState("");
  const [availableRoles, setAvailableRoles] = useState<string[]>(["ANALYST", "TECHNICAL_MANAGER", "QA_HEAD", "ADMIN"]);
  const [customRoleInput, setCustomRoleInput] = useState("");
  const [newStaff, setNewStaff] = useState({ emp_id: "", full_name: "", email: "", default_password: "", role: "", esign_pin: "", allowed_modules: ["samples", "bench"] as string[], allowed_client_ids: [] as string[] });
  const [editingStaff, setEditingStaff] = useState<{ id: string; emp_id: string; full_name: string; email: string; original_email: string; new_password: string } | null>(null);


  const normalizeEntity = (name: string) =>
    name
      .toLowerCase()
      .replace(/\b(private|limited|pvt|ltd|llp|inc|corp|corporation)\b/g, "")
      .replace(/[^a-z0-9]/g, "")
      .trim();

  const parseDmyToIso = (raw: string): string => {
    const m = raw.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
    if (!m) return "";
    return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  };

  useEffect(() => {
    async function loadData() {
      if (!orgId) return;
      setLoading(true);
      const [{ data: orgData }, { data: staffData }] = await Promise.all([
        supabase.from("organizations").select("*").eq("id", orgId).single(),
        supabase
          .from("user_profiles")
          .select("id, emp_id, full_name, email, role, esign_pin_hash, is_active, allowed_modules, allowed_client_ids, password_updated_at, pin_updated_at")
          .eq("organization_id", orgId)
          .order("created_at", { ascending: true }),
      ]);

      if (orgData) {
        if (Array.isArray(orgData.custom_roles) && orgData.custom_roles.length > 0) setAvailableRoles(orgData.custom_roles);
        const todayIso = new Date().toISOString().slice(0, 10);
        if (orgData.pending_nabl_cert_no && orgData.pending_nabl_issue_date && orgData.pending_nabl_issue_date <= todayIso) {
          await supabase
            .from("organizations")
            .update({
              nabl_cert_no: orgData.pending_nabl_cert_no,
              nabl_issue_date: orgData.pending_nabl_issue_date,
              nabl_valid_until: orgData.pending_nabl_valid_until,
              pending_nabl_cert_no: null,
              pending_nabl_issue_date: null,
              pending_nabl_valid_until: null,
            })
            .eq("id", orgId);

          setForm({
            name: orgData.name || "",
            legal_entity_name: orgData.legal_entity_name || "",
            nabl_cert_no: orgData.pending_nabl_cert_no,
            nabl_issue_date: orgData.pending_nabl_issue_date,
            nabl_valid_until: orgData.pending_nabl_valid_until || "",
            fssai_license_no: orgData.fssai_license_no || "",
            cdsco_reg_no: orgData.cdsco_reg_no || "",
            ulr_format: orgData.ulr_format || "18-char",
            is_mobile_lab: Boolean(orgData.is_mobile_lab),
          });
          setPendingCert(null);
          setMessage({
            type: "success",
            text: `Scheduled renewal certificate (${orgData.pending_nabl_cert_no}) is now active!`,
          });
        } else {
          setForm({
            name: orgData.name || "",
            legal_entity_name: orgData.legal_entity_name || "",
            nabl_cert_no: orgData.nabl_cert_no || "",
            nabl_issue_date: orgData.nabl_issue_date || "",
            nabl_valid_until: orgData.nabl_valid_until || "",
            fssai_license_no: orgData.fssai_license_no || "",
            cdsco_reg_no: orgData.cdsco_reg_no || "",
            ulr_format: orgData.ulr_format || "18-char",
            is_mobile_lab: Boolean(orgData.is_mobile_lab),
          });
          if (orgData.pending_nabl_cert_no) {
            setPendingCert({
              cert_no: orgData.pending_nabl_cert_no,
              issue_date: orgData.pending_nabl_issue_date || "",
              valid_until: orgData.pending_nabl_valid_until || "",
              legal_entity_name: orgData.legal_entity_name || "",
            });
          }
        }
      }
      if (staffData) setStaff(staffData as StaffMember[]);
      const { data: clData } = await supabase.from("clients").select("id, client_code, company_name").eq("organization_id", orgId).order("company_name");
      if (clData) { setOrgClients(clData as any); if (clData.length > 0) setNewStaff((prev) => ({ ...prev, allowed_client_ids: prev.allowed_client_ids.length > 0 ? prev.allowed_client_ids : [clData[0].id] })); }
      setLoading(false);
    }
    loadData();
  }, [orgId]);
  const loadScript = (src: string) =>
    new Promise<void>((resolve, reject) => {
      if (document.querySelector(`script[src="${src}"]`)) return resolve();
      const s = document.createElement("script");
      s.src = src;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error(`Failed to load ${src}`));
      document.head.appendChild(s);
    });

  const extractCertPdfData = async (file: File) => {
    const pdfBase = atob("aHR0cHM6Ly9jZG5qcy5jbG91ZGZsYXJlLmNvbS9hamF4L2xpYnMvcGRmLmpzLzMuMTEuMTc0");
    await loadScript(`${pdfBase}/pdf.min.js`);
    const pdfjsLib = (window as unknown as { pdfjsLib: any }).pdfjsLib;
    pdfjsLib.GlobalWorkerOptions.workerSrc = `${pdfBase}/pdf.worker.min.js`;

    const buf = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
    const page = await pdf.getPage(1);
    const content = await page.getTextContent();
    const text = content.items
      .map((it: { str: string }) => it.str.trim())
      .filter(Boolean)
      .join(" ")
      .replace(/\s{2,}/g, " ");

    const certMatch =
      text.match(/Certificate\s*Number\s*:?\s*([A-Z]{2}-\d{4,6}|NABL[A-Z0-9]{10,14})/i) ||
      text.match(/\b([TCMRPB]C-\d{4,6}|NABL[TCMRPB]\d{4}[A-Z]{2}\d{5})\b/i);

    // 1. Explicit "Name of Legal Entity:" field (standard on NABL certificates)
    const explicitLegalMatch = text.match(
      /Name\s*of\s*Legal\s*Entity\s*:?\s*([A-Z0-9\s,\.\(\)\-&]+?)(?=\s+(?:Certificate|Issue|Valid|in\s+the\s+field|ISO|Address|Facility|Signed|Pankaj|Director))/i
    );

    // 2. Fallback: extract corporate entity from "has been assessed and accredited <LAB_AND_ENTITY> NO./PLOT/BENGALURU..."
    const accreditedBlockMatch = text.match(
      /accredited\s+([A-Z0-9\s,\.\(\)\-&]+?)(?=\s+(?:NO\.|PLOT|#|DOOR|SY\.|Survey|BENGALURU|BANGALORE|KARNATAKA|INDIA|for\s+its|in\s+the\s+field))/i
    );

    let extractedLegalEntity = "";
    if (explicitLegalMatch?.[1]) {
      extractedLegalEntity = explicitLegalMatch[1].replace(/,\s*$/, "").trim();
    } else if (accreditedBlockMatch?.[1]) {
      const fullBlock = accreditedBlockMatch[1].replace(/,\s*$/, "").trim();
      // If comma-separated (e.g. "TESTING LABORATORY, UNIT-1, VINIR ENGINEERING LIMITED"), take the corporate entity segment
      const segments = fullBlock.split(",").map((s: string) => s.trim()).filter(Boolean);
      extractedLegalEntity = segments.length > 1 ? segments[segments.length - 1] : fullBlock;
    }

    const issueMatch = text.match(/Issue\s*Date\s*:?\s*(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{4})/i);
    const validMatch = text.match(/Valid\s*Until\s*:?\s*(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{4})/i);

    return {
      cert_no: certMatch ? certMatch[1].toUpperCase() : "",
      legal_entity_name: extractedLegalEntity,
      issue_date: issueMatch ? parseDmyToIso(issueMatch[1]) : "",
      valid_until: validMatch ? parseDmyToIso(validMatch[1]) : "",
      is_mobile: /mobile\s+facility|MFTL/i.test(text),
    };
  };

  const handleInitialCertUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const existingEntity = form.legal_entity_name.trim();
    const file = e.target.files?.[0];
    if (!file) return;
    setParsingCert(true);
    setMessage(null);
    try {
      const parsed = await extractCertPdfData(file);
      if (existingEntity && parsed.legal_entity_name && normalizeEntity(existingEntity) !== normalizeEntity(parsed.legal_entity_name)) {
        setParsingCert(false);
        setMessage({
          type: "error",
          text: `LEGAL ENTITY MISMATCH BLOCKED: Uploaded certificate belongs to "${parsed.legal_entity_name}", which does not match onboarded entity "${existingEntity}".`,
        });
        return;
      }
      setForm((prev) => ({
        ...prev,
        legal_entity_name: existingEntity || parsed.legal_entity_name || prev.legal_entity_name,
        nabl_cert_no: parsed.cert_no || prev.nabl_cert_no,
        nabl_issue_date: parsed.issue_date || prev.nabl_issue_date,
        nabl_valid_until: parsed.valid_until || prev.nabl_valid_until,
        ulr_format: parsed.cert_no.startsWith("NABL") ? "16-char" : "18-char",
        is_mobile_lab: parsed.is_mobile || prev.is_mobile_lab,
      }));
      setMessage({
        type: "success",
        text: `Extracted Legal Entity "${parsed.legal_entity_name || "N/A"}" (${parsed.cert_no}) — Valid ${parsed.issue_date} to ${parsed.valid_until}. Click Save Regulatory Profile!`,
      });
    } catch (err: unknown) {
      setMessage({ type: "error", text: err instanceof Error ? err.message : "Failed to parse Certificate PDF" });
    }
    setParsingCert(false);
  };

  const handleRenewPdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParsingCert(true);
    try {
      const parsed = await extractCertPdfData(file);
      const existingRenewEntity = form.legal_entity_name.trim();
      if (existingRenewEntity && parsed.legal_entity_name && normalizeEntity(existingRenewEntity) !== normalizeEntity(parsed.legal_entity_name)) {
        setParsingCert(false);
        setMessage({
          type: "error",
          text: `LEGAL ENTITY MISMATCH BLOCKED: Renewal certificate belongs to "${parsed.legal_entity_name}", which does not match onboarded entity "${existingRenewEntity}".`,
        });
        return;
      }
      setRenewForm((prev) => ({
        legal_entity_name: parsed.legal_entity_name || prev.legal_entity_name || form.legal_entity_name,
        cert_no: parsed.cert_no || prev.cert_no,
        issue_date: parsed.issue_date || prev.issue_date,
        valid_until: parsed.valid_until || prev.valid_until,
      }));
    } catch (err: unknown) {
      setMessage({ type: "error", text: err instanceof Error ? err.message : "Failed to parse Renewal PDF" });
    }
    setParsingCert(false);
  };

  const handleConfirmRenewal = async (e: React.FormEvent) => {
    const existingEntity = form.legal_entity_name.trim();
    if (existingEntity && renewForm.legal_entity_name.trim() && normalizeEntity(existingEntity) !== normalizeEntity(renewForm.legal_entity_name)) {
      e.preventDefault();
      setMessage({
        type: "error",
        text: `LEGAL ENTITY MISMATCH BLOCKED: Renewal Legal Entity "${renewForm.legal_entity_name}" must match onboarded entity "${existingEntity}".`,
      });
      return;
    }
    e.preventDefault();
    if (!orgId) return;
    setSaving(true);
    setMessage(null);

    const todayIso = new Date().toISOString().slice(0, 10);
    const currentStillActive = Boolean(form.nabl_valid_until && form.nabl_valid_until >= todayIso);
    const newStartsInFuture = Boolean(renewForm.issue_date && renewForm.issue_date > todayIso);

    if (currentStillActive && newStartsInFuture) {
      const { error } = await supabase
        .from("organizations")
        .update({
          pending_nabl_cert_no: renewForm.cert_no.trim(),
          pending_nabl_issue_date: renewForm.issue_date,
          pending_nabl_valid_until: renewForm.valid_until,
        })
        .eq("id", orgId);

      if (error) {
        setMessage({ type: "error", text: error.message });
      } else {
        setPendingCert({
          cert_no: renewForm.cert_no.trim(),
          issue_date: renewForm.issue_date,
          valid_until: renewForm.valid_until,
          legal_entity_name: renewForm.legal_entity_name.trim() || form.legal_entity_name,
        });
        setShowRenewModal(false);
        setMessage({
          type: "success",
          text: `Current certificate retained until ${form.nabl_valid_until}. Renewed certificate (${renewForm.cert_no}) will auto-activate on ${renewForm.issue_date}!`,
        });
      }
    } else {
      const { error } = await supabase
        .from("organizations")
        .update({
          legal_entity_name: renewForm.legal_entity_name.trim() || form.legal_entity_name || null,
          nabl_cert_no: renewForm.cert_no.trim(),
          nabl_issue_date: renewForm.issue_date || null,
          nabl_valid_until: renewForm.valid_until || null,
          pending_nabl_cert_no: null,
          pending_nabl_issue_date: null,
          pending_nabl_valid_until: null,
        })
        .eq("id", orgId);

      if (error) {
        setMessage({ type: "error", text: error.message });
      } else {
        setForm((prev) => ({
          ...prev,
          legal_entity_name: renewForm.legal_entity_name.trim() || prev.legal_entity_name,
          nabl_cert_no: renewForm.cert_no.trim(),
          nabl_issue_date: renewForm.issue_date,
          nabl_valid_until: renewForm.valid_until,
        }));
        setPendingCert(null);
        setShowRenewModal(false);
        setMessage({ type: "success", text: `Certificate renewed to ${renewForm.cert_no} immediately!` });
      }
    }
    setSaving(false);
  };

  const handleSaveOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    setSaving(true);
    setMessage(null);

    const { error } = await supabase
      .from("organizations")
      .update({
        name: form.name.trim(),
        legal_entity_name: form.legal_entity_name.trim() || null,
        nabl_cert_no: form.nabl_cert_no.trim() || null,
        nabl_issue_date: form.nabl_issue_date || null,
        nabl_valid_until: form.nabl_valid_until || null,
        fssai_license_no: form.fssai_license_no.trim() || null,
        cdsco_reg_no: form.cdsco_reg_no.trim() || null,
        ulr_format: form.ulr_format,
        is_mobile_lab: form.is_mobile_lab,
      })
      .eq("id", orgId);

    if (error) {
      setMessage({ type: "error", text: error.message });
    } else {
      setMessage({ type: "success", text: "Regulatory Profile & Legal Entity details saved!" });
    }
    setSaving(false);
  };

  const isOver90Days = (iso?: string | null) => !iso || (Date.now() - new Date(iso).getTime()) / 86400000 >= 90;

  const handleAddCustomRole = async () => {
    const formatted = customRoleInput.trim().toUpperCase().replace(/\s+/g, "_");
    if (!formatted || !orgId) return;
    if (availableRoles.includes(formatted)) {
      setCustomRoleInput("");
      return setMessage({ type: "error", text: "Role already exists." });
    }
    const updated = [...availableRoles, formatted];
    const { error } = await supabase.from("organizations").update({ custom_roles: updated }).eq("id", orgId);
    if (!error) {
      setAvailableRoles(updated);
      setNewStaff((prev) => ({ ...prev, role: formatted }));
      setCustomRoleInput("");
      setMessage({ type: "success", text: "Added custom role: " + formatted });
    }
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    setSaving(true);
    if (!newStaff.role) { setSaving(false); return setMessage({ type: "error", text: "Please select a Staff Role before creating the account." }); }
    if (newStaff.role !== "ADMIN" && orgClients.length > 0 && newStaff.allowed_client_ids.length === 0) { setSaving(false); return setMessage({ type: "error", text: "Allocate at least 1 client to this staff user." }); }
    const res = await fetch("/api/staff/create", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ organization_id: orgId, ...newStaff }) });
    const json = await res.json();
    if (!res.ok) setMessage({ type: "error", text: json.error || "Failed to create user" });
    else {
      setNewStaff({ emp_id: "", full_name: "", email: "", default_password: "", role: "", esign_pin: "", allowed_modules: ["samples", "bench"], allowed_client_ids: orgClients.length > 0 ? [orgClients[0].id] : [] });
      setMessage({ type: "success", text: "Staff user onboarded!" });
      const { data } = await supabase.from("user_profiles").select("id, emp_id, full_name, email, role, esign_pin_hash, is_active, allowed_modules, allowed_client_ids, password_updated_at, pin_updated_at").eq("organization_id", orgId).order("created_at", { ascending: true });
      if (data) setStaff(data as StaffMember[]);
    }
    setSaving(false);
  };

  const handleToggleUserClient = async (m: StaffMember, clientId: string) => {
    const cur = m.allowed_client_ids || [];
    const exists = cur.includes(clientId);
    if (exists && cur.length <= 1) {
      setMessage({ type: "error", text: "Cannot remove the last client — every non-Admin user must be allocated to at least 1 client." });
      return;
    }
    const next = exists ? cur.filter((id) => id !== clientId) : [...cur, clientId];
    const { error } = await supabase.from("user_profiles").update({ allowed_client_ids: next }).eq("id", m.id);
    if (!error) {
      setMessage(null);
      setStaff((prev) => prev.map((s) => (s.id === m.id ? { ...s, allowed_client_ids: next } : s)));
    }
  };


  const handleUpdateUserRole = async (m: StaffMember, nextRole: string) => {
    if (!nextRole || nextRole === m.role) return;
    if (m.role === "ADMIN" && nextRole !== "ADMIN") {
      const activeAdmins = staff.filter((s) => s.role === "ADMIN" && s.is_active);
      if (activeAdmins.length <= 1) {
        return setMessage({ type: "error", text: "Cannot change role of the last remaining Admin. Assign another Admin first." });
      }
    }
    const { error } = await supabase.from("user_profiles").update({ role: nextRole }).eq("id", m.id);
    if (error) setMessage({ type: "error", text: error.message });
    else {
      setStaff((prev) => prev.map((s) => (s.id === m.id ? { ...s, role: nextRole } : s)));
      setMessage({ type: "success", text: "Updated role for " + m.full_name + " to " + nextRole });
    }
  };

  const handleSaveEditedStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStaff || !orgId) return;
    const emailChanged = editingStaff.email.trim().toLowerCase() !== editingStaff.original_email.trim().toLowerCase();
    if (emailChanged && editingStaff.new_password.trim().length < 6) {
      return setMessage({ type: "error", text: "Email ID was modified — enter a Default Temporary Password (min 6 chars) for the updated login." });
    }
    setSaving(true);
    const res = await fetch("/api/staff/manage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "UPDATE",
        target_user_id: editingStaff.id,
        organization_id: orgId,
        emp_id: editingStaff.emp_id,
        full_name: editingStaff.full_name,
        email: editingStaff.email,
        new_password: editingStaff.new_password,
      }),
    });
    const json = await res.json();
    if (!res.ok) setMessage({ type: "error", text: json.error || "Failed to update user" });
    else {
      setStaff((prev) => prev.map((s) => (s.id === editingStaff.id ? { ...s, emp_id: editingStaff.emp_id.trim().toUpperCase(), full_name: editingStaff.full_name.trim(), email: editingStaff.email.trim().toLowerCase() } : s)));
      setEditingStaff(null);
      setMessage({ type: "success", text: "Staff profile updated!" });
    }
    setSaving(false);
  };

  const handleOffboardStaff = async (m: StaffMember) => {
    if (!orgId) return;
    if (m.role === "ADMIN" && staff.filter((s) => s.role === "ADMIN" && s.is_active).length <= 1) {
      return setMessage({ type: "error", text: "Cannot offboard the sole remaining Admin. Promote another user to Admin first." });
    }
    if (!window.confirm(`Offboard and delete user "${m.full_name}" (${m.emp_id || m.email})? Historical audit logs will remain preserved.`)) return;
    setSaving(true);
    const res = await fetch("/api/staff/manage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "DELETE", target_user_id: m.id, organization_id: orgId }),
    });
    const json = await res.json();
    if (!res.ok) setMessage({ type: "error", text: json.error || "Failed to offboard user" });
    else {
      setStaff((prev) => prev.filter((s) => s.id !== m.id));
      setMessage({ type: "success", text: `Offboarded ${m.full_name} (${m.emp_id || m.email}).` });
    }
    setSaving(false);
  };

  const handleToggleUserModule = async (m: StaffMember, key: string) => {
    const cur = m.allowed_modules && m.allowed_modules.length > 0 ? m.allowed_modules : ALL_MODULES.map((x) => x.key);
    const next = cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key];
    const { error } = await supabase.from("user_profiles").update({ allowed_modules: next }).eq("id", m.id);
    if (!error) setStaff((prev) => prev.map((s) => (s.id === m.id ? { ...s, allowed_modules: next } : s)));
  };
  const handleSelfPasswordUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPasswordInput.length < 6) return setMessage({ type: "error", text: "Password must be at least 6 characters." });
    setSaving(true);
    const { error } = await supabase.auth.updateUser({ password: newPasswordInput });
    if (error) setMessage({ type: "error", text: error.message });
    else {
      if (userId) await supabase.from("user_profiles").update({ password_updated_at: new Date().toISOString(), must_change_password: false }).eq("id", userId);
      setNewPasswordInput("");
      setMessage({ type: "success", text: "Login password updated (90-day timer reset)!" });
    }
    setSaving(false);
  };

  const handleSavePin = async (member: StaffMember) => {
    const newPin = (pinInputs[member.id] || "").trim();
    if (!/^\d{4,6}$/.test(newPin)) {
      setMessage({ type: "error", text: "E-Sign PIN must be 4 to 6 numeric digits." });
      return;
    }
    const { error } = await supabase.from("user_profiles").update({ esign_pin_hash: newPin, pin_updated_at: new Date().toISOString() }).eq("id", member.id);
    if (!error) {
      setStaff((prev) => prev.map((s) => (s.id === member.id ? { ...s, esign_pin_hash: newPin } : s)));
      setPinInputs((prev) => ({ ...prev, [member.id]: "" }));
      setMessage({ type: "success", text: `E-Sign PIN updated for ${member.full_name}.` });
    }
  };
  const cleanCert = (form.nabl_cert_no || "TC0000").replace(/[^A-Z0-9]/gi, "").toUpperCase();
  const ulrPreview = `${cleanCert.padEnd(7, "0").slice(0, 7)}2600000001${form.is_mobile_lab ? "M" : "F"}`;

  if (loading) {
    return <div className="p-8 text-center text-slate-500">Loading regulatory profile...</div>;
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Building2 className="w-6 h-6 text-[#0D9488]" />
            Org &amp; Regulatory Profile
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Upload a NABL Certificate PDF to auto-extract Name of Legal Entity, Certificate No., and validity dates.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold px-3.5 py-2.5 rounded-lg cursor-pointer">
            <Upload className="w-4 h-4 text-[#0D9488]" />
            {parsingCert ? "Reading PDF..." : "Auto-Fill from Certificate PDF"}
            <input type="file" accept=".pdf" onChange={handleInitialCertUpload} className="hidden" />
          </label>
          <button
            type="button"
            onClick={() => {
              setRenewForm({
                legal_entity_name: form.legal_entity_name,
                cert_no: form.nabl_cert_no,
                issue_date: "",
                valid_until: "",
              });
              setShowRenewModal(true);
            }}
            className="inline-flex items-center gap-2 bg-[#0D9488] hover:bg-[#0f766e] text-white text-xs font-semibold px-4 py-2.5 rounded-lg shadow-sm"
          >
            <RefreshCw className="w-4 h-4" />
            Renew &amp; Upload New Certificate
          </button>
        </div>
      </div>

      {pendingCert && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-3 text-xs">
          <Clock className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold text-sm">Scheduled Certificate Renewal Queued</div>
            <p className="mt-0.5">
              Current certificate <strong>{form.nabl_cert_no}</strong> remains active until{" "}
              <strong>{form.nabl_valid_until}</strong>. New certificate <strong>{pendingCert.cert_no}</strong> (Valid{" "}
              {pendingCert.issue_date} to {pendingCert.valid_until}) will auto-activate on{" "}
              <strong>{pendingCert.issue_date}</strong>.
            </p>
          </div>
        </div>
      )}

      {showRenewModal && (
        <div className="bg-white rounded-xl border-2 border-[#0D9488] shadow-lg p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">Renew &amp; Upload New NABL Certificate</h2>
            <button type="button" onClick={() => setShowRenewModal(false)} className="text-slate-400 hover:text-slate-700">
              <X className="w-5 h-5" />
            </button>
          </div>
          <p className="text-xs text-slate-600">
            If the new certificate&apos;s <strong>Issue Date</strong> is in the future, Compulsance retains your active certificate until expiry and switches automatically on the effective date.
          </p>
          <div>
            <label className="inline-flex items-center gap-2 bg-teal-50 hover:bg-teal-100 text-[#0D9488] border border-teal-200 text-xs font-semibold px-3.5 py-2 rounded-lg cursor-pointer">
              <Upload className="w-4 h-4" />
              {parsingCert ? "Parsing Renewal PDF..." : "Upload Renewed Certificate PDF"}
              <input type="file" accept=".pdf" onChange={handleRenewPdfUpload} className="hidden" />
            </label>
          </div>
          <form onSubmit={handleConfirmRenewal} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1"> Name of Legal Entity</label>
              {React.createElement("input", { type: "text", value: renewForm.legal_entity_name, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setRenewForm({ ...renewForm, legal_entity_name: e.target.value }), className: "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm", required: true })}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">New Certificate Number</label>
              <input
                type="text"
                value={renewForm.cert_no}
                onChange={(e) => setRenewForm({ ...renewForm, cert_no: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                required 
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">New Issue Date (Effective Date)</label>
              <input
                type="date"
                value={renewForm.issue_date}
                onChange={(e) => setRenewForm({ ...renewForm, issue_date: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">New Valid Until Date</label>
              <input
                type="date"
                value={renewForm.valid_until}
                onChange={(e) => setRenewForm({ ...renewForm, valid_until: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                required
              />
            </div>
            <div className="md:col-span-2 flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowRenewModal(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="bg-[#0D9488] hover:bg-[#0f766e] text-white text-xs font-semibold px-4 py-2 rounded-lg"
              >
                {saving ? "Saving..." : "Save Renewed Certificate"}
              </button>
            </div>
          </form>
        </div>
      )}
      {message && (
        <div
          className={`p-3.5 rounded-lg border flex items-center gap-2 text-sm ${
            message.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          {message.type === "success" ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
          {message.text}
        </div>
      )}

      <form onSubmit={handleSaveOrg} className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h2 className="text-base font-semibold text-slate-800 flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#0D9488]" />
            Active Statutory Credentials &amp; ULR Configuration
          </h2>
          <div className="text-xs font-mono bg-teal-50 text-[#0D9488] border border-teal-200 px-3 py-1 rounded-full">
            Live ULR Preview: <strong>{ulrPreview}</strong>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Registered Laboratory / Facility Name</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-slate-50"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Name of Legal Entity <span className="text-[#0D9488]">(Auto-extracted from NABL PDF)</span>
            </label>
            {React.createElement("input", { type: "text", value: form.legal_entity_name, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, legal_entity_name: e.target.value }), placeholder: "e.g., VINIR ENGINEERING LIMITED", className: "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" })}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Active NABL Certificate Number</label>
            <input
              type="text"
              value={form.nabl_cert_no}
              onChange={(e) => setForm({ ...form, nabl_cert_no: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">ULR Format Standard</label>
            <select
              value={form.ulr_format}
              onChange={(e) => setForm({ ...form, ulr_format: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              <option value="18-char">18-Character Standard ULR (TC/MC/CC)</option>
              <option value="16-char">16-Character 2026 NABL ULR</option>
              <option value="26-char">26-Character Extended ULR</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Certificate Issue Date</label>
            <input
              type="date"
              value={form.nabl_issue_date}
              onChange={(e) => setForm({ ...form, nabl_issue_date: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Certificate Valid Until</label>
            <input
              type="date"
              value={form.nabl_valid_until}
              onChange={(e) => setForm({ ...form, nabl_valid_until: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">FSSAI Notified Lab License No.</label>
            <input
              type="text"
              value={form.fssai_license_no}
              onChange={(e) => setForm({ ...form, fssai_license_no: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex items-center pt-5">
            <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={form.is_mobile_lab}
                onChange={(e) => setForm({ ...form, is_mobile_lab: e.target.checked })}
                className="rounded border-slate-300 text-[#0D9488]"
              />
              Mobile Testing Facility (MFTL — appends &apos;M&apos; instead of &apos;F&apos;)
            </label>
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 bg-[#0D9488] hover:bg-[#0f766e] text-white text-sm font-semibold px-5 py-2.5 rounded-lg"
          >
            <Save className="w-4 h-4" />
            {saving ? "Saving..." : "Save Regulatory Profile"}
          </button>
        </div>
      </form>

      {React.createElement("div", { className: "bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-5" },
        React.createElement("div", { className: "flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3" },
          React.createElement("h2", { className: "text-base font-semibold text-slate-800 flex items-center gap-2" }, React.createElement(KeyRound, { className: "w-5 h-5 text-[#0D9488]" }), "Multi-User Onboarding, Module RBAC & 90-Day Rotation"),
          React.createElement("form", { onSubmit: handleSelfPasswordUpdate, className: "flex items-center gap-2" },
            React.createElement("input", { type: "password", placeholder: "New Login PW (3-Mo Policy)", value: newPasswordInput, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setNewPasswordInput(e.target.value), className: "rounded-lg border border-slate-300 px-3 py-1.5 text-xs w-48" }),
            React.createElement("button", { type: "submit", disabled: saving, className: "bg-slate-900 text-white text-xs font-semibold px-3 py-1.5 rounded-lg" }, "Update My PW")
          )
        ),
        React.createElement("form", { onSubmit: handleCreateStaff, className: "bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3" },
          React.createElement("div", { className: "flex flex-wrap items-center justify-between gap-2" },
            React.createElement("span", { className: "text-xs font-bold text-slate-800" }, "+ Onboard New Lab Staff User"),
            React.createElement("div", { className: "flex items-center gap-1.5" },
              React.createElement("input", { type: "text", placeholder: "New Role (e.g. MICROBIOLOGIST)", value: customRoleInput, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setCustomRoleInput(e.target.value), className: "rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs w-48" }),
              React.createElement("button", { type: "button", onClick: handleAddCustomRole, className: "bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold px-3 py-1 rounded-lg" }, "+ Add Role")
            )
          ),
          React.createElement("div", { className: "grid grid-cols-1 md:grid-cols-6 gap-2" },
            React.createElement("input", { type: "text", placeholder: "EMP ID * (e.g. EMP-101)", value: newStaff.emp_id, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setNewStaff({ ...newStaff, emp_id: e.target.value }), className: "rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-mono", required: true }),
            React.createElement("input", { type: "text", placeholder: "Full Name *", value: newStaff.full_name, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setNewStaff({ ...newStaff, full_name: e.target.value }), className: "rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs", required: true }),
            React.createElement("input", { type: "email", placeholder: "Login Email *", value: newStaff.email, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setNewStaff({ ...newStaff, email: e.target.value }), className: "rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs", required: true }),
            React.createElement("input", { type: "text", placeholder: "Default Temp PW *", value: newStaff.default_password, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setNewStaff({ ...newStaff, default_password: e.target.value }), className: "rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs", required: true }),
            React.createElement("select", { value: newStaff.role, required: true, onChange: (e: React.ChangeEvent<HTMLSelectElement>) => setNewStaff({ ...newStaff, role: e.target.value }), className: "rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs" },
              React.createElement("option", { value: "", disabled: true }, "Select Role *"),
              availableRoles.map((r) => React.createElement("option", { key: r, value: r }, r))
            ),
            React.createElement("input", { type: "text", maxLength: 6, placeholder: "Initial PIN (4-6 digits)", value: newStaff.esign_pin, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setNewStaff({ ...newStaff, esign_pin: e.target.value }), className: "rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs" })
          ),
          React.createElement("div", { className: "flex flex-wrap items-center justify-between gap-2 pt-1" },
            React.createElement("div", { className: "flex flex-wrap items-center gap-3 text-xs text-slate-700" },
              React.createElement("span", { className: "font-semibold" }, "Modules:"),
              ALL_MODULES.map((mod) => React.createElement("label", { key: mod.key, className: "inline-flex items-center gap-1 cursor-pointer" },
                React.createElement("input", { type: "checkbox", checked: newStaff.allowed_modules.includes(mod.key), onChange: () => { const ex = newStaff.allowed_modules.includes(mod.key); setNewStaff({ ...newStaff, allowed_modules: ex ? newStaff.allowed_modules.filter((k) => k !== mod.key) : [...newStaff.allowed_modules, mod.key] }); } }),
                mod.label
              ))
            ),
            orgClients.length > 0 && React.createElement("div", { className: "flex flex-wrap items-center gap-3 text-xs text-slate-700 w-full pt-1 border-t border-slate-200/70" },
              React.createElement("span", { className: "font-semibold" }, "Allocate Clients (Min 1) *:"),
              orgClients.map((cl) => React.createElement("label", { key: cl.id, className: "inline-flex items-center gap-1 cursor-pointer" },
                React.createElement("input", {
                  type: "checkbox",
                  checked: newStaff.allowed_client_ids.includes(cl.id),
                  onChange: () => {
                    const ex = newStaff.allowed_client_ids.includes(cl.id);
                    setNewStaff({ ...newStaff, allowed_client_ids: ex ? newStaff.allowed_client_ids.filter((id) => id !== cl.id) : [...newStaff.allowed_client_ids, cl.id] });
                  }
                }),
                cl.company_name
              ))
            ),
            React.createElement("button", { type: "submit", disabled: saving, className: "bg-[#0D9488] text-white text-xs font-semibold px-4 py-1.5 rounded-lg ml-auto" }, "Create Staff Account")
          )
        ),

        editingStaff && React.createElement("form", { onSubmit: handleSaveEditedStaff, className: "bg-amber-50 p-4 rounded-xl border border-amber-300 space-y-2.5" },
          React.createElement("div", { className: "text-xs font-bold text-amber-900" }, "Edit Staff Details: " + editingStaff.original_email),
          React.createElement("div", { className: "grid grid-cols-1 md:grid-cols-4 gap-2" },
            React.createElement("input", { type: "text", placeholder: "EMP ID *", value: editingStaff.emp_id, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setEditingStaff({ ...editingStaff, emp_id: e.target.value }), className: "rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-mono", required: true }),
            React.createElement("input", { type: "text", placeholder: "Full Name *", value: editingStaff.full_name, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setEditingStaff({ ...editingStaff, full_name: e.target.value }), className: "rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs", required: true }),
            React.createElement("input", { type: "email", placeholder: "Email ID *", value: editingStaff.email, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setEditingStaff({ ...editingStaff, email: e.target.value }), className: "rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs", required: true }),
            React.createElement("input", { type: "text", placeholder: editingStaff.email.trim().toLowerCase() !== editingStaff.original_email.trim().toLowerCase() ? "New Default PW * (Required)" : "New Default PW (Optional)", value: editingStaff.new_password, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setEditingStaff({ ...editingStaff, new_password: e.target.value }), className: "rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs" })
          ),
          React.createElement("div", { className: "flex justify-end gap-2" },
            React.createElement("button", { type: "button", onClick: () => setEditingStaff(null), className: "px-3 py-1 text-xs rounded border border-slate-300 bg-white text-slate-700" }, "Cancel"),
            React.createElement("button", { type: "submit", disabled: saving, className: "px-3.5 py-1 text-xs font-semibold rounded bg-slate-900 text-white" }, "Save Changes")
          )
        ),
        React.createElement("div", { className: "overflow-x-auto" },
          React.createElement("table", { className: "w-full text-left text-xs" },
            React.createElement("thead", { className: "bg-slate-50 text-slate-600 border-b border-slate-200" },
              React.createElement("tr", null,
                React.createElement("th", { className: "py-2.5 px-3 font-medium" }, "Staff & Role"),
                React.createElement("th", { className: "py-2.5 px-3 font-medium" }, "90-Day Rotation"),
                React.createElement("th", { className: "py-2.5 px-3 font-medium" }, "Module Privileges (Click to Toggle)"),
                React.createElement("th", { className: "py-2.5 px-3 font-medium" }, "Allocated Clients (Multi-Select)"),
                React.createElement("th", { className: "py-2.5 px-3 font-medium text-right" }, "Reset E-Sign PIN")
              )
            ),
            React.createElement("tbody", { className: "divide-y divide-slate-100" },
              staff.map((m) => {
                const pwDue = isOver90Days(m.password_updated_at);
                const pinDue = isOver90Days(m.pin_updated_at);
                const mods = m.allowed_modules && m.allowed_modules.length > 0 ? m.allowed_modules : ALL_MODULES.map((x) => x.key);
                return React.createElement("tr", { key: m.id },
                  React.createElement("td", { className: "py-2.5 px-3" }, React.createElement("div", { className: "font-semibold text-slate-900 flex items-center gap-1.5" },
                      m.emp_id && React.createElement("span", { className: "font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200" }, m.emp_id),
                      React.createElement("span", null, m.full_name)
                    ), React.createElement("div", { className: "text-[11px] text-slate-500 mb-1" }, m.email),
                    React.createElement("select", {
                      value: m.role,
                      
                      onChange: (e: React.ChangeEvent<HTMLSelectElement>) => handleUpdateUserRole(m, e.target.value),
                      className: "rounded border border-slate-300 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-800 disabled:opacity-60"
                    },
                      Array.from(new Set([...availableRoles, m.role])).map((r) =>
                        React.createElement("option", { key: r, value: r }, r)
                      )
                    )),
                  React.createElement("td", { className: "py-2.5 px-3 space-y-1" },
                    React.createElement("div", { className: pwDue ? "text-amber-700 font-semibold" : "text-emerald-700" }, pwDue ? "PW: 90-Day Due" : "PW: Valid (<90d)"),
                    React.createElement("div", { className: pinDue ? "text-amber-700 font-semibold" : "text-emerald-700" }, pinDue ? "PIN: 90-Day Due" : "PIN: Valid (<90d)")
                  ),
                  React.createElement("td", { className: "py-2.5 px-3" }, React.createElement("div", { className: "flex flex-wrap gap-1" },
                    ALL_MODULES.map((mod) => {
                      const act = m.role === "ADMIN" || mods.includes(mod.key);
                      return React.createElement("button", { key: mod.key, type: "button", disabled: m.role === "ADMIN", onClick: () => handleToggleUserModule(m, mod.key), className: "px-2 py-0.5 rounded text-[10px] font-medium border " + (act ? "bg-teal-50 text-[#0D9488] border-teal-200" : "bg-slate-50 text-slate-400 border-slate-200") }, mod.label);
                    })
                  )),
                  React.createElement("td", { className: "py-2.5 px-3" },
                    m.role === "ADMIN"
                      ? React.createElement("span", { className: "px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-600" }, "All Clients (Admin)")
                      : orgClients.length === 0
                      ? React.createElement("span", { className: "text-[11px] text-slate-400" }, "No clients onboarded")
                      : React.createElement("div", { className: "flex flex-wrap gap-1 max-w-xs" },
                          
                          orgClients.map((cl) => {
                            const selected = (m.allowed_client_ids || []).includes(cl.id);
                            return React.createElement("button", {
                              key: cl.id,
                              type: "button",
                              onClick: () => handleToggleUserClient(m, cl.id),
                              className: "px-2 py-0.5 rounded text-[10px] font-medium border " + (selected ? "bg-indigo-50 text-indigo-700 border-indigo-300 font-semibold" : "bg-slate-50 text-slate-500 border-slate-200")
                            }, cl.company_name);
                          })
                        )
                  ),
                  React.createElement("td", { className: "py-2.5 px-3 text-right" }, React.createElement("div", { className: "inline-flex items-center gap-1.5" },
                    React.createElement("input", { type: "password", maxLength: 6, placeholder: "4-6 digits", value: pinInputs[m.id] || "", onChange: (e: React.ChangeEvent<HTMLInputElement>) => setPinInputs((prev) => ({ ...prev, [m.id]: e.target.value })), className: "w-20 rounded border border-slate-300 px-2 py-1 text-xs" }),
                    React.createElement("button", { type: "button", onClick: () => handleSavePin(m), className: "bg-slate-900 text-white text-xs px-2.5 py-1 rounded" }, "Set PIN"),
                    React.createElement("button", { type: "button", onClick: () => setEditingStaff({ id: m.id, emp_id: m.emp_id || "", full_name: m.full_name, email: m.email, original_email: m.email, new_password: "" }), className: "border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs px-2 py-1 rounded" }, "Edit"),
                    React.createElement("button", { type: "button", onClick: () => handleOffboardStaff(m), className: "border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs px-2 py-1 rounded" }, "Offboard")
                  ))
                );
              })
            )
          )
        )
      )}
    </div>
  );
}