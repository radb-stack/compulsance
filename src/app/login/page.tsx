"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Mail,
  Lock,
  Building2,
  User,
  ShieldCheck,
  FlaskConical,
  ArrowRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { useAuth } from "@/components/auth-provider";
import { useInactivity } from "@/hooks/use-inactivity";
import { toast } from "sonner";

const signInSchema = z.object({
  email: z.string().email("Invalid email address"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

const registerSchema = z.object({
  email: z.string().email("Invalid email address"),
  password: z.string().min(6, "Password must be at least 6 characters"),
  fullName: z.string().min(2, "Full name is required"),
  labName: z.string().min(2, "Lab name is required"),
  complianceMode: z.enum(["NABL_FSSAI", "PHARMA_CDSCO"]),
});

type SignInForm = z.infer<typeof signInSchema>;
type RegisterForm = z.infer<typeof registerSchema>;

export default function LoginPage() {
  const router = useRouter();
  const { signIn, signUp } = useAuth();
  const [activeTab, setActiveTab] = useState<"signin" | "register">("signin");
  const [loading, setLoading] = useState(false);

  const signInForm = useForm<SignInForm>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: "", password: "" },
  });

  const registerForm = useForm<RegisterForm>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      email: "",
      password: "",
      fullName: "",
      labName: "",
      complianceMode: "NABL_FSSAI",
    },
  });

  const handleSignIn = async (values: SignInForm) => {
    setLoading(true);
    const { error } = await signIn(values.email, values.password);
    setLoading(false);
    if (error) {
      toast.error(error);
      return;
    }
    router.push("/dashboard");
  };

  const handleRegister = async (values: RegisterForm) => {
    setLoading(true);
    const { error } = await signUp(
      values.email,
      values.password,
      values.fullName,
      values.labName,
      values.complianceMode
    );
    setLoading(false);
    if (error) {
      toast.error(error);
      return;
    }
    toast.success("Lab registered successfully. Please sign in.");
    setActiveTab("signin");
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f8fafc] px-4">
      <Card className="w-full max-w-md shadow-xl border border-[#e2e8f0]">
        <CardHeader className="flex flex-col items-center space-y-2 pb-6">
          <div className="flex items-center justify-center w-12 h-12 rounded-full bg-[#0D9488]/10 text-[#0D9488]">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <CardTitle className="text-2xl font-semibold text-[#0f172a]">Compulsance</CardTitle>
          <CardDescription className="text-[#64748b] text-sm">
            Laboratory Compliance &amp; LIMS
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-6">
          <Tabs
            value={activeTab}
            onValueChange={(value) => setActiveTab(value as "signin" | "register")}
            className="w-full"
          >
            <TabsList className="grid w-full grid-cols-2 border-b border-[#e2e8f0]">
              <TabsTrigger
                className={cn(
                  "px-4 py-3 text-sm font-medium transition-colors",
                  activeTab === "signin"
                    ? "text-[#0D9488] border-b-2 border-[#0D9488] bg-[#0D9488]/5"
                    : "text-[#64748b] hover:text-[#0f172a]"
                )}
                value="signin"
              >
                <User className="w-4 h-4 mr-2" /> Sign In
              </TabsTrigger>
              <TabsTrigger
                className={cn(
                  "px-4 py-3 text-sm font-medium transition-colors",
                  activeTab === "register"
                    ? "text-[#0D9488] border-b-2 border-[#0D9488] bg-[#0D9488]/5"
                    : "text-[#64748b] hover:text-[#0f172a]"
                )}
                value="register"
              >
                <Building2 className="w-4 h-4 mr-2" /> Register New Lab
              </TabsTrigger>
            </TabsList>

            <TabsContent value="signin" className="space-y-4">
              <form onSubmit={signInForm.handleSubmit(handleSignIn)} className="space-y-4">
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-[#0f172a]">Email</Label>
                  <Input
                    {...signInForm.register("email")}
                    type="email"
                    placeholder="name@lab.com"
                    className="input input-bordered"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-[#0f172a]">Password</Label>
                  <Input
                    {...signInForm.register("password")}
                    type="password"
                    placeholder="••••••••"
                    className="input input-bordered"
                  />
                </div>
                <Button
                  type="submit"
                  className="w-full bg-[#0D9488] text-white hover:bg-[#0f766e] disabled:opacity-50"
                  disabled={loading}
                >
                  {loading ? "Signing in..." : "Sign In"}
                </Button>
              </form>
            </TabsContent>

            <TabsContent value="register" className="space-y-4">
              <form onSubmit={registerForm.handleSubmit(handleRegister)} className="space-y-4">
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-[#0f172a]">Full Name</Label>
                  <Input
                    {...registerForm.register("fullName")}
                    placeholder="Dr. Sarah Johnson"
                    className="input input-bordered"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-[#0f172a]">Email</Label>
                  <Input
                    {...registerForm.register("email")}
                    type="email"
                    placeholder="name@lab.com"
                    className="input input-bordered"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-[#0f172a]">Password</Label>
                  <Input
                    {...registerForm.register("password")}
                    type="password"
                    placeholder="••••••••"
                    className="input input-bordered"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-[#0f172a]">Lab / Organization Name</Label>
                  <Input
                    {...registerForm.register("labName")}
                    placeholder="ABC Testing Laboratory"
                    className="input input-bordered"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-[#0f172a]">Compliance Mode</Label>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      variant="outline"
                      className={cn(
                        "w-full text-sm",
                        registerForm.formState.values.complianceMode === "NABL_FSSAI"
                          ? "bg-[#0D9488] text-white border-[#0D9488]"
                          : "text-[#64748b] border-[#e2e8f0] hover:text-[#0f172a]"
                      )}
                      onClick={() =>
                        registerForm.setValue("complianceMode", "NABL_FSSAI")
                      }
                    >
                      <ShieldCheck className="w-3 h-3 mr-1" /> NABL / FSSAI
                    </Button>
                    <Button
                      variant="outline"
                      className={cn(
                        "w-full text-sm",
                        registerForm.formState.values.complianceMode === "PHARMA_CDSCO"
                          ? "bg-[#0D9488] text-white border-[#0D9488]"
                          : "text-[#64748b] border-[#e2e8f0] hover:text-[#0f172a]"
                      )}
                      onClick={() =>
                        registerForm.setValue("complianceMode", "PHARMA_CDSCO")
                      }
                    >
                      <FlaskConical className="w-3 h-3 mr-1" /> Pharma CDSCO
                    </Button>
                  </div>
                </div>
                <Button
                  type="submit"
                  className="w-full bg-[#0D9488] text-white hover:bg-[#0f766e] disabled:opacity-50"
                  disabled={loading}
                >
                  {loading ? "Creating Lab..." : "Register Lab"}
                </Button>
              </form>
            </TabsContent>
          </Tabs>
        </CardContent>

        <CardFooter className="flex flex-col gap-2 border-t border-[#e2e8f0] pt-6">
          <Separator orientation="horizontal" className="w-full" />
          <p className="text-xs text-[#64748b] text-center">
            By registering, you agree to our Terms of Service and Privacy Policy.
          </p>
        </CardFooter>
      </Card>
    </div>
  );
}

function cn(...classes: (string | boolean | undefined | null)[]): string {
  return classes.filter(Boolean).join(" ");
}