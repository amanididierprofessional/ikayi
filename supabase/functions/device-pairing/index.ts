import { createClient } from "https://esm.sh/@supabase/supabase-js@2.75.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function hashCode(code: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
  return Array.from(new Uint8Array(digest))
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("");
}

function randomCode(): string {
  const limit = Math.floor(0x1_0000_0000 / 100_000) * 100_000;
  const value = new Uint32Array(1);
  do {
    crypto.getRandomValues(value);
  } while (value[0] >= limit);
  return String(value[0] % 100_000).padStart(5, "0");
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return json({ error: "server_not_configured" }, 500);

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const payload = await request.json().catch(() => ({}));

  if (payload?.action === "create") {
    const bearer = request.headers.get("Authorization") || "";
    const token = bearer.replace(/^Bearer\s+/i, "");
    if (!token) return json({ error: "sign_in_required" }, 401);

    const userClient = createClient(url, anonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authData, error: authError } = await userClient.auth.getUser(token);
    if (authError || !authData.user) return json({ error: "sign_in_required" }, 401);
    if (!authData.user.email) return json({ error: "email_required_for_pairing" }, 400);

    const { data: entitlement, error: entitlementError } = await admin
      .from("cloud_backup_access")
      .select("status,expires_at")
      .eq("user_id", authData.user.id)
      .maybeSingle();
    if (
      entitlementError ||
      entitlement?.status !== "active" ||
      !entitlement.expires_at ||
      new Date(entitlement.expires_at).getTime() <= Date.now()
    ) {
      return json({ error: "premium_not_active" }, 403);
    }

    await admin.from("device_pairing_codes").delete().eq("user_id", authData.user.id);
    let code = "";
    let created = false;
    for (let attempt = 0; attempt < 5 && !created; attempt += 1) {
      code = randomCode();
      const { error: insertError } = await admin.from("device_pairing_codes").insert({
        user_id: authData.user.id,
        code_hash: await hashCode(code),
        expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
      });
      if (!insertError) created = true;
      else if (!/duplicate|unique/i.test(insertError.message)) {
        return json({ error: "could_not_create_code" }, 500);
      }
    }
    if (!created) return json({ error: "could_not_create_code" }, 500);
    return json({ code, expires_in: 600 });
  }

  if (payload?.action === "redeem_paid_backup") {
    const pin = typeof payload.pin === "string" ? payload.pin : "";
    const phone = typeof payload.phone === "string" ? payload.phone : "";
    if (!phone.trim() || phone.length > 20 || !/^\d{5}$/.test(pin)) return json({ error: "invalid_or_expired_code" }, 400);

    const source = request.headers.get("cf-connecting-ip") ||
      request.headers.get("x-real-ip") ||
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const { data: backup, error: lookupError } = await admin.rpc("resolve_paid_backup_pin", {
      p_pin: pin,
      p_phone: phone,
      p_source_digest: await hashCode(`${serviceKey}:paid-backup:${source}`),
    });
    if (lookupError || !backup) return json({ error: "pairing_service_not_ready" }, 503);
    if (backup.error === "phone_blocked") return json({ error: "phone_blocked" }, 423);
    if (backup.error === "too_many_attempts") return json({ error: backup.error }, 429);
    if (backup.error) return json({ error: "invalid_or_expired_code" }, 400);

    let userId = backup.user_id;
    if (!userId) {
      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email: backup.email,
        email_confirm: true,
        app_metadata: { ikayi_backup_id: backup.backup_id },
      });
      if (createError || !created.user) return json({ error: "try_again" }, 409);
      userId = created.user.id;
    }

    const { error: accessError } = await admin.from("cloud_backup_access").upsert({
      user_id: userId,
      plan: backup.plan,
      status: "active",
      expires_at: backup.expires_at,
      updated_at: new Date().toISOString(),
    });
    if (accessError) return json({ error: "pairing_service_not_ready" }, 503);

    // Generate a one-use Auth token internally. Customers only enter their paid PIN.
    const { data: link, error: linkError } = await admin.auth.admin.generateLink({
      type: "magiclink",
      email: backup.email,
    });
    if (linkError || link?.user?.id !== userId || !link.properties?.hashed_token) {
      return json({ error: "could_not_issue_device_session" }, 503);
    }
    return json({ token_hash: link.properties.hashed_token });
  }

  if (payload?.action === "redeem") {
    const forwardedFor = request.headers.get("cf-connecting-ip") || request.headers.get("x-real-ip") || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const ipHash = await hashCode(`${serviceKey}:${forwardedFor}`);
    const cutoff = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    const { count: recentAttempts, error: rateError } = await admin
      .from("device_pairing_attempts")
      .select("id", { count: "exact", head: true })
      .eq("ip_hash", ipHash)
      .gt("attempted_at", cutoff);
    if (rateError) return json({ error: "pairing_service_not_ready" }, 503);
    if ((recentAttempts || 0) >= 8) return json({ error: "too_many_attempts" }, 429);
    const { error: attemptInsertError } = await admin.from("device_pairing_attempts").insert({ ip_hash: ipHash });
    if (attemptInsertError) return json({ error: "pairing_service_not_ready" }, 503);
    await admin.from("device_pairing_attempts").delete()
      .lt("attempted_at", new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());

    const code = typeof payload?.code === "string" ? payload.code.replace(/[^0-9]/g, "") : "";
    if (!/^\d{5}$/.test(code)) return json({ error: "invalid_code" }, 400);

    const codeHash = await hashCode(code);
    const { data: pairing, error: lookupError } = await admin
      .from("device_pairing_codes")
      .select("id,user_id")
      .eq("code_hash", codeHash)
      .is("redeemed_at", null)
      .gt("expires_at", new Date().toISOString())
      .maybeSingle();
    if (lookupError || !pairing) return json({ error: "invalid_or_expired_code" }, 400);

    const { data: entitlement, error: entitlementError } = await admin
      .from("cloud_backup_access")
      .select("status,expires_at")
      .eq("user_id", pairing.user_id)
      .maybeSingle();
    if (
      entitlementError ||
      entitlement?.status !== "active" ||
      !entitlement.expires_at ||
      new Date(entitlement.expires_at).getTime() <= Date.now()
    ) {
      return json({ error: "premium_not_active" }, 403);
    }

    const { data: userData, error: userError } = await admin.auth.admin.getUserById(pairing.user_id);
    const email = userData?.user?.email;
    if (userError || !email) return json({ error: "account_email_unavailable" }, 400);

    // Supabase issues a real, one-use Auth token. The app exchanges it with verifyOtp;
    // no service-role credential or custom JWT is ever sent to the device.
    const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({
      type: "magiclink",
      email,
    });
    const tokenHash = linkData?.properties?.hashed_token;
    if (linkError || !tokenHash) return json({ error: "could_not_issue_device_session" }, 500);

    const { data: claimed, error: claimError } = await admin
      .from("device_pairing_codes")
      .update({ redeemed_at: new Date().toISOString() })
      .eq("id", pairing.id)
      .is("redeemed_at", null)
      .gt("expires_at", new Date().toISOString())
      .select("id")
      .maybeSingle();
    if (claimError || !claimed) return json({ error: "code_already_used" }, 409);

    return json({ token_hash: tokenHash });
  }

  return json({ error: "unsupported_action" }, 400);
});
