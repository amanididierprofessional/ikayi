import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, BarChart3, Eye, Users, RefreshCw, CheckCircle2, XCircle, Clock3 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { ensureSupabase, supabaseConfigured } from "@/lib/supabase";
import { OPEN_PATH } from "@/lib/usage";
import logo from "@/assets/ikayi-logo.png";

type UsageRow = { user_id: string; device_id: string; day: string; path: string; views: number };
type Profile = { id: string; full_name: string | null; phone: string | null };
type CloudBackupPayment = { id: string; user_id: string; payer_name: string; payer_phone: string; plan: "monthly" | "yearly"; amount_rwf: number; status: "pending" | "verified" | "rejected"; created_at: string };
type State =
  | { status: "loading" }
  | { status: "no_cloud" }
  | { status: "signed_out" }
  | { status: "not_admin" }
  | { status: "error"; message: string }
  | { status: "ready"; rows: UsageRow[]; profiles: Map<string, Profile>; paymentRequests: CloudBackupPayment[] };

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Ikayi — Admin" },
      { name: "description", content: "Ikayi usage analytics for the app owner." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminPage,
});

const PATH_LABELS: Record<string, string> = {
  [OPEN_PATH]: "App opens",
  "/": "Owes me",
  "/i-owe": "I owe",
  "/settings": "Settings",
  "/welcome": "Welcome",
  "/install-android": "Install page",
  "/admin": "Admin",
  "/other": "Other",
};

