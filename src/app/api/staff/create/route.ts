import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { organization_id, emp_id, full_name, email, default_password, role, allowed_modules, allowed_client_ids, esign_pin } = body;

    if (!organization_id || !email || !default_password || !full_name) {
      return NextResponse.json({ error: "Missing required staff fields" }, { status: 400 });
    }

    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!serviceKey) {
      return NextResponse.json(
        { error: "SUPABASE_SERVICE_ROLE_KEY is missing in environment variables." },
        { status: 500 }
      );
    }

    const adminClient = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: authData, error: authErr } = await adminClient.auth.admin.createUser({
      email: email.trim().toLowerCase(),
      password: default_password,
      email_confirm: true,
      user_metadata: { full_name: full_name.trim() },
    });

    if (authErr || !authData.user) {
      return NextResponse.json({ error: authErr?.message || "Failed to create auth user" }, { status: 400 });
    }

    const { error: profileErr } = await adminClient.from("user_profiles").upsert({
      id: authData.user.id,
      organization_id,
      emp_id: emp_id ? emp_id.trim().toUpperCase() : null,
      full_name: full_name.trim(),
      email: email.trim().toLowerCase(),
      role: role || "ANALYST",
      allowed_modules: allowed_modules || ["samples", "bench"],
      allowed_client_ids: Array.isArray(allowed_client_ids) ? allowed_client_ids : [],
      esign_pin_hash: esign_pin || null,
      password_updated_at: new Date().toISOString(),
      pin_updated_at: esign_pin ? new Date().toISOString() : null,
      must_change_password: true,
      is_active: true,
    });

    if (profileErr) {
      return NextResponse.json({ error: profileErr.message }, { status: 400 });
    }

    return NextResponse.json({ success: true, user_id: authData.user.id });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Unexpected server error" },
      { status: 500 }
    );
  }
}
