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
  contactPhone: string;
  reference: string;
  plan: BackupPlan;
  token: string;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  const client = await ensureSupabase();
  if (!client) return { ok: false, reason: "cloud_unavailable" };
  const { error } = await client.rpc("submit_backup_payment_with_receipt", {
    p_payer_name: input.payerName,
    p_payer_phone: input.payerPhone,
    p_contact_phone: input.contactPhone,
    p_reference: input.reference,
    p_plan: input.plan,
    p_token: input.token,
  });
  return error ? { ok: false, reason: error.message } : { ok: true };
}

export type PaymentReceipt = {
  status: "pending" | "verified" | "rejected" | "expired" | "resend_pending";
  pin: string | null;
  expires_at: string | null;
};

export async function getPaymentReceipt(token: string): Promise<PaymentReceipt | null> {
  const client = await ensureSupabase();
  if (!client) throw new Error("Cloud unavailable");
  const { data, error } = await client.rpc("get_backup_payment_receipt", { p_token: token });
  if (error) throw error;
  return data;
}
