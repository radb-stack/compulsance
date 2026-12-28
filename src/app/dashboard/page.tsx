"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/components/auth-provider";
import { createBrowserClient } from "@supabase/ssr";
import {
  Building2,
  FileText,
  Package,
  FlaskConical,
  ShieldCheck,
  Barcode,
  Archive,
  AlertTriangle,
  ArrowUpRight,
  Lock,
} from "lucide-react";

export default function DashboardHomePage() {
  const { session } = useAuth();
  const supabase = createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );

  const orgId = session?.profile?.organization_id || session?.organization?.id;

  const [metrics, setMetrics] = useState({
    totalSamples: 0,
    pendingReview: 0,
    oosAlerts: 0,
    lockedReports: 0,
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadMetrics() {
      if (!orgId) return;
      setLoading(true);

      const [
        { count: totalCount },
        { count: reviewCount },
        { count: oosCount },
        { count: lockedCount },
      ] = await Promise.all([
        supabase
          .from("samples")
          .select("id", { count: "exact", head: true })
          .eq("organization_id", orgId),
        supabase
          .from("samples")
          .select("id", { count: "exact", head: true })
          .eq("organization_id", orgId)
          .eq("status", "UNDER_REVIEW"),
        supabase
          .from("test_results")
          .select("id", { count: "exact", head: true })
          .eq("organization_id", orgId)
          .eq("is_oos", true),
        supabase
          .from("samples")
          .select("id", { count: "exact", head: true })
          .eq("organization_id", orgId)
          .eq("status", "LOCKED"),
      ]);

      setMetrics({
        totalSamples: totalCount || 0,
        pendingReview: reviewCount || 0,
        oosAlerts: oosCount || 0,
        lockedReports: lockedCount || 0,
      });
      setLoading(false);
    }

    loadMetrics();
  }, [orgId]);

  const kpiCards = [
    {
      label: "Total Samples Inwarded",
      subtext: "Live laboratory register",
      value: loading ? "—" : metrics.totalSamples,
      icon: Package,
      accent: "text-[#0D9488] bg-teal-50 border-teal-100",
    },
    {
      label: "Pending TM Review",
      subtext: "Awaiting E-Sign lock",
      value: loading ? "—" : metrics.pendingReview,
      icon: ShieldCheck,
      accent: "text-blue-700 bg-blue-50 border-blue-100",
    },
    {
      label: "OOS / CAPA Events",
      subtext: "Out-of-spec triggers logged",
      value: loading ? "—" : metrics.oosAlerts,
      icon: AlertTriangle,
      accent: "text-amber-700 bg-amber-50 border-amber-100",
    },
    {
      label: "Locked & Verified COAs",
      subtext: "SHA-256 QR certificates",
      value: loading ? "—" : metrics.lockedReports,
      icon: Lock,
      accent: "text-emerald-700 bg-emerald-50 border-emerald-100",
    },
  ];
  const modules = [
    {
      title: "Org & Regulatory Profile",
      description: "Manage NABL certificate, ULR format, MFTL flag, and staff E-Sign PINs.",
      href: "/dashboard/org-profile",
      step: "Step 2",
      icon: Building2,
    },
    {
      title: "Spec & Method Master",
      description: "Configure IS / FSSAI / BIS limits, MU (±), NABL scope, and equipment.",
      href: "/dashboard/specs",
      step: "Step 3",
      icon: FileText,
    },
    {
      title: "Sample Inwarding & ULR",
      description: "Generate sequential ULRs and auto-split Accredited vs. Non-Accredited tests.",
      href: "/dashboard/samples",
      step: "Step 4",
      icon: Package,
    },
    {
      title: "Blind Testing Bench",
      description: "Client-masked analyst workbench with calibration and OOS/CAPA gates.",
      href: "/dashboard/bench",
      step: "Step 5",
      icon: FlaskConical,
    },
    {
      title: "TM Review & E-Sign",
      description: "Technical Manager verification with PIN re-auth and SHA-256 lock.",
      href: "/dashboard/review",
      step: "Step 6",
      icon: ShieldCheck,
    },
    {
      title: "Statutory Portal & COA",
      description: "Print Certificates of Analysis and verify public QR authenticity.",
      href: "/dashboard/portal",
      step: "Step 7",
      icon: Barcode,
    },
    {
      title: "Archival & Audit Vault",
      description: "Immutable ALCOA++ audit trail and 5-year statutory CSV export.",
      href: "/dashboard/vault",
      step: "Step 8",
      icon: Archive,
    },
  ];

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0f172a]">Dashboard</h1>
        <p className="text-sm text-[#64748b] mt-1">
          Welcome back, {session?.profile?.full_name || "Lab Admin"}. Live compliance &amp; LIMS overview for{" "}
          <span className="font-medium text-[#0f172a]">{session?.organization?.name || "your laboratory"}</span>.
        </p>
      </div>

      {/* Live KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpiCards.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="bg-white rounded-xl border border-[#e2e8f0] p-5 shadow-sm flex flex-col justify-between"
            >
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-sm font-medium text-[#0f172a]">{kpi.label}</div>
                  <div className="text-xs text-[#64748b] mt-0.5">{kpi.subtext}</div>
                </div>
                <div className={`w-9 h-9 rounded-lg border flex items-center justify-center ${kpi.accent}`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <div className="text-3xl font-bold text-[#0f172a] mt-4">{kpi.value}</div>
            </div>
          );
        })}
      </div>

      {/* Active Workflow Modules */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold text-[#64748b] uppercase tracking-wider">
          Active Regulatory Workflows
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {modules.map((mod) => {
            const Icon = mod.icon;
            return (
              <Link
                key={mod.href}
                href={mod.href}
                className="group bg-white rounded-xl border border-[#e2e8f0] hover:border-[#0D9488] p-5 shadow-sm transition flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <div className="w-10 h-10 rounded-lg bg-[#0D9488]/10 text-[#0D9488] flex items-center justify-center">
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      Active <ArrowUpRight className="w-3 h-3" />
                    </span>
                  </div>
                  <h3 className="font-semibold text-[#0f172a] group-hover:text-[#0D9488] transition">
                    {mod.title}
                  </h3>
                  <p className="text-xs text-[#64748b] mt-1.5 leading-relaxed">{mod.description}</p>
                </div>

                <div className="flex items-center justify-between text-[11px] text-[#94a3b8] border-t border-slate-100 pt-3 mt-4">
                  <span>{mod.step}</span>
                  <span className="text-[#0D9488] font-medium">Open Module →</span>
                </div>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}