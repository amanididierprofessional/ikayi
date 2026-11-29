import { ensureSupabase } from "@/lib/supabase";

export const SYNC_PRICE_RWF = 500;
const DAY = 24 * 60 * 60 * 1000;

export type SyncPlan =
  | { status: "signed-out" | "unavailable" | "unpaid" }
  | { status: "active" | "renew-soon" | "grace" | "expired"; paidUntil: number };

export function syncPlanForExpiry(paidUntil: number, now = Date.now()): SyncPlan {
  if (now >= paidUntil + 2 * DAY) return { status: "expired", paidUntil };
  if (now >= paidUntil) return { status: "grace", paidUntil };
  if (now >= paidUntil - 3 * DAY) return { status: "renew-soon", paidUntil };
  return { status: "active", paidUntil };
}

export async function readSyncPlan(): Promise<SyncPlan> {
  try {
    const client = await ensureSupabase();
    if (!client) return { status: "unavailable" };
    const { data: { session }, error: sessionError } = await client.auth.getSession();
    if (sessionError) return { status: "unavailable" };
    if (!session) return { status: "signed-out" };
    const { data, error } = await client.from("sync_subscriptions")
      .select("paid_until").eq("user_id", session.user.id).maybeSingle();
    if (error) return { status: "unavailable" };
    if (!data) return { status: "unpaid" };
    const paidUntil = Date.parse(data.paid_until);
    return Number.isFinite(paidUntil) ? syncPlanForExpiry(paidUntil) : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export function canSync(plan: SyncPlan) {
  return plan.status === "active" || plan.status === "renew-soon" || plan.status === "grace";
}
