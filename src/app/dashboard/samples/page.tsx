"use client";

import React, { useEffect, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { createBrowserClient } from "@supabase/ssr";
import {
  Package,
  Plus,
  CheckCircle2,
  AlertCircle,
  Split,
  ShieldAlert,
} from "lucide-react";

type SpecMaster = {
  id: string;
  discipline_group?: string | null;
  material_product?: string | null;
  standard_code: string;
  parameter_name: string;
  unit: string;
  min_limit: number | null;
  max_limit: number | null;
  test_method: string;
  is_accredited: boolean;
};

type SampleRecord = {
  id: string;
  ulr_number: string | null;
  blind_sample_code: string;
  client_name: string;
  sample_description: string;
  batch_no: string | null;
  tamper_seal_intact: boolean;
  holding_time_valid: boolean;
  is_accredited_report: boolean;
  status: string;
  created_at: string;
};

export default function SampleInwardingPage() {
  const { session } = useAuth();
  const supabase = createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );

  const orgId = session?.profile?.organization_id || session?.organization?.id;
  const userId = session?.profile?.id;
  const certValidUntil = (session?.organization as { nabl_valid_until?: string | null } | undefined)?.nabl_valid_until || "";
  const isCertExpired = Boolean(certValidUntil && certValidUntil < new Date().toISOString().slice(0, 10));

  const [specs, setSpecs] = useState<SpecMaster[]>([]);
  const [clients, setClients] = useState<{ id: string; client_code: string; company_name: string; address: string | null }[]>([]);
  const [samples, setSamples] = useState<SampleRecord[]>([]);
  const [selectedSpecIds, setSelectedSpecIds] = useState<string[]>([]);
  const [discFilter, setDiscFilter] = useState("ALL");
  const [matFilter, setMatFilter] = useState("ALL");
  const [methodFilter, setMethodFilter] = useState("ALL");
  const [paramFilter, setParamFilter] = useState("ALL");
  const [scopeFilter, setScopeFilter] = useState<"ALL" | "ACCREDITED" | "NON_ACCREDITED">("ALL");
  const [specSearch, setSpecSearch] = useState("");
  type SavedPreset = { id: string; name: string; disc: string; mat: string; param: string; method: string; search: string; specIds: string[] };
  const [savedPresets, setSavedPresets] = useState<SavedPreset[]>([]);
  const [activePresetId, setActivePresetId] = useState("");

  useEffect(() => {
    if (!orgId || typeof window === "undefined") return;
    try {
      const raw = localStorage.getItem("compulsance_inward_presets_" + orgId);
      if (raw) setSavedPresets(JSON.parse(raw));
    } catch {}
  }, [orgId]);

  const handleSavePreset = () => {
    const label = window.prompt("Enter a name for this Test Panel / Filter Preset (e.g. IS 10500 Drinking Water Panel):");
    if (!label || !label.trim() || !orgId) return;
    const nextItem: SavedPreset = {
      id: String(Date.now()),
      name: label.trim(),
      disc: discFilter,
      mat: matFilter,
      param: paramFilter,
      method: methodFilter,
      search: specSearch,
      specIds: selectedSpecIds,
    };
    const updated = [...savedPresets, nextItem];
    setSavedPresets(updated);
    setActivePresetId(nextItem.id);
    localStorage.setItem("compulsance_inward_presets_" + orgId, JSON.stringify(updated));
    setMessage({ type: "success", text: `Saved preset "${nextItem.name}" (${nextItem.specIds.length} tests selected).` });
  };

  const handleApplyPreset = (presetId: string) => {
    setActivePresetId(presetId);
    if (!presetId) return;
    const p = savedPresets.find((x) => x.id === presetId);
    if (!p) return;
    setDiscFilter(p.disc);
    setMatFilter(p.mat);
    setParamFilter(p.param);
    setMethodFilter(p.method);
    setSpecSearch(p.search);
    if (p.specIds && p.specIds.length > 0) {
      setSelectedSpecIds(p.specIds.filter((id) => specs.some((s) => s.id === id)));
    }
  };

  const handleDeletePreset = () => {
    if (!activePresetId || !orgId) return;
    const updated = savedPresets.filter((x) => x.id !== activePresetId);
    setSavedPresets(updated);
    setActivePresetId("");
    localStorage.setItem("compulsance_inward_presets_" + orgId, JSON.stringify(updated));
  };
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [form, setForm] = useState({
    client_id: "",
    client_name: "",
    client_address: "",
    sample_description: "",
    batch_no: "",
    tamper_seal_intact: true,
    holding_time_valid: true,
  });

  const loadData = async () => {
    if (!orgId) return;
    setLoading(true);
    const [{ data: specList }, { data: sampleList }, { data: clientList }] = await Promise.all([
      supabase
        .from("spec_masters")
        .select("id, discipline_group, material_product, standard_code, parameter_name, unit, min_limit, max_limit, test_method, is_accredited").limit(5000)
        .eq("organization_id", orgId)
        .order("parameter_name"),
      supabase
        .from("samples")
        .select("*")
        .eq("organization_id", orgId)
        .order("created_at", { ascending: false }),
      supabase.from("clients").select("id, client_code, company_name, address").eq("organization_id", orgId).order("company_name"),
    ]);
    if (specList) setSpecs(specList as SpecMaster[]);
    if (sampleList) setSamples(sampleList as SampleRecord[]);
    if (clientList) setClients(clientList as any);
    setLoading(false);
  };

  useEffect(() => {
    loadData();
  }, [orgId]);


  const matchesQuery = (s: SpecMaster) => {
    if (scopeFilter === "ACCREDITED" && !s.is_accredited) return false;
    if (scopeFilter === "NON_ACCREDITED" && s.is_accredited) return false;
    if (!specSearch) return true;
    const q = specSearch.toLowerCase();
    return `${s.discipline_group || ""} ${s.material_product || s.standard_code} ${s.parameter_name} ${s.test_method}`.toLowerCase().includes(q);
  };

  const availableDisciplines = Array.from(new Set(
    specs.filter((s) => matchesQuery(s) && (matFilter === "ALL" || (s.material_product || s.standard_code) === matFilter) && (paramFilter === "ALL" || s.parameter_name === paramFilter) && (methodFilter === "ALL" || s.test_method === methodFilter))
      .map((s) => s.discipline_group || "GENERAL").filter(Boolean)
  )).sort();

  const availableMaterials = Array.from(new Set(
    specs.filter((s) => matchesQuery(s) && (discFilter === "ALL" || (s.discipline_group || "GENERAL") === discFilter) && (paramFilter === "ALL" || s.parameter_name === paramFilter) && (methodFilter === "ALL" || s.test_method === methodFilter))
      .map((s) => s.material_product || s.standard_code || "General Matrix").filter(Boolean)
  )).sort();

  const availableParams = Array.from(new Set(
    specs.filter((s) => matchesQuery(s) && (discFilter === "ALL" || (s.discipline_group || "GENERAL") === discFilter) && (matFilter === "ALL" || (s.material_product || s.standard_code) === matFilter) && (methodFilter === "ALL" || s.test_method === methodFilter))
      .map((s) => s.parameter_name).filter(Boolean)
  )).sort();

  const availableMethods = Array.from(new Set(
    specs.filter((s) => matchesQuery(s) && (discFilter === "ALL" || (s.discipline_group || "GENERAL") === discFilter) && (matFilter === "ALL" || (s.material_product || s.standard_code) === matFilter) && (paramFilter === "ALL" || s.parameter_name === paramFilter))
      .map((s) => s.test_method || "As per Method").filter(Boolean)
  )).sort();

  const visibleSpecs = specs.filter((s) => {
    const d = s.discipline_group || "GENERAL";
    const m = s.material_product || s.standard_code || "General Matrix";
    if (discFilter !== "ALL" && d !== discFilter) return false;
    if (matFilter !== "ALL" && m !== matFilter) return false;
    if (paramFilter !== "ALL" && s.parameter_name !== paramFilter) return false;
    if (methodFilter !== "ALL" && (s.test_method || "As per Method") !== methodFilter) return false;
    return matchesQuery(s);
  });

  const toggleSpec = (id: string) => {
    setSelectedSpecIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const generateUlr = (seqNumber: number) => {
    const rawCert = session?.organization?.nabl_cert_no || "TC9876";
    const cleanCert = rawCert.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
    const yr = new Date().getFullYear().toString().slice(-2);
    const suffix = session?.organization?.is_mobile_lab ? "M" : "F";
    if (session?.organization?.ulr_format === "16-char" || cleanCert.length >= 14) {
      const cert16 = cleanCert.padEnd(16, "0").slice(0, 16);
      const seq6 = String(seqNumber).padStart(6, "0");
      return `${cert16}${yr}${seq6}${suffix}`;
    }
    const cert7 = cleanCert.padEnd(7, "0").slice(0, 7);
    const seq8 = String(seqNumber).padStart(8, "0");
    return `${cert7}${yr}${seq8}${suffix}`;
  };

  const handleRegisterSample = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    if (selectedSpecIds.length === 0) {
      setMessage({ type: "error", text: "Please select at least one test parameter." });
      return;
    }

    setSubmitting(true);
    setMessage(null);

    const chosenSpecs = specs.filter((s) => selectedSpecIds.includes(s.id));
    if (isCertExpired && chosenSpecs.some((s) => s.is_accredited)) {
      setSubmitting(false);
      setMessage({
        type: "error",
        text: `ULR BLOCKED (NABL-133): Your NABL Certificate expired on ${certValidUntil}. Renew your certificate in Step 2 before issuing Accredited ULR reports.`,
      });
      return;
    }
    const accreditedSpecs = chosenSpecs.filter((s) => s.is_accredited);
    const nonAccreditedSpecs = chosenSpecs.filter((s) => !s.is_accredited);

    const yrPrefix = new Date().getFullYear().toString().slice(-2);
    const sampleUlr = generateUlr(1);
    const ulrPrefix = sampleUlr.slice(0, sampleUlr.indexOf(yrPrefix) + 2);
    const { data: existingUlrs } = await supabase
      .from("samples")
      .select("ulr_number")
      .ilike("ulr_number", `${ulrPrefix}%`);
    let maxExistingSeq = samples.length;
    (existingUlrs || []).forEach((row: { ulr_number: string | null }) => {
      if (!row.ulr_number) return;
      const digits = row.ulr_number.slice(ulrPrefix.length).replace(/[^0-9]/g, "");
      const parsedSeq = parseInt(digits, 10);
      if (!Number.isNaN(parsedSeq) && parsedSeq > maxExistingSeq) maxExistingSeq = parsedSeq;
    });
    const baseSeq = maxExistingSeq + 1;
    const createdReports: string[] = [];

    const createSubSample = async (
      isAccredited: boolean,
      testList: SpecMaster[],
      offset: number
    ) => {
      const seqNum = baseSeq + offset;
      const ulr = isAccredited ? generateUlr(seqNum) : null;
      const blindCode = `BLD-${new Date().getFullYear().toString().slice(-2)}-${String(
        1000 + seqNum
      )}`;

      const { data: insertedSample, error } = await supabase
        .from("samples")
        .insert({
          organization_id: orgId,
          ulr_number: ulr,
          blind_sample_code: blindCode,
          client_id: form.client_id || null,
          client_name: form.client_name.trim(),
          client_address: form.client_address.trim() || null,
          sample_description: form.sample_description.trim(),
          batch_no: form.batch_no.trim() || null,
          tamper_seal_intact: form.tamper_seal_intact,
          holding_time_valid: form.holding_time_valid,
          is_accredited_report: isAccredited,
          status: "IN_TESTING",
        })
        .select()
        .single();

      if (error || !insertedSample) {
        throw new Error(error?.message || "Failed to create sample record");
      }

      const resultRows = testList.map((t) => ({
        organization_id: orgId,
        sample_id: insertedSample.id,
        spec_id: t.id,
        status: "PENDING",
      }));

      await supabase.from("test_results").insert(resultRows);

      await supabase.from("audit_logs").insert({
        organization_id: orgId,
        user_id: userId,
        table_name: "samples",
        record_id: insertedSample.id,
        action: "INSERT",
        new_value: { ulr, blindCode, isAccredited, tests: testList.length },
        reason_for_change: `Sample inwarded (${isAccredited ? "NABL Accredited ULR" : "Non-Accredited"})`,
      });

      createdReports.push(
        isAccredited ? `Accredited (${ulr} / ${blindCode})` : `Non-Accredited (${blindCode})`
      );
    };

    try {
      let offset = 0;
      if (accreditedSpecs.length > 0) {
        await createSubSample(true, accreditedSpecs, offset++);
      }
      if (nonAccreditedSpecs.length > 0) {
        await createSubSample(false, nonAccreditedSpecs, offset++);
      }

      setForm({
        client_id: "",
        client_name: "",
        client_address: "",
        sample_description: "",
        batch_no: "",
        tamper_seal_intact: true,
        holding_time_valid: true,
      });
      setSelectedSpecIds([]);
      setMessage({
        type: "success",
        text: `Sample registered & auto-routed: ${createdReports.join(" + ")}`,
      });
      loadData();
    } catch (err: any) {
      setMessage({ type: "error", text: err.message });
    }
    setSubmitting(false);
  };
  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Package className="w-6 h-6 text-[#0D9488]" />
            Sample Inwarding & ULR Engine
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Auto-generates sequential NABL ULRs, assigns Blind Bench IDs, and auto-splits Accredited vs. Non-Accredited tests.
          </p>
        </div>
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

      <form onSubmit={handleRegisterSample} className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h2 className="text-base font-semibold text-slate-800">New Sample Receipt & Custody Check</h2>
          {isCertExpired ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-red-700 bg-red-50 border border-red-200 px-3 py-1 rounded-full">
              <ShieldAlert className="w-3.5 h-3.5" /> NABL Expired ({certValidUntil}) — ULR Disabled
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0D9488] bg-teal-50 px-2.5 py-1 rounded-full">
              <Split className="w-3.5 h-3.5" /> NABL Auto-Split Active
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Client / Manufacturer Name *</label>
            {React.createElement("div", { className: "space-y-1.5" },
    clients.length > 0 && React.createElement("select", {
      value: form.client_id,
      onChange: (e: React.ChangeEvent<HTMLSelectElement>) => {
        const chosen = clients.find((c) => c.id === e.target.value);
        setForm({ ...form, client_id: e.target.value, client_name: chosen ? chosen.company_name : form.client_name, client_address: chosen ? (chosen.address || "") : form.client_address });
      },
      className: "w-full rounded-lg border border-teal-300 bg-teal-50/40 px-3 py-1.5 text-xs font-medium text-slate-800"
    },
      React.createElement("option", { value: "" }, "-- Quick-Pick Registered Customer (or type below) --"),
      clients.map((c) => React.createElement("option", { key: c.id, value: c.id }, c.client_code + " — " + c.company_name))
    ),
    React.createElement("input", {
      type: "text",
      placeholder: "Client / Sponsor Name *",
      value: form.client_name,
      onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, client_name: e.target.value }),
      className: "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm",
      required: true
    })
  )}
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Sample Description & Matrix *</label>
            <input
              type="text"
              placeholder="e.g., Packaged Drinking Water (1L PET Bottle)"
              value={form.sample_description}
              onChange={(e) => setForm({ ...form, sample_description: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Batch / Lot Number *</label>
            <input
              type="text"
              placeholder="e.g., B-2026-09A"
              value={form.batch_no}
              onChange={(e) => setForm({ ...form, batch_no: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Client Address</label>
            <input
              type="text"
              placeholder="e.g., Peenya Industrial Area, Bengaluru"
              value={form.client_address}
              onChange={(e) => setForm({ ...form, client_address: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-6 pt-1">
          <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={form.tamper_seal_intact}
              onChange={(e) => setForm({ ...form, tamper_seal_intact: e.target.checked })}
              className="rounded border-slate-300 text-[#0D9488]"
            />
            Tamper-Evident Seal Intact
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={form.holding_time_valid}
              onChange={(e) => setForm({ ...form, holding_time_valid: e.target.checked })}
              className="rounded border-slate-300 text-[#0D9488]"
            />
            Within Statutory Holding Time
          </label>
          {(!form.tamper_seal_intact || !form.holding_time_valid) && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 bg-amber-50 px-2.5 py-1 rounded border border-amber-200">
              <ShieldAlert className="w-3.5 h-3.5" /> Disclaimer will be flagged on COA
            </span>
          )}
        </div>

        <div className="space-y-2">
                    <label className="block text-xs font-semibold text-slate-700">
            Select Test Parameters ({selectedSpecIds.length} selected • {(discFilter !== "ALL" || matFilter !== "ALL" || paramFilter !== "ALL" || methodFilter !== "ALL" || specSearch) ? `Showing ${Math.min(visibleSpecs.length, 60)} of ${visibleSpecs.length} matching` : `Showing ${Math.min(specs.length, 60)} of ${specs.length} total — select a filter or search to narrow down`})
          </label>
          {React.createElement("div", { className: "space-y-2 pb-1" },
            React.createElement("div", { className: "flex flex-wrap items-center gap-2 bg-slate-50 p-2 rounded-lg border border-slate-200" },
              React.createElement("span", { className: "text-[11px] font-semibold text-slate-600" }, "Saved Panels:"),
              React.createElement("select", {
                value: activePresetId,
                onChange: (e: React.ChangeEvent<HTMLSelectElement>) => handleApplyPreset(e.target.value),
                className: "rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 min-w-[210px]"
              },
                React.createElement("option", { value: "" }, savedPresets.length === 0 ? "No saved panels yet..." : "Select a Saved Test Panel (" + savedPresets.length + ")..."),
                savedPresets.map((p) => React.createElement("option", { key: p.id, value: p.id }, p.name + (p.specIds.length > 0 ? " (" + p.specIds.length + " tests)" : " (Filter)")))
              ),
              (discFilter !== "ALL" || matFilter !== "ALL" || paramFilter !== "ALL" || methodFilter !== "ALL" || specSearch || selectedSpecIds.length > 0) &&
                React.createElement("button", {
                  type: "button",
                  onClick: handleSavePreset,
                  className: "px-2.5 py-1 rounded-lg bg-[#0D9488] hover:bg-[#0f766e] text-white text-xs font-semibold"
                }, "+ Save Current as Panel"),
                            activePresetId &&
                React.createElement("button", {
                  type: "button",
                  onClick: handleDeletePreset,
                  className: "px-2 py-1 rounded-lg border border-red-200 bg-red-50 text-red-700 text-xs"
                }, "Delete"),
              React.createElement("div", { className: "ml-auto inline-flex rounded-lg border border-slate-300 bg-white p-0.5 text-xs" },
                (["ALL", "ACCREDITED", "NON_ACCREDITED"] as const).map((mode) => {
                  const labels = { ALL: "All Scopes", ACCREDITED: "Accredited", NON_ACCREDITED: "Non-Accredited" };
                  const active = scopeFilter === mode;
                  return React.createElement("button", {
                    key: mode,
                    type: "button",
                    onClick: () => setScopeFilter(mode),
                    className: "px-2.5 py-1 rounded-md font-semibold transition " + (
                      active
                        ? (mode === "NON_ACCREDITED" ? "bg-amber-600 text-white" : "bg-[#0D9488] text-white")
                        : "text-slate-600 hover:bg-slate-100"
                    )
                  }, labels[mode]);
                })
              )
            ),
            selectedSpecIds.length > 0 && React.createElement("div", { className: "bg-teal-50/70 border border-teal-200 rounded-lg p-2.5 space-y-1.5" },
              React.createElement("div", { className: "flex items-center justify-between text-[11px]" },
                React.createElement("span", { className: "font-bold text-slate-800" }, "Selected Parameters Basket (" + selectedSpecIds.length + "):"),
                React.createElement("button", { type: "button", onClick: () => setSelectedSpecIds([]), className: "text-red-600 hover:underline font-medium" }, "Clear All")
              ),
              React.createElement("div", { className: "flex flex-wrap gap-1.5 max-h-24 overflow-y-auto" },
                selectedSpecIds.map((sid) => {
                  const item = specs.find((x) => x.id === sid);
                  if (!item) return null;
                  return React.createElement("span", {
                    key: sid,
                    className: "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-white border " + (item.is_accredited ? "border-teal-300 text-slate-800" : "border-amber-300 text-amber-900")
                  },
                    React.createElement("span", { className: "font-semibold" }, item.parameter_name),
                    React.createElement("span", { className: "text-[10px] text-slate-500" }, "(" + (item.material_product || item.standard_code) + ")"),
                    React.createElement("span", { className: "text-[9px] font-bold px-1 rounded " + (item.is_accredited ? "bg-teal-50 text-[#0D9488]" : "bg-amber-100 text-amber-800") }, item.is_accredited ? "NABL" : "Non-Acc"),
                    React.createElement("button", { type: "button", onClick: () => toggleSpec(sid), className: "text-slate-400 hover:text-red-600 font-bold ml-0.5" }, "×")
                  );
                })
              )
            ),
            React.createElement("div", { className: "flex flex-wrap items-center gap-2" },
              React.createElement("input", {
                type: "text",
                placeholder: "Quick Search across all 1,800+ specs (e.g. Enterobacteriaceae, IS 15185, Drinking Water)...",
                value: specSearch,
                onChange: (e: React.ChangeEvent<HTMLInputElement>) => setSpecSearch(e.target.value),
                className: "flex-1 min-w-[240px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
              }),
              (discFilter !== "ALL" || matFilter !== "ALL" || paramFilter !== "ALL" || methodFilter !== "ALL" || specSearch) &&
                React.createElement("button", {
                  type: "button",
                  onClick: () => { setDiscFilter("ALL"); setMatFilter("ALL"); setParamFilter("ALL"); setMethodFilter("ALL"); setScopeFilter("ALL"); setSpecSearch(""); setActivePresetId(""); },
                  className: "px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700"
                }, "Reset Filters")
            ),
            React.createElement("div", { className: "grid grid-cols-1 md:grid-cols-4 gap-2" },
              React.createElement("select", {
                value: discFilter,
                onChange: (e: React.ChangeEvent<HTMLSelectElement>) => setDiscFilter(e.target.value),
                className: "rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              },
                React.createElement("option", { value: "ALL" }, "Discipline / Group (" + availableDisciplines.length + ")"),
                availableDisciplines.map((d) => React.createElement("option", { key: d, value: d }, d))
              ),
              React.createElement("select", {
                value: matFilter,
                onChange: (e: React.ChangeEvent<HTMLSelectElement>) => setMatFilter(e.target.value),
                className: "rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              },
                React.createElement("option", { value: "ALL" }, "Materials or Products tested (" + availableMaterials.length + ")"),
                availableMaterials.map((m) => React.createElement("option", { key: m, value: m }, m))
              ),
              React.createElement("select", {
                value: paramFilter,
                onChange: (e: React.ChangeEvent<HTMLSelectElement>) => setParamFilter(e.target.value),
                className: "rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              },
                React.createElement("option", { value: "ALL" }, "Component, parameter (" + availableParams.length + ")"),
                availableParams.map((p) => React.createElement("option", { key: p, value: p }, p))
              ),
              React.createElement("select", {
                value: methodFilter,
                onChange: (e: React.ChangeEvent<HTMLSelectElement>) => setMethodFilter(e.target.value),
                className: "rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              },
                React.createElement("option", { value: "ALL" }, "Test Method Specification (" + availableMethods.length + ")"),
                availableMethods.map((tm) => React.createElement("option", { key: tm, value: tm }, tm))
              )
            )
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {visibleSpecs.slice(0, 60).map((spec) => {
              const checked = selectedSpecIds.includes(spec.id);
              return (
                <div
                  key={spec.id}
                  onClick={() => toggleSpec(spec.id)}
                  className={`p-3 rounded-lg border cursor-pointer flex items-center justify-between transition ${
                    checked
                      ? "border-[#0D9488] bg-teal-50/50"
                      : "border-slate-200 hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {}}
                      className="rounded border-slate-300 text-[#0D9488]"
                    />
                    <div>
                      <div className="text-sm font-semibold text-slate-900">{spec.parameter_name === "Parameter" && spec.standard_code !== "Parameter" ? spec.standard_code : spec.parameter_name}</div>
                      <div className="text-[11px] text-slate-500">
                        {(spec.material_product || spec.standard_code)} • Method: <span className="font-mono">{spec.test_method}</span>
                      </div>
                      <div className="text-xs text-slate-600">
                        Range: {spec.min_limit ?? "0"} to {spec.max_limit ?? "—"} <span className="font-medium">{spec.unit}</span>
                      </div>
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 text-[11px] font-medium rounded-full ${
                      spec.is_accredited
                        ? "bg-teal-100 text-[#0D9488]"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {spec.is_accredited ? "Accredited" : "Non-Accredited"}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center gap-2 bg-[#0D9488] hover:bg-[#0f766e] text-white text-sm font-medium px-5 py-2.5 rounded-lg disabled:opacity-50"
        >
          <Plus className="w-4 h-4" />
          {submitting ? "Generating ULR & Routing..." : "Inward Sample & Generate ULR"}
        </button>
      </form>

      {/* Registered Samples & ULR Register */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
        <h2 className="text-base font-semibold text-slate-800">
          Inwarded Sample & ULR Register ({samples.length})
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3 font-medium">ULR Number</th>
                <th className="py-2.5 px-3 font-medium">Blind Bench ID</th>
                <th className="py-2.5 px-3 font-medium">Client & Sample</th>
                <th className="py-2.5 px-3 font-medium">Report Type</th>
                <th className="py-2.5 px-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-400">
                    Loading sample register...
                  </td>
                </tr>
              ) : samples.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-400">
                    No samples inwarded yet. Register your first mixed sample above!
                  </td>
                </tr>
              ) : (
                samples.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3 font-mono text-xs font-semibold text-[#0D9488]">
                      {s.ulr_number || "N/A (Non-ULR)"}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-xs text-slate-800">{s.blind_sample_code}</td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-slate-900">{s.client_name}</div>
                      <div className="text-xs text-slate-500">{s.sample_description}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      {s.is_accredited_report ? (
                        <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-teal-50 text-[#0D9488] border border-teal-200">
                          NABL Accredited
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                          Non-Accredited
                        </span>
                                              )}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-slate-100 text-slate-700">
                        {s.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}