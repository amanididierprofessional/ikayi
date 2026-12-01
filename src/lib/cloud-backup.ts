import { ensureSupabase } from "@/lib/supabase";

export type BackupPlan = "monthly" | "yearly";
export type CloudBackupAccess = {
  active: boolean;
  plan?: BackupPlan;
  expiresAt?: string;
};

export async function getCloudBackupAccess(): Promise<CloudBackupAccess> {
  const client = await ensureSupabase();
  if (!client) return { active: false };
  const { data: session } = await client.auth.getSession();
  const userId = session.session?.user?.id;
  if (!userId) return { active: false };
  const { data, error } = await client
    .from("cloud_backup_access")
    .select("plan,status,expires_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (error || !data) return { active: false };
  const expiresAt = typeof data.expires_at === "string" ? data.expires_at : undefined;
  return {
    active: data.status === "active" && !!expiresAt && new Date(expiresAt).getTime() > Date.now(),
    plan: data.plan === "yearly" ? "yearly" : "monthly",
    expiresAt,
  };
}

export async function submitCloudBackupPayment(input: {
  payerName: string;
  payerPhone: string;
  plan: BackupPlan;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  const client = await ensureSupabase();
  if (!client) return { ok: false, reason: "cloud_unavailable" };
  const { data: session, error: sessionError } = await client.auth.getSession();
  const userId = session.session?.user?.id;
  if (sessionError || !userId) return { ok: false, reason: "sign_in_required" };

  const { data: existing, error: existingError } = await client
    .from("cloud_backup_payments")
    .select("id")
    .eq("user_id", userId)
    .eq("status", "pending")
    .maybeSingle();
  if (existingError) return { ok: false, reason: "payment_service_unavailable" };
  if (existing) return { ok: false, reason: "already_pending" };

  const { error } = await client.from("cloud_backup_payments").insert({
    user_id: userId,
    payer_name: input.payerName.trim(),
    payer_phone: input.payerPhone.trim(),
    plan: input.plan,
  });
  if (error) {
    if (/duplicate|unique/i.test(error.message)) return { ok: false, reason: "already_pending" };
    return { ok: false, reason: "submit_failed" };
  }
  return { ok: true };
}
