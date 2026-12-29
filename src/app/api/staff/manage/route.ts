import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { action, target_user_id, organization_id, emp_id, full_name, email, new_password } = body;

    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!serviceKey) {
      return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY is missing in environment variables." }, { status: 500 });
    }

    const adminClient = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    if (action === "DELETE") {
      const { data: admins } = await adminClient
        .from("user_profiles")
        .select("id")
        .eq("organization_id", organization_id)
        .eq("role", "ADMIN")
        .eq("is_active", true);

      const isTargetAdmin = (admins || []).some((a) => a.id === target_user_id);
      if (isTargetAdmin && (admins || []).length <= 1) {
        return NextResponse.json({ error: "Cannot offboard the last remaining Admin. Assign another Admin first." }, { status: 400 });
      }

      await adminClient.from("user_profiles").delete().eq("id", target_user_id);
      const { error: delAuthErr } = await adminClient.auth.admin.deleteUser(target_user_id);
      if (delAuthErr) {
        return NextResponse.json({ error: delAuthErr.message }, { status: 400 });
      }
      return NextResponse.json({ success: true });
    }

    if (action === "UPDATE") {
      const authUpdates: { email?: string; email_confirm?: boolean; password?: string; user_metadata?: { full_name: string } } = {};
      if (email) {
        authUpdates.email = email.trim().toLowerCase();
        authUpdates.email_confirm = true;
      }
      if (new_password && new_password.trim().length >= 6) {
        authUpdates.password = new_password.trim();
      }
      if (full_name) {
        authUpdates.user_metadata = { full_name: full_name.trim() };
      }

      if (Object.keys(authUpdates).length > 0) {
        const { error: authErr } = await adminClient.auth.admin.updateUserById(target_user_id, authUpdates);
        if (authErr) return NextResponse.json({ error: authErr.message }, { status: 400 });
      }

      const profileUpdates: Record<string, unknown> = {
        emp_id: emp_id ? emp_id.trim().toUpperCase() : null,
        full_name: full_name.trim(),
        email: email.trim().toLowerCase(),
      };
      if (new_password && new_password.trim().length >= 6) {
        profileUpdates.password_updated_at = new Date().toISOString();
        profileUpdates.must_change_password = true;
      }

      const { error: profErr } = await adminClient.from("user_profiles").update(profileUpdates).eq("id", target_user_id);
      if (profErr) return NextResponse.json({ error: profErr.message }, { status: 400 });

      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Server error" }, { status: 500 });
  }
}
