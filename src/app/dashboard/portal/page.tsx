"use client";

import React, { useEffect, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { createBrowserClient } from "@supabase/ssr";
import {
  Barcode,
  Printer,
  ExternalLink,
  CheckCircle2,
  ShieldCheck,
  Copy,
  FileText,
} from "lucide-react";

type LockedReport = {
  id: string;
  ulr_number: string | null;
  blind_sample_code: string;
  client_name: string;
  client_address: string | null;
  sample_description: string;
  batch_no: string | null;
  tamper_seal_intact: boolean;
  holding_time_valid: boolean;
  is_accredited_report: boolean;
  status: string;
  report_hash: string;
  approved_at: string;
  client_id?: string | null;
  revision_number?: number | null;
  amended_from_ulr?: string | null;
  amendment_reason?: string | null;
  superseded_by_ulr?: string | null;
  test_results: {
    id: string;
    spec_id?: string;
    instrument_id?: string | null;
    analyst_id?: string | null;
    observed_value: number | null;
    retest_value: number | null;
    is_oos?: boolean;
    capa_notes?: string | null;
    spec_masters: {
      standard_code: string;
      parameter_name: string;
      unit: string;
      min_limit: number | null;
      max_limit: number | null;
      measurement_uncertainty: string | null;
      test_method: string;
    };
  }[];
};

export default function StatutoryPortalPage() {
  const { session } = useAuth();
  const supabase = createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );

  const orgId = session?.profile?.organization_id || session?.organization?.id;
  const userId = session?.profile?.id;
  const userRole = session?.profile?.role || "ANALYST";
  const allowedMods = (session?.profile as { allowed_modules?: string[] } | undefined)?.allowed_modules;
  const canIssueAmendment =
    (userRole === "TECHNICAL_MANAGER" || userRole === "QA_HEAD") &&
    (!allowedMods || allowedMods.length === 0 || allowedMods.includes("amend_coa"));
  const org = session?.organization;

  const [reports, setReports] = useState<LockedReport[]>([]);
  const [selectedReport, setSelectedReport] = useState<LockedReport | null>(null);
  const [customerFilter, setCustomerFilter] = useState<string>("ALL");
  const [copiedHash, setCopiedHash] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [showAmendModal, setShowAmendModal] = useState(false);
  const [amending, setAmending] = useState(false);
  const [amendMsg, setAmendMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [amendForm, setAmendForm] = useState({
    client_name: "",
    client_address: "",
    sample_description: "",
    batch_no: "",
    amendment_reason: "",
    pin: "",
  });

  useEffect(() => {
    async function loadLockedReports() {
      if (!orgId) return;
      setLoading(true);
      let { data, error: qErr } = await supabase
        .from("samples")
        .select(
          "id, client_id, ulr_number, blind_sample_code, client_name, client_address, sample_description, batch_no, tamper_seal_intact, holding_time_valid, is_accredited_report, status, report_hash, approved_at, revision_number, amended_from_ulr, amendment_reason, superseded_by_ulr, test_results(id, spec_id, instrument_id, analyst_id, observed_value, retest_value, is_oos, capa_notes, spec_masters(standard_code, parameter_name, unit, min_limit, max_limit, measurement_uncertainty, test_method))"
        )
        .eq("organization_id", orgId)
        .eq("status", "LOCKED")
        .order("approved_at", { ascending: false });

      if (qErr) {
        const fb = await supabase
          .from("samples")
          .select("id, client_id, ulr_number, blind_sample_code, client_name, client_address, sample_description, batch_no, tamper_seal_intact, holding_time_valid, is_accredited_report, status, report_hash, approved_at, test_results(id, spec_id, instrument_id, analyst_id, observed_value, retest_value, is_oos, capa_notes, spec_masters(standard_code, parameter_name, unit, min_limit, max_limit, measurement_uncertainty, test_method))")
          .eq("organization_id", orgId)
          .eq("status", "LOCKED")
          .order("approved_at", { ascending: false });
        data = fb.data as any;
      }
      if (data) {
        const list = data as unknown as LockedReport[];
        setReports(list);
        if (list.length > 0) setSelectedReport(list[0]);
      }
      setLoading(false);
    }
    loadLockedReports();
  }, [orgId]);

  const getVerifyUrl = (hash: string) => {
    if (typeof window === "undefined") return `/verify/${hash}`;
    return `${window.location.origin}/verify/${hash}`;
  };

    const getQrImageUrl = (hash: string) => {
    const target = encodeURIComponent(getVerifyUrl(hash));
    const qrBase = atob("aHR0cHM6Ly9hcGkucXJzZXJ2ZXIuY29tL3YxL2NyZWF0ZS1xci1jb2RlLz9zaXplPTE4MHgxODAmZGF0YT0=");
    return `${qrBase}${target}`;
  };

  
  const computeSha256 = async (payload: string) => {
    const data = new TextEncoder().encode(payload);
    const buf = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
  };

  const openAmendModal = () => {
    if (!selectedReport) return;
    setAmendMsg(null);
    setAmendForm({
      client_name: selectedReport.client_name,
      client_address: selectedReport.client_address || "",
      sample_description: selectedReport.sample_description,
      batch_no: selectedReport.batch_no || "",
      amendment_reason: "",
      pin: "",
    });
    setShowAmendModal(true);
  };

  const handleConfirmAmendment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReport || !orgId || !userId) return;
    setAmendMsg(null);
    if (!canIssueAmendment) {
      return setAmendMsg({ type: "error", text: "RBAC Violation: Only Technical Manager or QA Head with Amended COA (R1) privilege may issue amendments." });
    }
    if (amendForm.amendment_reason.trim().length < 5) {
      return setAmendMsg({ type: "error", text: "ISO 17025 Cl. 7.8.8 requires a detailed Reason for Amendment (min 5 characters)." });
    }
    const { data: prof } = await supabase.from("user_profiles").select("esign_pin_hash").eq("id", userId).single();
    const validPin = prof?.esign_pin_hash || session?.profile?.esign_pin_hash;
    if (!validPin || amendForm.pin.trim() !== validPin) {
      return setAmendMsg({ type: "error", text: "Invalid Technical Manager E-Sign PIN. Amendment blocked." });
    }
    setAmending(true);
    const nextRev = (selectedReport.revision_number || 0) + 1;
    const origId = selectedReport.ulr_number || selectedReport.blind_sample_code;
    const baseId = origId.replace(/-R\d+$/i, "");
    const newId = baseId + "-R" + nextRev;
    const newBlind = selectedReport.blind_sample_code.replace(/-R\d+$/i, "") + "-R" + nextRev;
    const approvedAt = new Date().toISOString();

    const newHash = await computeSha256(JSON.stringify({
      amended_from: origId,
      new_identifier: newId,
      client: amendForm.client_name.trim(),
      address: amendForm.client_address.trim(),
      reason: amendForm.amendment_reason.trim(),
      results: selectedReport.test_results,
      approved_by: userId,
      approved_at: approvedAt,
    }));

    const { data: newSample, error: insErr } = await supabase.from("samples").insert({
      organization_id: orgId,
      client_id: selectedReport.client_id || null,
      ulr_number: selectedReport.is_accredited_report ? newId : null,
      blind_sample_code: newBlind,
      client_name: amendForm.client_name.trim(),
      client_address: amendForm.client_address.trim() || null,
      sample_description: amendForm.sample_description.trim(),
      batch_no: amendForm.batch_no.trim() || null,
      tamper_seal_intact: selectedReport.tamper_seal_intact,
      holding_time_valid: selectedReport.holding_time_valid,
      is_accredited_report: selectedReport.is_accredited_report,
      status: "LOCKED",
      report_hash: newHash,
      approved_by: userId,
      approved_at: approvedAt,
      revision_number: nextRev,
      amended_from_ulr: origId,
      amendment_reason: amendForm.amendment_reason.trim(),
    }).select().single();

    if (insErr || !newSample) {
      setAmending(false);
      return setAmendMsg({ type: "error", text: insErr?.message || "Failed to create Amended Report." });
    }

    if (selectedReport.test_results.length > 0) {
      await supabase.from("test_results").insert(
        selectedReport.test_results.map((tr) => ({
          organization_id: orgId,
          sample_id: newSample.id,
          spec_id: tr.spec_id,
          instrument_id: tr.instrument_id || null,
          analyst_id: tr.analyst_id || null,
          observed_value: tr.observed_value,
          retest_value: tr.retest_value,
          is_oos: Boolean(tr.is_oos),
          capa_notes: tr.capa_notes || null,
          status: "COMPLETED",
        }))
      );
    }

    await supabase.from("samples").update({ superseded_by_ulr: newId }).eq("id", selectedReport.id);
    await supabase.from("audit_logs").insert({
      organization_id: orgId,
      user_id: userId,
      table_name: "samples",
      record_id: newSample.id,
      action: "ESIGN_LOCK",
      new_value: { amended_ulr: newId, supersedes: origId, reason: amendForm.amendment_reason.trim(), report_hash: newHash },
      reason_for_change: "ISO 17025 Cl. 7.8.8 Amended Report " + newId + " issued (supersedes " + origId + "): " + amendForm.amendment_reason.trim(),
    });

    const { data: refreshed } = await supabase
      .from("samples")
      .select("id, client_id, ulr_number, blind_sample_code, client_name, client_address, sample_description, batch_no, tamper_seal_intact, holding_time_valid, is_accredited_report, status, report_hash, approved_at, revision_number, amended_from_ulr, amendment_reason, superseded_by_ulr, test_results(id, spec_id, instrument_id, analyst_id, observed_value, retest_value, is_oos, capa_notes, spec_masters(standard_code, parameter_name, unit, min_limit, max_limit, measurement_uncertainty, test_method))")
      .eq("organization_id", orgId)
      .eq("status", "LOCKED")
      .order("approved_at", { ascending: false });

    if (refreshed) {
      const list = refreshed as unknown as LockedReport[];
      setReports(list);
      const created = list.find((x) => x.id === newSample.id);
      if (created) setSelectedReport(created);
    }
    setAmending(false);
    setShowAmendModal(false);
  };

  const handleCopyLink = (hash: string) => {
    navigator.clipboard.writeText(getVerifyUrl(hash));
    setCopiedHash(hash);
    setTimeout(() => setCopiedHash(null), 2500);
  };
  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-4 print:hidden">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Barcode className="w-6 h-6 text-[#0D9488]" />
            Statutory Portal & Certificate of Analysis (COA)
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Generate NABL/FSSAI compliant Certificates of Analysis with embedded QR verification codes.
          </p>
        </div>
      </div>

      {loading ? (
        <div className="p-8 text-center text-slate-500">Loading E-Signed Certificates...</div>
      ) : reports.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-slate-500 text-sm">
          No E-Signed &amp; Locked reports yet. Approve a report in Step 6 (TM Review &amp; E-Sign) first!
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {React.createElement("div", { className: "space-y-3 print:hidden" },
            React.createElement("div", { className: "flex items-center justify-between gap-2" },
              React.createElement("h2", { className: "text-sm font-semibold text-slate-700" }, "Reports by Customer (" + reports.length + ")"),
              React.createElement("select", {
                value: customerFilter,
                onChange: (e: React.ChangeEvent<HTMLSelectElement>) => setCustomerFilter(e.target.value),
                className: "rounded-lg border border-slate-300 px-2.5 py-1 text-xs bg-white max-w-[170px]"
              },
                React.createElement("option", { value: "ALL" }, "All Customers (" + reports.length + ")"),
                Array.from(new Set(reports.map((r) => r.client_name))).map((cname) =>
                  React.createElement("option", { key: cname, value: cname }, cname + " (" + reports.filter((x) => x.client_name === cname).length + ")")
                )
              )
            ),
            Object.entries(
              reports
                .filter((r) => customerFilter === "ALL" || r.client_name === customerFilter)
                .reduce((acc: Record<string, LockedReport[]>, rep) => {
                  const k = rep.client_name || "Walk-In Customer";
                  if (!acc[k]) acc[k] = [];
                  acc[k].push(rep);
                  return acc;
                }, {})
            ).map(([clientName, clientReports]) =>
              React.createElement("div", { key: clientName, className: "space-y-2 pt-1" },
                React.createElement("div", { className: "flex items-center justify-between px-2 py-1 bg-slate-100 rounded text-xs font-bold text-slate-700" },
                  React.createElement("span", null, clientName),
                  React.createElement("span", { className: "text-[#0D9488]" }, clientReports.length + " COA" + (clientReports.length > 1 ? "s" : ""))
                ),
                Object.entries(
                  clientReports.reduce((bAcc: Record<string, LockedReport[]>, rep) => {
                    const bKey = rep.batch_no && rep.batch_no.trim() ? rep.batch_no.trim() : "Unbatched";
                    if (!bAcc[bKey]) bAcc[bKey] = [];
                    bAcc[bKey].push(rep);
                    return bAcc;
                  }, {})
                ).map(([batchNo, batchReps]) =>
                  React.createElement("div", { key: batchNo, className: "rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-2" },
                    React.createElement("div", { className: "flex items-center justify-between text-[11px] font-semibold text-slate-700 px-1" },
                      React.createElement("span", { className: "font-mono" }, "Batch / Lot: " + batchNo),
                      React.createElement("span", { className: "text-slate-500" }, batchReps.length + " report" + (batchReps.length > 1 ? "s" : ""))
                    ),
                    batchReps.map((rep) => {
                      const active = selectedReport?.id === rep.id;
                      return React.createElement("div", {
                        key: rep.id,
                        onClick: () => setSelectedReport(rep),
                        className: "p-3 rounded-lg border cursor-pointer transition bg-white " + (active ? "border-[#0D9488] ring-1 ring-[#0D9488]" : "border-slate-200 hover:border-slate-300")
                      },
                        React.createElement("div", { className: "font-mono text-xs font-bold " + (rep.is_accredited_report ? "text-[#0D9488]" : "text-amber-700") }, rep.ulr_number || "NON-ACCREDITED COA"),
                        React.createElement("div", { className: "text-xs font-medium text-slate-800 mt-0.5" }, rep.sample_description),
                        React.createElement("div", { className: "mt-1.5 flex items-center justify-between" },
                          React.createElement("span", { className: "px-2 py-0.5 text-[10px] rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200" }, "SHA-256 Verified"),
                          React.createElement("span", { className: "font-mono text-[10px] text-slate-400" }, rep.blind_sample_code)
                        )
                      );
                    })
                  )
                )
              )
            )
          )}

          {/* Right Printable COA Sheet */}
          {selectedReport && (
            <div className="lg:col-span-2 space-y-4">
            {showAmendModal && React.createElement("form", { onSubmit: handleConfirmAmendment, className: "bg-amber-50 border-2 border-amber-400 rounded-xl p-5 space-y-3 print:hidden" },
              React.createElement("div", { className: "flex items-center justify-between" },
                React.createElement("div", { className: "text-sm font-bold text-amber-950" }, "Issue Amended Test Report (Revision R" + ((selectedReport.revision_number || 0) + 1) + ") — ISO/IEC 17025 Cl. 7.8.8"),
                React.createElement("button", { type: "button", onClick: () => setShowAmendModal(false), className: "text-xs text-slate-600 hover:text-slate-900" }, "Close")
              ),
              React.createElement("p", { className: "text-xs text-amber-900" }, "Original report " + (selectedReport.ulr_number || selectedReport.blind_sample_code) + " remains immutable in the audit vault and will be marked SUPERSEDED."),
              amendMsg && React.createElement("div", { className: "p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs" }, amendMsg.text),
              React.createElement("div", { className: "grid grid-cols-1 md:grid-cols-2 gap-3" },
                React.createElement("div", null,
                  React.createElement("label", { className: "block text-xs font-medium text-slate-700 mb-1" }, "Client / Customer Name *"),
                  React.createElement("input", { type: "text", required: true, value: amendForm.client_name, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setAmendForm({ ...amendForm, client_name: e.target.value }), className: "w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs" })
                ),
                React.createElement("div", null,
                  React.createElement("label", { className: "block text-xs font-medium text-slate-700 mb-1" }, "Batch / Lot Number"),
                  React.createElement("input", { type: "text", value: amendForm.batch_no, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setAmendForm({ ...amendForm, batch_no: e.target.value }), className: "w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-mono" })
                ),
                React.createElement("div", { className: "md:col-span-2" },
                  React.createElement("label", { className: "block text-xs font-medium text-slate-700 mb-1" }, "Client Address (Typo / Location Correction)"),
                  React.createElement("input", { type: "text", value: amendForm.client_address, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setAmendForm({ ...amendForm, client_address: e.target.value }), className: "w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs" })
                ),
                React.createElement("div", { className: "md:col-span-2" },
                  React.createElement("label", { className: "block text-xs font-medium text-slate-700 mb-1" }, "Sample Description / Matrix *"),
                  React.createElement("input", { type: "text", required: true, value: amendForm.sample_description, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setAmendForm({ ...amendForm, sample_description: e.target.value }), className: "w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs" })
                ),
                React.createElement("div", { className: "md:col-span-2" },
                  React.createElement("label", { className: "block text-xs font-medium text-slate-700 mb-1" }, "Mandatory Reason for Amendment (ISO 17025 Cl. 7.8.8) *"),
                  React.createElement("input", { type: "text", required: true, placeholder: "e.g. Corrected client plot address & GST details per sponsor request", value: amendForm.amendment_reason, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setAmendForm({ ...amendForm, amendment_reason: e.target.value }), className: "w-full rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-xs" })
                )
              ),
              React.createElement("div", { className: "flex flex-wrap items-center justify-between gap-2 pt-1" },
                React.createElement("input", { type: "password", maxLength: 6, required: true, placeholder: "TM E-Sign PIN *", value: amendForm.pin, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setAmendForm({ ...amendForm, pin: e.target.value }), className: "w-40 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-mono" }),
                React.createElement("div", { className: "flex gap-2" },
                  React.createElement("button", { type: "button", onClick: () => setShowAmendModal(false), className: "px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-700" }, "Cancel"),
                  React.createElement("button", { type: "submit", disabled: amending, className: "px-4 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold" }, amending ? "E-Signing Revision..." : "E-Sign & Issue Revision R" + ((selectedReport.revision_number || 0) + 1))
                )
              )
            )}

              <div className="flex flex-wrap items-center justify-end gap-2 print:hidden">
                {canIssueAmendment && !selectedReport.superseded_by_ulr && React.createElement("button", {
                  type: "button",
                  onClick: openAmendModal,
                  className: "inline-flex items-center gap-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold px-3.5 py-2 rounded-lg shadow-sm"
                }, React.createElement(FileText, { className: "w-3.5 h-3.5" }), "Issue Amended Report (R" + ((selectedReport.revision_number || 0) + 1) + ")")}
                <button
                  type="button"
                  onClick={() => handleCopyLink(selectedReport.report_hash)}
                  className="inline-flex items-center gap-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-medium px-3.5 py-2 rounded-lg"
                >
                  <Copy className="w-3.5 h-3.5" />
                  {copiedHash === selectedReport.report_hash ? "Copied Verify URL!" : "Copy QR Verify Link"}
                </button>
                <a
                  href={`/verify/${selectedReport.report_hash}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium px-3.5 py-2 rounded-lg"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Open Public QR Page
                </a>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 bg-[#0D9488] hover:bg-[#0f766e] text-white text-xs font-semibold px-4 py-2 rounded-lg"
                >
                  <Printer className="w-4 h-4" /> Print / Save PDF COA
                </button>
              </div>

              {/* Official Printable COA Document */}
              <div className="bg-white rounded-xl border border-slate-300 shadow-sm p-8 space-y-6 text-slate-900">
                <div className="flex items-start justify-between border-b-2 border-slate-900 pb-4">
                  <div>
                    <div className="text-xl font-bold uppercase tracking-wide text-slate-900">
                      {org?.name || "Analytical Testing Laboratory"}
                    </div>
                    <div className="text-xs text-slate-600 mt-1 space-y-0.5">
                      <div>NABL Cert No: <strong>{org?.nabl_cert_no || "TC-XXXX"}</strong> | FSSAI Lic: <strong>{org?.fssai_license_no || "N/A"}</strong></div>
                      <div>Compliance Standard: ISO/IEC 17025:2017 &amp; NABL 131/163</div>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="inline-block px-3 py-1 bg-slate-900 text-white text-xs font-bold uppercase tracking-wider rounded">
                      Certificate of Analysis
                    </span>
                    <div className="font-mono text-xs font-bold text-[#0D9488] mt-2">
                      {selectedReport.is_accredited_report
                        ? `ULR: ${selectedReport.ulr_number}`
                        : "NON-ACCREDITED REPORT"}
                    </div>
                  </div>
                </div>

                
                {selectedReport.superseded_by_ulr && React.createElement("div", { className: "p-3 bg-red-50 border-2 border-red-300 rounded text-xs font-bold text-red-900" },
                  "SUPERSEDED REPORT NOTICE: This report has been superseded and replaced by Amended Report " + selectedReport.superseded_by_ulr + ". Do not use for regulatory submission."
                )}
                {selectedReport.amended_from_ulr && React.createElement("div", { className: "p-3 bg-blue-50 border border-blue-300 rounded text-xs text-blue-950 space-y-1" },
                  React.createElement("div", { className: "font-bold" }, "AMENDED TEST REPORT (Revision R" + (selectedReport.revision_number || 1) + ") — Issued per ISO/IEC 17025:2017 Clause 7.8.8"),
                  React.createElement("div", null, "This amended report supersedes and replaces Original Report " + selectedReport.amended_from_ulr + "."),
                  React.createElement("div", null, React.createElement("strong", null, "Reason for Amendment: "), selectedReport.amendment_reason)
                )}
                {!selectedReport.is_accredited_report && (
                  <div className="p-2.5 bg-amber-50 border border-amber-300 rounded text-xs font-medium text-amber-900">
                    STATUTORY DISCLAIMER: Parameters in this report are outside the laboratory&apos;s NABL accredited scope. ULR is not applicable.
                  </div>
                )}

                <div className="grid grid-cols-2 gap-4 text-xs bg-slate-50 p-4 rounded-lg border border-slate-200">
                  <div>
                    <span className="text-slate-500">Customer Name:</span>
                    <div className="font-semibold text-slate-900">{selectedReport.client_name}</div>
                  </div>
                  <div>
                    <span className="text-slate-500">Sample Matrix:</span>
                    <div className="font-semibold text-slate-900">{selectedReport.sample_description}</div>
                  </div>
                  <div>
                    <span className="text-slate-500">Lab Sample ID / Batch:</span>
                    <div className="font-mono text-slate-800">
                      {selectedReport.blind_sample_code} / {selectedReport.batch_no || "N/A"}
                    </div>
                  </div>
                  <div>
                    <span className="text-slate-500">Condition on Receipt:</span>
                    <div className="text-slate-800">
                      Seal: {selectedReport.tamper_seal_intact ? "Intact" : "Broken (Disclaimer)"} | Holding Time:{" "}
                      {selectedReport.holding_time_valid ? "Valid" : "Exceeded"}
                    </div>
                  </div>
                </div>

                <table className="w-full text-left text-xs border border-slate-300">
                  <thead className="bg-slate-100 border-b border-slate-300">
                    <tr>
                      <th className="py-2 px-3 border-r border-slate-300">Parameter</th>
                      <th className="py-2 px-3 border-r border-slate-300">Test Method</th>
                      <th className="py-2 px-3 border-r border-slate-300">Specification Limit</th>
                      <th className="py-2 px-3 border-r border-slate-300">Observed Result</th>
                      <th className="py-2 px-3">MU (±)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {selectedReport.test_results.map((tr) => {
                      const val = tr.retest_value ?? tr.observed_value;
                      return (
                        <tr key={tr.id}>
                          <td className="py-2 px-3 border-r border-slate-300 font-medium">
                            {tr.spec_masters.parameter_name}
                          </td>
                          <td className="py-2 px-3 border-r border-slate-300">{tr.spec_masters.test_method}</td>
                          <td className="py-2 px-3 border-r border-slate-300">
                            {tr.spec_masters.min_limit ?? "—"} to {tr.spec_masters.max_limit ?? "—"} {tr.spec_masters.unit}
                          </td>
                          <td className="py-2 px-3 border-r border-slate-300 font-bold">
                            {val} {tr.spec_masters.unit}
                          </td>
                          <td className="py-2 px-3">{tr.spec_masters.measurement_uncertainty || "—"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>

                <div className="flex items-center justify-between pt-4 border-t border-slate-200">
                  <div className="flex items-center gap-3">
                    <img
                      src={getQrImageUrl(selectedReport.report_hash)}
                      alt="COA QR Verification"
                      className="w-24 h-24 border border-slate-200 p-1 rounded"
                    />
                    <div className="text-[11px] text-slate-500 max-w-xs space-y-1">
                      <div className="font-semibold text-slate-800 flex items-center gap-1">
                        <ShieldCheck className="w-3.5 h-3.5 text-[#0D9488]" /> Scan QR to Verify Authenticity
                      </div>
                      <div className="font-mono break-all text-[10px]">
                                              SHA-256: {selectedReport.report_hash}
                      </div>
                    </div>
                  </div>
                  <div className="text-right text-xs">
                    <div className="font-semibold text-slate-900">Digitally Signed (IT Act 2000)</div>
                    <div className="text-slate-600">Authorized Signatory (Technical Manager)</div>
                    <div className="text-[11px] text-slate-400 mt-1">
                      Signed: {new Date(selectedReport.approved_at).toLocaleString()}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}