function AdminPage() {
  const { lang } = useI18n();
  const rw = lang === "rw";
  const [state, setState] = useState<State>({ status: "loading" });
  const [period, setPeriod] = useState<"7" | "30" | "90" | "365">("30");
  const [refreshTick, setRefreshTick] = useState(0);
  const [reviewing, setReviewing] = useState<string | null>(null);
  const [reviewMessage, setReviewMessage] = useState("");

  // Refresh cloud analytics periodically so newly uploaded activity appears without reopening the page.
  useEffect(() => {
    const timer = window.setInterval(() => setRefreshTick((tick) => tick + 1), 15000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!supabaseConfigured) return setState({ status: "no_cloud" });
      const client = await ensureSupabase();
      if (!client) return setState({ status: "no_cloud" });
      const { data: sess } = await client.auth.getSession();
      const uid = sess.session?.user?.id;
      if (!uid) return setState({ status: "signed_out" });
      const { data: adminRows, error: adminErr } = await client.from("app_admins").select("user_id");
      if (cancelled) return;
      if (adminErr) return setState({ status: "error", message: adminErr.message });
      if (!adminRows?.length) return setState({ status: "not_admin" });
      const [usageRes, profileRes, paymentRes] = await Promise.all([
        client.from("usage_daily").select("user_id,device_id,day,path,views"),
        client.from("profiles").select("id,full_name,phone"),
        client.from("cloud_backup_payments").select("id,user_id,payer_name,payer_phone,plan,amount_rwf,status,created_at").order("created_at", { ascending: false }).limit(100),
      ]);
      if (cancelled) return;
      if (usageRes.error) return setState({ status: "error", message: usageRes.error.message });
      if (paymentRes.error) return setState({ status: "error", message: paymentRes.error.message });
      const profiles = new Map<string, Profile>(
        (profileRes.data ?? []).map((p: Profile) => [p.id, p]),
      );
      setState({
        status: "ready",
        rows: (usageRes.data ?? []) as UsageRow[],
        profiles,
        paymentRequests: (paymentRes.data ?? []) as CloudBackupPayment[],
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshTick]);

  async function reviewPayment(paymentId: string, approve: boolean) {
    const client = await ensureSupabase();
    if (!client) return;
    setReviewing(paymentId);
    setReviewMessage("");
    const { error } = await client.rpc("review_cloud_backup_payment", {
      p_payment_id: paymentId,
      p_approve: approve,
    });
    setReviewing(null);
    if (error) {
      setReviewMessage(error.message);
      return;
    }
    setReviewMessage(approve ? "Payment verified. Cloud backup has been activated." : "Payment request rejected.");
    setRefreshTick((tick) => tick + 1);
  }

  const stats = useMemo(() => {
    if (state.status !== "ready") return null;
    const cutoff = new Date(Date.now() - Number(period) * 86400000).toISOString().slice(0, 10);
    const periodRows = state.rows.filter((r) => r.day >= cutoff);
    const users = new Map<string, { opens: number; views: number; lastDay: string; devices: Set<string> }>();
    const pages = new Map<string, number>();
    const actions = new Map<string, number>();
    const days = new Map<string, number>();
    for (const r of periodRows) {
      const u = users.get(r.user_id) ?? { opens: 0, views: 0, lastDay: "", devices: new Set<string>() };
      u.views += r.views;
      if (r.path === OPEN_PATH) u.opens += r.views;
      if (r.day > u.lastDay) u.lastDay = r.day;
      u.devices.add(r.device_id);
      users.set(r.user_id, u);
      if (r.path.startsWith("__action:") && r.path.endsWith("__")) {
        const action = r.path.slice("__action:".length, -2);
        actions.set(action, (actions.get(action) ?? 0) + r.views);
      } else if (r.path !== OPEN_PATH) {
        pages.set(r.path, (pages.get(r.path) ?? 0) + r.views);
      } else days.set(r.day, (days.get(r.day) ?? 0) + r.views);
    }
    return {
      totalUsers: state.profiles.size,
      activeUsers: users.size,
      totalViews: [...users.values()].reduce((s, u) => s + u.views, 0),
      users,
      pages: [...pages.entries()].sort((a, b) => b[1] - a[1]),
      actions: [...actions.entries()].sort((a, b) => b[1] - a[1]),
      days: [...days.entries()].sort((a, b) => b[0].localeCompare(a[0])).slice(0, 14),
    };
  }, [state, period]);

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="flex min-w-0 items-center gap-3">
          <img src={logo} alt="" className="size-11 rounded-xl" />
          <div>
            <h1 className="text-xl font-bold">Ikayi Admin</h1>
            <p className="text-[11px] text-muted-foreground">
              {rw ? "Ikoreshwa ry'app (nta madeni ahagaragara)" : "App usage (no credit data)"}
            </p>
          </div>
        </div>
        <Button asChild variant="outline" className="h-9 rounded-full">
          <Link to="/"><ArrowLeft className="size-4" />{rw ? "Subira" : "Back"}</Link>
        </Button>
      </header>

      <main className="space-y-5 px-4 pb-12 pt-3">
        {state.status === "loading" && <p className="pt-10 text-center text-sm text-muted-foreground">{rw ? "Tegereza…" : "Loading…"}</p>}
        {state.status === "no_cloud" && <Notice>{rw ? "Cloud ntabwo ihujwe." : "Cloud is not configured for this build."}</Notice>}
        {state.status === "signed_out" && <Notice>{rw ? "Injira mbere, hanyuma ufungure /admin." : "Sign in on the app first, then open /admin again."}</Notice>}
        {state.status === "not_admin" && (
          <Notice>
            {rw
              ? "Konti yawe ntabwo ari admin. Ongeraho user ID yawe muri app_admins muri Supabase."
              : "This account is not an admin. Add your user id to the app_admins table in Supabase (see supabase/schema.sql)."}
          </Notice>
        )}
        {state.status === "error" && <Notice>{state.message}</Notice>}

        {state.status === "ready" && stats && (
          <>
            <section className="rounded-2xl border bg-card p-4 shadow-card">
              <label className="flex items-center justify-between gap-3 text-sm font-medium">
                <span>{rw ? "Igihe cyo kureba amakuru" : "Analytics period"}</span>
                <div className="flex items-center gap-2"><Button type="button" variant="outline" className="rounded-xl" onClick={() => setRefreshTick((tick) => tick + 1)}><RefreshCw className="mr-1 size-4" />{rw ? "Vugurura" : "Refresh"}</Button><select aria-label={rw ? "Igihe cyo kureba amakuru" : "Analytics period"} className="rounded-xl border bg-background px-3 py-2" value={period} onChange={(e) => setPeriod(e.target.value as "7" | "30" | "90" | "365")}>
                  <option value="7">{rw ? "Iminsi 7" : "7 days"}</option>
                  <option value="30">{rw ? "Ukwezi" : "30 days"}</option>
                  <option value="90">{rw ? "Iminsi 90" : "90 days"}</option>
                  <option value="365">{rw ? "Umwaka" : "1 year"}</option>
                </select></div>
              </label>
            </section>
            <section className="grid grid-cols-3 gap-2">
              <Stat icon={<Users className="size-4" />} label={rw ? "Konti zose" : "Signed-up users"} value={stats.totalUsers} />
              <Stat icon={<Eye className="size-4" />} label={rw ? "Bakoresheje muri iki gihe" : "Active in period"} value={stats.activeUsers} />
              <Stat icon={<BarChart3 className="size-4" />} label={rw ? "Paji zafunguwe" : "Page views"} value={stats.totalViews} />
            </section>

            <section className="rounded-2xl border bg-card p-4 shadow-card">
              <h2 className="mb-3 text-base font-bold">{rw ? "Ibikorwa by'ingenzi" : "Key actions"}</h2>
              <ul className="space-y-2">
                {stats.actions.length === 0 && <li className="text-sm text-muted-foreground">{rw ? "Nta makuru aracyariho." : "No data yet."}</li>}
                {stats.actions.map(([action, count]) => {
                  const labels: Record<string, { en: string; rw: string }> = {
                    customer_added: { en: "Debtors added", rw: "Abagomba kwishyura bongeweho" },
                    supplier_added: { en: "Creditors added", rw: "Abantu ngomba kwishyura bongeweho" },
                    debt_added: { en: "Debts recorded", rw: "Amadeni yanditswe" },
                    payment_recorded: { en: "Payments recorded", rw: "Ubwishyu bwanditswe" },
                    person_deleted: { en: "People deleted", rw: "Abantu basibwe" },
                  };
                  return <li key={action} className="flex items-center justify-between gap-3 text-sm"><span>{labels[action]?.[rw ? "rw" : "en"] ?? action}</span><span className="font-semibold tabular-nums">{count}</span></li>;
                })}
              </ul>
              <p className="mt-3 text-xs text-muted-foreground">{rw ? "Iyi mibare ibara ibikorwa gusa; nta mazina, telefone cyangwa amafaranga yoherezwa muri analytics." : "Counts only; names, phone numbers, amounts, and descriptions are never sent to analytics."}</p>
            </section>

            <section className="rounded-2xl border bg-card p-4 shadow-card">
              <div className="mb-3 flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold">{rw ? "Ubwishyu bwa Cloud Backup" : "Cloud backup payments"}</h2>
                  <p className="mt-1 text-xs text-muted-foreground">{rw ? "Genzura ubwishyu bwakozwe kuri Mobile Money mbere yo gufungura cloud." : "Verify each Mobile Money transfer before activating cloud backup."}</p>
                </div>
                <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary">{state.paymentRequests.filter((p) => p.status === "pending").length} {rw ? "bategereje" : "pending"}</span>
              </div>
              {reviewMessage && <p role="status" className="mb-3 rounded-xl bg-muted p-3 text-xs">{reviewMessage}</p>}
              {state.paymentRequests.length === 0 ? (
                <p className="rounded-xl bg-muted/50 p-4 text-center text-sm text-muted-foreground">{rw ? "Nta busabe bwo kwishyura buraboneka." : "No payment confirmations yet."}</p>
              ) : (
                <ul className="space-y-3">
                  {state.paymentRequests.map((payment) => (
                    <li key={payment.id} className="rounded-2xl border p-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold">{payment.payer_name}</p>
                          <p className="mt-0.5 text-xs text-muted-foreground">{payment.payer_phone} · {payment.plan === "monthly" ? "Monthly" : "Yearly"}</p>
                          <p className="mt-1 text-sm font-bold tabular-nums">{Number(payment.amount_rwf).toLocaleString()} RWF</p>
                          <p className="mt-1 text-[10px] text-muted-foreground">{new Date(payment.created_at).toLocaleString()} · {payment.user_id.slice(0, 8)}…</p>
                        </div>
                        <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold ${payment.status === "pending" ? "bg-amber-100 text-amber-800" : payment.status === "verified" ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-700"}`}>
                          {payment.status === "pending" ? <Clock3 className="size-3" /> : <CheckCircle2 className="size-3" />}
                          {payment.status}
                        </span>
                      </div>
                      {payment.status === "pending" && (
                        <div className="mt-3 grid grid-cols-2 gap-2">
                          <Button type="button" variant="outline" className="h-10 rounded-full text-xs" disabled={reviewing === payment.id} onClick={() => void reviewPayment(payment.id, false)}>
                            <XCircle className="size-4" /> {rw ? "Ntibyemewe" : "Reject"}
                          </Button>
                          <Button type="button" className="h-10 rounded-full text-xs" disabled={reviewing === payment.id} onClick={() => void reviewPayment(payment.id, true)}>
                            <CheckCircle2 className="size-4" /> {reviewing === payment.id ? (rw ? "Tegereza…" : "Please wait…") : (rw ? "Emeza ubwishyu" : "Verify payment")}
                          </Button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-2xl border bg-card p-4 shadow-card">
              <h2 className="mb-3 text-base font-bold">{rw ? "Paji zikunzwe" : "Most used pages"}</h2>
              <ul className="space-y-2">
                {stats.pages.length === 0 && <li className="text-sm text-muted-foreground">{rw ? "Nta makuru aracyariho." : "No data yet."}</li>}
                {stats.pages.map(([path, views]) => (
                  <li key={path} className="flex items-center justify-between gap-3 text-sm">
                    <span>{PATH_LABELS[path] ?? path}</span>
                    <span className="font-semibold tabular-nums">{views}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="rounded-2xl border bg-card p-4 shadow-card">
              <h2 className="mb-3 text-base font-bold">{rw ? "Abakoresha" : "Users"}</h2>
              <ul className="space-y-3">
                {stats.users.size === 0 && <li className="text-sm text-muted-foreground">{rw ? "Nta makuru aracyariho." : "No data yet."}</li>}
                {[...stats.users.entries()]
                  .sort((a, b) => b[1].lastDay.localeCompare(a[1].lastDay))
                  .map(([uid, u]) => {
                    const p = state.profiles.get(uid);
                    const name = p?.full_name?.trim() || p?.phone?.trim() || `${uid.slice(0, 8)}…`;
                    return (
                      <li key={uid} className="border-b pb-3 text-sm last:border-0 last:pb-0">
                        <div className="flex items-center justify-between gap-3">
                          <span className="font-semibold">{name}</span>
                          <span className="text-xs text-muted-foreground">{rw ? "yaherukaga" : "last active"} {u.lastDay || "—"}</span>
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {u.opens} {rw ? "ufungure" : "opens"} · {u.views} {rw ? "paji" : "views"} · {u.devices.size} {rw ? "telefone" : "device(s)"}
                        </p>
                      </li>
                    );
                  })}
              </ul>
            </section>

            <section className="rounded-2xl border bg-card p-4 shadow-card">
              <h2 className="mb-3 text-base font-bold">{rw ? "Ufungurwa buri munsi" : "Opens per day"}</h2>
              <ul className="space-y-2">
                {stats.days.length === 0 && <li className="text-sm text-muted-foreground">{rw ? "Nta makuru aracyariho." : "No data yet."}</li>}
                {stats.days.map(([day, opens]) => (
                  <li key={day} className="flex items-center justify-between gap-3 text-sm">
                    <span className="tabular-nums">{day}</span>
                    <span className="font-semibold tabular-nums">{opens}</span>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </main>
    </div>
  );
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: number }) {
  return (
    <div className="rounded-2xl border bg-card p-3 text-center shadow-card">
      <p className="mx-auto mb-1 flex items-center justify-center gap-1 text-[11px] text-muted-foreground">{icon}{label}</p>
      <p className="text-2xl font-bold tabular-nums">{value}</p>
    </div>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return <p className="rounded-2xl border bg-card p-4 text-center text-sm shadow-card">{children}</p>;
}
