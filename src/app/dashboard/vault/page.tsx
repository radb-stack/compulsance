"use client";

import React, { useEffect, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { createBrowserClient } from "@supabase/ssr";
import {
  Archive,
  Download,
  Search,
  ShieldCheck,
  Clock,
  Lock,
} from "lucide-react";

type AuditEntry = {
  id: string;
  user_id?: string | null;
  table_name: string;
  record_id: string;
  action: string;
  reason_for_change: string | null;
  new_value: Record<string, unknown> | null;
  created_at: string;
};

export default function VaultPage() {
  const { session } = useAuth();
  const supabase = createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );

  const orgId = session?.profile?.organization_id || session?.organization?.id;

  const [logs, setLogs] = useState<AuditEntry[]>([]);
  const [lockedCount, setLockedCount] = useState<number>(0);
  const [search, setSearch] = useState("");
  const [actionFilter, setActionFilter] = useState("ALL");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [userMap, setUserMap] = useState<Record<string, { full_name: string; role: string }>>({});
  const [traceSamples, setTraceSamples] = useState<{ id: string; ulr_number: string | null; blind_sample_code: string; client_name: string; sample_description: string; batch_no: string | null; status: string; report_hash: string | null; approved_at: string | null; created_at: string; test_results?: { id: string; observed_value: number | null; retest_value: number | null; capa_notes: string | null; status: string; is_oos: boolean; analyst_id: string | null; instruments?: { instrument_code: string; name: string; calibration_due_date: string } | null; spec_masters?: { parameter_name: string; test_method: string; unit: string; min_limit: number | null; max_limit: number | null } | null }[] }[]>([]);
  const [selectedTraceId, setSelectedTraceId] = useState<string>("");
  const [traceClientFilter, setTraceClientFilter] = useState<string>("ALL");
  const [traceStatusFilter, setTraceStatusFilter] = useState<string>("ALL");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadVault() {
      if (!orgId) return;
      setLoading(true);
      const [{ data: auditData }, { count }] = await Promise.all([
        supabase
          .from("audit_logs")
          .select("id, user_id, table_name, record_id, action, reason_for_change, new_value, created_at")
          .eq("organization_id", orgId)
          .order("created_at", { ascending: false })
          .limit(200),
        supabase
          .from("samples")
          .select("id", { count: "exact", head: true })
          .eq("organization_id", orgId)
          .eq("status", "LOCKED"),
      ]);

      if (auditData) setLogs(auditData as AuditEntry[]);
      const { data: staffRows } = await supabase.from("user_profiles").select("id, full_name, role").eq("organization_id", orgId);
      const { data: sTrace } = await supabase
        .from("samples")
        .select("id, ulr_number, blind_sample_code, client_name, sample_description, batch_no, status, report_hash, approved_at, created_at, test_results(id, observed_value, retest_value, capa_notes, status, is_oos, analyst_id, instruments(instrument_code, name, calibration_due_date), spec_masters(parameter_name, test_method, unit, min_limit, max_limit))")
        .eq("organization_id", orgId)
        .order("created_at", { ascending: false })
        .limit(50);
      if (sTrace && sTrace.length > 0) {
        setTraceSamples(sTrace as any);
        setSelectedTraceId(sTrace[0].id);
      }
      if (staffRows) {
        const map: Record<string, { full_name: string; role: string }> = {};
        staffRows.forEach((u: { id: string; full_name: string; role: string }) => { map[u.id] = { full_name: u.full_name, role: u.role }; });
        setUserMap(map);
      }
      setLockedCount(count || 0);
      setLoading(false);
    }
    loadVault();
  }, [orgId]);

  const filteredLogs = logs.filter((entry) => {
    const matchesAction = actionFilter === "ALL" || entry.action === actionFilter;
    const day = entry.created_at.slice(0, 10);
    if (fromDate && day < fromDate) return false;
    if (toDate && day > toDate) return false;
    const actor = entry.user_id && userMap[entry.user_id] ? `${userMap[entry.user_id].full_name} ${userMap[entry.user_id].role}` : "";
    const text = `${entry.table_name} ${entry.action} ${actor} ${entry.reason_for_change || ""} ${JSON.stringify(entry.new_value || {})}`.toLowerCase();
    return matchesAction && text.includes(search.toLowerCase());
  });

  const handleExportCsv = () => {
    const sampleByRecord: Record<string, { client_name: string; ulr: string; status: string }> = {};
    traceSamples.forEach((s) => {
      const info = { client_name: s.client_name, ulr: s.ulr_number || s.blind_sample_code, status: s.status };
      sampleByRecord[s.id] = info;
      (s.test_results || []).forEach((tr) => { sampleByRecord[tr.id] = info; });
    });

    const headers = [
      "Date & Time",
      "Performed By",
      "Role",
      "Client Name",
      "ULR / Blind ID",
      "Lifecycle Status",
      "Action",
      "Entity Table",
      "Reason For Change",
      "Recorded Snapshot"
    ];
    const rows = filteredLogs.map((l) => {
      const actor = l.user_id && userMap[l.user_id] ? userMap[l.user_id] : { full_name: "System", role: "SYSTEM" };
      const sInfo = sampleByRecord[l.record_id] || { client_name: "Organization / Master", ulr: "—", status: "—" };
      const snap = formatSnapshotBadges(l.new_value).join(" | ");
      return [
        `"${new Date(l.created_at).toLocaleString()}"`,
        `"${actor.full_name.replace(/"/g, '""')}"`,
        actor.role,
        `"${sInfo.client_name.replace(/"/g, '""')}"`,
        `"${sInfo.ulr}"`,
        sInfo.status,
        l.action,
        l.table_name,
        `"${(l.reason_for_change || "").replace(/"/g, '""')}"`,
        `"${snap.replace(/"/g, '""')}"`,
      ];
    });
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `ALCOA_Inspector_Audit_Report_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
  };

  const formatSnapshotBadges = (val: Record<string, unknown> | null | undefined) => {
    if (!val || typeof val !== "object") return ["—"];
    const badges: string[] = [];
    if (val.status) badges.push("Status: " + String(val.status).replace(/_/g, " "));
    if (val.observed_value !== undefined && val.observed_value !== null) badges.push("Reading: " + val.observed_value);
    if (val.retest_value !== undefined && val.retest_value !== null) badges.push("Retest: " + val.retest_value);
    if (typeof val.is_oos === "boolean") badges.push(val.is_oos ? "QC: Out of Spec" : "QC: Within Spec");
    if (val.ulr) badges.push("ULR: " + val.ulr);
    if (val.blindCode || val.blind_code) badges.push("Blind ID: " + (val.blindCode || val.blind_code));
    if (val.imported_count) badges.push("Imported: " + val.imported_count + " Specs");
    if (val.cleared_count) badges.push("Cleared: " + val.cleared_count + " Specs");
    if (val.approved_at) badges.push("Signed: " + new Date(String(val.approved_at)).toLocaleDateString());
    if (badges.length === 0) {
      Object.entries(val).slice(0, 3).forEach(([k, v]) => {
        if (v !== null && v !== undefined && typeof v !== "object") badges.push(k.replace(/_/g, " ") + ": " + v);
      });
    }
    return badges.length > 0 ? badges : ["Recorded"];
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Archive className="w-6 h-6 text-[#0D9488]" />
            Archival &amp; ALCOA++ Audit Vault
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Append-only regulatory audit trail and 5-year statutory retention vault (ISO/IEC 17025 &amp; CDSCO Schedule M).
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center gap-2 bg-[#0D9488] hover:bg-[#0f766e] text-white text-xs font-semibold px-4 py-2.5 rounded-lg shadow-sm"
        >
          <Download className="w-4 h-4" />
          Export Inspector CSV
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 print:hidden">
        <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-slate-500">E-Signed &amp; Locked COAs</div>
            <div className="text-xl font-bold text-slate-900">{lockedCount}</div>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-teal-50 text-[#0D9488] flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-slate-500">ALCOA++ Audit Events</div>
            <div className="text-xl font-bold text-slate-900">{logs.length}</div>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-slate-500">Statutory Retention Policy</div>
            <div className="text-sm font-bold text-slate-900">5 Years WORM Locked</div>
          </div>
        </div>
      </div>

      
      {traceSamples.length > 0 && (() => {
        const filteredTraceSamples = traceSamples.filter((s) => {
          if (traceClientFilter !== "ALL" && s.client_name !== traceClientFilter) return false;
          if (traceStatusFilter !== "ALL" && s.status !== traceStatusFilter) return false;
          return true;
        });
        const ts = filteredTraceSamples.find((x) => x.id === selectedTraceId) || filteredTraceSamples[0] || traceSamples[0];
        const resultIds = new Set((ts.test_results || []).map((r) => r.id));
        const relatedLogs = logs
          .filter((l) => l.record_id === ts.id || resultIds.has(l.record_id))
          .slice()
          .reverse();
        return React.createElement("div", { className: "bg-white rounded-xl border-2 border-[#0D9488]/30 shadow-sm p-5 space-y-4" },
          React.createElement("div", { className: "flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3" },
            React.createElement("div", null,
              React.createElement("h2", { className: "text-sm font-bold text-slate-900 flex items-center gap-2" },
                React.createElement(ShieldCheck, { className: "w-4 h-4 text-[#0D9488]" }),
                "NABL Vertical Audit — End-to-End Sample Lifecycle Trace"
              ),
              React.createElement("p", { className: "text-xs text-slate-500" }, "Select any sample (or click Random Sample) to demonstrate full chain-of-custody to an assessor.")
            ),
            React.createElement("div", { className: "flex flex-wrap items-center gap-2 print:hidden" },
              React.createElement("select", {
                value: traceClientFilter,
                onChange: (e: React.ChangeEvent<HTMLSelectElement>) => setTraceClientFilter(e.target.value),
                className: "rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
              },
                React.createElement("option", { value: "ALL" }, "All Clients"),
                Array.from(new Set(traceSamples.map((x) => x.client_name))).map((cn) => React.createElement("option", { key: cn, value: cn }, cn))
              ),
              React.createElement("select", {
                value: traceStatusFilter,
                onChange: (e: React.ChangeEvent<HTMLSelectElement>) => setTraceStatusFilter(e.target.value),
                className: "rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
              },
                React.createElement("option", { value: "ALL" }, "All Lifecycle Statuses"),
                React.createElement("option", { value: "IN_TESTING" }, "IN_TESTING (Pending Bench)"),
                React.createElement("option", { value: "OOS_CAPA" }, "OOS_CAPA (Hold)"),
                React.createElement("option", { value: "UNDER_REVIEW" }, "UNDER_REVIEW (Awaiting TM)"),
                React.createElement("option", { value: "LOCKED" }, "LOCKED (E-Signed COA)")
              ),
              React.createElement("select", {
                value: ts.id,
                onChange: (e: React.ChangeEvent<HTMLSelectElement>) => setSelectedTraceId(e.target.value),
                className: "rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono bg-white"
              },
                filteredTraceSamples.map((s) => React.createElement("option", { key: s.id, value: s.id }, (s.ulr_number || s.blind_sample_code) + " — " + s.client_name + " [" + s.status + "]"))
              ),
              React.createElement("button", {
                type: "button",
                onClick: () => { const rnd = traceSamples[Math.floor(Math.random() * traceSamples.length)]; if (rnd) setSelectedTraceId(rnd.id); },
                className: "bg-teal-50 hover:bg-teal-100 text-[#0D9488] border border-teal-200 text-xs font-semibold px-3 py-1.5 rounded-lg"
              }, "Pick Random Sample")
            )
          ),
          React.createElement("div", { className: "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 print:grid-cols-2 gap-3 text-xs" },
            React.createElement("div", { className: "p-3 rounded-lg bg-slate-50 border border-slate-200" },
              React.createElement("div", { className: "text-[10px] font-bold uppercase text-slate-500" }, "1. Customer & Inwarding"),
              React.createElement("div", { className: "font-bold text-slate-900 mt-1" }, ts.client_name),
              React.createElement("div", { className: "text-slate-600" }, ts.sample_description + (ts.batch_no ? " (Batch: " + ts.batch_no + ")" : "")),
              React.createElement("div", { className: "font-mono text-[11px] text-[#0D9488] mt-1" }, (ts.ulr_number || "Non-Accredited") + " • " + ts.blind_sample_code)
            ),
            React.createElement("div", { className: "p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2" },
              React.createElement("div", { className: "text-[10px] font-bold uppercase text-slate-500" }, "2. Bench Execution & Equipment (" + (ts.test_results || []).length + " Tests)"),
              (ts.test_results || []).map((tr, i) => {
                const trLogs = logs.filter((l) => l.record_id === tr.id).slice().reverse();
                const latestLog = trLogs[trLogs.length - 1];
                const analystName = (tr.analyst_id && userMap[tr.analyst_id]?.full_name) || (latestLog?.user_id && userMap[latestLog.user_id]?.full_name) || "Analyst";
                const recordedAt = latestLog ? new Date(latestLog.created_at).toLocaleString() : "—";
                const hadOos = tr.is_oos || trLogs.some((l) => Boolean((l.new_value as any)?.is_oos));
                const specMin = tr.spec_masters?.min_limit ?? 0;
                const specMax = tr.spec_masters?.max_limit ?? "—";
                const unit = tr.spec_masters?.unit || "";
                const label = tr.spec_masters?.parameter_name === "Parameter" ? tr.spec_masters?.test_method : tr.spec_masters?.parameter_name;
                return React.createElement("div", { key: i, className: "p-2 rounded bg-white border border-slate-200/80 text-[11px] space-y-0.5" },
                  React.createElement("div", { className: "font-semibold text-slate-900 flex items-center justify-between gap-1" },
                    React.createElement("span", null, label),
                    hadOos && React.createElement("span", { className: "px-1.5 py-0.2 rounded bg-red-100 text-red-700 text-[9px] font-bold" }, "OOS RESOLVED")
                  ),
                  React.createElement("div", { className: "text-slate-600" }, "Spec Limit: ", React.createElement("span", { className: "font-mono font-medium" }, specMin + " to " + specMax + " " + unit)),
                  React.createElement("div", { className: "text-slate-800" }, "Recorded Value: ", React.createElement("span", { className: "font-bold text-[#0D9488]" }, (tr.observed_value ?? "Pending") + " " + unit), tr.retest_value !== null && tr.retest_value !== undefined ? React.createElement("span", { className: "text-amber-700 font-semibold" }, " • Retest: " + tr.retest_value + " " + unit) : null),
                  tr.capa_notes && React.createElement("div", { className: "text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded text-[10px]" }, "CAPA: " + tr.capa_notes),
                  tr.instruments && React.createElement("div", { className: "text-[10px] text-slate-500 font-mono" }, "Inst: " + tr.instruments.instrument_code + " (Due: " + tr.instruments.calibration_due_date + ")"),
                  React.createElement("div", { className: "text-[10px] text-slate-500" }, "By: " + analystName + " • " + recordedAt)
                );
              })
            ),
            React.createElement("div", { className: "p-3 rounded-lg bg-slate-50 border border-slate-200" },
              React.createElement("div", { className: "text-[10px] font-bold uppercase text-slate-500" }, "3. TM E-Sign & COA Release"),
              React.createElement("div", { className: "font-bold text-slate-900 mt-1" }, "Status: " + ts.status),
              React.createElement("div", { className: "text-slate-600" }, ts.approved_at ? "Signed: " + new Date(ts.approved_at).toLocaleString() : "Awaiting TM E-Sign"),
              ts.report_hash && React.createElement("div", { className: "font-mono text-[10px] text-emerald-700 truncate mt-1" }, "SHA-256: " + ts.report_hash.slice(0, 20) + "...")
            ),
            React.createElement("div", { className: "p-3 rounded-lg bg-slate-50 border border-slate-200" },
              React.createElement("div", { className: "text-[10px] font-bold uppercase text-slate-500" }, "4. Chronological Audit Steps (" + relatedLogs.length + ")"),
              relatedLogs.length === 0
                ? React.createElement("div", { className: "text-slate-400 mt-1" }, "No events logged yet")
                : relatedLogs.map((lg, idx) => {
                    const who = lg.user_id && userMap[lg.user_id] ? userMap[lg.user_id].full_name : "System";
                    return React.createElement("div", { key: idx, className: "mt-1 text-[11px] text-slate-700" },
                      React.createElement("span", { className: "font-semibold text-[#0D9488]" }, (idx + 1) + ". " + lg.action + ": "),
                      React.createElement("span", null, (lg.reason_for_change || lg.table_name) + " — by " + who)
                    );
                  })
            )
          )
        );
      })()}

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search audit reason, ULR, or table..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white"
          >
            <option value="ALL">All Audit Actions</option>
            <option value="INSERT">INSERT (Creation)</option>
            <option value="UPDATE">UPDATE (Modification)</option>
            <option value="ESIGN_LOCK">ESIGN_LOCK (TM Approval)</option>
            <option value="EXPORT">EXPORT (Archive / Audit)</option>
          </select>
          <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} title="From Date" className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white" />
          <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} title="To Date" className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white" />
          <button type="button" onClick={() => window.print()} className="bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold px-3 py-1.5 rounded-lg print:hidden">
            Print / PDF Assessor Packet
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3 font-medium">Timestamp</th>
                <th className="py-2.5 px-3 font-medium">Performed By (ALCOA++)</th>
                <th className="py-2.5 px-3 font-medium">Action</th>
                <th className="py-2.5 px-3 font-medium">Entity Table</th>
                <th className="py-2.5 px-3 font-medium">Reason For Change</th>
                <th className="py-2.5 px-3 font-medium">Recorded Snapshot</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-400">
                    Loading immutable audit vault...
                  </td>
                </tr>
              ) : filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-400">
                    No matching audit records found.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((entry) => (
                  <tr
                    key={entry.id}
                    onClick={() => {
                      const matched = traceSamples.find((s) => s.id === entry.record_id || (s.test_results || []).some((tr) => tr.id === entry.record_id));
                      if (matched) {
                        setTraceClientFilter("ALL");
                        setTraceStatusFilter("ALL");
                        setSelectedTraceId(matched.id);
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }
                    }}
                    title="Click row to view full End-to-End Chain of Custody above"
                    className="hover:bg-teal-50/50 cursor-pointer"
                  >
                    <td className="py-2.5 px-3 font-mono text-slate-600 whitespace-nowrap">
                      {new Date(entry.created_at).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <div className="font-semibold text-slate-800">{entry.user_id && userMap[entry.user_id] ? userMap[entry.user_id].full_name : "System"}</div>
                      <div className="text-[10px] text-slate-500">{entry.user_id && userMap[entry.user_id] ? userMap[entry.user_id].role : "AUTOMATED"}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold ${
                          entry.action === "ESIGN_LOCK"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : entry.action === "INSERT"
                            ? "bg-blue-50 text-blue-700 border border-blue-200"
                            : "bg-amber-50 text-amber-700 border border-amber-200"
                        }`}
                      >
                        {entry.action}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-700">{entry.table_name}</td>
                    <td className="py-2.5 px-3 font-medium text-slate-900">
                      {entry.reason_for_change || "—"}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex flex-wrap gap-1">
                        {formatSnapshotBadges(entry.new_value).map((label, idx) => (
                          <span key={idx} className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-medium">
                            {label}
                          </span>
                        ))}
                      </div>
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