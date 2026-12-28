"use client";
import React, { useEffect, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { createBrowserClient } from "@supabase/ssr";
import { Users, Plus, Search, CheckCircle2, AlertCircle, Building } from "lucide-react";

type ClientRecord = { id: string; client_code: string; company_name: string; contact_person: string | null; email: string | null; phone: string | null; gstin: string | null; address: string | null; };

export default function ClientsMasterPage() {
  const { session } = useAuth();
  const supabase = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
  const orgId = session?.profile?.organization_id || session?.organization?.id;
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [reportCounts, setReportCounts] = useState<Record<string, number>>({});
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [form, setForm] = useState({ company_name: "", contact_person: "", email: "", phone: "", gstin: "", address: "" });

  const loadClients = async () => {
    if (!orgId) return;
    setLoading(true);
    const [{ data: cData }, { data: sData }] = await Promise.all([
      supabase.from("clients").select("*").eq("organization_id", orgId).order("created_at", { ascending: false }),
      supabase.from("samples").select("client_id, client_name").eq("organization_id", orgId),
    ]);
    if (cData) setClients(cData as ClientRecord[]);
    if (sData) {
      const counts: Record<string, number> = {};
      sData.forEach((s: { client_id: string | null; client_name: string }) => {
        const k = s.client_id || s.client_name;
        counts[k] = (counts[k] || 0) + 1;
      });
      setReportCounts(counts);
    }
    setLoading(false);
  };

  useEffect(() => { loadClients(); }, [orgId]);

  const handleAddClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    setSaving(true);
    setMessage(null);
    const code = "CL-" + String(1001 + clients.length);
    const { error } = await supabase.from("clients").insert({
      organization_id: orgId, client_code: code, company_name: form.company_name.trim(),
      contact_person: form.contact_person.trim() || null, email: form.email.trim() || null,
      phone: form.phone.trim() || null, gstin: form.gstin.trim().toUpperCase() || null, address: form.address.trim() || null,
    });
    if (error) setMessage({ type: "error", text: error.message });
    else {
      setForm({ company_name: "", contact_person: "", email: "", phone: "", gstin: "", address: "" });
      setMessage({ type: "success", text: "Customer onboarded (" + code + ")!" });
      loadClients();
    }
    setSaving(false);
  };

  const filtered = clients.filter((c) => c.company_name.toLowerCase().includes(search.toLowerCase()) || c.client_code.toLowerCase().includes(search.toLowerCase()));

  return React.createElement("div", { className: "max-w-6xl mx-auto space-y-6" },
    React.createElement("div", { className: "border-b border-slate-200 pb-4" },
      React.createElement("h1", { className: "text-2xl font-bold text-slate-900 flex items-center gap-2" }, React.createElement(Users, { className: "w-6 h-6 text-[#0D9488]" }), "Customer & Client Onboarding Master"),
      React.createElement("p", { className: "text-sm text-slate-500 mt-1" }, "Register corporate clients once so sample inwarding and generated COAs automatically group by customer.")
    ),
    message && React.createElement("div", { className: "p-3.5 rounded-lg border flex items-center gap-2 text-sm " + (message.type === "success" ? "bg-emerald-50 border-emerald-200 text-emerald-800" : "bg-red-50 border-red-200 text-red-800") }, React.createElement(message.type === "success" ? CheckCircle2 : AlertCircle, { className: "w-4 h-4" }), message.text),
    React.createElement("form", { onSubmit: handleAddClient, className: "bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4" },
      React.createElement("h2", { className: "text-sm font-semibold text-slate-800" }, "Onboard New Customer / Sponsor"),
      React.createElement("div", { className: "grid grid-cols-1 md:grid-cols-3 gap-3" },
        React.createElement("input", { type: "text", placeholder: "Company / Client Name *", value: form.company_name, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, company_name: e.target.value }), className: "rounded-lg border border-slate-300 px-3 py-2 text-sm", required: true }),
        React.createElement("input", { type: "text", placeholder: "Contact Person", value: form.contact_person, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, contact_person: e.target.value }), className: "rounded-lg border border-slate-300 px-3 py-2 text-sm" }),
        React.createElement("input", { type: "email", placeholder: "Report Delivery Email", value: form.email, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, email: e.target.value }), className: "rounded-lg border border-slate-300 px-3 py-2 text-sm" }),
        React.createElement("input", { type: "text", placeholder: "Phone / WhatsApp", value: form.phone, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, phone: e.target.value }), className: "rounded-lg border border-slate-300 px-3 py-2 text-sm" }),
        React.createElement("input", { type: "text", placeholder: "GSTIN (Optional)", value: form.gstin, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, gstin: e.target.value }), className: "rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono" }),
        React.createElement("div", { className: "flex gap-2" },
          React.createElement("input", { type: "text", placeholder: "City / Address", value: form.address, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, address: e.target.value }), className: "flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm" }),
          React.createElement("button", { type: "submit", disabled: saving, className: "inline-flex items-center gap-1.5 bg-[#0D9488] hover:bg-[#0f766e] text-white text-xs font-semibold px-4 py-2 rounded-lg" }, React.createElement(Plus, { className: "w-4 h-4" }), "Add Client")
        )
      )
    ),
    React.createElement("div", { className: "bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4" },
      React.createElement("div", { className: "flex flex-col sm:flex-row sm:items-center justify-between gap-3" },
        React.createElement("h2", { className: "text-base font-semibold text-slate-800" }, "Onboarded Customers (" + filtered.length + ")"),
        React.createElement("div", { className: "relative w-full sm:w-64" },
          React.createElement(Search, { className: "w-4 h-4 text-slate-400 absolute left-3 top-2.5" }),
          React.createElement("input", { type: "text", placeholder: "Search client or GSTIN...", value: search, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setSearch(e.target.value), className: "w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg" })
        )
      ),
      React.createElement("table", { className: "w-full text-left text-sm" },
        React.createElement("thead", { className: "bg-slate-50 text-slate-600 border-b border-slate-200" },
          React.createElement("tr", null,
            React.createElement("th", { className: "py-2.5 px-3 font-medium" }, "Client ID"),
            React.createElement("th", { className: "py-2.5 px-3 font-medium" }, "Customer Organization"),
            React.createElement("th", { className: "py-2.5 px-3 font-medium" }, "Contact & Email"),
            React.createElement("th", { className: "py-2.5 px-3 font-medium" }, "GSTIN"),
            React.createElement("th", { className: "py-2.5 px-3 font-medium text-right" }, "Reports")
          )
        ),
        React.createElement("tbody", { className: "divide-y divide-slate-100" },
          loading ? React.createElement("tr", null, React.createElement("td", { colSpan: 5, className: "py-6 text-center text-slate-400" }, "Loading..."))
          : filtered.length === 0 ? React.createElement("tr", null, React.createElement("td", { colSpan: 5, className: "py-6 text-center text-slate-400" }, "No customers registered yet."))
          : filtered.map((c) => {
              const total = (reportCounts[c.id] || 0) + (reportCounts[c.company_name] || 0);
              return React.createElement("tr", { key: c.id, className: "hover:bg-slate-50/70" },
                React.createElement("td", { className: "py-2.5 px-3 font-mono text-xs text-slate-600" }, c.client_code),
                React.createElement("td", { className: "py-2.5 px-3 font-medium text-slate-900 flex items-center gap-2" }, React.createElement(Building, { className: "w-4 h-4 text-[#0D9488]" }), React.createElement("div", null, React.createElement("div", null, c.company_name), c.address && React.createElement("div", { className: "text-xs text-slate-400" }, c.address))),
                React.createElement("td", { className: "py-2.5 px-3 text-xs text-slate-600" }, React.createElement("div", null, c.contact_person || "—"), React.createElement("div", { className: "text-slate-400" }, c.email || "")),
                React.createElement("td", { className: "py-2.5 px-3 font-mono text-xs text-slate-600" }, c.gstin || "—"),
                React.createElement("td", { className: "py-2.5 px-3 text-right" }, React.createElement("span", { className: "px-2.5 py-0.5 rounded-full text-xs font-semibold bg-teal-50 text-[#0D9488] border border-teal-200" }, total + " Reports"))
              );
            })
        )
      )
    )
  );
}