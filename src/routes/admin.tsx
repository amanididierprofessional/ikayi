import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, BarChart3, Eye, Users, RefreshCw, CheckCircle2, XCircle, Clock3 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { ensureSupabase, supabaseConfigured } from "@/lib/supabase";
import { OPEN_PATH } from "@/lib/usage";
import logo from "@/assets/ikayi-logo.png";

type UsageRow = { user_id: string; device_id: string; day: string; path: string; views: number };
type Profile = { id: string; full_name: string | null; phone: string | null };
type CloudBackupPayment = { id: string; payer_name: string; payer_phone: string; contact_phone: string; transaction_reference: string; plan: "monthly" | "yearly"; amount_rwf: number; status: "pending" | "verified" | "rejected"; created_at: string };
type ActivePlan = Pick<CloudBackupPayment, "id" | "payer_name" | "contact_phone" | "transaction_reference" | "plan" | "amount_rwf"> & { expires_at: string };
type IssuedPin = { pin: string; expires_at: string; contact_phone: string };
type State =
  | { status: "loading" }
  | { status: "no_cloud" }
  | { status: "signed_out" }
  | { status: "not_admin" }
  | { status: "error"; message: string }
  | { status: "ready"; rows: UsageRow[]; profiles: Map<string, Profile>; paymentRequests: CloudBackupPayment[]; activePlans: ActivePlan[]; paymentError: boolean; planError: boolean };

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
  const [section, setSection] = useState<"Payments" | "Analytics" | "Users">("Payments");
  const [analyticsView, setAnalyticsView] = useState<"Overview" | "Daily opens">("Overview");
  const [tab, setTab] = useState<"pending" | "active">("pending");
  const [state, setState] = useState<State>({ status: "loading" });
  const [period, setPeriod] = useState<"7" | "30" | "90" | "365">("30");
  const [refreshTick, setRefreshTick] = useState(0);
  const [reviewing, setReviewing] = useState<string | null>(null);
  const [reviewMessage, setReviewMessage] = useState("");
  const [issuedPin, setIssuedPin] = useState<IssuedPin | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [signInError, setSignInError] = useState("");

  async function signIn() {
    if (signingIn) return;
    setSigningIn(true);
    setSignInError("");
    try {
      const client = await ensureSupabase();
      if (!client) throw new Error("Cloud unavailable");
      const { error } = await client.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: new URL("/admin", window.location.origin).href,
          queryParams: { prompt: "select_account" },
        },
      });
      if (error) throw error;
    } catch {
      setSignInError("Google sign-in could not start. Please try again.");
      setSigningIn(false);
    }
  }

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
      const { data: isAdmin, error: adminErr } = await client.rpc("has_google_backup_admin_access");
      if (cancelled) return;
      if (adminErr) return setState({ status: "error", message: adminErr.message });
      if (!isAdmin) return setState({ status: "not_admin" });
      const [usageRes, profileRes, paymentRes, planRes] = await Promise.all([
        client.from("usage_daily").select("user_id,device_id,day,path,views"),
        client.from("profiles").select("id,full_name,phone"),
        client.from("backup_payment_requests").select("id,payer_name,payer_phone,contact_phone,transaction_reference,plan,amount_rwf,status,created_at").eq("status", "pending").order("created_at"),
        client.rpc("list_current_backup_plans"),
      ]);
      if (cancelled) return;
      if (usageRes.error) return setState({ status: "error", message: usageRes.error.message });
      const profiles = new Map<string, Profile>(
        (profileRes.data ?? []).map((p: Profile) => [p.id, p]),
      );
      setState({
        status: "ready",
        rows: (usageRes.data ?? []) as UsageRow[],
        profiles,
        paymentRequests: (paymentRes.data ?? []) as CloudBackupPayment[],
        activePlans: (planRes.data ?? []) as ActivePlan[],
        paymentError: Boolean(paymentRes.error),
        planError: Boolean(planRes.error),
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshTick]);

  async function reviewPayment(paymentId: string, approve: boolean) {
    if (reviewing || issuedPin) return;
    setReviewing(paymentId);
    setReviewMessage("");
    try {
      const client = await ensureSupabase();
      if (!client) throw new Error("Cloud unavailable");
      const { data, error } = await client.rpc("review_backup_payment", {
        p_payment_id: paymentId,
        p_approve: approve,
      });
      if (error?.code === "23505") {
        setReviewMessage("This transaction reference has already been approved.");
        return;
      }
      if (error) throw error;
      if (approve) {
        if (typeof data?.pin !== "string" || !/^\d{5}$/.test(data.pin)) throw new Error("PIN missing");
        setIssuedPin(data as IssuedPin);
      }
      setReviewMessage(approve ? "Payment approved." : "Payment request rejected.");
    } catch {
      setReviewMessage("Could not review this request. Refresh and try again.");
    } finally {
      setReviewing(null);
      setRefreshTick((tick) => tick + 1);
    }
  }

  async function copyPin() {
    if (!issuedPin) return;
    try {
      await navigator.clipboard.writeText(issuedPin.pin);
      setReviewMessage("PIN copied.");
    } catch {
      setReviewMessage("Could not copy the PIN.");
    }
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
    <div className="min-h-screen bg-[#f7f4ee] text-[#292019]">
      <header className="relative isolate overflow-hidden bg-[#302219] text-[#fff8ee]">
        <div
          aria-hidden="true"
          className="absolute inset-y-0 right-0 -z-10 w-full bg-cover bg-center sm:w-3/5"
          style={{
            backgroundImage: "linear-gradient(90deg, #302219, rgba(48, 34, 25, 0.42)), url('https://images.unsplash.com/photo-1587463646075-888e8afef90e?auto=format&fit=crop&w=1200&q=75')",
          }}
        />
        <div className="mx-auto flex min-h-36 max-w-6xl items-center justify-between gap-4 px-4 py-8 sm:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <img src={logo} alt="" className="size-11 rounded-md" />
            <h1 className="text-3xl font-bold tracking-tight">Ikayi Admin</h1>
          </div>
          <Link to="/" className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-md border border-[#a68d79] bg-[#34261e] px-4 text-sm font-semibold text-white hover:bg-[#483426]">
            <ArrowLeft className="size-4" /> Back
          </Link>
        </div>
      </header>

      {state.status === "ready" && (
        <div className="sticky top-0 z-10 border-b border-[#ded5c9] bg-[#fffdf8]/95 backdrop-blur-md">
          <div className="mx-auto max-w-6xl px-4 py-2 sm:px-8">
            <AdminNav label="Dashboard sections" options={["Payments", "Analytics", "Users"]} selected={section} onSelect={setSection} />
          </div>
        </div>
      )}

      <main className="mx-auto max-w-6xl space-y-5 px-4 pb-12 pt-6 sm:px-8">
        {state.status === "loading" && <p className="pt-10 text-center text-sm text-[#6b594b]">Loading…</p>}
        {state.status === "no_cloud" && <Notice>Cloud is not configured for this build.</Notice>}
        {(state.status === "signed_out" || state.status === "not_admin") && (
          <section className="mx-auto max-w-md space-y-3 rounded-md border border-[#ded5c9] bg-[#fffdf8] p-6">
            <h2 className="font-bold">Admin sign-in</h2>
            <p className="text-sm text-[#6b594b]">
              {state.status === "not_admin"
                ? "This session does not have admin access. Choose an approved Google account."
                : "Use the Google account assigned to you by Amawi."}
            </p>
            <Button type="button" disabled={signingIn} className="w-full rounded-md bg-[#b44214] text-white hover:bg-[#943611]" onClick={() => void signIn()}>
              {signingIn ? "Opening Google…" : "Continue with Google"}
            </Button>
            {signInError && <p role="alert" className="text-sm text-destructive">{signInError}</p>}
          </section>
        )}
        {state.status === "error" && <Notice>{state.message}</Notice>}

        {state.status === "ready" && stats && (
          <>
            {section === "Payments" && <section className="rounded-md border border-[#ded5c9] bg-[#fffdf8] p-5">
              <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-2xl font-bold tracking-tight">Cloud backup payments</h2>
                  <p className="mt-1 text-sm text-[#6b594b]">Match each request against your MoMo records before approving it.</p>
                </div>
                <Button className="rounded-md border-[#ded5c9] bg-[#fffdf8] text-[#292019] hover:bg-[#f3eee5] hover:text-[#292019]" type="button" variant="outline" onClick={() => setRefreshTick((tick) => tick + 1)}>
                  <RefreshCw className="size-4" /> Refresh
                </Button>
              </div>
              <nav aria-label="Payment views" className="mb-4 flex flex-wrap gap-2 border-b border-[#ded5c9] pb-3">
                {(["pending", "active"] as const).map((view) => (
                  <button
                    key={view}
                    type="button"
                    aria-pressed={tab === view}
                    onClick={() => setTab(view)}
                    className={`min-h-11 rounded-md px-4 text-sm font-semibold ${tab === view ? "bg-[#34261e] text-white" : "text-[#5d493b] hover:bg-[#f4e9dc]"}`}
                  >
                    {view === "pending" ? "Pending" : "Currently in plan"}
                  </button>
                ))}
              </nav>
              {issuedPin && (
                <div className="mb-3 space-y-2 rounded-xl border bg-[#f3eee5] p-4">
                  <p className="text-sm font-semibold">Customer backup PIN</p>
                  <p className="font-mono text-3xl font-bold tracking-widest">{issuedPin.pin}</p>
                  <p className="text-sm">
                    Send to {issuedPin.contact_phone}
                    {" · Expires "}{new Date(issuedPin.expires_at).toLocaleString("en-RW", { timeZone: "Africa/Kigali" })}
                  </p>
                  <p className="text-xs text-[#6b594b]">
                    Copy the PIN before closing this panel. It is shown once.
                  </p>
                  <div className="flex gap-2">
                    <Button type="button" onClick={() => void copyPin()}>Copy PIN</Button>
                    <Button type="button" variant="outline" onClick={() => { setIssuedPin(null); setReviewMessage(""); }}>
                      Close
                    </Button>
                  </div>
                </div>
              )}
              {reviewMessage && <p role="status" className="mb-3 rounded-xl bg-[#f3eee5] p-3 text-xs">{reviewMessage}</p>}
              {tab === "active" ? (
                state.planError ? (
                  <p role="alert" className="rounded-md border border-[#d8b19c] bg-[#fff0e6] p-4 text-sm">Could not load current plans. Refresh or ask the Supabase owner to check the plan-list migration.</p>
                ) : state.activePlans.length === 0 ? (
                  <p className="rounded-md bg-[#f3eee5] p-4 text-sm">No current plans.</p>
                ) : (
                  <ul className="divide-y divide-[#ded5c9]">
                    {state.activePlans.map((plan) => (
                      <li key={plan.id} className="grid gap-2 py-4 text-sm sm:grid-cols-3">
                        <div><p className="font-semibold">{plan.payer_name}</p><p>{plan.contact_phone}</p></div>
                        <div><p className="font-semibold">{plan.plan === "monthly" ? "Monthly" : "Yearly"} · {plan.amount_rwf.toLocaleString("en-RW")} RWF</p><p className="break-all">{plan.transaction_reference}</p></div>
                        <p>Expires {new Date(plan.expires_at).toLocaleString("en-RW", { timeZone: "Africa/Kigali" })} (Kigali)</p>
                      </li>
                    ))}
                  </ul>
                )
              ) : state.paymentError ? (
                <p role="alert" className="rounded-md border border-[#d8b19c] bg-[#fff0e6] p-4 text-sm">Could not load payment requests. Try refreshing.</p>
              ) : state.paymentRequests.length === 0 ? (
                <p className="rounded-xl bg-[#f3eee5] p-4 text-center text-sm text-[#6b594b]">No pending payment requests.</p>
              ) : (
                <ul className="space-y-3">
                  {state.paymentRequests.map((payment) => (
                    <li key={payment.id} className="rounded-md border border-[#ded5c9] p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold">{payment.payer_name}</p>
                          <p className="mt-0.5 text-xs text-[#6b594b]">{payment.payer_phone} · {payment.plan === "monthly" ? "Monthly" : "Yearly"}</p>
                          <p className="mt-1 break-all font-mono text-sm"><span className="font-sans">MoMo reference</span> {payment.transaction_reference}</p>
                          <p className="text-xs text-[#6b594b]">PIN contact {payment.contact_phone}</p>
                          <p className="mt-1 text-sm font-bold tabular-nums">{Number(payment.amount_rwf).toLocaleString()} RWF</p>
                          <p className="mt-1 text-[10px] text-[#6b594b]">{new Date(payment.created_at).toLocaleString()}</p>
                        </div>
                        <span className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[10px] font-bold ${payment.status === "pending" ? "bg-amber-100 text-amber-800" : payment.status === "verified" ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-700"}`}>
                          {payment.status === "pending" ? <Clock3 className="size-3" /> : <CheckCircle2 className="size-3" />}
                          {payment.status}
                        </span>
                      </div>
                      {payment.status === "pending" && (
                        <div className="mt-3 grid grid-cols-2 gap-2">
                          <Button type="button" variant="outline" className="h-10 rounded-md text-xs" disabled={Boolean(reviewing || issuedPin)} onClick={() => void reviewPayment(payment.id, false)}>
                            <XCircle className="size-4" /> Reject
                          </Button>
                          <Button type="button" className="h-10 rounded-md bg-[#b44214] text-xs text-white hover:bg-[#943611]" disabled={Boolean(reviewing || issuedPin)} onClick={() => void reviewPayment(payment.id, true)}>
                            <CheckCircle2 className="size-4" /> {reviewing === payment.id ? "Please wait…" : "Approve payment"}
                          </Button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>}

            {section !== "Payments" && (
            <section className="rounded-md border border-[#ded5c9] bg-[#fffdf8] p-5">
              <div className="flex flex-wrap items-center justify-between gap-3 text-sm font-medium">
                <label htmlFor="admin-period">Reporting period</label>
                <div className="flex items-center gap-2"><Button type="button" variant="outline" className="rounded-md border-[#ded5c9] bg-[#fffdf8] text-[#292019] hover:bg-[#f3eee5] hover:text-[#292019]" onClick={() => setRefreshTick((tick) => tick + 1)}><RefreshCw className="mr-1 size-4" />Refresh</Button><select id="admin-period" className="rounded-md border border-[#ded5c9] bg-[#fffdf8] px-3 py-2" value={period} onChange={(e) => setPeriod(e.target.value as "7" | "30" | "90" | "365")}>
                  <option value="7">7 days</option>
                  <option value="30">30 days</option>
                  <option value="90">90 days</option>
                  <option value="365">1 year</option>
                </select></div>
              </div>
            </section>
            )}
            {section === "Analytics" && (
              <div className="space-y-5">
                <AdminNav label="Analytics views" options={["Overview", "Daily opens"]} selected={analyticsView} onSelect={setAnalyticsView} />
                {analyticsView === "Overview" ? (
                  <div className="space-y-5">
                    <section className="grid sm:grid-cols-3 gap-2">
                      <Stat icon={<Users className="size-4" />} label="Signed-up users" value={stats.totalUsers} />
                      <Stat icon={<Eye className="size-4" />} label="Active in period" value={stats.activeUsers} />
                      <Stat icon={<BarChart3 className="size-4" />} label="Page views" value={stats.totalViews} />
                    </section>

                    <div className="grid gap-5 md:grid-cols-2">
                      <section className="rounded-md border border-[#ded5c9] bg-[#fffdf8] p-5">
                        <h2 className="mb-3 text-base font-bold">Key actions</h2>
                        <ul className="space-y-2">
                          {stats.actions.length === 0 && <li className="text-sm text-[#6b594b]">No data yet.</li>}
                          {stats.actions.map(([action, count]) => {
                            const labels: Record<string, string> = {
                              customer_added: "Debtors added",
                              supplier_added: "Creditors added",
                              debt_added: "Debts recorded",
                              payment_recorded: "Payments recorded",
                              person_deleted: "People deleted",
                            };
                            return <li key={action} className="flex items-center justify-between gap-3 text-sm"><span>{labels[action] ?? action}</span><span className="font-semibold tabular-nums">{count}</span></li>;
                          })}
                        </ul>
                        <p className="mt-3 text-xs text-[#6b594b]">Counts only; names, phone numbers, amounts, and descriptions are never sent to analytics.</p>
                      </section>

                      <section className="rounded-md border border-[#ded5c9] bg-[#fffdf8] p-5">
                        <h2 className="mb-3 text-base font-bold">Most used pages</h2>
                        <ul className="space-y-2">
                          {stats.pages.length === 0 && <li className="text-sm text-[#6b594b]">No data yet.</li>}
                          {stats.pages.map(([path, views]) => (
                            <li key={path} className="flex items-center justify-between gap-3 text-sm">
                              <span>{PATH_LABELS[path] ?? path}</span>
                              <span className="font-semibold tabular-nums">{views}</span>
                            </li>
                          ))}
                        </ul>
                      </section>
                    </div>
                  </div>
                ) : (
                  <section className="rounded-md border border-[#ded5c9] bg-[#fffdf8] p-5">
                    <h2 className="mb-3 text-base font-bold">Opens per day</h2>
                    <ul className="space-y-2">
                      {stats.days.length === 0 && <li className="text-sm text-[#6b594b]">No data yet.</li>}
                      {stats.days.map(([day, opens]) => (
                        <li key={day} className="flex items-center justify-between gap-3 text-sm">
                          <span className="tabular-nums">{day}</span>
                          <span className="font-semibold tabular-nums">{opens}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </div>
            )}
            {section === "Users" && (
            <section className="rounded-md border border-[#ded5c9] bg-[#fffdf8] p-5">
              <h2 className="mb-3 text-base font-bold">Users</h2>
              <ul className="space-y-3">
                {stats.users.size === 0 && <li className="text-sm text-[#6b594b]">No data yet.</li>}
                {[...stats.users.entries()]
                  .sort((a, b) => b[1].lastDay.localeCompare(a[1].lastDay))
                  .map(([uid, u]) => {
                    const p = state.profiles.get(uid);
                    const name = p?.full_name?.trim() || p?.phone?.trim() || `${uid.slice(0, 8)}…`;
                    return (
                      <li key={uid} className="border-b pb-3 text-sm last:border-0 last:pb-0">
                        <div className="flex items-center justify-between gap-3">
                          <span className="font-semibold">{name}</span>
                          <span className="text-xs text-[#6b594b]">last active {u.lastDay || "—"}</span>
                        </div>
                        <p className="mt-0.5 text-xs text-[#6b594b]">
                          {u.opens} opens · {u.views} views · {u.devices.size} device(s)
                        </p>
                      </li>
                    );
                  })}
              </ul>
            </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}

function AdminNav<T extends string>({ label, options, selected, onSelect }: {
  label: string;
  options: readonly T[];
  selected: T;
  onSelect: (option: T) => void;
}) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-2">
      {options.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={selected === option}
          onClick={() => onSelect(option)}
          className={`min-h-11 rounded-md px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b44214] motion-safe:transition-colors ${selected === option ? "bg-[#34261e] text-white" : "text-[#5d493b] hover:bg-[#f4e9dc]"}`}
        >
          {option}
        </button>
      ))}
    </nav>
  );
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: number }) {
  return (
    <div className="rounded-md border border-[#ded5c9] bg-[#fffdf8] p-4 text-center">
      <p className="mx-auto mb-1 flex items-center justify-center gap-1 text-[11px] text-[#6b594b]">{icon}{label}</p>
      <p className="text-2xl font-bold tabular-nums">{value}</p>
    </div>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return <p className="rounded-2xl border bg-card p-4 text-center text-sm shadow-card">{children}</p>;
}
