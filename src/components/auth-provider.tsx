"use client";

import { createContext, useContext, useEffect, useState, useCallback } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Role, ComplianceMode, Organization, UserProfile, AuthSession } from "@/types/database";
import { useRouter, usePathname } from "next/navigation";
import { useInactivity } from "@/hooks/use-inactivity";

interface AuthContextType {
  session: AuthSession | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signUp: (
    email: string,
    password: string,
    fullName: string,
    labName: string,
    complianceMode: ComplianceMode
  ) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  updateComplianceMode: (mode: ComplianceMode) => Promise<{ error: string | null }>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  const pathname = usePathname();
  const supabase = createClient();

  const loadSessionData = useCallback(
    async (user: { id: string; email?: string | null }) => {
      const { data: profile } = await supabase
        .from("user_profiles")
        .select("*, organizations(*)")
        .eq("id", user.id)
        .single();

      if (profile) {
        setSession({
          user: { id: user.id, email: user.email ?? null },
          organization: profile.organizations as Organization | null,
          profile: profile as UserProfile,
        });
      } else {
        setSession({
          user: { id: user.id, email: user.email ?? null },
          organization: null,
          profile: null,
        });
      }
    },
    [supabase]
  );

  useEffect(() => {
    let mounted = true;

    const init = async () => {
      const { data } = await supabase.auth.getSession();
      if (data.session?.user) {
        await loadSessionData(data.session.user);
      }
      if (mounted) setLoading(false);
    };

    init();

    const { data: authListener } = supabase.auth.onAuthStateChange(
      async (event, authSession) => {
        if (event === "SIGNED_OUT") {
          if (typeof window !== "undefined") sessionStorage.removeItem("compulsance_tab_auth");
          setSession(null);
          router.push("/login");
          return;
        }
        if (authSession?.user) {
          await loadSessionData(authSession.user);
        } else {
          setSession(null);
        }
      }
    );

    return () => {
      mounted = false;
      authListener.subscription.unsubscribe();
    };
  }, [supabase, router, loadSessionData]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      if (typeof window !== "undefined") sessionStorage.setItem("compulsance_tab_auth", "1");
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (error) {
        if (typeof window !== "undefined") sessionStorage.removeItem("compulsance_tab_auth");
        return { error: error.message };
      }
      return { error: null };
    },
    [supabase]
  );

  const signUp = useCallback(
    async (
      email: string,
      password: string,
      fullName: string,
      labName: string,
      complianceMode: ComplianceMode
    ) => {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
      });

      if (error) return { error: error.message };
      if (!data.user) return { error: "Failed to create user" };
      if (typeof window !== "undefined") sessionStorage.setItem("compulsance_tab_auth", "1");

      const { error: orgError } = await supabase.from("organizations").insert({
        name: labName,
        compliance_mode: complianceMode,
        ulr_format: "16-char",
      });

      if (orgError) return { error: orgError.message };

      const { data: org } = await supabase
        .from("organizations")
        .select("*")
        .eq("name", labName)
        .order("created_at", { ascending: false })
        .limit(1)
        .single();

      if (!org) return { error: "Failed to fetch organization" };

      const { error: profileError } = await supabase.from("user_profiles").insert({
        id: data.user.id,
        organization_id: org.id,
        full_name: fullName,
        role: "ADMIN",
        email: data.user.email ?? "",
      });

      if (profileError) return { error: profileError.message };

      return { error: null };
    },
    [supabase]
  );

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setSession(null);
    router.push("/login");
  }, [supabase, router]);

  const updateComplianceMode = useCallback(
    async (mode: ComplianceMode) => {
      if (!session?.organization?.id) {
        return { error: "No organization found" };
      }

      const { error } = await supabase
        .from("organizations")
        .update({ compliance_mode: mode })
        .eq("id", session.organization.id);

      if (error) return { error: error.message };

      setSession((prev) =>
        prev
          ? {
              ...prev,
              organization: prev.organization
                ? { ...prev.organization, compliance_mode: mode }
                : null,
            }
          : null
      );

      return { error: null };
    },
    [supabase, session]
  );

  useInactivity(
    () => {
      signOut();
      router.push("/login?reason=timeout");
    },
    15,
    !!session
  );

  const isPublicRoute = pathname?.startsWith("/verify");

  if (loading && !isPublicRoute) {
    return null;
  }

  return (
    <AuthContext.Provider
      value={{
        session,
        loading,
        signIn,
        signUp,
        signOut,
        updateComplianceMode,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}