"use client";

import { useAuth } from "@/components/auth-provider";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  Package,
  ShieldCheck,
  Barcode,
  Archive,
  FlaskConical,
  FileText,
  Building2,
  Lock,
} from "lucide-react";

const statCards = [
  {
    title: "Total Samples",
    value: "0",
    change: "0%",
    icon: Package,
    color: "text-blue-600 bg-blue-50",
  },
  {
    title: "Pending Review",
    value: "0",
    change: "0%",
    icon: ShieldCheck,
    color: "text-purple-600 bg-purple-50",
  },
  {
    title: "OOS Alerts",
    value: "0",
    change: "0%",
    icon: Lock,
    color: "text-red-600 bg-red-50",
  },
  {
    title: "COAs Issued",
    value: "0",
    change: "0%",
    icon: Barcode,
    color: "text-green-600 bg-green-50",
  },
];

const comingSoonItems = [
  { name: "Org & Regulatory Profile", href: "/dashboard/org-profile", icon: Building2 },
  { name: "Spec & Method Master", href: "/dashboard/specs", icon: FileText },
  { name: "Sample Inwarding & ULR", href: "/dashboard/samples", icon: Package },
  { name: "Blind Testing Bench", href: "/dashboard/bench", icon: FlaskConical },
  { name: "TM Review & E-Sign", href: "/dashboard/review", icon: ShieldCheck },
  { name: "Statutory Portal & COA", href: "/dashboard/portal", icon: Barcode },
  { name: "Archival & Audit Vault", href: "/dashboard/vault", icon: Archive },
];

export default function DashboardPage() {
  const { session } = useAuth();

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[#0f172a]">Dashboard</h1>
          <p className="text-[#64748b] text-sm">
            Welcome back, {session?.profile?.full_name}. Here is your lab compliance overview.
          </p>
        </div>
        <div className="flex gap-2">
          <Badge variant="outline" className="px-3 py-1.5 text-sm">
            {session?.organization?.compliance_mode === "NABL_FSSAI"
              ? "NABL / FSSAI Mode"
              : "Pharma CDSCO Schedule M Mode"}
          </Badge>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {statCards.map((stat) => {
          const StatIcon = stat.icon;
          return (
            <Card key={stat.title} className="border-[#e2e8f0]">
              <CardHeader className="flex flex-row items-center justify-between p-4">
                <div>
                  <CardTitle className="text-sm font-medium text-[#64748b]">
                    {stat.title}
                  </CardTitle>
                  <p className="text-xs text-[#94a3b8]">No change from last period</p>
                </div>
                <div className={cn("w-8 h-8 rounded-lg flex items-center justify-center", stat.color)}>
                  <StatIcon className="w-5 h-5" />
                </div>
              </CardHeader>
              <CardContent className="p-4">
                <div className="text-2xl font-bold text-[#0f172a]">{stat.value}</div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        {comingSoonItems.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.name} className="border-[#e2e8f0] hover:border-[#0D9488]/50 transition-colors cursor-default">
              <CardHeader className="p-4">
                <div className="w-10 h-10 rounded-lg bg-[#0D9488]/10 flex items-center justify-center text-[#0D9488] mb-3">
                  <Icon className="w-5 h-5" />
                </div>
                <CardTitle className="text-sm font-medium text-[#0f172a]">
                  {item.name}
                </CardTitle>
                <p className="text-xs text-[#64748b] mt-1">Coming Soon</p>
              </CardHeader>
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-xs text-[#94a3b8]">
                  <span>Step {comingSoonItems.indexOf(item) + 2}</span>
                  <span>Phase 2</span>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
