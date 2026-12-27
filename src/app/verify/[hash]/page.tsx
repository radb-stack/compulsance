"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { createBrowserClient } from "@supabase/ssr";
import { ShieldCheck, ShieldX, Building2 } from "lucide-react";

export default function PublicVerifyPage() {
  const params = useParams();
  const hash = params?.hash as string;

  const supabase = createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );

  const [report, setReport] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function verify() {
      if (!hash) return;
      const { data } = await supabase
        .from("samples")
        .select(
          "ulr_number, blind_sample_code, client_name, sample_description, is_accredited_report, status, report_hash, approved_at, organizations(name, nabl_cert_no, fssai_license_no), test_results(observed_value, retest_value, spec_masters(parameter_name, unit, test_method))"
        )
        .eq("report_hash", hash)
        .eq("status", "LOCKED")
        .single();

      setReport(data);
      setLoading(false);
    }
    verify();
  }, [hash]);

  return (
    <div className="min-h-screen bg-slate-50 py-12 px-4">
      <div className="max-w-2xl mx-auto bg-white rounded-2xl border border-slate-200 shadow-sm p-8 space-y-6">
        <div className="flex items-center gap-2 text-[#0D9488] font-bold text-lg border-b border-slate-100 pb-4">
          <Building2 className="w-6 h-6" /> Compulsance Statutory Verification Registry
        </div>

        {loading ? (
          <div className="text-center py-8 text-slate-500">Verifying cryptographic signature...</div>
        ) : !report ? (
          <div className="p-6 rounded-xl bg-red-50 border border-red-200 text-red-800 flex items-start gap-3">
            <ShieldX className="w-6 h-6 text-red-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-base">INVALID OR UNVERIFIED CERTIFICATE</div>
              <p className="text-xs mt-1">
                No locked laboratory certificate matches this SHA-256 signature. This document may be altered or revoked.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-center gap-3">
              <ShieldCheck className="w-8 h-8 text-emerald-600 shrink-0" />
              <div>
                <div className="font-bold text-base">AUTHENTIC &amp; TAMPER-FREE CERTIFICATE</div>
                <div className="text-xs text-emerald-700">
                  Issued by {report.organizations?.name} (NABL: {report.organizations?.nabl_cert_no || "N/A"})
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs bg-slate-50 p-4 rounded-lg border border-slate-200">
              <div>
                <span className="text-slate-500">ULR Number:</span>
                <div className="font-mono font-bold text-[#0D9488]">{report.ulr_number || "Non-Accredited"}</div>
              </div>
              <div>
                <span className="text-slate-500">Client Name:</span>
                <div className="font-semibold text-slate-900">{report.client_name}</div>
              </div>
              <div>
                <span className="text-slate-500">Sample Matrix:</span>
                <div className="text-slate-800">{report.sample_description}</div>
              </div>
              <div>
                <span className="text-slate-500">Digitally Signed On:</span>
                <div className="text-slate-800">{new Date(report.approved_at).toLocaleString()}</div>
              </div>
            </div>

            <table className="w-full text-left text-xs border border-slate-200">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="py-2 px-3">Parameter</th>
                  <th className="py-2 px-3">Method</th>
                  <th className="py-2 px-3">Verified Result</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.test_results?.map((tr: any, i: number) => (
                  <tr key={i}>
                    <td className="py-2 px-3 font-medium">{tr.spec_masters?.parameter_name}</td>
                    <td className="py-2 px-3 text-slate-500">{tr.spec_masters?.test_method}</td>
                    <td className="py-2 px-3 font-bold">
                      {tr.retest_value ?? tr.observed_value} {tr.spec_masters?.unit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="text-[11px] font-mono text-slate-400 break-all">
              SHA-256 Digest: {report.report_hash}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}