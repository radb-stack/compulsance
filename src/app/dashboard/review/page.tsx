"use client";

import React, { useEffect, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { createBrowserClient } from "@supabase/ssr";
import {
  ShieldCheck,
  Lock,
  CheckCircle2,
  AlertCircle,
  KeyRound,
  FileCheck2,
} from "lucide-react";

type ReviewSample = {
  id: string;
  ulr_number: string | null;
  blind_sample_code: string;
  client_name: string;
  sample_description: string;
  batch_no: string | null;
  is_accredited_report: boolean;
  status: string;
  report_hash: string | null;
  approved_at: string | null;
  created_at?: string;
  raw_data_files?: { name: string; url: string; uploaded_at: string; uploaded_by: string }[] | null;
  test_results: {
    id: string;
    analyst_id?: string | null;
    observed_value: number | null;
    retest_value: number | null;
    is_oos: boolean;
    capa_notes: string | null;
    instruments?: {
      instrument_code: string;
      name: string;
      calibration_due_date: string;
      status: string;
    } | null;
    spec_masters: {
      parameter_name: string;
      unit: string;
      min_limit: number | null;
      max_limit: number | null;
      measurement_uncertainty: string | null;
      test_method: string;
    };
  }[];
};

export default function TmReviewPage() {
  const { session } = useAuth();
  const supabase = createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );

  const orgId = session?.profile?.organization_id || session?.organization?.id;
  const userId = session?.profile?.id;
  const userRole = session?.profile?.role || "ANALYST";
  const [livePin, setLivePin] = useState<string | null>(session?.profile?.esign_pin_hash || null);
  useEffect(() => {
    if (!userId) return;
    supabase.from("user_profiles").select("esign_pin_hash").eq("id", userId).single().then(({ data }) => {
      if (data?.esign_pin_hash) setLivePin(data.esign_pin_hash);
    });
  }, [userId]);
  const savedPin = livePin || session?.profile?.esign_pin_hash;

  const [samples, setSamples] = useState<ReviewSample[]>([]);
  const [pins, setPins] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [signingId, setSigningId] = useState<string | null>(null);
  const [pushbackSampleId, setPushbackSampleId] = useState<string | null>(null);
  const [pushbackCategory, setPushbackCategory] = useState<"OOT" | "OOE" | "DEVIATION" | "NC">("NC");
  const [pushbackReason, setPushbackReason] = useState("");
  const [pushingBack, setPushingBack] = useState(false);
  const [dispSampleId, setDispSampleId] = useState<string | null>(null);
  const [dispAction, setDispAction] = useState<"SUBCONTRACTED" | "CANCELLED_NC">("SUBCONTRACTED");
  const [dispNotes, setDispNotes] = useState("");
  const [dispPin, setDispPin] = useState("");

  const handleConfirmExceptionDisposition = async (sample: ReviewSample) => {
    if (!orgId || !userId) return;
    if (dispNotes.trim().length < 5) {
      return setMessage({ type: "error", text: "ISO 17025 Cl. 7.10 requires detailed disposition notes (e.g. Partner NABL Lab name or client notification details)." });
    }
    const { data: prof } = await supabase.from("user_profiles").select("esign_pin_hash").eq("id", userId).single();
    const validPin = prof?.esign_pin_hash || session?.profile?.esign_pin_hash;
    if (!validPin || dispPin.trim() !== validPin) {
      return setMessage({ type: "error", text: "Invalid Technical Manager E-Sign PIN." });
    }
    setPushingBack(true);
    const { error } = await supabase.from("samples").update({ status: dispAction }).eq("id", sample.id);
    if (error) {
      setMessage({ type: "error", text: error.message });
    } else {
      const label = dispAction === "SUBCONTRACTED" ? "Subcontracted to Partner NABL Lab" : "Closed with Nonconforming Work Exception (Cancelled)";
      await supabase.from("audit_logs").insert({
        organization_id: orgId,
        user_id: userId,
        table_name: "samples",
        record_id: sample.id,
        action: "UPDATE",
        new_value: { status: dispAction, disposition: label, notes: dispNotes.trim() },
        reason_for_change: `${label} for ${sample.ulr_number || sample.blind_sample_code}: ${dispNotes.trim()}`,
      });
      setMessage({ type: "success", text: `${sample.blind_sample_code} closed as "${label}" and logged in Audit Vault.` });
      setDispSampleId(null);
      setDispNotes("");
      setDispPin("");
      loadReviewQueue();
    }
    setPushingBack(false);
  };

  const handleConfirmPushback = async (sample: ReviewSample) => {
    if (!orgId || !userId) return;
    if (pushbackReason.trim().length < 5) {
      return setMessage({ type: "error", text: "ISO 17025 Cl. 7.10 requires a clear Pushback / Nonconforming Work reason (min 5 characters)." });
    }
    setPushingBack(true);
    if (sample.batch_no) {
      setRecentPushbackBatchNos((prev) => Array.from(new Set([...prev, sample.batch_no as string])));
    }
    const { error } = await supabase.from("samples").update({ status: "IN_TESTING" }).eq("id", sample.id);
    if (error) {
      setMessage({ type: "error", text: error.message });
    } else {
      await supabase.from("audit_logs").insert({
        organization_id: orgId,
        user_id: userId,
        table_name: "samples",
        record_id: sample.id,
        action: "UPDATE",
        new_value: { status: "IN_TESTING", quality_category: pushbackCategory, pushback_reason: `[${pushbackCategory}] ${pushbackReason.trim()}`, report_type: sample.is_accredited_report ? "ACCREDITED" : "NON_ACCREDITED" },
        reason_for_change: `TM Pushback to Bench [${pushbackCategory}] for ${sample.ulr_number || sample.blind_sample_code}: ${pushbackReason.trim()}`,
      });
      const siblings = (sample.batch_no ? batchSiblingMap[sample.batch_no] || [] : []).filter((x) => x.code !== sample.blind_sample_code);
      const sibNote = siblings.length > 0 ? ` | Sibling ${siblings.map((x) => `${x.code} (${x.accredited ? "Acc" : "Non-Acc"}): ${x.status}`).join(", ")}` : "";
      setMessage({
        type: "success",
        text: `Sent ${sample.blind_sample_code} (${sample.is_accredited_report ? "Accredited" : "Non-Accredited"}) back to Blind Testing Bench [${pushbackCategory}].${sibNote}`,
      });
      setPushbackSampleId(null);
      setPushbackReason("");
      loadReviewQueue();
    }
    setPushingBack(false);
  };
  const [orgStaffCount, setOrgStaffCount] = useState<number>(1);
  const [submitterMap, setSubmitterMap] = useState<Record<string, { name: string; at: string }>>({});
  const [batchSiblingMap, setBatchSiblingMap] = useState<Record<string, { code: string; status: string; accredited: boolean }[]>>({});
  const [recentPushbackBatchNos, setRecentPushbackBatchNos] = useState<string[]>([]);
  const [showSigned, setShowSigned] = useState(false);
  const [clientFilter, setClientFilter] = useState("");
  const [batchSearch, setBatchSearch] = useState("");
  const [scopeFilter, setScopeFilter] = useState<"ALL" | "ACCREDITED" | "NON_ACCREDITED">("ALL");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [page, setPage] = useState(1);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const PAGE_SIZE = 10;
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const loadReviewQueue = async () => {
    if (!orgId) return;
    setLoading(true);
    let { data, error: qError } = await supabase
      .from("samples")
      .select(
        "id, ulr_number, blind_sample_code, client_name, sample_description, batch_no, is_accredited_report, status, report_hash, approved_at, created_at, raw_data_files, test_results(id, analyst_id, observed_value, retest_value, is_oos, capa_notes, instruments(instrument_code, name, calibration_due_date, status), spec_masters(parameter_name, unit, min_limit, max_limit, measurement_uncertainty, test_method))"
      )
      .eq("organization_id", orgId)
      .in("status", ["IN_TESTING", "OOS_CAPA", "UNDER_REVIEW", "LOCKED"])
      .order("created_at", { ascending: false });

    if (qError) {
      const fb = await supabase
        .from("samples")
        .select(
          "id, ulr_number, blind_sample_code, client_name, sample_description, batch_no, is_accredited_report, status, report_hash, approved_at, created_at, raw_data_files, test_results(id, analyst_id, observed_value, retest_value, is_oos, capa_notes, spec_masters(parameter_name, unit, min_limit, max_limit, measurement_uncertainty, test_method))"
        )
        .eq("organization_id", orgId)
        .in("status", showSigned ? ["UNDER_REVIEW", "LOCKED"] : ["UNDER_REVIEW"])
        .order("created_at", { ascending: false });
      data = fb.data as any;
      if (fb.error) setMessage({ type: "error", text: fb.error.message });
    }

    if (data) setSamples(data as unknown as ReviewSample[]);

    const batchNos = Array.from(new Set((data || []).map((x: any) => x.batch_no).filter(Boolean)));
    if (batchNos.length > 0) {
      const { data: allBatchRows } = await supabase
        .from("samples")
        .select("batch_no, blind_sample_code, status, is_accredited_report")
        .eq("organization_id", orgId)
        .in("batch_no", batchNos);
      const bMap: Record<string, { code: string; status: string; accredited: boolean }[]> = {};
      (allBatchRows || []).forEach((br: any) => {
        if (!br.batch_no) return;
        if (!bMap[br.batch_no]) bMap[br.batch_no] = [];
        bMap[br.batch_no].push({ code: br.blind_sample_code, status: br.status, accredited: br.is_accredited_report });
      });
      setBatchSiblingMap(bMap);
    } else {
      setBatchSiblingMap({});
    }


    const [{ data: staffRows }, { data: subLogs }] = await Promise.all([
      supabase.from("user_profiles").select("id, emp_id, full_name").eq("organization_id", orgId),
      supabase
        .from("audit_logs")
        .select("record_id, user_id, created_at, new_value")
        .eq("organization_id", orgId)
        .eq("table_name", "samples")
        .order("created_at", { ascending: false })
        .limit(300),
    ]);
    const uLookup: Record<string, string> = {};
    (staffRows || []).forEach((u: { id: string; emp_id?: string | null; full_name: string }) => {
      uLookup[u.id] = u.emp_id ? `${u.full_name} (${u.emp_id})` : u.full_name;
    });
    const sMap: Record<string, { name: string; at: string }> = {};
    (subLogs || []).forEach((lg: { record_id: string; user_id: string | null; created_at: string; new_value?: { status?: string } | null }) => {
      if (lg.new_value?.status === "UNDER_REVIEW" && !sMap[lg.record_id]) {
        sMap[lg.record_id] = {
          name: (lg.user_id && uLookup[lg.user_id]) || "Analyst",
          at: new Date(lg.created_at).toLocaleString(),
        };
      }
    });
    (data || []).forEach((smp: any) => {
      if (!sMap[smp.id]) {
        const aid = smp.test_results?.find((t: any) => t.analyst_id)?.analyst_id;
        if (aid && uLookup[aid]) {
          sMap[smp.id] = { name: uLookup[aid], at: smp.created_at ? new Date(smp.created_at).toLocaleString() : "—" };
        }
      }
    });
    setSubmitterMap(sMap);

    const { count } = await supabase.from("user_profiles").select("id", { count: "exact", head: true }).eq("organization_id", orgId).eq("is_active", true);
    if (typeof count === "number") setOrgStaffCount(count);
    setLoading(false);
  };

  useEffect(() => {
    loadReviewQueue();
  }, [orgId, showSigned]);

  const computeSha256 = async (payload: string) => {
    const encoder = new TextEncoder();
    const data = encoder.encode(payload);
    const hashBuffer = await crypto.subtle.digest("SHA-256", data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
  };

  const handleEsignApprove = async (sample: ReviewSample) => {
    if (!orgId || !userId) return;
    setMessage(null);

    const hasExpiredInst = sample.test_results.some(
      (tr) =>
        tr.instruments &&
        (new Date(tr.instruments.calibration_due_date) < new Date() || tr.instruments.status === "OUT_OF_CALIBRATION")
    );
    if (hasExpiredInst) {
      setMessage({
        type: "error",
        text: "ISO 17025 Cl. 6.4.5 BLOCKED: One or more tests used an EXPIRED instrument. Click 'Send Back to Bench' to retest on a calibrated instrument.",
      });
      return;
    }


    if (userRole !== "TECHNICAL_MANAGER" && userRole !== "QA_HEAD") {
      setMessage({
        type: "error",
        text: "Segregation of Duties (SoD): System Admins and Analysts cannot E-Sign reports. Only Technical Manager or QA Head may authorize COAs.",
      });
      return;
    }

    const testedBySelf = sample.test_results.some((tr) => tr.analyst_id && tr.analyst_id === userId);
    if (testedBySelf && orgStaffCount > 1) {
      setMessage({
        type: "error",
        text: "Maker-Checker Violation (ISO 17025): You entered bench test data for this sample. Another authorized Technical Manager must review and E-Sign it.",
      });
      return;
    }

    const enteredPin = (pins[sample.id] || "").trim();
    if (!savedPin) {
      setMessage({
        type: "error",
        text: "No E-Sign PIN configured for your account. Set your 4-digit PIN in Step 2 (Org Profile) first.",
      });
      return;
    }
    if (enteredPin !== savedPin) {
      setMessage({
        type: "error",
        text: "Invalid E-Sign PIN. Authentication failed under IT Act 2000 / 21 CFR Part 11 rules.",
      });
      return;
    }

    setSigningId(sample.id);
    const approvedAt = new Date().toISOString();
    const canonicalPayload = JSON.stringify({
      sample_id: sample.id,
      ulr: sample.ulr_number,
      client: sample.client_name,
      results: sample.test_results,
      approved_by: userId,
      approved_at: approvedAt,
    });

    const sha256Hash = await computeSha256(canonicalPayload);

    const { error } = await supabase
      .from("samples")
      .update({
        status: "LOCKED",
        report_hash: sha256Hash,
        approved_by: userId,
        approved_at: approvedAt,
      })
      .eq("id", sample.id);

    if (error) {
      setMessage({ type: "error", text: error.message });
    } else {
      await supabase.from("audit_logs").insert({
        organization_id: orgId,
        user_id: userId,
        table_name: "samples",
        record_id: sample.id,
        action: "ESIGN_LOCK",
        new_value: { status: "LOCKED", report_hash: sha256Hash, approved_at: approvedAt },
        reason_for_change: `Technical Manager E-Sign Approval & Cryptographic Lock (${sample.ulr_number || sample.blind_sample_code})`,
      });

      setMessage({
        type: "success",
        text: `Report cryptographically signed & LOCKED! SHA-256: ${sha256Hash.slice(0, 16)}...`,
      });
      loadReviewQueue();
    }
    setSigningId(null);
  };

  const isOlderThan6Months = (iso?: string | null) => {
    if (!iso) return false;
    return (Date.now() - new Date(iso).getTime()) / 86400000 > 180;
  };

  const handleScheduleArchiveDownload = async (sample: ReviewSample) => {
    if (!orgId) return;
    await supabase.from("audit_logs").insert({
      organization_id: orgId,
      user_id: userId,
      table_name: "samples",
      record_id: sample.id,
      action: "EXPORT",
      new_value: { ulr: sample.ulr_number, blind_code: sample.blind_sample_code, client: sample.client_name },
      reason_for_change: "Scheduled Cold-Archive Download (>6 months old record)",
    });
    setMessage({
      type: "success",
      text: `Archive download scheduled for ${sample.ulr_number || sample.blind_sample_code} (${sample.client_name}). Logged in Audit Vault & ready for batch export.`,
    });
  };

  const activeBatchNos = new Set([
    ...samples.filter((s) => s.status === "UNDER_REVIEW" && s.batch_no).map((s) => s.batch_no as string),
    ...recentPushbackBatchNos,
  ]);
  const filteredSamples = samples.filter((s) => {
    const isTwinOfActiveBatch = Boolean(s.batch_no && activeBatchNos.has(s.batch_no));
    if (showSigned) {
      if (s.status !== "UNDER_REVIEW" && s.status !== "LOCKED" && !isTwinOfActiveBatch) return false;
    } else {
      if (s.status !== "UNDER_REVIEW" && !isTwinOfActiveBatch) return false;
    }
    if (scopeFilter === "ACCREDITED" && !s.is_accredited_report) return false;
    if (scopeFilter === "NON_ACCREDITED" && s.is_accredited_report) return false;
    if (clientFilter && s.client_name !== clientFilter) return false;
    if (batchSearch) {
      const q = batchSearch.toLowerCase();
      const hay = `${s.batch_no || ""} ${s.ulr_number || ""} ${s.blind_sample_code} ${s.sample_description}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    const refDate = (s.approved_at || s.created_at || "").slice(0, 10);
    if (fromDate && refDate && refDate < fromDate) return false;
    if (toDate && refDate && refDate > toDate) return false;
    return true;
  });

  const groupedEntries = Object.entries(
    filteredSamples.reduce((acc: Record<string, ReviewSample[]>, smp) => {
      const bKey = smp.batch_no && smp.batch_no.trim() ? `Batch: ${smp.batch_no.trim()} — ${smp.client_name}` : `Single Sample (${smp.blind_sample_code}) — ${smp.client_name}`;
      if (!acc[bKey]) acc[bKey] = [];
      acc[bKey].push(smp);
      return acc;
    }, {})
  );

  const totalPages = Math.max(1, Math.ceil(groupedEntries.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedGroups = groupedEntries.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-[#0D9488]" />
            Technical Manager Review & E-Sign Lock
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Verify bench results, Measurement Uncertainty (MU), and CAPA records. Requires PIN re-auth to generate SHA-256 lock.
          </p>
        </div>
        <span className="px-3 py-1 rounded-full text-xs font-semibold bg-teal-50 text-[#0D9488] border border-teal-200">
          IT Act 2000 / 21 CFR Part 11 E-Sign Ready
        </span>
      </div>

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

      {React.createElement("div", { className: "bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-3" },
        React.createElement("div", { className: "flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3" },
          React.createElement("div", { className: "flex items-center gap-3" },
            React.createElement("span", { className: "text-xs font-bold text-slate-800" },
              showSigned ? `Showing Pending + Signed Records (${filteredSamples.length})` : `Open Queue — Pending TM Approval (${filteredSamples.length})`
            ),
            React.createElement("label", { className: "inline-flex items-center gap-2 cursor-pointer bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-100" },
              React.createElement("input", {
                type: "checkbox",
                checked: showSigned,
                onChange: (e: React.ChangeEvent<HTMLInputElement>) => { setShowSigned(e.target.checked); setPage(1); },
                className: "rounded border-slate-300 text-[#0D9488]"
              }),
              "Show Signed & Locked Records"
            )
          ),
          React.createElement("div", { className: "flex items-center gap-2 text-xs text-slate-600" },
            React.createElement("span", null, "Showing " + paginatedGroups.length + " of " + groupedEntries.length + " batches (" + filteredSamples.length + " reports)"),
            React.createElement("button", { type: "button", disabled: safePage <= 1, onClick: () => setPage(safePage - 1), className: "px-2.5 py-1 rounded border border-slate-300 disabled:opacity-40" }, "Prev"),
            React.createElement("span", { className: "font-semibold" }, "Page " + safePage + "/" + totalPages),
            React.createElement("button", { type: "button", disabled: safePage >= totalPages, onClick: () => setPage(safePage + 1), className: "px-2.5 py-1 rounded border border-slate-300 disabled:opacity-40" }, "Next")
          )
        ),
        React.createElement("div", { className: "flex flex-wrap items-end gap-2.5" },
          React.createElement("div", null,
            React.createElement("label", { className: "block text-[11px] font-medium text-slate-600 mb-1" }, "Client Name"),
            React.createElement("select", {
              value: clientFilter,
              onChange: (e: React.ChangeEvent<HTMLSelectElement>) => { setClientFilter(e.target.value); setPage(1); },
              className: "rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white min-w-[175px]"
            },
              React.createElement("option", { value: "" }, "All Clients (" + Array.from(new Set(samples.map((x) => x.client_name))).length + ")"),
              Array.from(new Set(samples.map((x) => x.client_name))).sort().map((cn) =>
                React.createElement("option", { key: cn, value: cn }, cn + " (" + samples.filter((x) => x.client_name === cn).length + ")")
              )
            )
          ),
          React.createElement("div", null,
            React.createElement("label", { className: "block text-[11px] font-medium text-slate-600 mb-1" }, "Batch / ULR / Blind ID"),
            React.createElement("input", { type: "search", name: "tm_batch_filter_norefill", autoComplete: "off", placeholder: "e.g. M-7344, BLD-26...", value: batchSearch, onChange: (e: React.ChangeEvent<HTMLInputElement>) => { setBatchSearch(e.target.value); setPage(1); }, className: "rounded-lg border border-slate-300 px-3 py-1.5 text-xs w-44" })
          ),
          React.createElement("div", null,
            React.createElement("label", { className: "block text-[11px] font-medium text-slate-600 mb-1" }, "Report Type"),
            React.createElement("select", { value: scopeFilter, onChange: (e: React.ChangeEvent<HTMLSelectElement>) => { setScopeFilter(e.target.value as "ALL" | "ACCREDITED" | "NON_ACCREDITED"); setPage(1); }, className: "rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white" },
              React.createElement("option", { value: "ALL" }, "All Scopes"),
              React.createElement("option", { value: "ACCREDITED" }, "Accredited (ULR)"),
              React.createElement("option", { value: "NON_ACCREDITED" }, "Non-Accredited")
            )
          ),
          React.createElement("div", null,
            React.createElement("label", { className: "block text-[11px] font-medium text-slate-600 mb-1" }, "From Date"),
            React.createElement("input", { type: "date", value: fromDate, onChange: (e: React.ChangeEvent<HTMLInputElement>) => { setFromDate(e.target.value); setPage(1); }, className: "rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs" })
          ),
          React.createElement("div", null,
            React.createElement("label", { className: "block text-[11px] font-medium text-slate-600 mb-1" }, "To Date"),
            React.createElement("input", { type: "date", value: toDate, onChange: (e: React.ChangeEvent<HTMLInputElement>) => { setToDate(e.target.value); setPage(1); }, className: "rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs" })
          ),
          (clientFilter || batchSearch || scopeFilter !== "ALL" || fromDate || toDate) &&
            React.createElement("button", { type: "button", onClick: () => { setClientFilter(""); setBatchSearch(""); setScopeFilter("ALL"); setFromDate(""); setToDate(""); setPage(1); }, className: "text-xs font-semibold text-slate-600 hover:text-slate-900 px-2.5 py-1.5 border border-slate-200 rounded-lg bg-slate-50" }, "Reset")
        )
      )}

      {loading ? (
        <div className="p-8 text-center text-slate-500">Loading Technical Manager review queue...</div>
      ) : filteredSamples.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-slate-500 text-sm">
          {!showSigned ? "All caught up! Zero open reports awaiting Technical Manager approval." : "No reports match your current filter selection."}
        </div>
      ) : (
        paginatedGroups.map(([batchLabel, batchSamples]) => (
          <div key={batchLabel} className="rounded-2xl border-2 border-slate-200/90 bg-slate-50/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="text-xs font-bold text-slate-800 flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-md bg-slate-900 text-white font-mono text-[11px]">
                  {batchSamples[0].batch_no ? `Batch / Lot: ${batchSamples[0].batch_no}` : "No Batch #"}
                </span>
                <span>{batchSamples[0].client_name}</span>
                <span className="text-slate-500 font-normal">({batchSamples[0].sample_description})</span>
              </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                {batchSamples[0].batch_no && (batchSiblingMap[batchSamples[0].batch_no] || []).map((sib) => (
                  <span
                    key={sib.code}
                    className={"text-[10px] font-mono px-2 py-0.5 rounded-full border " + (
                      sib.status === "LOCKED"
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : sib.status === "UNDER_REVIEW"
                        ? "bg-teal-50 text-[#0D9488] border-teal-200"
                        : "bg-amber-50 text-amber-800 border-amber-200"
                    )}
                  >
                    {sib.code} ({sib.accredited ? "Acc" : "Non-Acc"}): {sib.status}
                  </span>
                ))}
              </div>
            </div>
            {batchSamples.map((sample) => {
          const archived6Mo = isOlderThan6Months(sample.approved_at || sample.created_at);
          if (archived6Mo) {
            return React.createElement("div", { key: sample.id, className: "bg-slate-50 rounded-xl border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-4" },
              React.createElement("div", null,
                React.createElement("div", { className: "flex items-center gap-2" },
                  React.createElement("span", { className: "font-mono text-sm font-bold text-slate-700" }, sample.ulr_number || sample.blind_sample_code),
                  React.createElement("span", { className: "px-2 py-0.5 text-[11px] font-semibold rounded-full bg-amber-100 text-amber-800" }, ">6 Months Old — Cold Archive")
                ),
                React.createElement("p", { className: "text-xs text-slate-600 mt-1" }, "Client: " + sample.client_name + " • Matrix: " + sample.sample_description)
              ),
              React.createElement("button", { type: "button", onClick: () => handleScheduleArchiveDownload(sample), className: "bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold px-4 py-2 rounded-lg" }, "Schedule Archive Download")
            );
          }
          const isLocked = sample.status === "LOCKED";
          const isExpanded = Boolean(expandedIds[sample.id]);
          const oosCount = sample.test_results.filter((t) => t.is_oos).length;
          return (
            <div key={sample.id} className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-base font-bold text-[#0D9488]">
                      {sample.ulr_number || "NON-ACCREDITED REPORT"}
                    </span>
                    <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                      {sample.blind_sample_code}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 text-xs font-semibold rounded-full ${
                        isLocked
                          ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                          : "bg-amber-100 text-amber-800 border border-amber-200"
                      }`}
                    >
                      {isLocked ? "LOCKED & E-SIGNED" : sample.status === "UNDER_REVIEW" ? "PENDING TM APPROVAL" : "ON BENCH (" + sample.status + ")"}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 mt-1 flex flex-wrap items-center gap-2">
                    <span>Client: <span className="font-semibold">{sample.client_name}</span></span>
                    <span>• Matrix: {sample.sample_description}</span>
                    <span>• <span className="font-semibold text-slate-900">{sample.test_results.length} Tests{submitterMap[sample.id] ? ` • Submitted by ${submitterMap[sample.id].name} • ${submitterMap[sample.id].at}` : ""}</span></span>
                    {oosCount > 0 && <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-700">{oosCount} OOS</span>}
                    <button
                      type="button"
                      onClick={() => setExpandedIds({ ...expandedIds, [sample.id]: !isExpanded })}
                      className="ml-1 text-[#0D9488] hover:underline font-semibold"
                    >
                      {isExpanded ? "▲ Hide Test Results" : "▼ Inspect Test Results"}
                    </button>
                  </p>
                </div>

                {sample.status === "UNDER_REVIEW" ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPushbackSampleId(pushbackSampleId === sample.id ? null : sample.id);
                        setPushbackReason("");
                      }}
                      className="inline-flex items-center gap-1.5 border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold px-3 py-2 rounded-lg"
                    >
                      Send Back to Bench
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDispSampleId(dispSampleId === sample.id ? null : sample.id);
                        setDispNotes("");
                        setDispPin("");
                      }}
                      className="inline-flex items-center gap-1.5 border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold px-3 py-2 rounded-lg"
                    >
                      Close with Exception / Subcontract
                    </button>
                    <div className="relative">
                      <KeyRound className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                      <input
                        type="password"
                        name="tm_esign_pin_field"
                        autoComplete="new-password"
                        maxLength={6}
                        placeholder="E-Sign PIN"
                        value={pins[sample.id] || ""}
                        onChange={(e) => setPins({ ...pins, [sample.id]: e.target.value })}
                        className="w-32 pl-8 pr-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={signingId === sample.id}
                      onClick={() => handleEsignApprove(sample)}
                      className="inline-flex items-center gap-1.5 bg-[#0D9488] hover:bg-[#0f766e] text-white text-xs font-semibold px-4 py-2 rounded-lg"
                    >
                      <FileCheck2 className="w-4 h-4" />
                      {signingId === sample.id ? "Signing..." : "E-Sign & Lock"}
                    </button>
                  </div>
                ) : isLocked ? (
                  <div className="text-right">
                    <div className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                      <Lock className="w-3.5 h-3.5" /> Immutable Record
                    </div>
                    <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                      SHA-256: {sample.report_hash?.slice(0, 24)}...
                    </div>
                  </div>
                ) : (
                  <div className="text-right">
                    <div className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg">
                      Returned to Analyst Bench
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Awaiting correction &amp; PIN re-submit
                    </div>
                  </div>
                )}
              </div>

                                          {dispSampleId === sample.id && !isLocked && React.createElement("div", { className: "p-3.5 rounded-xl bg-amber-50 border border-amber-300 space-y-2.5" },
                React.createElement("div", { className: "text-xs font-bold text-amber-950" },
                  "ISO/IEC 17025 Cl. 7.10 Exception Disposition — " + sample.blind_sample_code + " (No ULR COA will be issued)"
                ),
                React.createElement("div", { className: "flex flex-wrap items-center gap-2" },
                  React.createElement("select", {
                    value: dispAction,
                    onChange: (e: React.ChangeEvent<HTMLSelectElement>) => setDispAction(e.target.value as "SUBCONTRACTED" | "CANCELLED_NC"),
                    className: "rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
                  },
                    React.createElement("option", { value: "SUBCONTRACTED" }, "Outsource / Subcontract to Partner NABL Lab"),
                    React.createElement("option", { value: "CANCELLED_NC" }, "Close Batch with Exception (Cancel & Notify Client)")
                  ),
                  React.createElement("input", {
                    type: "text",
                    placeholder: "Enter Partner NABL Lab Cert # or Client Notification / Root Cause notes...",
                    value: dispNotes,
                    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setDispNotes(e.target.value),
                    className: "flex-1 min-w-[240px] rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs"
                  }),
                  React.createElement("input", {
                    type: "password",
                    maxLength: 6,
                    placeholder: "TM PIN *",
                    value: dispPin,
                    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setDispPin(e.target.value),
                    className: "w-28 rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs font-mono"
                  }),
                  React.createElement("button", {
                    type: "button",
                    disabled: pushingBack,
                    onClick: () => handleConfirmExceptionDisposition(sample),
                    className: "px-3.5 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold"
                  }, pushingBack ? "Closing..." : "Confirm & Close"),
                  React.createElement("button", {
                    type: "button",
                    onClick: () => setDispSampleId(null),
                    className: "px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-700"
                  }, "Cancel")
                )
              )}

              {pushbackSampleId === sample.id && !isLocked && React.createElement("div", { className: "p-3.5 rounded-xl bg-red-50 border border-red-300 space-y-2.5" },
                React.createElement("div", { className: "text-xs font-bold text-red-900" },
                  "Quality Pushback to Bench (ISO 17025 Cl. 7.10) — " + (sample.is_accredited_report ? "Accredited Report" : "Non-Accredited Report") + " (" + sample.blind_sample_code + ")"
                ),
                React.createElement("div", { className: "flex flex-wrap items-center gap-2" },
                  React.createElement("select", {
                    value: pushbackCategory,
                    onChange: (e: React.ChangeEvent<HTMLSelectElement>) => setPushbackCategory(e.target.value as "OOT" | "OOE" | "DEVIATION" | "NC"),
                    className: "rounded-lg border border-red-300 bg-white px-2.5 py-1.5 text-xs font-bold text-red-900"
                  },
                    React.createElement("option", { value: "NC" }, "Non-Conformance (NC)"),
                    React.createElement("option", { value: "OOT" }, "Out-of-Trend (OOT)"),
                    React.createElement("option", { value: "OOE" }, "Out-of-Expectation (OOE)"),
                    React.createElement("option", { value: "DEVIATION" }, "Method / SOP Deviation")
                  ),
                  React.createElement("input", {
                    type: "text",
                    placeholder: "Enter mandatory reason for Analyst correction (e.g. Dilution factor mismatch on raw worksheet)...",
                    value: pushbackReason,
                    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setPushbackReason(e.target.value),
                    className: "flex-1 min-w-[240px] rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs"
                  }),
                  React.createElement("button", {
                    type: "button",
                    disabled: pushingBack,
                    onClick: () => handleConfirmPushback(sample),
                    className: "px-3.5 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-semibold"
                  }, pushingBack ? "Sending Back..." : "Confirm Pushback to Bench"),
                  React.createElement("button", {
                    type: "button",
                    onClick: () => setPushbackSampleId(null),
                    className: "px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-700"
                  }, "Cancel")
                )
              )}

              {Array.isArray(sample.raw_data_files) && sample.raw_data_files.length > 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-2 bg-teal-50/70 border border-teal-200 rounded-lg px-3.5 py-2.5 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-slate-800">
                      Analyst Raw Data / Worksheets ({sample.raw_data_files.length}):
                    </span>
                    {sample.raw_data_files.map((f, idx) => (
                      <a
                        key={idx}
                        href={f.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-teal-300 text-[#0D9488] hover:bg-teal-600 hover:text-white transition font-semibold shadow-xs"
                        title={`Uploaded by ${f.uploaded_by || "Analyst"} on ${f.uploaded_at ? new Date(f.uploaded_at).toLocaleString() : ""}`}
                      >
                        📄 {f.name} ↗
                      </a>
                    ))}
                  </div>
                  <span className="text-[11px] text-slate-500">Click file to inspect before E-Sign</span>
                </div>
              ) : (
                <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-[11px] text-slate-500">
                  Analyst Raw Data / Worksheets: None attached
                </div>
              )}

              {isExpanded && (<div className="overflow-x-auto pt-2">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="py-2 px-3 font-medium">Method</th>
                      <th className="py-2 px-3 font-medium">Spec Limit</th>
                      <th className="py-2 px-3 font-medium">Final Reading</th>
                      <th className="py-2 px-3 font-medium">MU (±)</th>
                      <th className="py-2 px-3 font-medium">QC / CAPA Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sample.test_results.map((tr) => {
                      const finalVal = tr.retest_value ?? tr.observed_value;
                      return (
                        <tr key={tr.id}>
                          <td className="py-2.5 px-3 font-medium text-slate-900">
                            {tr.spec_masters.parameter_name}
                          </td>
                          <td className="py-2.5 px-3 text-xs text-slate-600">{tr.spec_masters.test_method}</td>
                          <td className="py-2.5 px-3 text-slate-600">
                            {tr.spec_masters.min_limit ?? "—"} to {tr.spec_masters.max_limit ?? "—"}{" "}
                            {tr.spec_masters.unit}
                          </td>
                          <td className="py-2.5 px-3 font-semibold text-slate-900">
                            {finalVal} {tr.spec_masters.unit}
                          </td>
                          <td className="py-2.5 px-3 text-xs text-slate-600">
                            {tr.spec_masters.measurement_uncertainty || "—"}
                          </td>
                          <td className="py-2.5 px-3 text-xs">
                            {tr.is_oos ? (
                              <span className="text-amber-800 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                                OOS Resolved (CAPA: {tr.capa_notes})
                              </span>
                            ) : (
                              <span className="text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                                Within Spec
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>)}
            </div>
          );
        })}
          </div>
        ))
      )}
    </div>
  );
}