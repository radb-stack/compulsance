"use client";

import React, { useEffect, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { createBrowserClient } from "@supabase/ssr";
import {
  FileText,
  Plus,
  Search,
  CheckCircle2,
  AlertCircle,
  Wrench,
  Sparkles,
  Trash2,
} from "lucide-react";

type SpecMaster = {
  id: string;
  organization_id: string;
  standard_code: string;
  parameter_name: string;
  unit: string;
  min_limit: number | null;
  max_limit: number | null;
  measurement_uncertainty: string | null;
  test_method: string;
  is_accredited: boolean;
};

type Instrument = {
  id: string;
  organization_id: string;
  instrument_code: string;
  name: string;
  calibration_due_date: string;
  status: "ACTIVE" | "OUT_OF_CALIBRATION" | "MAINTENANCE";
};

export default function SpecMasterPage() {
  const { session } = useAuth();
  const supabase = createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );

  const orgId = session?.profile?.organization_id || session?.organization?.id;
  const userId = session?.profile?.id;

  const [specs, setSpecs] = useState<SpecMaster[]>([]);
  const [instruments, setInstruments] = useState<Instrument[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [newSpec, setNewSpec] = useState({
    standard_code: "IS 10500:2012",
    parameter_name: "",
    unit: "",
    min_limit: "",
    max_limit: "",
    measurement_uncertainty: "± 0.05",
    test_method: "",
    is_accredited: true,
  });

  const [newInst, setNewInst] = useState({
    instrument_code: "",
    name: "",
    calibration_due_date: "",
    status: "ACTIVE" as Instrument["status"],
  });

  const fetchAll = async () => {
    if (!orgId) return;
    setLoading(true);
    const [{ data: specData }, { data: instData }] = await Promise.all([
      supabase
        .from("spec_masters")
        .select("*")
        .eq("organization_id", orgId)
        .order("created_at", { ascending: false }),
      supabase
        .from("instruments")
        .select("*")
        .eq("organization_id", orgId)
        .order("created_at", { ascending: false }),
    ]);
    if (specData) setSpecs(specData as SpecMaster[]);
    if (instData) setInstruments(instData as Instrument[]);
    setLoading(false);
  };

  useEffect(() => {
    fetchAll();
  }, [orgId]);

  const handleAddSpec = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    setSaving(true);
    setMessage(null);

    const payload = {
      organization_id: orgId,
      standard_code: newSpec.standard_code.trim(),
      parameter_name: newSpec.parameter_name.trim(),
      unit: newSpec.unit.trim(),
      min_limit: newSpec.min_limit !== "" ? Number(newSpec.min_limit) : null,
      max_limit: newSpec.max_limit !== "" ? Number(newSpec.max_limit) : null,
      measurement_uncertainty: newSpec.measurement_uncertainty.trim() || null,
      test_method: newSpec.test_method.trim(),
      is_accredited: newSpec.is_accredited,
    };

    const { data, error } = await supabase.from("spec_masters").insert(payload).select().single();

    if (error) {
      setMessage({ type: "error", text: error.message });
    } else {
      await supabase.from("audit_logs").insert({
        organization_id: orgId,
        user_id: userId,
        table_name: "spec_masters",
        record_id: data.id,
        action: "INSERT",
        new_value: payload,
        reason_for_change: `Added test parameter ${payload.parameter_name} (${payload.standard_code})`,
      });
      setNewSpec({
        standard_code: "IS 10500:2012",
        parameter_name: "",
        unit: "",
        min_limit: "",
        max_limit: "",
        measurement_uncertainty: "± 0.05",
        test_method: "",
        is_accredited: true,
      });
      setMessage({ type: "success", text: `Parameter "${payload.parameter_name}" added to Spec Master.` });
      fetchAll();
    }
    setSaving(false);
  };

  const handleSeedIndianStandards = async () => {
    if (!orgId) return;
    setSaving(true);
    setMessage(null);

    const sampleSpecs = [
      {
        organization_id: orgId,
        standard_code: "IS 10500:2012",
        parameter_name: "pH Value at 25°C",
        unit: "pH units",
        min_limit: 6.5,
        max_limit: 8.5,
        measurement_uncertainty: "± 0.04",
        test_method: "IS 3025 (Part 11)",
        is_accredited: true,
      },
      {
        organization_id: orgId,
        standard_code: "IS 10500:2012",
        parameter_name: "Total Dissolved Solids (TDS)",
        unit: "mg/L",
        min_limit: 0,
        max_limit: 500,
        measurement_uncertainty: "± 4.2 mg/L",
        test_method: "IS 3025 (Part 16)",
        is_accredited: true,
      },
      {
        organization_id: orgId,
        standard_code: "IS 14543:2024",
        parameter_name: "Turbidity",
        unit: "NTU",
        min_limit: 0,
        max_limit: 2,
        measurement_uncertainty: "± 0.08 NTU",
        test_method: "IS 3025 (Part 10)",
        is_accredited: true,
      },
      {
        organization_id: orgId,
        standard_code: "FSSAI Manual",
        parameter_name: "Residual Free Chlorine (Non-Scope)",
        unit: "mg/L",
        min_limit: 0.2,
        max_limit: 1.0,
        measurement_uncertainty: "N/A",
        test_method: "IS 3025 (Part 26)",
        is_accredited: false,
      },
    ];

    const sampleInstruments = [
      {
        organization_id: orgId,
        instrument_code: "INST-PH-01",
        name: "Mettler Toledo Digital pH Meter",
        calibration_due_date: "2027-12-31",
        status: "ACTIVE",
      },
      {
        organization_id: orgId,
        instrument_code: "INST-TDS-02",
        name: "Conductivity & TDS Analyzer (Expired Demo)",
        calibration_due_date: "2025-01-15",
        status: "OUT_OF_CALIBRATION",
      },
    ];

    const { error: sErr } = await supabase.from("spec_masters").insert(sampleSpecs);
    const { error: iErr } = await supabase.from("instruments").insert(sampleInstruments);

    if (sErr || iErr) {
      setMessage({ type: "error", text: (sErr || iErr)?.message || "Failed to load sample pack" });
    } else {
      setMessage({
        type: "success",
        text: "Loaded 4 Indian Standard parameters (3 Accredited + 1 Non-Accredited) & 2 Lab Instruments!",
      });
      fetchAll();
    }
    setSaving(false);
  };

  const handleDeleteSpec = async (id: string) => {
    await supabase.from("spec_masters").delete().eq("id", id);
    fetchAll();
  };

  const handleAddInstrument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    setSaving(true);
    setMessage(null);

    const isExpired = new Date(newInst.calibration_due_date) < new Date();
    const statusToSave = isExpired ? "OUT_OF_CALIBRATION" : newInst.status;

    const { error } = await supabase.from("instruments").insert({
      organization_id: orgId,
      instrument_code: newInst.instrument_code.trim(),
      name: newInst.name.trim(),
      calibration_due_date: newInst.calibration_due_date,
      status: statusToSave,
    });

    if (error) {
      setMessage({ type: "error", text: error.message });
    } else {
      setNewInst({ instrument_code: "", name: "", calibration_due_date: "", status: "ACTIVE" });
      setMessage({ type: "success", text: "Lab instrument registered." });
      fetchAll();
    }
    setSaving(false);
  };

  const filteredSpecs = specs.filter(
    (s) =>
      s.parameter_name.toLowerCase().includes(search.toLowerCase()) ||
      s.standard_code.toLowerCase().includes(search.toLowerCase()) ||
      s.test_method.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <FileText className="w-6 h-6 text-[#0D9488]" />
            Dynamic Spec & Method Master
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Define IS / FSSAI / BIS test limits, Measurement Uncertainty (MU), NABL scope flags, and calibrated equipment.
          </p>
        </div>

        <button
          type="button"
          onClick={handleSeedIndianStandards}
          disabled={saving}
          className="inline-flex items-center gap-2 bg-teal-50 hover:bg-teal-100 text-[#0D9488] border border-teal-200 text-xs font-semibold px-3.5 py-2 rounded-lg transition disabled:opacity-50"
        >
          <Sparkles className="w-4 h-4" />
          1-Click Load IS 10500 / IS 14543 Sample Pack
        </button>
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

      {/* Add Parameter Form */}
      <form onSubmit={handleAddSpec} className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
        <h2 className="text-sm font-semibold text-slate-800">Add Test Specification Parameter</h2>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <input
            type="text"
            placeholder="Standard (e.g., IS 10500:2012)"
            value={newSpec.standard_code}
            onChange={(e) => setNewSpec({ ...newSpec, standard_code: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            required
          />
          <input
            type="text"
            placeholder="Parameter Name (e.g., pH Value)"
            value={newSpec.parameter_name}
            onChange={(e) => setNewSpec({ ...newSpec, parameter_name: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            required
          />
          <input
            type="text"
            placeholder="Unit (e.g., mg/L, NTU)"
            value={newSpec.unit}
            onChange={(e) => setNewSpec({ ...newSpec, unit: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            required
          />
          <input
            type="text"
            placeholder="Test Method (e.g., IS 3025)"
            value={newSpec.test_method}
            onChange={(e) => setNewSpec({ ...newSpec, test_method: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            required
          />
          <input
            type="number"
            step="any"
            placeholder="Min Limit (optional)"
            value={newSpec.min_limit}
            onChange={(e) => setNewSpec({ ...newSpec, min_limit: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="number"
            step="any"
            placeholder="Max Limit (optional)"
            value={newSpec.max_limit}
            onChange={(e) => setNewSpec({ ...newSpec, max_limit: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="text"
            placeholder="MU (e.g., ± 0.05)"
            value={newSpec.measurement_uncertainty}
            onChange={(e) => setNewSpec({ ...newSpec, measurement_uncertainty: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <div className="flex items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={newSpec.is_accredited}
                onChange={(e) => setNewSpec({ ...newSpec, is_accredited: e.target.checked })}
                className="rounded border-slate-300 text-[#0D9488]"
              />
              NABL Accredited
            </label>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 bg-[#0D9488] hover:bg-[#0f766e] text-white text-xs font-medium px-3.5 py-2 rounded-lg"
            >
              <Plus className="w-4 h-4" /> Add
            </button>
          </div>
        </div>
      </form>

      {/* Spec Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-800">
            Configured Specifications ({filteredSpecs.length})
          </h2>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search parameter or IS code..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3 font-medium">Standard</th>
                <th className="py-2.5 px-3 font-medium">Parameter</th>
                <th className="py-2.5 px-3 font-medium">Acceptable Range</th>
                <th className="py-2.5 px-3 font-medium">MU (±)</th>
                <th className="py-2.5 px-3 font-medium">Method</th>
                <th className="py-2.5 px-3 font-medium">NABL Scope</th>
                <th className="py-2.5 px-3 font-medium text-right">Remove</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-400">
                    Loading specifications...
                  </td>
                </tr>
              ) : filteredSpecs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-400">
                    No specifications yet. Click &quot;1-Click Load IS 10500 / IS 14543 Sample Pack&quot; above to seed instantly.
                  </td>
                </tr>
              ) : (
                filteredSpecs.map((spec) => (
                  <tr key={spec.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3 font-mono text-xs text-slate-700">{spec.standard_code}</td>
                    <td className="py-2.5 px-3 font-medium text-slate-900">{spec.parameter_name}</td>
                    <td className="py-2.5 px-3 text-slate-700">
                      {spec.min_limit ?? "—"} to {spec.max_limit ?? "—"}{" "}
                      <span className="text-xs text-slate-500">{spec.unit}</span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">{spec.measurement_uncertainty || "—"}</td>
                    <td className="py-2.5 px-3 text-slate-600">{spec.test_method}</td>
                    <td className="py-2.5 px-3">
                      {spec.is_accredited ? (
                        <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-teal-50 text-[#0D9488] border border-teal-200">
                          Accredited
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                          Non-Accredited
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleDeleteSpec(spec.id)}
                        className="text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="w-4 h-4 inline" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Instruments & Calibration Gate Master */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2 text-base font-semibold text-slate-800">
            <Wrench className="w-5 h-5 text-[#0D9488]" />
            Calibrated Equipment Master (Step 5 Bench Gate)
          </div>
          <span className="text-xs text-slate-500">Expired instruments automatically lock bench data entry</span>
        </div>

        <form onSubmit={handleAddInstrument} className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <input
            type="text"
            placeholder="Code (e.g., INST-03)"
            value={newInst.instrument_code}
            onChange={(e) => setNewInst({ ...newInst, instrument_code: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            required
          />
          <input
            type="text"
            placeholder="Instrument Name"
            value={newInst.name}
            onChange={(e) => setNewInst({ ...newInst, name: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            required
          />
          <input
            type="date"
            value={newInst.calibration_due_date}
            onChange={(e) => setNewInst({ ...newInst, calibration_due_date: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            required
          />
          <button
            type="submit"
            disabled={saving}
            className="bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium px-4 py-2 rounded-lg"
          >
            Register Instrument
          </button>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-2 px-3 font-medium">Instrument ID</th>
                <th className="py-2 px-3 font-medium">Equipment Name</th>
                <th className="py-2 px-3 font-medium">Calibration Due</th>
                <th className="py-2 px-3 font-medium">Calibration Gate Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {instruments.map((inst) => {
                const expired =
                  new Date(inst.calibration_due_date) < new Date() || inst.status === "OUT_OF_CALIBRATION";
                return (
                  <tr key={inst.id}>
                    <td className="py-2 px-3 font-mono text-xs">{inst.instrument_code}</td>
                    <td className="py-2 px-3 font-medium text-slate-900">{inst.name}</td>
                                        <td className="py-2 px-3 text-slate-600">{inst.calibration_due_date}</td>
                    <td className="py-2 px-3">
                      {expired ? (
                        <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-red-50 text-red-700 border border-red-200">
                          Calibration Expired (Locked)
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                          Calibrated & Active
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}