"use client";

import React, { useEffect, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { createBrowserClient } from "@supabase/ssr";
import {
  FlaskConical,
  AlertTriangle,
  CheckCircle2,
  Lock,
  Send,
  ShieldAlert,
} from "lucide-react";

type Instrument = {
  id: string;
  instrument_code: string;
  name: string;
  calibration_due_date: string;
  status: string;
};

type BenchTestRow = {
  id: string;
  sample_id: string;
  spec_id: string;
  instrument_id: string | null;
  observed_value: number | null;
  is_oos: boolean;
  capa_notes: string | null;
  retest_value: number | null;
  status: string;
  samples: {
    id: string;
    blind_sample_code: string;
    sample_description: string;
    is_accredited_report: boolean;
    status: string;
    client_id?: string | null;
    assigned_to_user_id?: string | null;
    raw_data_files?: { name: string; url: string; uploaded_at: string; uploaded_by: string; locked?: boolean }[] | null;
  };
  spec_masters: {
    parameter_name: string;
    unit: string;
    min_limit: number | null;
    max_limit: number | null;
    test_method: string;
  };
};

export default function BlindBenchPage() {
  const { session } = useAuth();
  const supabase = createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );

  const orgId = session?.profile?.organization_id || session?.organization?.id;
  const userId = session?.profile?.id;
  const userRole = session?.profile?.role || "ANALYST";
  const canAssignQueue = userRole === "QA_HEAD";

  const [rows, setRows] = useState<BenchTestRow[]>([]);
  const [instruments, setInstruments] = useState<Instrument[]>([]);
  const [teamMembers, setTeamMembers] = useState<{ id: string; full_name: string; role: string }[]>([]);
  const [allowedClientIds, setAllowedClientIds] = useState<string[]>([]);
  const [queueFilter, setQueueFilter] = useState<"ALL" | "UNASSIGNED" | "MINE" | "OOS">("ALL");
  const [queueSearch, setQueueSearch] = useState("");
  const [focusedSampleId, setFocusedSampleId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploadingSampleId, setUploadingSampleId] = useState<string | null>(null);
  const [submitModal, setSubmitModal] = useState<{ sampleId: string; blindCode: string; fileCount: number; testCount: number } | null>(null);
  const [analystPinInput, setAnalystPinInput] = useState("");
  const [savedAnalystPin, setSavedAnalystPin] = useState<string | null>(null);
  const [pushbackNotes, setPushbackNotes] = useState<Record<string, { reason: string; at: string; rawTs: string }>>({});
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const loadBench = async () => {
    if (!orgId) return;
    setLoading(true);
    const [{ data: testData }, { data: instData }] = await Promise.all([
      supabase
        .from("test_results")
        .select(
          "id, sample_id, spec_id, instrument_id, observed_value, is_oos, capa_notes, retest_value, status, samples!inner(id, blind_sample_code, sample_description, is_accredited_report, status, client_id, assigned_to_user_id, raw_data_files), spec_masters(parameter_name, unit, min_limit, max_limit, test_method)"
        )
        .eq("organization_id", orgId)
        .in("samples.status", ["IN_TESTING", "OOS_CAPA"])
        .order("id"),
      supabase
        .from("instruments")
        .select("id, instrument_code, name, calibration_due_date, status")
        .eq("organization_id", orgId),
    ]);

    if (testData) setRows(testData as unknown as BenchTestRow[]);
    if (instData) setInstruments(instData as Instrument[]);
    const [{ data: staffList }, { data: myProf }] = await Promise.all([
      supabase.from("user_profiles").select("id, full_name, role").eq("organization_id", orgId).eq("is_active", true).order("full_name"),
      userId ? supabase.from("user_profiles").select("allowed_client_ids").eq("id", userId).single() : Promise.resolve({ data: null }),
    ]);
    if (staffList) setTeamMembers(staffList as any);
    if (myProf?.allowed_client_ids) setAllowedClientIds(myProf.allowed_client_ids);
    if (userId) {
      const { data: pinRow } = await supabase.from("user_profiles").select("esign_pin_hash").eq("id", userId).single();
      if (pinRow?.esign_pin_hash) setSavedAnalystPin(pinRow.esign_pin_hash);
    }
    
    const { data: pbLogs } = await supabase
      .from("audit_logs")
      .select("record_id, created_at, new_value")
      .eq("organization_id", orgId)
      .eq("table_name", "samples")
      .order("created_at", { ascending: false })
      .limit(200);
    const pbMap: Record<string, { reason: string; at: string; rawTs: string }> = {};
    (pbLogs || []).forEach((lg: { record_id: string; created_at: string; new_value?: { status?: string; pushback_reason?: string } | null }) => {
      if (lg.new_value?.status === "IN_TESTING" && lg.new_value?.pushback_reason && !pbMap[lg.record_id]) {
        pbMap[lg.record_id] = { reason: lg.new_value.pushback_reason, at: new Date(lg.created_at).toLocaleString(), rawTs: lg.created_at };
      }
    });
    setPushbackNotes(pbMap);

    setLoading(false);
  };

  useEffect(() => {
    loadBench();
  }, [orgId]);

  const isInstrumentExpired = (instId: string | null) => {
    if (!instId) return false;
    const inst = instruments.find((i) => i.id === instId);
    if (!inst) return false;
    return new Date(inst.calibration_due_date) < new Date() || inst.status === "OUT_OF_CALIBRATION";
  };

  const checkOutOfSpec = (val: number | null, min: number | null, max: number | null) => {
    if (val === null || Number.isNaN(val)) return false;
    if (min !== null && val < min) return true;
    if (max !== null && val > max) return true;
    return false;
  };
  const handleSaveResult = async (row: BenchTestRow) => {
    if (!orgId) return;
    setMessage(null);

    if (!row.instrument_id) {
      setMessage({ type: "error", text: "Select a calibrated instrument before recording result." });
      return;
    }
    const instExpired = isInstrumentExpired(row.instrument_id);
    if (row.observed_value === null || Number.isNaN(row.observed_value)) {
      setMessage({ type: "error", text: "Enter a valid numeric test reading." });
      return;
    }

    const oosTriggered = checkOutOfSpec(
      row.observed_value,
      row.spec_masters.min_limit,
      row.spec_masters.max_limit
    );

    const capaResolved =
      oosTriggered &&
      row.capa_notes &&
      row.capa_notes.trim().length > 3 &&
      row.retest_value !== null &&
      !Number.isNaN(row.retest_value);

    const hasNonConformance = oosTriggered || instExpired;
    const nextResultStatus = instExpired ? "OOS_HOLD" : (oosTriggered && !capaResolved ? "OOS_HOLD" : "COMPLETED");

    const { error } = await supabase
      .from("test_results")
      .update({
        instrument_id: row.instrument_id,
        analyst_id: userId,
        observed_value: row.observed_value,
        is_oos: hasNonConformance,
        capa_notes: row.capa_notes || null,
        retest_value: row.retest_value,
        status: nextResultStatus,
      })
      .eq("id", row.id);

    if (error) {
      setMessage({ type: "error", text: error.message });
      return;
    }

    if (nextResultStatus === "OOS_HOLD") {
      await supabase.from("samples").update({ status: "OOS_CAPA" }).eq("id", row.sample_id);
    }

    await supabase.from("audit_logs").insert({
      organization_id: orgId,
      user_id: userId,
      table_name: "test_results",
      record_id: row.id,
      action: "UPDATE",
      new_value: {
        observed_value: row.observed_value,
        is_oos: oosTriggered,
        retest_value: row.retest_value,
        status: nextResultStatus,
      },
      reason_for_change: instExpired
        ? `Out-of-Calibration Instrument recorded (${row.observed_value}) — ISO 17025 Cl. 6.4.5 NC Hold triggered`
        : oosTriggered
        ? `OOS Reading recorded (${row.observed_value}) — CAPA Loop triggered`
        : `Bench test reading recorded (${row.observed_value})`,
    });

    setMessage({
      type: oosTriggered && !capaResolved ? "error" : "success",
      text: instExpired
          ? `RECORDED AS NONCONFORMING WORK (ISO 17025 Cl. 6.4.5): Reading ${row.observed_value} saved honestly under expired instrument. Submit is locked — switch to a calibrated instrument to retest or escalate to QA/TM.`
          : oosTriggered && !capaResolved
          ? `OOS ALERT: Reading ${row.observed_value} breaches spec limits! Complete CAPA & Retest below to unlock.`
          : `Saved ${row.spec_masters.parameter_name} for ${row.samples.blind_sample_code}.`,
    });
    setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, is_oos: hasNonConformance, status: nextResultStatus } : r)));
  };

  const handleSaveAllEntered = async (sampleId: string, blindCode: string) => {
    if (!orgId) return;
    const filledRows = rows.filter(
      (r) => r.sample_id === sampleId && r.observed_value !== null && !Number.isNaN(r.observed_value)
    );
    if (filledRows.length === 0) {
      setMessage({ type: "error", text: "Enter at least one reading before saving." });
      return;
    }
    for (const r of filledRows) {
      if (!r.instrument_id) {
        setMessage({ type: "error", text: `Select a calibrated instrument for ${r.spec_masters.test_method} before saving.` });
        return;
      }
      const inst = instruments.find((i) => i.id === r.instrument_id);
      if (inst && (new Date(inst.calibration_due_date) < new Date() || inst.status === "OUT_OF_CALIBRATION")) {
        setMessage({ type: "error", text: `CALIBRATION LOCK: ${inst.instrument_code} is expired!` });
        return;
      }
    }

    let savedCount = 0;
    let hasOosHold = false;
    const statusMap: Record<string, { is_oos: boolean; status: string }> = {};

    for (const r of filledRows) {
      const oosTriggered = checkOutOfSpec(r.observed_value, r.spec_masters.min_limit, r.spec_masters.max_limit);
      const instExp = isInstrumentExpired(r.instrument_id);
      const capaResolved =
        oosTriggered && r.capa_notes && r.capa_notes.trim().length > 3 && r.retest_value !== null && !Number.isNaN(r.retest_value);
      const nextStatus = instExp ? "OOS_HOLD" : (oosTriggered && !capaResolved ? "OOS_HOLD" : "COMPLETED");
      if (nextStatus === "OOS_HOLD") hasOosHold = true;

      const { error } = await supabase
        .from("test_results")
        .update({
          instrument_id: r.instrument_id,
          analyst_id: userId,
          observed_value: r.observed_value,
          is_oos: oosTriggered || instExp,
          capa_notes: r.capa_notes || null,
          retest_value: r.retest_value,
          status: nextStatus,
        })
        .eq("id", r.id);

      if (!error) {
        savedCount++;
        statusMap[r.id] = { is_oos: oosTriggered || instExp, status: nextStatus };
        await supabase.from("audit_logs").insert({
          organization_id: orgId,
          user_id: userId,
          table_name: "test_results",
          record_id: r.id,
          action: "UPDATE",
          new_value: { observed_value: r.observed_value, is_oos: oosTriggered, retest_value: r.retest_value, status: nextStatus },
          reason_for_change: `Batch bench reading recorded (${r.observed_value})`,
        });
      }
    }

    if (hasOosHold) {
      await supabase.from("samples").update({ status: "OOS_CAPA" }).eq("id", sampleId);
    }

    setRows((prev) => prev.map((r) => (statusMap[r.id] ? { ...r, ...statusMap[r.id] } : r)));
    setMessage({
      type: hasOosHold ? "error" : "success",
      text: hasOosHold
        ? `Saved ${savedCount} readings for ${blindCode}, but an OOS reading triggered CAPA Hold.`
        : `Saved ${savedCount} entered readings for ${blindCode}! Blank pending items left untouched.`,
    });
  };

  
  const handleUploadRawData = async (sampleId: string, blindCode: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files || []);
    e.target.value = "";
    if (!fileList.length || !orgId) return;
    const sampleObj = rows.find((r) => r.sample_id === sampleId)?.samples;
    if (sampleObj && sampleObj.status !== "IN_TESTING" && sampleObj.status !== "OOS_CAPA") {
      return setMessage({ type: "error", text: "Sample already submitted for TM Review — raw data files are locked." });
    }
    setUploadingSampleId(sampleId);
    const existingFiles = Array.isArray(sampleObj?.raw_data_files) ? sampleObj!.raw_data_files! : [];
    const uploaded: { name: string; url: string; uploaded_at: string; uploaded_by: string }[] = [];
    const actorName = session?.profile?.full_name || "Analyst";

    for (const file of fileList) {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const storagePath = `${orgId}/${sampleId}/${Date.now()}_${safeName}`;
      const { error: upErr } = await supabase.storage.from("raw-data").upload(storagePath, file, { upsert: true });
      if (!upErr) {
        const { data: pub } = supabase.storage.from("raw-data").getPublicUrl(storagePath);
        uploaded.push({ name: file.name, url: pub.publicUrl, uploaded_at: new Date().toISOString(), uploaded_by: actorName });
      }
    }

    if (uploaded.length === 0) {
      setMessage({ type: "error", text: "Failed to upload raw data file(s). Check storage permissions." });
      setUploadingSampleId(null);
      return;
    }

    const nextFiles = [...existingFiles, ...uploaded];
    const { error: dbErr } = await supabase.from("samples").update({ raw_data_files: nextFiles }).eq("id", sampleId);
    if (!dbErr) {
      setRows((prev) => prev.map((r) => (r.sample_id === sampleId ? { ...r, samples: { ...r.samples, raw_data_files: nextFiles } } : r)));
      await supabase.from("audit_logs").insert({
        organization_id: orgId,
        user_id: userId,
        table_name: "samples",
        record_id: sampleId,
        action: "UPDATE",
        new_value: { uploaded_raw_files: uploaded.map((u) => u.name), total_files: nextFiles.length },
        reason_for_change: `Analyst uploaded ${uploaded.length} raw data file(s) for ${blindCode}: ${uploaded.map((u) => u.name).join(", ")}`,
      });
      setMessage({ type: "success", text: `Uploaded ${uploaded.length} raw data file(s) for ${blindCode}.` });
    }
    setUploadingSampleId(null);
  };

  const handleRemoveRawData = async (sampleId: string, blindCode: string, idx: number) => {
    const sampleObj = rows.find((r) => r.sample_id === sampleId)?.samples;
    if (!sampleObj || (sampleObj.status !== "IN_TESTING" && sampleObj.status !== "OOS_CAPA")) {
      return setMessage({ type: "error", text: "Cannot remove raw data after sample is submitted to Technical Manager." });
    }
    const existingFiles = Array.isArray(sampleObj.raw_data_files) ? sampleObj.raw_data_files : [];
    const removed = existingFiles[idx];
    const pbInfo = pushbackNotes[sampleId];
    if (removed?.locked || (pbInfo && removed?.uploaded_at && new Date(removed.uploaded_at) <= new Date(pbInfo.rawTs))) {
      return setMessage({ type: "error", text: "ALCOA++ Lock: Prior raw data files from an earlier submission cannot be removed. Upload a new corrected file instead." });
    }
    const nextFiles = existingFiles.filter((_, i) => i !== idx);
    const { error } = await supabase.from("samples").update({ raw_data_files: nextFiles }).eq("id", sampleId);
    if (!error && orgId) {
      setRows((prev) => prev.map((r) => (r.sample_id === sampleId ? { ...r, samples: { ...r.samples, raw_data_files: nextFiles } } : r)));
      await supabase.from("audit_logs").insert({
        organization_id: orgId,
        user_id: userId,
        table_name: "samples",
        record_id: sampleId,
        action: "UPDATE",
        new_value: { removed_raw_file: removed?.name, remaining_files: nextFiles.length },
        reason_for_change: `Analyst removed raw data file "${removed?.name}" before TM submission on ${blindCode}`,
      });
      setMessage({ type: "success", text: `Removed "${removed?.name}" from ${blindCode}.` });
    }
  };

  const handleSubmitSampleToTM = (sampleId: string, blindCode: string) => {
    const sampleRows = rows.filter((r) => r.sample_id === sampleId);
    if (sampleRows.some((r) => r.status !== "COMPLETED" && !(r.status === "OOS_HOLD" && isInstrumentExpired(r.instrument_id)))) {
      setMessage({
        type: "error",
        text: "All parameters must be COMPLETED (with any OOS CAPA resolved) before submitting to Technical Manager.",
      });
      return;
    }
    const allFiles = Array.isArray(sampleRows[0]?.samples?.raw_data_files) ? sampleRows[0].samples.raw_data_files! : [];
    const fileCount = allFiles.length;
    const pbRecord = pushbackNotes[sampleId];
    const hasNewAfterPushback = !pbRecord || allFiles.some((f) => !f.locked && f.uploaded_at && new Date(f.uploaded_at) > new Date(pbRecord.rawTs));
    if (fileCount === 0 || !hasNewAfterPushback) {
      setMessage({
        type: "error",
        text: pbRecord
          ? "ISO 17025 Cl. 7.10 Required: Upload at least 1 NEW corrected Raw Data / Worksheet file after TM pushback before resubmitting."
          : "ISO 17025 ALCOA++ Required: Upload at least 1 Raw Data / Worksheet file before submitting to Technical Manager.",
      });
      return;
    }
    setAnalystPinInput("");
    setSubmitModal({ sampleId, blindCode, fileCount, testCount: sampleRows.length });
  };

  const handleConfirmSubmitWithPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgId || !submitModal) return;
    if (!savedAnalystPin) {
      return setMessage({ type: "error", text: "No PIN set for your account. Ask Admin to set your 4–6 digit PIN in Org Profile." });
    }
    if (analystPinInput.trim() !== savedAnalystPin) {
      return setMessage({ type: "error", text: "Invalid Analyst PIN. Submission to Technical Manager blocked." });
    }
    const { sampleId, blindCode, fileCount, testCount } = submitModal;
    const curFiles = Array.isArray(rows.find((r) => r.sample_id === sampleId)?.samples?.raw_data_files)
      ? rows.find((r) => r.sample_id === sampleId)!.samples.raw_data_files!.map((f) => ({ ...f, locked: true }))
      : [];
    await supabase.from("samples").update({ status: "UNDER_REVIEW", raw_data_files: curFiles }).eq("id", sampleId);
    await supabase.from("audit_logs").insert({
      organization_id: orgId,
      user_id: userId,
      table_name: "samples",
      record_id: sampleId,
      action: "UPDATE",
      new_value: { status: "UNDER_REVIEW", pin_verified: true, raw_data_attachments: fileCount, completed_tests: testCount },
      reason_for_change: `Analyst verified PIN & submitted ${blindCode} (${testCount} tests, ${fileCount} raw data files) for Technical Manager Review`,
    });
    setSubmitModal(null);
    setAnalystPinInput("");
    setMessage({ type: "success", text: `${blindCode} verified with PIN, locked on bench, and sent to Technical Manager Review!` });
    loadBench();
  };

  const handleAssignSample = async (sampleId: string, blindCode: string, assigneeId: string) => {
    if (!orgId) return;
    const targetId = assigneeId || null;
    const { error } = await supabase.from("samples").update({ assigned_to_user_id: targetId }).eq("id", sampleId);
    if (!error) {
      setRows((prev) => prev.map((r) => (r.sample_id === sampleId ? { ...r, samples: { ...r.samples, assigned_to_user_id: targetId } } : r)));
      const assigneeName = teamMembers.find((m) => m.id === targetId)?.full_name || "Unassigned";
      await supabase.from("audit_logs").insert({
        organization_id: orgId,
        user_id: userId,
        table_name: "samples",
        record_id: sampleId,
        action: "UPDATE",
        new_value: { assigned_to: assigneeName },
        reason_for_change: `Bench queue item ${blindCode} assigned to ${assigneeName}`,
      });
      setMessage({ type: "success", text: `Assigned ${blindCode} to ${assigneeName}.` });
    }
  };

  const rbacFilteredRows = rows.filter((r) => {
    if (userRole === "ADMIN" || allowedClientIds.length === 0) return true;
    return r.samples.client_id ? allowedClientIds.includes(r.samples.client_id) : false;
  });

  const allQueueSampleIds = Array.from(new Set(rbacFilteredRows.map((r) => r.sample_id)));
  const funneledSampleIds = allQueueSampleIds.filter((sid) => {
    const sRows = rbacFilteredRows.filter((r) => r.sample_id === sid);
    const sInfo = sRows[0].samples;
    if (queueFilter === "UNASSIGNED" && sInfo.assigned_to_user_id) return false;
    if (queueFilter === "MINE" && sInfo.assigned_to_user_id !== userId) return false;
    if (queueFilter === "OOS" && sInfo.status !== "OOS_CAPA" && !sRows.some((x) => x.is_oos)) return false;
    if (queueSearch && !sInfo.blind_sample_code.toLowerCase().includes(queueSearch.toLowerCase()) && !sInfo.sample_description.toLowerCase().includes(queueSearch.toLowerCase())) return false;
    return true;
  });

  const groupedSampleIds = focusedSampleId && funneledSampleIds.includes(focusedSampleId) ? [focusedSampleId] : funneledSampleIds;

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <FlaskConical className="w-6 h-6 text-[#0D9488]" />
            Blind Testing Bench & QC Gates
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Client identity is strictly masked (Blind IDs only). Enforces instrument calibration and OOS/CAPA gates.
          </p>
        </div>
        <span className="px-3 py-1 rounded-full text-xs font-semibold bg-purple-50 text-purple-700 border border-purple-200">
          ISO 17025 Impartiality Mode: Client Hidden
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
          {message.type === "success" ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
          {message.text}
        </div>
      )}

      
      {submitModal && React.createElement("div", { className: "fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4" },
        React.createElement("form", { onSubmit: handleConfirmSubmitWithPin, className: "bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4" },
          React.createElement("div", { className: "text-base font-bold text-slate-900 flex items-center gap-2" },
            React.createElement(Send, { className: "w-5 h-5 text-[#0D9488]" }),
            "Confirm Submission to Technical Manager"
          ),
          React.createElement("div", { className: "p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1" },
            React.createElement("div", null, "Blind Sample ID: ", React.createElement("strong", { className: "font-mono text-[#0D9488]" }, submitModal.blindCode)),
            React.createElement("div", null, "Completed Parameters: ", React.createElement("strong", null, submitModal.testCount)),
            React.createElement("div", null, "Attached Raw Data Files: ", React.createElement("strong", null, submitModal.fileCount + " file(s) (will lock permanently upon submit)"))
          ),
          React.createElement("div", null,
            React.createElement("label", { className: "block text-xs font-semibold text-slate-700 mb-1" }, "Enter Your 4–6 Digit Analyst PIN *"),
            React.createElement("input", {
              type: "password",
              maxLength: 6,
              required: true,
              autoFocus: true,
              placeholder: "••••",
              value: analystPinInput,
              onChange: (e: React.ChangeEvent<HTMLInputElement>) => setAnalystPinInput(e.target.value),
              className: "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tracking-widest"
            })
          ),
          React.createElement("div", { className: "flex justify-end gap-2 pt-1" },
            React.createElement("button", { type: "button", onClick: () => setSubmitModal(null), className: "px-3.5 py-2 text-xs rounded-lg border border-slate-300 text-slate-700" }, "Cancel"),
            React.createElement("button", { type: "submit", className: "px-4 py-2 text-xs font-semibold rounded-lg bg-[#0D9488] hover:bg-[#0f766e] text-white" }, "Verify PIN & Submit to TM")
          )
        )
      )}

      {!loading && allQueueSampleIds.length > 0 && React.createElement("div", { className: "bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-3" },
        React.createElement("div", { className: "flex flex-wrap items-center justify-between gap-3" },
          React.createElement("div", { className: "flex flex-wrap items-center gap-1.5" },
            (["ALL", "UNASSIGNED", "MINE", "OOS"] as const).map((tab) => {
              const labels = { ALL: "All Active (" + allQueueSampleIds.length + ")", UNASSIGNED: "Unassigned", MINE: "Assigned to Me", OOS: "OOS Hold" };
              return React.createElement("button", {
                key: tab,
                type: "button",
                onClick: () => { setQueueFilter(tab); setFocusedSampleId(null); },
                className: "px-3 py-1.5 rounded-lg text-xs font-semibold border " + (queueFilter === tab ? "bg-[#0D9488] text-white border-[#0D9488]" : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100")
              }, labels[tab]);
            })
          ),
          React.createElement("input", {
            type: "text",
            placeholder: "Filter by Blind ID or Matrix...",
            value: queueSearch,
            onChange: (e: React.ChangeEvent<HTMLInputElement>) => { setQueueSearch(e.target.value); setFocusedSampleId(null); },
            className: "rounded-lg border border-slate-300 px-3 py-1.5 text-xs w-56"
          })
        ),
        React.createElement("div", { className: "flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100" },
          React.createElement("span", { className: "text-[11px] font-semibold text-slate-500" }, "Quick-Jump Queue:"),
          focusedSampleId && React.createElement("button", {
            type: "button",
            onClick: () => setFocusedSampleId(null),
            className: "px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-800 text-white"
          }, "Show All (" + funneledSampleIds.length + ")"),
          funneledSampleIds.map((sid) => {
            const sRows = rbacFilteredRows.filter((r) => r.sample_id === sid);
            const sInfo = sRows[0].samples;
            const done = sRows.filter((x) => x.status === "COMPLETED").length;
            const assignee = teamMembers.find((m) => m.id === sInfo.assigned_to_user_id)?.full_name;
            const isFocused = focusedSampleId === sid;
            return React.createElement("button", {
              key: sid,
              type: "button",
              onClick: () => setFocusedSampleId(isFocused ? null : sid),
              className: "px-2.5 py-1 rounded-full text-[11px] font-mono border transition " + (isFocused ? "bg-teal-600 text-white border-teal-600 font-bold" : "bg-teal-50/60 text-slate-800 border-teal-200 hover:bg-teal-100")
            }, sInfo.blind_sample_code + " (" + done + "/" + sRows.length + ")" + (assignee ? " • " + assignee.split(" ")[0] : ""));
          })
        )
      )}

      {loading ? (
        <div className="p-8 text-center text-slate-500">Loading active bench queue...</div>
      ) : groupedSampleIds.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-slate-500 text-sm">
          No active samples on the testing bench. Inward a sample in Step 4 first!
        </div>
      ) : (
        groupedSampleIds.map((sampleId) => {
          const sampleRows = rows.filter((r) => r.sample_id === sampleId);
          const sampleInfo = sampleRows[0].samples;
          const completedCount = sampleRows.filter((r) => r.status === "COMPLETED").length;
          const pbItem = pushbackNotes[sampleId];
          const sampleFilesList = Array.isArray(sampleInfo.raw_data_files) ? sampleInfo.raw_data_files : [];
          const hasRawFiles = sampleFilesList.length > 0 && (!pbItem || sampleFilesList.some((f) => !f.locked && f.uploaded_at && new Date(f.uploaded_at) > new Date(pbItem.rawTs)));
          const hasCalNcHold = sampleRows.some((r) => r.status === "OOS_HOLD" && isInstrumentExpired(r.instrument_id));
          const allRecorded = sampleRows.every((r) => r.status === "COMPLETED" || (r.status === "OOS_HOLD" && isInstrumentExpired(r.instrument_id)));
          const allCompleted = allRecorded && hasRawFiles;

          return (
            <div key={sampleId} className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-base font-bold text-[#0D9488]">
                      {sampleInfo.blind_sample_code}
                    </span>
                    <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-slate-100 text-slate-700">
                      {sampleInfo.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Matrix: <span className="font-medium text-slate-700">{sampleInfo.sample_description}</span> • Client Name: <span className="italic text-slate-400">[REDACTED FOR ANALYST]</span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {canAssignQueue ? React.createElement("select", {
                    value: sampleInfo.assigned_to_user_id || "",
                    onChange: (e: React.ChangeEvent<HTMLSelectElement>) => handleAssignSample(sampleId, sampleInfo.blind_sample_code, e.target.value),
                    className: "rounded-lg border border-indigo-200 bg-indigo-50/50 px-2.5 py-1.5 text-xs font-medium text-indigo-900"
                  },
                    React.createElement("option", { value: "" }, "Assign to Team Member..."),
                    teamMembers.map((m) => React.createElement("option", { key: m.id, value: m.id }, m.full_name + " (" + m.role + ")"))
                  ) : sampleInfo.assigned_to_user_id && React.createElement("span", { className: "text-xs font-medium px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700" }, "Assigned: " + (teamMembers.find((m) => m.id === sampleInfo.assigned_to_user_id)?.full_name || "Staff"))}
                  <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
                    {completedCount} / {sampleRows.length} Completed
                  </span>
                  <button
                    type="button"
                    onClick={() => handleSaveAllEntered(sampleId, sampleInfo.blind_sample_code)}
                    className="inline-flex items-center gap-1.5 bg-[#0D9488] hover:bg-[#0f766e] text-white text-xs font-semibold px-3.5 py-2 rounded-lg"
                  >
                    Record All Entered Values
                  </button>
                  <button
                    type="button"
                    disabled={!allCompleted}
                    title={!allCompleted ? "Complete all parameters AND upload at least 1 Raw Data / Worksheet file before submitting to Technical Manager" : "Submit to Technical Manager"}
                    onClick={() => handleSubmitSampleToTM(sampleId, sampleInfo.blind_sample_code)}
                    className={"inline-flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-medium px-4 py-2 rounded-lg " + (hasCalNcHold ? "bg-amber-600 hover:bg-amber-700" : "bg-slate-900 hover:bg-slate-800")}
                  >
                  <Send className="w-3.5 h-3.5" /> {hasCalNcHold ? "Escalate NC Hold to TM" : "Submit to Technical Manager"}
                  </button>
                </div>
              </div>

              
              
              {pushbackNotes[sampleId] && React.createElement("div", { className: "p-3 rounded-lg bg-red-50 border border-red-300 text-xs text-red-900 flex items-start gap-2" },
                React.createElement(ShieldAlert, { className: "w-4 h-4 text-red-600 shrink-0 mt-0.5" }),
                React.createElement("div", null,
                  React.createElement("div", { className: "font-bold" }, "Returned by Technical Manager / QA (ISO 17025 Cl. 7.10 Nonconforming Work) • " + pushbackNotes[sampleId].at),
                  React.createElement("div", { className: "mt-0.5" }, "Action Required: " + pushbackNotes[sampleId].reason)
                )
              )}

              {(() => {
                const files = Array.isArray(sampleInfo.raw_data_files) ? sampleInfo.raw_data_files : [];
                const canEditFiles = sampleInfo.status === "IN_TESTING" || sampleInfo.status === "OOS_CAPA";
                return React.createElement("div", { className: "flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-3.5 py-2.5 rounded-lg border border-slate-200 text-xs" },
                  React.createElement("div", { className: "flex flex-wrap items-center gap-2" },
                    React.createElement("span", { className: "font-semibold " + (files.length === 0 ? "text-red-700" : "text-slate-700") }, "Raw Data / Worksheets * (" + files.length + "):"),
                    files.length === 0
                      ? React.createElement("span", { className: "text-red-600 font-medium" }, "Required — attach at least 1 raw worksheet / instrument printout to unlock TM submission")
                      : files.map((f, idx) => {
                          const pb = pushbackNotes[sampleId];
                          const isFileLocked = Boolean(f.locked) || Boolean(pb && f.uploaded_at && new Date(f.uploaded_at) <= new Date(pb.rawTs));
                          return React.createElement("span", {
                            key: idx,
                            className: "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border " + (isFileLocked ? "bg-slate-100 border-slate-300 text-slate-600" : "bg-white border-teal-300 text-slate-800")
                          },
                            isFileLocked && React.createElement(Lock, { className: "w-3 h-3 text-slate-500" }),
                            React.createElement("a", { href: f.url, target: "_blank", rel: "noreferrer", className: "text-[#0D9488] hover:underline font-medium max-w-[180px] truncate" }, f.name),
                            canEditFiles && !isFileLocked && React.createElement("button", {
                              type: "button",
                              onClick: () => handleRemoveRawData(sampleId, sampleInfo.blind_sample_code, idx),
                              title: "Remove newly uploaded file",
                              className: "text-slate-400 hover:text-red-600 font-bold"
                            }, "×")
                          );
                        })
                  ),
                  canEditFiles && React.createElement("label", { className: "inline-flex items-center gap-1.5 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 font-semibold px-3 py-1.5 rounded-lg cursor-pointer" },
                    uploadingSampleId === sampleId ? "Uploading..." : "+ Upload Raw Data (Multi-File)",
                    React.createElement("input", {
                      type: "file",
                      multiple: true,
                      accept: ".pdf,.png,.jpg,.jpeg,.xlsx,.xls,.csv",
                      onChange: (e: React.ChangeEvent<HTMLInputElement>) => handleUploadRawData(sampleId, sampleInfo.blind_sample_code, e),
                      className: "hidden"
                    })
                  )
                );
              })()}

              <div className="space-y-3">
                {sampleRows.map((row) => {
                  const rowIdx = rows.findIndex((r) => r.id === row.id);
                  const expired = isInstrumentExpired(row.instrument_id);
                  const isOos = checkOutOfSpec(
                    row.observed_value,
                    row.spec_masters.min_limit,
                    row.spec_masters.max_limit
                  );

                  return (
                    <div key={row.id} className="p-4 rounded-lg border border-slate-200 bg-slate-50/50 space-y-3">
                      <div className="grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
                        <div>
                          <div className="text-xs text-slate-500">{row.spec_masters.test_method}</div>
                          {row.spec_masters.parameter_name !== "Parameter" && (
    <div className="text-sm font-semibold text-slate-900">{row.spec_masters.parameter_name}</div>
  )}
                          <div className="text-xs text-slate-600">
                            Spec: {row.spec_masters.min_limit ?? "—"} to {row.spec_masters.max_limit ?? "—"} {row.spec_masters.unit}
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">Calibrated Instrument</label>
                          {instruments.length > 0
                            ? React.createElement("select", {
                                value: row.instrument_id || "",
                                onChange: (e: React.ChangeEvent<HTMLSelectElement>) => setRows(rows.map((r) => (r.id === row.id ? { ...r, instrument_id: e.target.value, status: r.status === "OOS_HOLD" ? "PENDING" : r.status } : r))),
                                className: "w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                              },
                                React.createElement("option", { value: "" }, "-- Select Equipment --"),
                                instruments.map((inst) => React.createElement("option", { key: inst.id, value: inst.id }, inst.instrument_code, " — ", inst.name, " (Due: ", inst.calibration_due_date, ")"))
                              )
                            : React.createElement("input", {
                                type: "text",
                                placeholder: "Enter Instrument ID (or add in Step 3)",
                                value: row.instrument_id || "",
                                onChange: (e: React.ChangeEvent<HTMLInputElement>) => setRows(rows.map((r) => (r.id === row.id ? { ...r, instrument_id: e.target.value } : r))),
                                className: "w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                              })}
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            Observed Value ({row.spec_masters.unit})
                          </label>
                          <input
                            type="number"
                            step="any"
                            value={row.observed_value ?? ""}
                            onChange={(e) => {
                              const val = e.target.value === "" ? null : Number(e.target.value);
                              const copy = [...rows];
                              copy[rowIdx] = { ...row, observed_value: val };
                              setRows(copy);
                            }}
                            className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm bg-white"
                          />
                        </div>

                        <div>
                          <span
                            className={`inline-block px-2.5 py-1 rounded text-xs font-semibold ${
                              expired && row.status === "OOS_HOLD"
                                ? "bg-red-100 text-red-700"
                                : isOos
                                ? "bg-amber-100 text-amber-800"
                                : row.status === "COMPLETED"
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-slate-200 text-slate-700"
                            }`}
                          >
                            {expired && row.status === "OOS_HOLD" ? "CALIBRATION EXPIRED — NC HOLD" : isOos ? "OOS BREACH" : row.status}
                          </span>
                        </div>

                        <div className="text-right">
                          <button
                            type="button"
                            disabled={expired && row.status === "OOS_HOLD"}
                            onClick={() => handleSaveResult(row)}
                            className="inline-flex items-center gap-1.5 bg-[#0D9488] hover:bg-[#0f766e] text-white text-xs font-medium px-3.5 py-2 rounded-lg disabled:bg-red-500 disabled:cursor-not-allowed"
                          >
                            {expired && row.status === "OOS_HOLD" ? <Lock className="w-3.5 h-3.5" /> : null}
                            {expired && row.status === "OOS_HOLD" ? "Locked (NC Hold)" : "Record"}
                          </button>
                        </div>
                      </div>

                      {isOos && (
                        <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 grid grid-cols-1 md:grid-cols-3 gap-3 items-center">
                          <div className="text-xs text-amber-900 font-medium flex items-center gap-1.5">
                            <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
                            OOS / CAPA Required: Document root cause & retest reading
                          </div>
                          <input
                            type="text"
                            placeholder="CAPA Root-Cause Investigation Notes..."
                            value={row.capa_notes || ""}
                            onChange={(e) => {
                              const copy = [...rows];
                              copy[rowIdx] = { ...row, capa_notes: e.target.value };
                              setRows(copy);
                            }}
                            className="rounded border border-amber-300 px-2.5 py-1.5 text-xs bg-white"
                          />
                          <input
                            type="number"
                            step="any"
                            placeholder="Confirmed Retest Value"
                            value={row.retest_value ?? ""}
                            onChange={(e) => {
                              const val = e.target.value === "" ? null : Number(e.target.value);
                              const copy = [...rows];
                              copy[rowIdx] = { ...row, retest_value: val };
                              setRows(copy);
                            }}
                            className="rounded border border-amber-300 px-2.5 py-1.5 text-xs bg-white"
                          />
                        </div>
                      )}
                    </div>
                                      );
                })}
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}
