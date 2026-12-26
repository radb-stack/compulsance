"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FileText, Clock } from "lucide-react";

export default function SpecsPage() {
  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[#0f172a]">Spec & Method Master</h1>
          <p className="text-[#64748b] text-sm">
            Manage test parameters, limits, MU, and Indian Standard references.
          </p>
        </div>
      </div>

      <Card className="border-[#e2e8f0]">
        <CardHeader className="flex flex-row items-center justify-between p-4">
          <CardTitle className="text-sm font-medium text-[#64748b]">Coming Soon</CardTitle>
          <div className="flex items-center gap-2 text-xs text-[#94a3b8]">
            <Clock className="w-3 h-3" /> Step 3 of 8
          </div>
        </CardHeader>
        <CardContent className="p-8 text-center">
          <div className="w-12 h-12 rounded-full bg-[#0D9488]/10 flex items-center justify-center text-[#0D9488] mx-auto mb-4">
            <FileText className="w-6 h-6" />
          </div>
          <h3 className="font-medium text-[#0f172a] mb-2">Spec & Method Master</h3>
          <p className="text-[#64748b] text-sm mb-6">
            Test parameters with Min/Max limits, Measurement Uncertainty (MU), Accredited vs. Non-Accredited flag, and Indian Standard references.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}