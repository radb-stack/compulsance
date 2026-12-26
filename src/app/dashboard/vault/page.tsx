"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Archive, Clock } from "lucide-react";

export default function VaultPage() {
  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[#0f172a]">Archival & Audit Vault</h1>
          <p className="text-[#64748b] text-sm">
            Immutable ALCOA++ audit trail with 5-year retention lock.
          </p>
        </div>
      </div>

      <Card className="border-[#e2e8f0]">
        <CardHeader className="flex flex-row items-center justify-between p-4">
          <CardTitle className="text-sm font-medium text-[#64748b]">Coming Soon</CardTitle>
          <div className="flex items-center gap-2 text-xs text-[#94a3b8]">
            <Clock className="w-3 h-3" /> Step 8 of 8
          </div>
        </CardHeader>
        <CardContent className="p-8 text-center">
          <div className="w-12 h-12 rounded-full bg-[#0D9488]/10 flex items-center justify-center text-[#0D9488] mx-auto mb-4">
            <Archive className="w-6 h-6" />
          </div>
          <h3 className="font-medium text-[#0f172a] mb-2">Archival & Audit Vault</h3>
          <p className="text-[#64748b] text-sm mb-6">
            Immutable audit trail recording who, when, old value, new value, and mandatory reason for edit.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}