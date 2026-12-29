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
    const headers = ["Timestamp (ISO)", "Action", "Table", "Record ID", "Reason For Change", "Payload"];
    const rows = filteredLogs.map((l) => [
      l.created_at,
      l.action,
      l.table_name,
      l.record_id,
      `"${(l.reason_for_change || "").replace(/"/g, '""')}"`,
      `"${JSON.stringify(l.new_value || {}).replace(/"/g, '""')}"`,
    ]);
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `ALCOA_Audit_Trail_${new Date().toISOString().slice(0, 10)}.csv`;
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

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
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
                  <tr key={entry.id} className="hover:bg-slate-50/70">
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