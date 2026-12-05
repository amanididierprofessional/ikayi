import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, BarChart3, Eye, Users, RefreshCw, ChevronDown } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { ensureSupabase, supabaseConfigured } from "@/lib/supabase";
import { OPEN_PATH } from "@/lib/usage";
const logo = "/feather-app-icon-transparent-1024.png";

type UsageRow = { user_id: string; device_id: string; day: string; path: string; views: number };
type Profile = { id: string; full_name: string | null; phone: string | null };
type CloudBackupPayment = { id: string; payer_name: string; payer_phone: string; contact_phone: string; transaction_reference: string; plan: "monthly" | "yearly"; amount_rwf: number; status: "pending" | "verified" | "rejected"; created_at: string };
type ActivePlan = Pick<CloudBackupPayment, "id" | "payer_name" | "contact_phone" | "transaction_reference" | "plan" | "amount_rwf"> & { expires_at: string; payer_phone?: string; reviewed_at?: string; pin_resend_requested_at?: string | null };
type IssuedPin = { pin: string; expires_at: string; contact_phone: string };
type State =
  | { status: "loading" }
  | { status: "no_cloud" }
  | { status: "signed_out" }
  | { status: "not_admin" }
  | { status: "error"; message: string }
  | { status: "ready"; rows: UsageRow[]; profiles: Map<string, Profile>; paymentRequests: CloudBackupPayment[]; activePlans: ActivePlan[]; paymentError: boolean; planError: boolean; pinHelpError: boolean };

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
  const [tab, setTab] = useState<"pending" | "active" | "resend" | "blocked">("pending");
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
      const [usageRes, profileRes, paymentRes, planRes, pinHelpRes] = await Promise.all([
        client.from("usage_daily").select("user_id,device_id,day,path,views"),
        client.from("profiles").select("id,full_name,phone"),
        client.from("backup_payment_requests").select("id,payer_name,payer_phone,contact_phone,transaction_reference,plan,amount_rwf,status,created_at").eq("status", "pending").order("created_at"),
        client.rpc("list_current_backup_plans"),
        client.rpc("list_backup_plan_payment_details"),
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
        activePlans: (pinHelpRes.data ?? planRes.data ?? []) as ActivePlan[],
        paymentError: Boolean(paymentRes.error),
        planError: Boolean(pinHelpRes.error && planRes.error),
        pinHelpError: Boolean(pinHelpRes.error),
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

  async function managePayment(payment: ActivePlan, action: "end_access" | "delete_payment") {
    if (reviewing || issuedPin) return;
    const description = payment.payer_name + " (" + payment.transaction_reference + ")";
    const prompt = action === "end_access"
      ? "End backup access for " + description + "? The payment record will stay in Supabase."
      : "Permanently delete the payment, receipt and PIN for " + description + "? This cannot be undone.";
    if (!window.confirm(prompt)) return;

    setReviewing(payment.id);
    setReviewMessage("");
    try {
      const client = await ensureSupabase();
      if (!client) throw new Error("Cloud unavailable");
      const { error } = await client.rpc("manage_backup_payment", {
        p_payment_id: payment.id,
        p_action: action,
      });
      if (error) throw error;
      setReviewMessage(action === "end_access" ? "Backup access ended." : "Payment permanently deleted.");
    } catch {
      setReviewMessage("Could not update the payment. Check the admin removal migration or try again.");
    } finally {
      setReviewing(null);
      setRefreshTick((tick) => tick + 1);
    }
  }

  async function reviewResend(id: string, requestedAt: string) {
    if (reviewing) return;
    setReviewing(id);
    setReviewMessage("");
    try {
      const client = await ensureSupabase();
      if (!client) throw new Error("Cloud unavailable");
      const params = { p_payment_id: id, p_requested_at: requestedAt };
      const firstReview = await client.rpc("confirm_browser_backup_pin", { ...params, p_code: null });
      if (firstReview.error) throw firstReview.error;
      if (firstReview.data === "original_receipt") {
        const result = await client.rpc("review_backup_pin_resend", { ...params, p_mark_sent: false });
        if (result.error || result.data?.in_page !== true) throw new Error("In-page request unavailable");
      } else if (firstReview.data !== "confirmed") {
        throw new Error("Browser request unavailable");
      }
      setReviewMessage("Confirmed. The customer can see their PIN on Ikayi.");
    } catch {
      setReviewMessage("Could not complete this resend request. Refresh and check that the request and plan are still active.");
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

  const payments = state.status === "ready" ? (tab === "active" ? state.activePlans : state.paymentRequests) : [];
  const paymentListFailed = state.status === "ready" && (tab === "active" ? state.planError : state.paymentError);
  const total = payments.reduce((sum, payment) => sum + payment.amount_rwf, 0);
  const monthlyCount = payments.filter((payment) => payment.plan === "monthly").length;

  return (
    <div className="min-h-screen bg-[#f4f5f6] text-[#292019] md:grid md:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="border-b border-[#46352a] bg-[#202224] px-4 py-4 text-white md:sticky md:top-0 md:h-screen md:border-b-0 md:px-5 md:py-7">
        <div className="mb-4 flex items-center gap-3 md:mb-9">
          <img src={logo} alt="" className="size-9 rounded-md" />
          <h1 className="text-lg font-bold tracking-tight">Ikayi Admin</h1>
        </div>
        {state.status === "ready" && (
          <AdminNav label="Dashboard sections" options={["Payments", "Analytics", "Users"]} selected={section} onSelect={setSection} sidebar />
        )}
      </aside>

      <div className="min-w-0">
        <header className="border-b border-[#dfe2e5] bg-[#ffffff] px-4 py-4 sm:px-8">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
            <p className="text-sm font-semibold">{state.status === "ready" ? section : "Admin workspace"}</p>
            <Link to="/" className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-md border border-[#dfe2e5] px-3 text-sm font-semibold hover:bg-[#f4e9dc]">
              <ArrowLeft className="size-4" /> Back to Ikayi
            </Link>
          </div>
        </header>

        <main className="mx-auto max-w-6xl space-y-5 px-4 pb-12 pt-6 sm:px-8">
        {state.status === "loading" && <p className="pt-10 text-center text-sm text-[#6b594b]">Loading…</p>}
        {state.status === "no_cloud" && <Notice>Cloud is not configured for this build.</Notice>}
        {(state.status === "signed_out" || state.status === "not_admin") && (
          <section className="mx-auto max-w-md space-y-3 rounded-md border border-[#dfe2e5] bg-[#ffffff] p-6">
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
            {section === "Payments" && <section className="rounded-md border border-[#dfe2e5] bg-[#ffffff] p-5">
              <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-2xl font-bold tracking-tight">Cloud backup payments</h2>
                  <p className="mt-1 text-sm text-[#6b594b]">Match the payer name, phone, and amount against your MoMo records. Check that the transfer has not already been used.</p>
                </div>
                <Button className="rounded-md border-[#dfe2e5] bg-[#ffffff] text-[#292019] hover:bg-[#f3eee5] hover:text-[#292019]" type="button" variant="outline" onClick={() => setRefreshTick((tick) => tick + 1)}>
                  <RefreshCw className="size-4" /> Refresh
                </Button>
              </div>
              <nav aria-label="Payment views" className="mb-4 flex flex-wrap gap-2 border-b border-[#dfe2e5] pb-3">
                {(["pending", "active", "resend", "blocked"] as const).map((view) => (
                  <button
                    key={view}
                    type="button"
                    aria-pressed={tab === view}
                    onClick={() => setTab(view)}
                    className={`min-h-11 rounded-md px-4 text-sm font-semibold ${tab === view ? "bg-[#34261e] text-white" : "text-[#5d493b] hover:bg-[#f4e9dc]"}`}
                  >
                    {view === "pending" ? "Pending" : view === "active" ? "Currently in plan" : view === "resend" ? "Resend PIN requests" : "Blocked PIN numbers"}
                  </button>
                ))}
              </nav>
              {issuedPin && (
                <div className="mb-3 space-y-2 rounded-md border bg-[#f3eee5] p-4">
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
                    <Button type="button" variant="outline" disabled={Boolean(reviewing)} onClick={() => { setIssuedPin(null); setReviewMessage(""); }}>
                      Close
                    </Button>
                  </div>
                </div>
              )}
              {reviewMessage && <p role="status" className="mb-3 rounded-md bg-[#f3eee5] p-3 text-xs">{reviewMessage}</p>}
              {tab === "blocked" ? (
                <BlockedPinNumbers refreshTick={refreshTick} />
              ) : tab === "resend" ? (
                <div className="space-y-3">
                  <p className="text-sm">Verify the requester using the contact saved on the original payment before confirming. The same PIN will reappear on the customer’s page.</p>
                  {state.pinHelpError ? <p role="alert" className="text-sm">Could not load resend requests.</p> : (
                    <ul className="divide-y divide-[#dfe2e5]">
                      {state.activePlans.filter((plan) => plan.pin_resend_requested_at).map((plan) => (
                        <li key={plan.id} className="grid gap-2 py-3 text-sm sm:grid-cols-2">
                          <div>
                            <p className="font-semibold">{plan.payer_name}</p>
                            <p>MoMo payer phone: {plan.payer_phone}</p>
                            <p>PIN contact: {plan.contact_phone}</p>
                          </div>
                          <div>
                            <p className="break-all font-mono text-xs">{plan.transaction_reference}</p>
                            <p>{plan.plan === "monthly" ? "One month" : "One year"} · {formatRwf(plan.amount_rwf)}</p>
                            <p>Requested: {new Date(plan.pin_resend_requested_at!).toLocaleString("en-RW", { timeZone: "Africa/Kigali" })}</p>
                            <p>Expires: {new Date(plan.expires_at).toLocaleString("en-RW", { timeZone: "Africa/Kigali" })}</p>
                            <Button type="button" className="mt-2 rounded-md bg-[#b44214] text-white hover:bg-[#943611]" disabled={Boolean(reviewing || issuedPin)} onClick={() => {
                              if (plan.pin_resend_requested_at) {
                                void reviewResend(plan.id, plan.pin_resend_requested_at);
                              }
                            }}>Confirm</Button>
                          </div>
                        </li>
                      ))}
                      {!state.activePlans.some((plan) => plan.pin_resend_requested_at) && <li className="py-3 text-sm">No resend requests.</li>}
                    </ul>
                  )}
                </div>
              ) : paymentListFailed ? (
                <p role="alert" className="rounded-md border border-[#d8b19c] bg-[#fff0e6] p-4 text-sm">
                  Could not load {tab === "active" ? "current plans" : "pending requests"}. Try refreshing.
                </p>
              ) : (
                <>
                  <dl className="mb-5 grid grid-cols-2 divide-x divide-[#dfe2e5] rounded-md border border-[#dfe2e5] sm:grid-cols-4">
                    {[
                      [tab === "active" ? "Current plans" : "Pending payments", payments.length],
                      [tab === "active" ? "Current plan total" : "Total pending amount", formatRwf(total)],
                      ["Monthly", monthlyCount],
                      ["Yearly", payments.length - monthlyCount],
                    ].map(([label, value]) => (
                      <div key={label} className="px-4 py-3">
                        <dt className="text-xs font-medium text-[#555d64]">{label}</dt>
                        <dd className="mt-1 text-lg font-bold tabular-nums">{value}</dd>
                      </div>
                    ))}
                  </dl>
                  {payments.length === 0 ? (
                    <p className="rounded-md border border-[#dfe2e5] bg-[#f4f5f6] p-5 text-sm text-[#555d64]">
                      {tab === "active" ? "No current plans." : "No pending payment requests."}
                    </p>
                  ) : tab === "active" ? (
                    <ul className="divide-y divide-[#dfe2e5] rounded-md border border-[#dfe2e5]">
                      {state.activePlans.map((payment) => {
                        const expiry = new Date(payment.expires_at);
                        return (
                          <li key={payment.id}>
                            <details className="group">
                              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 rounded-md px-4 py-3 hover:bg-[#f8f9fa] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#b44214] [&::-webkit-details-marker]:hidden">
                                <span className="min-w-0">
                                  <span className="block break-words font-semibold">{payment.payer_name}</span>
                                  <span className="block text-sm text-[#555d64]">
                                    {payment.plan === "monthly" ? "One month" : "One year"} · Expires{" "}
                                    <time dateTime={payment.expires_at}>{expiry.toLocaleDateString("en-RW", { dateStyle: "medium", timeZone: "Africa/Kigali" })}</time>
                                  </span>
                                </span>
                                <ChevronDown aria-hidden="true" className="size-5 shrink-0 group-open:rotate-180" />
                              </summary>
                              <div className="border-t border-[#dfe2e5] bg-[#f8f9fa] px-4 py-4">
                                <dl className="grid min-w-0 gap-3 text-sm sm:grid-cols-2">
                                  <div><dt className="font-semibold">MoMo payer phone</dt><dd>{payment.payer_phone ?? "Unavailable"}</dd></div>
                                  <div><dt className="font-semibold">PIN contact</dt><dd>{payment.contact_phone}</dd></div>
                                  <div><dt className="font-semibold">Amount</dt><dd>{formatRwf(payment.amount_rwf)}</dd></div>
                                  <div><dt className="font-semibold">Expires (Kigali)</dt><dd>{expiry.toLocaleString("en-RW", { timeZone: "Africa/Kigali" })}</dd></div>
                                  <div className="min-w-0 sm:col-span-2"><dt className="font-semibold">Reference</dt><dd className="break-all font-mono text-xs">{payment.transaction_reference}</dd></div>
                                </dl>
                                <div className="mt-4 flex flex-wrap gap-2">
                                  <Button type="button" variant="outline" className="rounded-md bg-white text-[#292019]" disabled={Boolean(reviewing || issuedPin)} onClick={() => void managePayment(payment, "end_access")}>End access</Button>
                                  <Button type="button" variant="outline" className="rounded-md bg-white text-[#9b241c]" disabled={Boolean(reviewing || issuedPin)} onClick={() => void managePayment(payment, "delete_payment")}>Delete payment</Button>
                                </div>
                              </div>
                            </details>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <div className="overflow-x-auto rounded-md border border-[#dfe2e5]">
                      <table className="w-full min-w-[46rem] text-left text-sm">
                        <caption className="sr-only">Pending payment requests</caption>
                        <thead className="bg-[#f1f2f3] text-xs text-[#363d43]">
                          <tr>
                            {["Reference", "Payer", "Plan", "Amount", "PIN contact", "Submitted (Kigali)", "Actions"].map((label) => <th key={label} scope="col" className="whitespace-nowrap px-4 py-3">{label}</th>)}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#dfe2e5]">
                          {state.paymentRequests.map((payment) => (
                            <tr key={payment.id} className="hover:bg-[#f8f9fa]">
                              <td className="break-all px-4 py-3 font-mono text-xs">{payment.transaction_reference}</td>
                              <th scope="row" className="px-4 py-3 font-semibold">
                                {payment.payer_name}
                                {payment.payer_phone && <span className="block whitespace-nowrap text-xs font-normal text-[#555d64]">MoMo: {payment.payer_phone}</span>}
                              </th>
                              <td className="px-4 py-3">{payment.plan === "monthly" ? "Monthly" : "Yearly"}</td>
                              <td className="whitespace-nowrap px-4 py-3 font-semibold tabular-nums">{formatRwf(payment.amount_rwf)}</td>
                              <td className="whitespace-nowrap px-4 py-3">{payment.contact_phone}</td>
                              <td className="whitespace-nowrap px-4 py-3">{new Date(payment.created_at).toLocaleString("en-RW", { timeZone: "Africa/Kigali" })}</td>
                              {"created_at" in payment && (
                                <td className="px-4 py-3">
                                  <div className="flex gap-2">
                                    <Button type="button" variant="outline" className="rounded-md border-[#dfe2e5] bg-white text-[#292019] hover:bg-[#f1f2f3] hover:text-[#292019]" disabled={Boolean(reviewing || issuedPin)} onClick={() => void reviewPayment(payment.id, false)}>Reject</Button>
                                    <Button type="button" className="rounded-md bg-[#b44214] text-white hover:bg-[#943611]" disabled={Boolean(reviewing || issuedPin)} onClick={() => void reviewPayment(payment.id, true)}>
                                      {reviewing === payment.id ? "Working…" : "Approve"}
                                    </Button>
                                  </div>
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}
            </section>}

            {section !== "Payments" && (
            <section className="rounded-md border border-[#dfe2e5] bg-[#ffffff] p-5">
              <div className="flex flex-wrap items-center justify-between gap-3 text-sm font-medium">
                <label htmlFor="admin-period">Reporting period</label>
                <div className="flex items-center gap-2"><Button type="button" variant="outline" className="rounded-md border-[#dfe2e5] bg-[#ffffff] text-[#292019] hover:bg-[#f3eee5] hover:text-[#292019]" onClick={() => setRefreshTick((tick) => tick + 1)}><RefreshCw className="mr-1 size-4" />Refresh</Button><select id="admin-period" className="rounded-md border border-[#dfe2e5] bg-[#ffffff] px-3 py-2" value={period} onChange={(e) => setPeriod(e.target.value as "7" | "30" | "90" | "365")}>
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
                      <section className="rounded-md border border-[#dfe2e5] bg-[#ffffff] p-5">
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

                      <section className="rounded-md border border-[#dfe2e5] bg-[#ffffff] p-5">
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
                  <section className="rounded-md border border-[#dfe2e5] bg-[#ffffff] p-5">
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
            <section className="rounded-md border border-[#dfe2e5] bg-[#ffffff] p-5">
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
    </div>
  );
}

function formatRwf(amount: number) {
  return `${amount.toLocaleString("en-RW")} RWF`;
}

function AdminNav<T extends string>({ label, options, selected, onSelect, sidebar = false }: {
  label: string;
  options: readonly T[];
  selected: T;
  onSelect: (option: T) => void;
  sidebar?: boolean;
}) {
  return (
    <nav aria-label={label} className={sidebar ? "flex flex-wrap gap-2 md:flex-col" : "flex flex-wrap gap-2"}>
      {options.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={selected === option}
          onClick={() => onSelect(option)}
          className={`min-h-11 rounded-md px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b44214] motion-safe:transition-colors ${sidebar ? "text-left" : ""} ${selected === option ? "bg-[#b44214] text-white" : sidebar ? "text-[#f7eadd] hover:bg-[#46352a]" : "text-[#5d493b] hover:bg-[#f4e9dc]"}`}
        >
          {option}
        </button>
      ))}
    </nav>
  );
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: number }) {
  return (
    <div className="rounded-md border border-[#dfe2e5] bg-[#ffffff] p-4 text-center">
      <p className="mx-auto mb-1 flex items-center justify-center gap-1 text-[11px] text-[#6b594b]">{icon}{label}</p>
      <p className="text-2xl font-bold tabular-nums">{value}</p>
    </div>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return <p className="rounded-2xl border bg-card p-4 text-center text-sm shadow-card">{children}</p>;
}

type BlockedPinNumber = { phone: string; blocked_at: string };

function BlockedPinNumbers({ refreshTick }: { refreshTick: number }) {
  const [numbers, setNumbers] = useState<BlockedPinNumber[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [unblocking, setUnblocking] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const client = await ensureSupabase();
        if (!client) throw new Error("Cloud unavailable");
        const { data, error } = await client.rpc("list_blocked_paid_backup_phones");
        if (error) throw error;
        if (!cancelled) {
          setNumbers(data ?? []);
          setLoadFailed(false);
        }
      } catch {
        if (!cancelled) setLoadFailed(true);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [refreshTick, reload]);

  async function unblock(phone: string) {
    if (unblocking) return;
    if (!window.confirm(`Unblock ${phone} so this number can try its PIN again?`)) return;
    setUnblocking(phone);
    setMessage("");
    try {
      const client = await ensureSupabase();
      if (!client) throw new Error("Cloud unavailable");
      const { error } = await client.rpc("unblock_paid_backup_phone", { p_phone: phone });
      if (error) throw error;
      setNumbers((current) => current?.filter((number) => number.phone !== phone) ?? []);
      setMessage(`${phone} was unblocked.`);
      setReload((tick) => tick + 1);
    } catch {
      setMessage("Could not unblock this number. Try again.");
    } finally {
      setUnblocking(null);
    }
  }

  return (
    <div className="space-y-3">
      {message && <p role="status" className="text-sm">{message}</p>}
      {loadFailed ? (
        <p role="alert" className="text-sm">Could not load blocked numbers. Try refreshing.</p>
      ) : !numbers ? (
        <p role="status" className="text-sm">Loading blocked numbers…</p>
      ) : numbers.length === 0 ? (
        <p className="text-sm">No blocked PIN numbers.</p>
      ) : (
        <ul className="divide-y divide-[#dfe2e5]">
          {numbers.map(({ phone, blocked_at }) => (
            <li key={phone} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
              <div>
                <p className="font-semibold">{phone}</p>
                <p>Blocked (Kigali) · {new Date(blocked_at).toLocaleString("en-RW", { timeZone: "Africa/Kigali" })}</p>
              </div>
              <Button type="button" variant="outline" disabled={unblocking !== null} onClick={() => void unblock(phone)}>
                {unblocking === phone ? "Unblocking…" : "Unblock"}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
