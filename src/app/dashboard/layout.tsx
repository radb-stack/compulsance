"use client";

import React from "react";

import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import {
  LogOut,
  Menu,
  Building2,
  Users,
  FileText,
  Package,
  FlaskConical,
  ShieldCheck,
  Barcode,
  Archive,
  ChevronRight,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

const navItems = [
  { key: "org-profile", name: "Org & Regulatory Profile", href: "/dashboard/org-profile", icon: Building2 },
  { key: "clients", name: "Customer & Client Master", href: "/dashboard/clients", icon: Users },
  { key: "specs", name: "Spec & Method Master", href: "/dashboard/specs", icon: FileText },
  { key: "samples", name: "Sample Inwarding & ULR", href: "/dashboard/samples", icon: Package },
  { key: "bench", name: "Blind Testing Bench", href: "/dashboard/bench", icon: FlaskConical },
  { key: "review", name: "TM Review & E-Sign", href: "/dashboard/review", icon: ShieldCheck },
  { key: "portal", name: "Statutory Portal & COA", href: "/dashboard/portal", icon: Barcode },
  { key: "vault", name: "Archival & Audit Vault", href: "/dashboard/vault", icon: Archive },
];

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { session, signOut, updateComplianceMode } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mustResetPw, setMustResetPw] = useState(false);
  const [resetReason, setResetReason] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [newPin, setNewPin] = useState("");
  const [resetErr, setResetErr] = useState("");
  const [resetSaving, setResetSaving] = useState(false);

  
  useEffect(() => {
    if (!session) {
      router.push("/login");
      return;
    }
    if (typeof window !== "undefined" && !sessionStorage.getItem("compulsance_tab_auth")) {
      signOut().then(() => router.push("/login"));
      return;
    }
    const prof = session.profile as unknown as { id?: string; must_change_password?: boolean | null; password_updated_at?: string | null } | null;
    if (prof) {
      const over90 = prof.password_updated_at && (Date.now() - new Date(prof.password_updated_at).getTime()) / 86400000 >= 90;
      if (prof.must_change_password) {
        setResetReason("First-Time Login Security Policy: Please replace your temporary default password before accessing the lab.");
        setMustResetPw(true);
      } else if (over90) {
        setResetReason("90-Day Password Rotation Policy: Your login password has expired after 3 months. Set a new password to continue.");
        setMustResetPw(true);
      }
    }
  }, [session, router, signOut]);

  const handleMandatoryPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetErr("");
    if (newPw.length < 6) return setResetErr("New password must be at least 6 characters.");
    if (newPw !== confirmPw) return setResetErr("Passwords do not match.");
    if (newPin && !/^\d{4,6}$/.test(newPin)) return setResetErr("E-Sign PIN must be 4 to 6 numeric digits.");
    setResetSaving(true);
    const sb = createClient();
    const { error } = await sb.auth.updateUser({ password: newPw });
    if (error) {
      setResetSaving(false);
      return setResetErr(error.message);
    }
    const uid = session?.profile?.id;
    if (uid) {
      const updates: Record<string, unknown> = {
        must_change_password: false,
        password_updated_at: new Date().toISOString(),
      };
      if (newPin) {
        updates.esign_pin_hash = newPin;
        updates.pin_updated_at = new Date().toISOString();
      }
      await sb.from("user_profiles").update(updates).eq("id", uid);
    }
    setResetSaving(false);
    setMustResetPw(false);
  };


  if (!session) {
    return null;
  }

  const complianceLabel =
    session.organization?.compliance_mode === "NABL_FSSAI"
      ? "NABL / FSSAI Mode"
      : "Pharma CDSCO Schedule M Mode";

  const complianceColor =
    session.organization?.compliance_mode === "NABL_FSSAI"
      ? "bg-[#0D9488]/10 text-[#0D9488] border-[#0D9488]/20"
      : "bg-[#1e3a8a]/10 text-[#1e3a8a] border-[#1e3a8a]/20";

  const roleColors: Record<string, string> = {
    ADMIN: "bg-[#0D9488]/10 text-[#0D9488] border-[#0D9488]/20",
    TECHNICAL_MANAGER: "bg-[#1e3a8a]/10 text-[#1e3a8a] border-[#1e3a8a]/20",
    ANALYST: "bg-[#7c3aed]/10 text-[#7c3aed] border-[#7c3aed]/20",
    QA_HEAD: "bg-[#b45309]/10 text-[#b45309] border-[#b45309]/20",
  };

  return (
    <div className="flex h-screen bg-[#f8fafc] print:h-auto print:block">
      {mustResetPw && React.createElement("div", { className: "fixed inset-0 z-50 bg-slate-900/80 backdrop-blur-sm flex items-center justify-center p-4" },
        React.createElement("form", { onSubmit: handleMandatoryPasswordReset, className: "bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4" },
          React.createElement("div", { className: "flex items-center gap-2 text-slate-900 font-bold text-lg" },
            React.createElement(ShieldCheck, { className: "w-6 h-6 text-[#0D9488]" }),
            "Mandatory Password Update"
          ),
          React.createElement("p", { className: "text-xs text-slate-600 leading-relaxed" }, resetReason),
          resetErr && React.createElement("div", { className: "p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs" }, resetErr),
          React.createElement("div", { className: "space-y-3" },
            React.createElement("div", null,
              React.createElement("label", { className: "block text-xs font-medium text-slate-700 mb-1" }, "New Permanent Password *"),
              React.createElement("input", { type: "password", required: true, minLength: 6, placeholder: "Min 6 characters", value: newPw, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setNewPw(e.target.value), className: "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" })
            ),
            React.createElement("div", null,
              React.createElement("label", { className: "block text-xs font-medium text-slate-700 mb-1" }, "Confirm New Password *"),
              React.createElement("input", { type: "password", required: true, minLength: 6, placeholder: "Re-enter new password", value: confirmPw, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setConfirmPw(e.target.value), className: "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" })
            ),
            React.createElement("div", null,
              React.createElement("label", { className: "block text-xs font-medium text-slate-700 mb-1" }, "Set / Update 4–6 Digit E-Sign PIN (Optional)"),
              React.createElement("input", { type: "password", maxLength: 6, placeholder: "e.g. 4829", value: newPin, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setNewPin(e.target.value), className: "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono" })
            )
          ),
          React.createElement("button", { type: "submit", disabled: resetSaving, className: "w-full bg-[#0D9488] hover:bg-[#0f766e] text-white text-sm font-semibold py-2.5 rounded-lg" }, resetSaving ? "Updating..." : "Save & Enter Workspace")
        )
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-20 w-64 bg-white border-r border-[#e2e8f0] transition-all duration-300 print:hidden",
          !sidebarOpen && "translate-x-[-100%]"
        )}
      >
        <div className="flex h-16 items-center justify-between px-6 border-b border-[#e2e8f0]">
          <Link href="/dashboard" className="flex items-center gap-2">
            <div className="w-8 h-8 rounded bg-[#0D9488] flex items-center justify-center text-white">
              <Building2 className="w-5 h-5" />
            </div>
            <span className="font-semibold text-[#0f172a] tracking-tight">Compulsance</span>
          </Link>
          <button
            onClick={() => setSidebarOpen(false)}
            className="md:hidden p-2 text-[#64748b] hover:text-[#0f172a]"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>

        <nav className="mt-6 px-3 space-y-1">
          {navItems.filter((item) => {
    const allowed = (session.profile as { allowed_modules?: string[] } | undefined)?.allowed_modules;
    if (!allowed || allowed.length === 0 || session.profile?.role === "ADMIN") return true;
    return allowed.includes(item.key);
  }).map((item) => {
            const Icon = item.icon;
            const isActive = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors",
                  isActive
                    ? "bg-[#0D9488]/10 text-[#0D9488]"
                    : "text-[#64748b] hover:bg-[#f1f5f9] hover:text-[#0f172a]"
                )}
              >
                <Icon className="w-4 h-4" />
                {item.name}
                <span className="ml-auto text-[10px] text-[#94a3b8]">
                  <ChevronRight className="w-3 h-3" />
                </span>
              </Link>
            );
          })}
        </nav>

        <div className="absolute bottom-0 left-0 right-0 p-4 border-t border-[#e2e8f0]">
          <p className="text-xs text-[#64748b] text-center">
            Steps 2–8 Active Build
          </p>
        </div>
      </aside>

      {/* Mobile overlay */}
      {!sidebarOpen && (
        <div
          className="fixed inset-0 z-10 bg-black/50 md:hidden"
          onClick={() => setSidebarOpen(true)}
        />
      )}

      {/* Main content */}
      <div className="flex-1 flex flex-col overflow-hidden md:pl-64 print:pl-0">
        {/* Header */}
        <header className="print:hidden flex h-16 items-center justify-between px-6 border-b border-[#e2e8f0] bg-white">
          <div className="flex items-center gap-4">
            <button
              onClick={() => setSidebarOpen((prev) => !prev)}
              className="p-2 md:hidden text-[#64748b] hover:text-[#0f172a]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="hidden md:flex flex-col">
              <span className="text-sm font-semibold text-[#0f172a]">
                {session.organization?.name || "My Laboratory"}
              </span>
              <div className="flex items-center gap-2 mt-1">
                <Badge
                  className={cn(
                    "px-2.5 py-0.5 rounded text-xs font-medium border",
                    complianceColor
                  )}
                >
                  {complianceLabel}
                </Badge>
                <button
                  onClick={() => {
                    const newMode =
                      session.organization?.compliance_mode === "NABL_FSSAI"
                        ? "PHARMA_CDSCO"
                        : "NABL_FSSAI";
                    updateComplianceMode(newMode);
                  }}
                  className="text-xs text-[#0D9488] hover:underline ml-1"
                >
                  Change
                </button>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="hidden md:flex flex-col items-end gap-1">
              <span className="text-sm font-medium text-[#0f172a]">
                {session.profile?.full_name || "User"}
              </span>
              <Badge
                className={cn(
                  "px-2 py-0.5 rounded text-xs font-medium border",
                  roleColors[session.profile?.role || "ADMIN"]
                )}
              >
                {session.profile?.role || "ADMIN"}
              </Badge>
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="flex items-center gap-2 text-[#64748b] hover:text-[#0f172a]">
                  <LogOut className="w-4 h-4" />
                  <span className="hidden md:inline">Logout</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => signOut()}>
                  Sign Out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {/* Page content */}
        <main className="flex-1 overflow-y-auto print:overflow-visible print:h-auto p-6">
          {children}
        </main>
      </div>
    </div>
  );
}